import electron from 'electron';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {replaceFile} from './document-io.js';
import {t} from '../shared/i18n.js';
import {AIError, endpointFor, requestAI} from './ai-client.js';
import {aiTimeouts,minAISeconds,maxAISeconds} from '../shared/ai-timeouts.js';

const {app, ipcMain, safeStorage} = electron;
const defaults = {enabled:false, remember:false, active:'', profiles:[], prompts:[]};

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
  return {...config, profiles:config.profiles.map(({secret,history,...profile}) => ({...profile,hasKey:!!secret}))};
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
    profile.autoComplete = item.autoComplete === true;
    for (const key of ['inputPrice','outputPrice']) {
      if (item[key] == null || item[key] === '') continue;
      const value = Number(item[key]);
      check(Number.isFinite(value) && value >= 0 && value <= 1000000);
      profile[key] = value;
    }
    check(profile.model, '请填写模型名称');
    check(!profiles.some(p => p.id === profile.id));
    const prior = previous.profiles.find(p => p.id === profile.id);
    if ((remember||prior?.imported) && prior?.history && prior.endpoint === profile.endpoint &&
        prior.model === profile.model && prior.kind === profile.kind && (prior.imported||prior.secret === profile.secret)) {
      profile.history = prior.history;
      if(prior.imported)profile.imported=true;
    }
    profiles.push(profile);
  }
  const enabled = input.enabled === true;
  const active = profiles.find(p => p.id === input.active)?.id ?? profiles[0]?.id ?? '';
  check(!enabled || active, '请先配置模型');
  check(Array.isArray(input.prompts) && input.prompts.length <= 50);
  const prompts = input.prompts.map(p => ({name:string(p.name,60),text:string(p.text,4000)}));
  return {enabled, remember, active, profiles, prompts};
}

// Persist only the user-visible conversation, never selection/document snapshots,
// target offsets or paths. Bind encrypted history to the originating profile.
function historyFor(profile, turns, imported=false) {
  const identity = JSON.stringify([profile.id,profile.endpoint,profile.kind,profile.model]);
  return secure(async () => {
    if (!turns) {
      const {result} = await safeStorage.decryptStringAsync(Buffer.from(profile.history,'base64'));
      const data = JSON.parse(result);
      check(data.identity === identity);
      return data.turns;
    }
    const messages = (imported?turns:turns.slice(-6)).map(({question,answer,isolated,archived}) => ({
      question:string(question,200000,true),answer:string(answer,1000000,true),...(isolated&&{isolated:true}),
      ...(imported&&archived&&{archived:true}),
    }));
    const data = JSON.stringify({identity,turns:messages});
    return (await safeStorage.encryptStringAsync(data)).toString('base64');
  });
}

const sameModel=(p,other)=>p.endpoint===other.endpoint&&p.kind===other.kind&&p.model===other.model;
async function chatsFor(current,visible) {
  const groups=[];
  for(const {id,kind,model,endpoint,history} of current.profiles) {
    const p={id,kind,model,endpoint};
    const turns=visible?.id===id&&visible.turns.length?visible.turns:
      history?await historyFor({...p,history}):[];
    if(turns.length)groups.push({...p,turns:turns.map(({question,answer,isolated})=>({question,answer,isolated}))});
  }
  return groups;
}
async function mergeChats(next,groups,allowNew) {
  for(const item of groups) {
    check(Array.isArray(item.turns)&&item.turns.length);
    let profile=next.profiles.find(p=>p.id===item.id&&sameModel(p,item));
    if(!profile&&allowNew)profile=next.profiles.find(p=>sameModel(p,item));
    if(!profile&&allowNew) {
      check(next.profiles.length<20);
      profile=fields(item,true);
      check(profile.model);
      if(next.profiles.some(p=>p.id===profile.id))profile.id=randomUUID();
      next.profiles.push(profile);
      next.active||=profile.id;
    }
    check(profile);
    const old=profile.history?await historyFor(profile):[];
    const key=t=>JSON.stringify([t.question,t.answer]);
    const known=new Set(old.map(key));
    const turns=[...old,...item.turns.filter(t=>!known.has(key(t))).map(t=>({...t,archived:true,isolated:true}))];
    profile.history=await historyFor(profile,turns,true);
    profile.imported=true;
  }
}

