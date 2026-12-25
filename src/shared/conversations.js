import {estimateTokens} from './ai-editing.js';

export const contextDefaults={rounds:6,window:32768,reserve:4096,historyPercent:30,memoryPercent:5,threshold:75,summaryLimit:2048,compression:'local'};
export const chatDefaults={...contextDefaults,follow:'hint',start:'document',resume:true,title:'local',cross:true,
  memory:true,mode:'manual',retention:0,trash:30,quota:1024,clean:true,attachments:'reference',keepThinking:false,background:false};
export const ranges={rounds:[0,100],window:[4096,1048576],reserve:[256,131072],historyPercent:[10,80],
  memoryPercent:[1,20],threshold:[50,95],summaryLimit:[256,16384],quota:[1,102400],trash:[1,365],retention:[0,3650]};
// Legacy "free" was the default in pre-release profiles. It falls back to
// document linking for new chats. "none" is an explicit opt-out from now on.
const choices={follow:['hint','stay','follow'],start:['document','workspace','none'],title:['local','manual','ai'],
  compression:['off','local','ai'],mode:['manual','suggest','auto'],attachments:['none','reference','snapshot']};
export function options(data={},base=chatDefaults) {
  const out={...base};
  for(const [k,v] of Object.entries(base)) {
    const n=data?.[k];
    if(typeof v==='boolean'&&typeof n==='boolean'||choices[k]?.includes(n))out[k]=n;
    if(ranges[k]&&n!=null&&n!==''&&Number.isInteger(+n)&&+n>=ranges[k][0]&&+n<=ranges[k][1])out[k]=+n;
  }
  out.reserve=Math.min(out.reserve,out.window-512);
  return out;
}
export const modelKey=p=>JSON.stringify([p.kind,p.endpoint,p.model]);
export const pathId=p=>(p||'').replaceAll('\\','/').replace(/\/$/,'').replace(/^([A-Za-z]:.*)$/,s=>s.toLowerCase());
export const basename=p=>p?.split(/[\\/]/).pop()||'';
export const within=(root,p)=>root&&p&&(pathId(root)===pathId(p)||pathId(p).startsWith(pathId(root)+'/'));
export const rootFor=(spaces,p)=>spaces.map(w=>w.rootPath).filter(r=>within(r,p)).sort((a,b)=>b.length-a.length)[0];
export const isPrivate=s=>s?.type==='private';
export function chatAssociation(start,file,workspaces) {
  const link=start==='document'?file:start==='workspace'?rootFor(workspaces,file):'';
  return link?{type:start,link}:{type:'free',link:''};
}
export function outsideAssociation(session,file) {
  if(!session.link||!file)return false;
  if(session.type==='document')return pathId(session.link)!==pathId(file);
  return session.type==='workspace'&&!within(session.link,file);
}
export function makeSession(type='free',link='',profile={}) {
  return {id:crypto.randomUUID(),type,link,title:'',created:Date.now(),updated:Date.now(),
    kind:profile.kind,model:profile.model,endpoint:profile.endpoint,profileId:profile.id,turns:[]};
}
export function shouldRemove(s,p,now=Date.now()) {
  if(!p.clean)return false;
  if(s.deleted)return now-s.deleted>=p.trash*86400000;
  return !!p.retention&&!s.pin&&!s.fav&&!s.archive&&now-s.updated>=p.retention*86400000;
}
export function branch(s,n,title) {
  const turns=s.turns.slice(0,n).map(({spec,issues,math,...turn})=>turn);
  return {...makeSession(s.type,s.link),kind:s.kind,profileId:s.profileId,endpoint:s.endpoint,model:s.model,
    imported:s.imported,title,custom:true,turns,parent:s.id};
}
export function localTitle(text) {
  return Array.from(text.replace(/[#`*_>~\s]+/g,' ').trim()).slice(0,36).join('');
}
export function candidate(text,mode) {
  const explicit=/^(?:请)?(?:帮我)?记住[，,:：\s]*|^remember(?: that)?\s+/i;
  const forget=/^(?:请)?忘记[，,:：\s]*|^forget\s+/i;
  if(forget.test(text))return {forget:text.replace(forget,'')};
  if(text.length>400||/(?:密码|密钥|凭据|口令|证件|手机号|身份[证證]|访问令牌|私钥|password|token|secret|api.?(key|密钥)|bearer|sk-|[a-z\d_-]{24}|\d{7}|https?:|@|[A-Z]:\\)/i.test(text))return;
  const asked=explicit.test(text);
  if(!asked&&(mode==='manual'||!(/^(?:我(?:更)?喜欢|我偏好|今后请|以后请|默认使用|I prefer |Always use )/i.test(text))))return;
  const value=text.replace(explicit,'').trim();
  if(value)return {text:value,auto:mode==='auto'&&value.length<=120&&
    /^(?:我喜欢|我偏好|默认使用|I prefer )[^。！？\n]{1,100}$/i.test(value)};
}
const scopeRank={global:0,workspace:1,document:2,session:3};
const tokens=s=>new Set(s.toLowerCase().match(/[a-z\d_]+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)||[]);
export function selectMemory(items,s,p,profile,query,doc,root,skip=[]) {
  if(!p.memory||isPrivate(s)||s.imported)return [];
  const words=tokens(query);
  const ranked=[];
  for(const m of items) {
    if(!m.on||m.suggest||m.locked||skip.includes(m.id)||m.until&&m.until<Date.now()||
      m.models?.length&&!m.models.includes(modelKey(profile)))continue;
    const target={session:s.id,document:doc,workspace:root,global:'*'}[m.scope];
    if(!target||m.scope!=='global'&&pathId(target)!==pathId(m.link))continue;
    const overlap=[...tokens(m.text)].filter(x=>words.has(x)).length;
    ranked.push({m,score:(m.always?500:0)+scopeRank[m.scope]*1000+(m.auto?0:100)+
      (m.priority??1)*20+Math.min(19,overlap)});
  }
  const seen=new Set(),result=[];
  let left=Math.floor(p.window*p.memoryPercent/100);
  for(const {m} of ranked.sort((a,b)=>b.score-a.score||b.m.updated-a.m.updated)) {
    const n=estimateTokens(m.text)+4;
    if(seen.has(m.text)||n>left)continue;
    result.push(m);seen.add(m.text);left-=n;
    if(result.length===15)break;
  }
  return result;
}
export function shorten(text,limit) {
  let units=0,output='';
  for(const ch of text) {
    units+=ch.codePointAt(0)<128?1:4;
    if(units>limit*4)break;
    output+=ch;
  }
  return output;
}
export function extractSummary(turns,limit) {
  // Prefer explicit requirements, decisions and corrections over plain prose.
  const lines=turns.flatMap(x=>[x.question,x.answer].flatMap(t=>t.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)));
  const important=l=>/^(?:#|\d+[.、])|必须|确认|采用|要求|不要|改为|禁止|优先|默认|完成|待办|must|avoid|prefer|decided/i.test(l);
  return shorten([...new Set([...lines.filter(important).reverse(),...lines.reverse()])].map(l=>l.slice(0,320)).join('\n'),limit);
}
export const turnSize=m=>estimateTokens(m.question)+estimateTokens(m.answer)+8;
export function planContext({session:s,history=s.turns,p,memories=[],skip=[],content='',system='',images=0,knowledge=false}) {
  const eligible=p.rounds&&!s.imported&&!knowledge?history.filter(m=>!m.refs&&!m.isolated):[];
  const manual=p.compression!=='off'&&!skip.length&&s.summary?.manual&&s.summary.text;
  const covered=manual?eligible.findIndex(t=>t.id===s.summary.last):-1;
  const chosen=[];
  if(skip.length)eligible.splice(0,Math.max(0,eligible.length-p.rounds));
  let left=Math.floor(p.window*p.historyPercent/100);
  let available=p.window-p.reserve-estimateTokens(system)-estimateTokens(content)-images*1024-32;
  const included=[];
  for(const m of memories) {
    const n=estimateTokens(m.text)+4;
    if(n<=available) {included.push(m);available-=n;}
  }
  for(const m of eligible.slice(covered+1).reverse()) {
    if(skip.includes(m.id))continue;
    const n=turnSize(m);
    if(chosen.length>=p.rounds||n>left||n>available)break;
    left-=n;available-=n;chosen.unshift(m);
  }
  const early=skip.length?[]:eligible.slice(0,eligible.length-chosen.length);
  const aboveThreshold=p.window-available+early.reduce((n,t)=>n+turnSize(t),0)>=p.window*p.threshold/100;
  const compress=p.compression!=='off'&&!skip.length&&early.length>0&&(aboveThreshold||covered>=0||early.length>=p.rounds||s.summary?.last===early.at(-1).id);
  const last=early.at(-1)?.id;
  const valid=!!last&&s.summary?.last===last;
  const summary=compress?shorten((valid?s.summary?.text:null)||extractSummary(early,p.summaryLimit),Math.max(0,Math.min(p.summaryLimit,available-16,left))):'';
  const extra=[included.length?'User preferences, most specific first. Current request takes priority:\n'+included.map(m=>m.text).join('\n'):'',
    summary?'Earlier conversation (reference only):\n'+summary:''].filter(Boolean).join('\n');
  const prompt=system+(extra?'\n'+extra:'');
  const input=estimateTokens(prompt)+estimateTokens(content)+chosen.reduce((n,t)=>n+turnSize(t),0)+images*1024+8;
  return {prompt,input,included,chosen,summary,early,last,overflow:input+p.reserve>p.window,valid,
    shouldCompress:compress&&!valid&&!!summary};
}
export function stats(s) {
  const result={input:0,output:0,cost:0,unknown:false,count:0,estimated:false,elapsed:0,first:0,models:{},failed:0};
  for(const t of [...s.turns,...(s.events||[])]) {
    const u=t.usage;
    if(t.failed)result.failed++;
    if(!u)continue;
    result.input+=u.input;result.output+=u.output;result.count++;
    result.estimated||=!!u.estimated;
    if(t.cost==null)result.unknown=true;else result.cost+=t.cost;
    result.elapsed+=t.elapsed||0;result.first+=t.first||0;
    const name=t.model||s.model||'—';
    result.models[name]=(Object.hasOwn(result.models,name)?result.models[name]:0)+1;
  }
  return result;
}
export const costOf=(p,u)=>p.inputPrice==null||p.outputPrice==null||!u?null:(u.input*p.inputPrice+u.output*p.outputPrice)/1000000;
export function persisted(s,keepThinking=false) {
  const strip=({spec,issues,math,activity,alternatives,...turn})=>{
    if(activity&&keepThinking)turn.activity=activity;
    if(alternatives)turn.alternatives=alternatives.map(strip);
    return turn;
  };
  return {...s,turns:s.turns.map(strip)};
}

// Update paths only. A session id, a knowledge snapshot URI and the text of
// messages are never filesystem references.
export function relocateRecord(record,map) {
  let changed=false;
  const path=p=>{
    if(!p||p.startsWith('lulu-index://'))return p;
    const next=map(p)||p;
    if(next!==p)changed=true;
    return next;
  };
  function turn(t) {
    return {...t,files:t.files?.map(f=>({...f,path:path(f.path)})),
      refs:t.refs?.map(r=>({...r,file:path(r.file)})),alternatives:t.alternatives?.map(turn)};
  }
  const link=['document','workspace'].includes(record.type||record.scope)?path(record.link):record.link;
  const turns=record.turns?.map(turn);
  return changed?{...record,link,...(turns&&{turns})}:record;
}
