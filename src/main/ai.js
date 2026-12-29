import electron from 'electron';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
import {replaceFile} from './document-io.js';
import {t} from '../shared/i18n.js';
import {AIError, endpointFor, requestAI} from './ai-client.js';
import {aiTimeouts,minAISeconds,maxAISeconds} from '../shared/ai-timeouts.js';
import {access} from '../shared/memory.js';
import {memoryEngine} from './memory-engine.js';
import {ConversationStore,legacySessions} from './conversation-store.js';
import {options,contextDefaults,chatDefaults,persisted} from '../shared/conversations.js';

const {app, safeStorage} = electron;
const defaults = {enabled:false, remember:false, consent:false, options:chatDefaults, active:'', profiles:[], prompts:[]};

function check(condition, message = '请检查 AI 设置') {
  if (!condition) throw new AIError(message);
}
function string(value, max, optional = false) {
  check(typeof value === 'string' && value.length <= max && (optional || value.trim()));
  return value.trim();
}
function fields(input,stored) {
  check(['ollama','compatible'].includes(input.kind));
  const id = string(input.id, 64);
  check(/^[\w-]+$/.test(id));
  const profile = {id, kind:input.kind, endpoint:endpointFor(string(input.endpoint,1024),stored),
    model:string(input.model,200,true)};
  for (const [key,fallback] of Object.entries(aiTimeouts)) {
    const value = Number(input[key] ?? fallback);
    check(Number.isInteger(value) && value >= minAISeconds && value <= maxAISeconds);
    profile[key] = value;
  }
  return profile;
}
function publicConfig(config) {
  return {...config,defaultProfileId:config.active, profiles:config.profiles.map(({secret,history,...profile}) => ({...profile,hasKey:!!secret}))};
}