function conversation(input) {
  check(Array.isArray(input) && input.length > 0 && input.length <= 24);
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

export function registerAI({getWindow, renderer}) {
  const file = path.join(app.getPath('userData'),'ai.json');
  const trusted = event => event.sender === getWindow()?.webContents &&
    event.senderFrame === event.sender.mainFrame && event.senderFrame.url === pathToFileURL(renderer).href;
  let config, running, saving = false;
  async function load() {
    if (!config) {
      try {
        const data = JSON.parse(await fs.readFile(file,'utf8'));
        config = await buildConfig(data,data);
      } catch (error) {
        if (error.code !== 'ENOENT') throw new AIError('请检查 AI 设置');
        config = defaults;
      }
    }
    return config;
  }
  ipcMain.on('lulu:ai-stop',(event,id) => {
    if (trusted(event) && running?.id === id) running?.controller.abort();
  });
  ipcMain.handle('lulu:ai',async (event,action,input) => {
    if (!trusted(event)) return {ok:false};
    try {
      const current = await load();
      if (action === 'read') return {ok:true,config:publicConfig(current)};
      // Typing suggestions have lower priority than all foreground actions.
      if (running?.completion) {
        running.controller.abort();
        running = undefined;
      }
      check(!saving && !running, '请先停止当前请求');
      if (action === 'history' || action === 'remember') {
        const profile = current.profiles.find(p => p.id === input.profileId);
        check(profile);
        if(action==='history'&&!profile.history)return {ok:true,turns:[]};
        check(current.remember || profile.imported || action==='remember'&&Array.isArray(input.turns)&&!input.turns.length);
        if (action === 'history') return {ok:true,turns:profile.history ? await historyFor(profile) : []};
        check(Array.isArray(input.turns));
        saving = true;
        try {
          const kept=input.turns.filter((turn,i)=>turn.archived||i>=input.turns.length-6);
          const history = kept.length ? await historyFor(profile,kept,profile.imported) : undefined;
          const next = {...current, profiles:current.profiles.map(p => p === profile ? {...p,history,imported:history&&p.imported} : p)};
          await replaceFile(file,Buffer.from(JSON.stringify(next)));
          config = next;
          return {ok:true};
        } finally { saving = false; }
      }
      if (action === 'save') {
        saving = true;
        try {
          const next = await buildConfig(input,current);
          await replaceFile(file,Buffer.from(JSON.stringify(next)));
          config = next;
          return {ok:true,config:publicConfig(next)};
        } finally { saving = false; }
      }
      check(['models','test','chat','complete'].includes(action));
      const completion = action === 'complete';
      const chat = action === 'chat' || completion;
      const item = chat ? current.profiles.find(p => p.id === input.profileId) : input.profile;
      check(item && (!chat || current.enabled), '请先配置模型');
      if (completion && !input.manual) check(item.autoComplete);
      const id = string(input.id,64);
      const controller = new AbortController();
      const stop = () => controller.abort();
      const sender = event.sender;
      running = {id,controller,completion};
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
        const result = await requestAI(profile,action,messages,controller.signal,(text,part) => {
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
        });
        if (controller.signal.aborted) throw new AIError('已停止');
        return action === 'models' ? {ok:true,models:result} : {ok:true,usage:result,answer,thought,omitted};
      } finally {
        if (running?.controller === controller) running = undefined;
        sender.removeListener('destroyed',stop);
        sender.removeListener('did-start-navigation',stop);
      }
    } catch (error) {
      return {ok:false,error:error instanceof AIError ? t(error.message,error.params) : t('请检查 AI 设置')};
    }
  });

  // Only the main process can use this interface. Unwrapped keys are never
  // sent to the renderer or written to an unencrypted staging file.
  return {
    async snapshot() {
      const saved=await load();
      const profiles=[];
      for(const profile of saved.profiles) {
        const {secret,history,imported,...fields}=profile;
        const {key}=await profileFor(profile,saved,false);
        profiles.push({...fields,key});
      }
      return {...saved,profiles};
    },
    async chats(visible) {
      const current=await load();
      check(!saving&&!running&&!visible?.busy,'请先停止当前请求');
      return chatsFor(current,visible);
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
        // A settings restore on the same machine may keep a conversation
        // only if the profile and credential are still the same.
        if(input&&!chats)for(const p of next.profiles) {
          const old=current.profiles.find(item=>item.id===p.id&&item.endpoint===p.endpoint&&
            item.model===p.model&&item.kind===p.kind);
          if(!old?.history||!next.remember&&!old.imported)continue;
          const {key}=await profileFor(old,current,false);
          if(key===(input.profiles.find(item=>item.id===p.id)?.key??'')) {
            p.history=old.history;
            if(old.imported)p.imported=true;
          }
        }
        if(chats) {
          // Preserve destination conversations before the panel reloads, even
          // when the source and destination use different IDs for one model.
          if(input)await mergeChats(next,await chatsFor(current,visible),true);
          else if(visible?.turns.length) {
            const profile=current.profiles.find(p=>p.id===visible.id);
            check(profile);
            await mergeChats(next,[{...profile,turns:visible.turns}],false);
          }
          await mergeChats(next,chats,!input);
        }
        await replaceFile(file,Buffer.from(JSON.stringify(next)));
        try {await commit();}
        catch(e) {await replaceFile(file,Buffer.from(JSON.stringify(current)));throw e;}
        config=next;
        return publicConfig(next);
      } finally {saving=false;}
    },
  };
}