const secureError = '系统密钥存储不可用，请检查后重试';
async function secure(operation) {
  try {
    if (await safeStorage.isAsyncEncryptionAvailable() &&
        (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text')) {
      return await operation();
    }
  } catch { /* Never include the secret or native error in an IPC reply. */ }
  throw new AIError(secureError);
}
async function profileFor(input, config, saving) {
  const profile = fields(input,config.profiles.some(p=>p.id===input.id&&p.endpoint===input.endpoint));
  const prior = config.profiles.find(p => p.id === profile.id &&
    p.endpoint === profile.endpoint && p.kind === profile.kind);
  let key = string(input.key ?? '',8192,true);
  if (key) {
    check(/^[!-~]+$/.test(key));
    if (saving) profile.secret = await secure(async () =>
      (await safeStorage.encryptStringAsync(JSON.stringify({endpoint:profile.endpoint,key}))).toString('base64'));
  } else if (!input.clearKey && prior?.secret) {
    if (saving) profile.secret = prior.secret;
    else key = await secure(async () => {
      const {result} = await safeStorage.decryptStringAsync(Buffer.from(prior.secret,'base64'));
      const secret = JSON.parse(result);
      check(secret.endpoint === profile.endpoint);
      return secret.key;
    });
  }
  return saving ? profile : {...profile,key};
}

async function buildConfig(input, previous) {
  check(Array.isArray(input.profiles) && input.profiles.length <= 20);
  const profiles = [];
  const remember = input.remember === true;
  for (const item of input.profiles) {
    const profile = await profileFor(item,previous,true);
    if(item.context)profile.context=options(item.context,contextDefaults);
    profile.autoComplete = item.autoComplete === true;
    for (const key of ['inputPrice','outputPrice']) {
      if (item[key] == null || item[key] === '') continue;
      const value = Number(item[key]);
      check(Number.isFinite(value) && value >= 0 && value <= 1000000);
      profile[key] = value;
    }
    check(profile.model, '请填写模型名称');
    check(!profiles.some(p => p.id === profile.id));
    profiles.push(profile);
  }
  const enabled = input.enabled === true;
  const active = profiles.find(p => p.id === input.active)?.id ?? profiles[0]?.id ?? '';
  check(!enabled || active, '请先配置模型');
  check(Array.isArray(input.prompts) && input.prompts.length <= 50);
  const prompts = input.prompts.map(p => ({name:string(p.name,60),text:string(p.text,4000)}));
  const consent=remember||input.consent===true||input.consent==null&&Object.hasOwn(input,'remember');
  return {enabled, remember, consent, options:options(input.options),active, profiles, prompts};
}

// v0.4.1 kept a small encrypted history per profile. Only read this field
// during migration, and discard it after the new vault transaction commits.
async function historyFor(profile) {
  const identity = JSON.stringify([profile.id,profile.endpoint,profile.kind,profile.model]);
  return secure(async () => {
    const {result} = await safeStorage.decryptStringAsync(Buffer.from(profile.history,'base64'));
    const data = JSON.parse(result);
    check(data.identity === identity && Array.isArray(data.turns));
    return data.turns;
  });
}

const sameModel=(p,other)=>p.endpoint===other.endpoint&&p.kind===other.kind&&p.model===other.model;
async function chatsFor(current) {
  const groups=[];
  for(const {id,kind,model,endpoint,history} of current.profiles) {
    const p={id,kind,model,endpoint};
    const turns=
      history?await historyFor({...p,history}):[];
    if(turns.length)groups.push({...p,turns:turns.map(({question,answer,isolated})=>({question,answer,isolated}))});
  }
  return groups;
}
function addMissingProfiles(next,rows) {
  for(const item of rows) {
    if(!item.turns||!item.model||!item.endpoint||!item.kind||!item.profileId)continue;
    let profile=next.profiles.find(p=>sameModel(p,item));
    if(!profile&&next.profiles.length<20) {
      profile=fields({...item,id:item.profileId},true);
      if(next.profiles.some(p=>p.id===profile.id))profile.id=randomUUID();
      next.profiles.push(profile);
      next.active||=profile.id;
    }
    if(profile)item.profileId=profile.id;
  }
}

function conversation(input) {
  check(Array.isArray(input) && input.length > 0 && input.length <= 202);
  let length = 0;
  return input.map(({role,content,images},i) => {
    check(['system','user','assistant'].includes(role) && typeof content === 'string');
    length += content.length;
    check(length <= 200000,'内容过长，请缩小范围或新建对话');
    if (!images) return {role,content};
    check(i === input.length-1 && role === 'user' && Array.isArray(images) && images.length <= 4);
    for (const url of images) {
      check(typeof url === 'string' && url.length <= 6 * 1024 * 1024 &&
        /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(url),'请检查图片格式或大小');
    }
    return {role,content,images};
  });
}

export function registerAI({ipc,modelHost}) {
  const engine=memoryEngine(modelHost);
  app.on('will-quit',()=>void engine({op:'reset'}));
  const file = path.join(app.getPath('userData'),'ai.json');
  let config, running, saving = false;
  const library=new ConversationStore(app.getPath('userData'),{
    encrypt:plain=>secure(()=>safeStorage.encryptStringAsync(plain)),
    decrypt:buffer=>secure(async()=>(await safeStorage.decryptStringAsync(buffer)).result),
  });
  let initializing;
  async function load() {
    if (!config) {
      if(initializing)return initializing;
      initializing=(async()=>{
      try {
        const data = JSON.parse(await fs.readFile(file,'utf8'));
        const previous=await buildConfig(data,data);
        const groups=await chatsFor(data);
        if(groups.length) {
          await library.merge(legacySessions(groups),previous.options.quota,null,true);
          await replaceFile(file,Buffer.from(JSON.stringify(previous)));
        }
        config=previous;
      } catch (error) {
        if (error.code !== 'ENOENT') throw new AIError('请检查 AI 设置');
        config = defaults;
      }
      return config;
      })().finally(()=>{initializing=null;});
      return initializing;
    }
    return config;
  }
  ipc.on('lulu:ai-stop',(_event,id) => {
    if (running?.id === id) running?.controller.abort();
  });
  ipc.handle('lulu:ai',async (event,action,input) => {
    try {
      const current = await load();
      if (action === 'read') return {ok:true,config:publicConfig(current)};
      // Inspect only an explicitly selected, saved Ollama service. This request
      // carries no prompt and never occupies or cancels the chat stream.
      if (action === 'thinkingLevels') {
        const item=current.profiles.find(p=>p.id===input.profileId);
        check(current.enabled&&item?.kind==='ollama'&&item.model===input.model&&item.endpoint===input.endpoint);
        const profile=await profileFor(item,current,false);
        return {ok:true,levels:await requestAI(profile,action,[],AbortSignal.timeout(6000))};
      }
      if(action==='memory')return {ok:true,value:await engine(input,current.options)};
      if(action==='library')return {ok:true,...await library.list(current.options)};
      if(action==='updateLibrary') {
        check(!saving,'请先停止当前请求');
        return {ok:true,sizes:await library.update(input,current)};
      }
      // Typing suggestions have lower priority than all foreground actions.
      if (running?.completion||running?.background&&action!=='aux') {
        running.controller.abort();
        running = undefined;
      }
      check(!saving && !running, '请先停止当前请求');
      if (action === 'save') {
        saving = true;
        try {
          const next = await buildConfig(input,current);
          await replaceFile(file,Buffer.from(JSON.stringify(next)));
          config = next;
          if(!next.options.memory)await engine({op:'reset'});
          return {ok:true,config:publicConfig(next)};
        } finally { saving = false; }
      }
      check(['models','test','chat','complete','aux'].includes(action));
      const completion = action === 'complete';
      const chat = action === 'chat' || completion||action==='aux';
      const item = chat ? current.profiles.find(p => p.id === input.profileId) : input.profile;
      check(item && (!chat || current.enabled), '请先配置模型');
      if(input.memoryRole==='extract')check(action==='aux'&&current.options.memory&&
        access(current.options,'extract',item)==='allow','请先授权整理模型');
      if (completion && !input.manual) check(item.autoComplete);
      const id = string(input.id,64);
      const controller = new AbortController();
      const stop = () => controller.abort();
      const sender = event.sender;
      running = {id,controller,completion,background:action==='aux'};
      sender.once('destroyed',stop);
      sender.once('did-start-navigation',stop);
      try {
        const profile = await profileFor(item,current,false);
        const messages = chat ? conversation(input.messages) : [{role:'user',content:'Reply only with OK.'}];
        if (completion) check(messages.length === 2 && !messages[1].images &&
          messages[0].content.length + messages[1].content.length <= 10000);
        // Streaming IPC is for display. The invoke reply carries the authoritative
        // result even if Chromium hasn't delivered the last streaming event yet.
        let answer = '', thought = '', omitted = false;
        const result = await requestAI(profile,action==='aux'?'chat':action,messages,controller.signal,(text,part) => {
          if (!chat || controller.signal.aborted || sender.isDestroyed()) return;
          if (part === 'answer') answer += text;
          if (completion) return;
          if (part === 'thinking') {
            thought += text;
            if (thought.length > 65536) {
              thought = thought.slice(-65536);
              omitted = true;
            }
          }
          sender.send('lulu:ai-text',id,text,part);
        },action==='chat'?input.effort:undefined);
        if (controller.signal.aborted) throw new AIError('已停止');
        return action === 'models' ? {ok:true,models:result} : {ok:true,usage:result,answer,thought,omitted};
      } finally {
        if (running?.controller === controller) running = undefined;
        sender.removeListener('destroyed',stop);
        sender.removeListener('did-start-navigation',stop);
      }
    } catch (error) {
      return {ok:false,error:error instanceof AIError ? t(error.message,error.params) : t(error.message==='对话空间不足，请清理或提高上限'?error.message:'请检查 AI 设置')};
    }
  });

  // Only the main process can use this interface. Unwrapped keys are never
  // sent to the renderer or written to an unencrypted staging file.
  return {
    library,
    async snapshot() {
      const saved=await load();
      const profiles=[];
      for(const profile of saved.profiles) {
        const {secret,history,imported,...fields}=profile;
        const {key}=await profileFor(profile,saved,false);
        profiles.push({...fields,key});
      }
      return {...saved,profiles,options:{...saved.options,grants:{}}};
    },
    async chats(visible,options={}) {
      const current=await load();
      check(!saving&&!running&&!visible?.busy,'请先停止当前请求');
      const {all}=await library.list(current.options);
      const records=new Map(all.map(r=>[r.id,r]));
      for(const row of visible?.rows||[]) {
        if(['document','workspace','free'].includes(row.type)&&row.turns?.length)
          records.set(row.id,persisted(row,current.options.keepThinking));
      }
      return [...records.values()].map(row=>{
        if(!row.turns)return options.memoryVectors?row:{...row,vec:undefined};
        return {...persisted(row,current.options.keepThinking,!!options.chatVectors),memoryTask:undefined};
      });
    },
    async restore(input,commit,chats,visible) {
      const current=await load();
      check(!saving&&!running&&!visible?.busy,'请先停止当前请求');
      saving=true;
      try {
        // Allow stored endpoints, but never import OS-specific ciphertext,
        // conversation data or an implicit fallback to a local key.
        const profiles=input?.profiles.map(({id,endpoint})=>({id,endpoint}));
        const next=input?await buildConfig(input,{profiles}):structuredClone(current);
        const rows=chats?[...legacySessions(chats),...chats.records]:[];
        if(input){
          next.options.grants={};
          next.options.isolatedRoots=[...new Set([...current.options.isolatedRoots,...next.options.isolatedRoots.map(r=>chats?.mapPath?.(r)||r)])];
        }
        if(chats&&!input)addMissingProfiles(next,rows);
        await replaceFile(file,Buffer.from(JSON.stringify(next)));
        try {
          if(chats)await library.merge(rows,next.options.quota,commit,false,chats.mapPath);
          else await commit();
        }
        catch(e) {await replaceFile(file,Buffer.from(JSON.stringify(current)));throw e;}
        config=next;
        return publicConfig(next);
      } finally {saving=false;}
    },
  };
}
