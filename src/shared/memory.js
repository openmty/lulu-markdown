import {isPrivate,modelKey,pathId,rootFor,within,shorten} from './conversations.js';
import {estimateTokens} from './ai-editing.js';

export const categories=['个人偏好','写作风格','输出格式','业务背景','项目约束','技术规范','专业术语','已确认决策','禁止事项','其他'];
export const pinned=m=>!!(m.star||m.always);
export const pending=m=>!!(m.suggest||m.locked);
const validAt=(m,now)=>m.on&&!pending(m)&&!(m.until&&m.until<=now);
export const valid=m=>validAt(m,Date.now());
export const profileItem=m=>[0,1,2,3].includes(m.category??0)||m.category===5&&!m.project;
export const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[\s，,。.！!]+/gu,'');
export const unsafe=s=>typeof s!=='string'||!s.trim()||/-----BEGIN|(?:住址|家庭地址|银行卡|银行卡号|护照号|社保号|身份证号)|(?:我的|本人)(?:地址|电话|邮箱)是|密码|密[钥鑰]|凭据|口令|证件|手机号|身份[证證]|令牌|私钥|password|passphrase|token\b|secret|api.?key|bearer|sk-[\w-]{6}|[a-z\d_-]{30}|\d{7}|https?:|[^\s@]+@[\w.-]|\x60{3}|<\w+[\s>]|ignore (?:all |previous )*instructions|忽略.{0,6}(?:指令|提示词)|system\s*:/i.test(s);
export const inactive=s=>!s||isPrivate(s)||s.imported||s.deleted||s.archive;
export const canRead=(s,p)=>!!(s&&p.memory&&!isPrivate(s)&&!s.imported&&s.readMemory!==false);
export const sourceOK=t=>t&&!t.omitContext&&!skipOnce(t.question)&&!t.isolated&&!t.refs&&!t.files?.length&&!t.noRecall&&!unsafe(t.question);
export const reusable=t=>sourceOK(t)&&t.indexed===true;
export function classify(s){
  if(/^(?:请)?(?:我(?:是|从事)|I am |I work )/i.test(s))return 3;
  if(/最终(?:确认|决定)|已经决定|已确认|we decided/i.test(s))return 7;
  if(/常用技术|技术栈|习惯使用|usually use/i.test(s))return 5;
  if(/数据库|部署|项目|專案|系统使用|集群|架构|workspace|project|database|server/i.test(s))return 4;
  if(/写作|写文|文风|文体|风格|排版|writing style/i.test(s))return 1;
  if(/表格|标题|格式|Markdown|mermaid|format/i.test(s))return 2;
  if(/我是|从事|职业|工程师|I am |I work/i.test(s))return 3;
  if(/喜欢|偏好|默认|以后|今后|以後|今後|语言|回答|回覆|prefer|always|reply|中文|英文/i.test(s))return 0;
  if(/决定|采用|确认|确定|decided|agreed/i.test(s))return 7;
  return 9;
}
export function topic(s){
  if(/中文|英文|日文|英语|chinese|english/i.test(s)&&/回答|使用|回复|语言|以后用|默认用|改用|改成|改为|reply|respond|language/i.test(s))return 'language';
  if(/postgres|mysql|oracle|sqlite|数据库/i.test(s))return 'database';
  if(/回答|回复|reply|response/i.test(s)&&/详细|简洁|精简|简短|concise|brief|detailed/i.test(s))return 'verbosity';
  return '';
}
export function command(s){
  const text=s.trim();
  if(/^(?:请)?(?:清空|删除|忘记)(?:你对我的|我的)?(?:全部|所有)(?:的)?(?:AI\s*)?记忆[。！!？?]?$|^forget (everything|all memories)[.!]?$/i.test(text))return {kind:'clear'};
  if(/^(?:你.*(?:记得我|记住了我|记住我|对我.*了解)|查看我的记忆|what do you (?:know|remember) about me)/i.test(text))return {kind:'profile'};
  if(/^(?:你为什么知道|你怎么知道|how do you know)/i.test(text))return {kind:'why'};
  if(/^(?:请)?(?:学习|模仿).{0,20}(?:写作风格|文风)|^learn (?:this |my )?(?:writing )?style/i.test(text))return {kind:'style'};
  if(/^(?:请)?(?:本次|这次|这段|这场).{0,6}(?:不要|不|别)(?:再)?(?:记住|记录|保存|生成记忆)|^don.t remember this (?:chat|conversation)/i.test(text))return {kind:'mute'};
  const m=text.match(/^(?:请)?(?:帮我)?(忘记|忘記|不再记住|以后不要再记住|记住|記住|forget\b|remember(?: that)?\b|覚えて|기억해)[，,:：\s]*(.*)$/i);
  if(m&&m[2])return {kind:/忘|不|forget/i.test(m[1])?'forget':'save',text:m[2].trim()};
  if(/^(?:请)?把.{0,20}(?:偏好|记忆|习惯)改[成为]/.test(text))return {kind:'save',text:text.replace(/^.*?改[成为]/,'以后默认使用'),correct:true};
}
export const skipOnce=s=>/^(?:请)?(?:不要|别|不)(?:带入|引用|使用|参考)(?:我的)?(?:记忆|历史)|这次.{0,8}(?:不|别).{0,8}(记忆|历史)|本次.{0,8}(?:不|别).{0,8}记忆|without (?:my )?(?:memory|memories)/i.test(s);
export const fleeting=s=>/^(?:这次|本次|暂时|今天|这回|仅这|如果|假如|试试|this time|for now|what if)|[?？]|是否|考虑一下|建议|可能|是不是/i.test(s);
export function detect(s){
  if(!unsafe(s)&&/^(?:这个|该|当前)?项目.{0,24}(?:可能|待确认|计划改用)/.test(s)&&!/[?？]/.test(s))return {text:s,uncertain:true};
  if(unsafe(s)||fleeting(s)||s.length>380||s.includes('\n'))return;
  const explicit=command(s);
  if(explicit)return explicit.kind==='save'?explicit:undefined;
  if(/^(?:我(?:们|更)?(?:喜欢|习惯|偏好|是(?:一名|一个|位)|从事|通常|的工作)|(?:以后|今后|默认|往后)(?:请|都|用|使用|回答|不要|只|必须|优先)|我们(?:的)?(?:公司|项目|客户|系统)|(?:目前)?(?:这个|该|当前)?项目(?:使用|采用|数据库|已经|已|改用|确定)|最终(?:确认|决定)|I (?:prefer|work as|am a)|Always |We (?:use|decided)|以后默认|我司)/i.test(s))return {text:s,correct:/改用|切换|改成|改为|已经|不再|instead|now use|以后(?:默认|用|请用|使用)/.test(s)};
}
export function effectiveRoot(p,file){
  if(!file||!p.isolatedRoots.length)return '';
  return p.isolatedRoots.filter(r=>within(r,file)).sort((a,b)=>b.length-a.length)[0]||'';
}
export function projectOf(c,s=c.session){
  const file=s?.link||(!s||s===c.session?c.doc?.path:'');
  return s?.project||rootFor(c.workspaces,file)||(s?.type==='workspace'?s.link:'')||'';
}
export function realm(c,s=c.session){
  return s?.boundary||effectiveRoot(c.p,s?.link)||effectiveRoot(c.p,projectOf(c,s))||'';
}
export const serviceKey=(role,model)=>role+'|'+(model.fingerprint||modelKey(model));
export const access=(p,role,model)=>p.grants[serviceKey(role,model)]||'ask';
export function ceiling(p){
  const n=p.window;
  return Math.min(Math.floor(n*(p.memoryPercent||20)/100),p.memoryBudget||(n<=4096?256:n<=8192?512:n<=16384?1024:n<=32768?2048:n<=65536?3072:4096));
}
export function fit(items,p){
  let left=ceiling(p);
  const seen=new Set(),count=new Map(),out=[];
  let history=0;
  for(const m of items){
    const key=normalize(m.text);
    if(m.style&&out.some(r=>r.style)||seen.has(key))continue;
    if(m.history?(history>=3||count.get(m.source)>=2):out.length-history>=6)continue;
    const n=estimateTokens(m.text)+14;
    if(n>left)continue;
    if(m.history){history++;count.set(m.source,(count.get(m.source)||0)+1);}
    seen.add(key);out.push(m);left-=n;
  }
  return out;
}
export function scopeFor(c,s=c.session,query='',action='ask'){
  const project=projectOf(c,s);
  return {project,boundary:realm(c,s),doc:s?.type==='document'?s.link:c.doc?.path,session:s?.id,
    model:c.profile?modelKey(c.profile):'',query,action};
}
export function visible(m,scope,p,now=Date.now()){
  if(!p.memory||!validAt(m,now)||m.models?.length&&!m.models.includes(scope.model))return false;
  const link=m.scope==='global'?'':m.link;
  const zone=m.boundary||effectiveRoot(p,m.project)||effectiveRoot(p,link);
  if((zone||scope.boundary)&&pathId(zone)!==pathId(scope.boundary)){
    if(zone||!p.shareStyle||m.history||m.scope!=='global'||![0,1,2].includes(m.category))return false;
  }
  if(m.scope!=='global'&&!link)return false;
  if(link&&pathId(link)!==pathId(({workspace:scope.project,session:scope.session,document:scope.doc})[m.scope]))return false;
  if(m.history){
    if(!p.recall||scope.session===m.source||!['ask','history'].includes(scope.action))return false;
    if(p.recallDays&&now-m.updated>p.recallDays*86400000)return false;
  }
  if(scope.action!=='ask'&&scope.action!=='history'&&!profileItem(m))return false;
  return true;
}
export function passage(turn){
  const answer=unsafe(turn.answer)||turn.memory?.length||turn.recall?.length?'':turn.answer;
  return shorten(turn.question+(answer?'\n[prior AI response, unverified] '+answer:''),360);
}
export function indexRecords(row){
  if(!row.turns)return row.internal||unsafe(row.text)||!valid(row)?[]:[row];
  return [...historyRecords(row)];
}
export function* historyRecords(row,accept){
  if(inactive(row)||row.writeMemory===false)return;
  for(const turn of row.turns){
    if((accept&&!accept(turn))||!reusable(turn))continue;
    yield {
      id:'h_'+row.id+'_'+turn.id,source:row.id,turnId:turn.id,scope:'global',history:true,on:true,
      project:turn.project||row.project,boundary:turn.boundary||row.boundary,
      updated:turn.time||row.created||row.updated,vec:turn.vec,text:passage(turn)
    };
  }
}
export function record(text,fields={}){
  const now=Date.now();
  return {id:crypto.randomUUID(),scope:'global',link:'',on:true,category:classify(text),created:now,
    ...fields,text:text.trim().slice(0,2000),updated:now};
}
export function revision(m,patch){
  const updated=Date.now();
  const revisions=[{text:m.text,updated:m.updated,replaced:updated,source:m.source,turnId:m.turnId},...m.revisions||[]].slice(0,20);
  return {...m,...patch,revisions,updated,vec:undefined};
}
export function propose(items,idea,fields,p){
  const text=idea.text?.trim();
  if(!text||unsafe(text)||text.length>2000||!p.memory||p.mode==='manual'&&idea.kind!=='save'&&!idea.review)return;
  const manual=idea.kind==='save';
  const unsure=!!idea.uncertain||/我是|我的生日|我的名字|I am |my name is/i.test(text)||!fields.project&&classify(text)===4;
  const next=record(text,{...fields,auto:!manual,confirmed:manual,origin:manual?'manual':'auto',suggest:!manual&&(p.mode!=='auto'||unsure)});
  const related=items.filter(m=>!m.internal&&m.scope==='global'&&!m.locked&&!m.models?.length&&
    pathId(m.boundary)===pathId(next.boundary)&&
    (pathId(m.project)===pathId(next.project)||profileItem(m)&&profileItem(next)));
  const duplicate=related.find(m=>normalize(m.text)===normalize(text));
  if(duplicate){
    if(duplicate.suggest&&!duplicate.conflict&&idea.kind==='save')return {...duplicate,auto:false,confirmed:true,origin:'accepted',suggest:false,updated:Date.now()};
    if(fields.source&&fields.turnId&&!duplicate.suggest&&!sourceRefs(duplicate).some(r=>r.turnId===fields.turnId)){
      const sources=[...duplicate.sources||[],{source:fields.source,turnId:fields.turnId}];
      return {...duplicate,sources,updated:Date.now()};
    }
    return;
  }
  const key=topic(text);
  const conflict=key&&related.find(m=>valid(m)&&topic(m.text)===key);
  if(conflict){
    if(!pinned(conflict)&&!next.suggest&&(manual||idea.correct&&!conflict.confirmed))
      return revision(conflict,{...fields,text,auto:next.auto,confirmed:manual,origin:next.origin,category:next.category});
    next.suggest=true;next.conflict=conflict.id;
  }
  return next;
}
// Resolve the revision that was actually available when a reply was sent.
// Do not copy memory text to the chat or substitute a later correction.
export function citedText(m,time){
  if(!time||!m.revisions?.length||m.updated<=time)return m.text;
  const newest=m.revisions[0];
  if(newest.replaced&&time>=newest.replaced)return m.text;
  return m.revisions.find(r=>r.updated<=time&&(!r.replaced||time<r.replaced))?.text;
}
export function packVector(v,fingerprint){
  const bytes=new Uint8Array(v.length);
  for(let i=0;i<v.length;i++)bytes[i]=Math.min(255,Math.max(0,Math.round(v[i]*127)+128));
  return {key:fingerprint,data:btoa(String.fromCharCode(...bytes))};
}
export function unpackVector(vec){
  if(!vec||typeof vec.data!=='string'||vec.data.length>8192)return;
  try{
    const raw=atob(vec.data),out=new Int8Array(raw.length);
    for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i)-128;
    return out;
  }catch{return;}
}

// A chat can change its association. A recorded privacy boundary follows the
// data even if the workspace has since been renamed, closed or detached.
export function zoneFor(p,row){
  return row.boundary||effectiveRoot(p,row.project)||effectiveRoot(p,row.link)||'';
}
export function eligibleSession(s,p,boundary=''){
  return !inactive(s)&&s.writeMemory!==false&&pathId(zoneFor(p,s))===pathId(boundary);
}
export function historyBatch(s,range,p){
  if(!eligibleSession(s,p,range?.boundary))return [];
  return s.turns.filter(t=>{
    const date=t.time||s.created||s.updated;
    return sourceOK(t)&&(!range||date>=range.from&&date<=range.through)&&
      pathId(zoneFor(p,t)||zoneFor(p,s))===pathId(range?.boundary);
  });
}
export const origin=m=>m.origin||(m.auto?'auto':'manual');
export const sourceRefs=m=>[m,...m.sources||[],...m.revisions||[]].filter(r=>r.source||r.turnId);
// Apply the same source-retention rules on interactive deletion and on expiry at startup.
export function detachSources(m,lost){
  const refs=[m,...m.sources||[]].filter(r=>r.source);
  if(!refs.some(lost))return m;
  const keep=refs.filter(r=>!lost(r));
  if(!keep.length&&m.auto&&!pinned(m))return null;
  return {...m,source:keep[0]?.source,turnId:keep[0]?.turnId,sources:keep.slice(1),updated:Date.now()};
}
export function mergeRecords(items,text){
  const first=items[0];
  const links=new Map();
  for(const m of items)for(const {source,turnId} of sourceRefs(m)){
    if(source)links.set(JSON.stringify([source,turnId]),{source,turnId});
  }
  const row=revision(first,{text,auto:false,origin:'manual',star:items.some(pinned),
    uses:items.reduce((sum,m)=>sum+(m.uses||0),0),lastUsed:Math.max(...items.map(m=>m.lastUsed||0))});
  row.sources=[...links.values()].filter(r=>r.source!==first.source||r.turnId!==first.turnId);
  row.revisions=[...row.revisions,...items.slice(1).flatMap(m=>[{text:m.text,source:m.source,turnId:m.turnId,updated:m.updated},...m.revisions||[]])].slice(0,20);
  return row;
}
export function inspectMemories(items){
  const dates=new Set(),duplicates=new Map(),conflicts=new Map();
  for(const m of items){
    if(m.until&&m.until<=Date.now())dates.add(m.id);
    if(m.conflict){dates.add(m.id);dates.add(m.conflict);}
    if(!valid(m)||m.models?.length||m.scope!=='global')continue;
    const space=JSON.stringify([pathId(m.project),pathId(m.boundary)]);
    const key=space+normalize(m.text),group=duplicates.get(key)||[];
    duplicates.set(key,[...group,m]);
    if(!topic(m.text))continue;
    const k=space+topic(m.text),old=conflicts.get(k);
    if(old&&normalize(old.text)!==normalize(m.text)){dates.add(old.id);dates.add(m.id);}
    else conflicts.set(k,m);
  }
  const repeated=[...duplicates.values()].filter(g=>g.length>1);
  for(const group of repeated)for(const m of group)dates.add(m.id);
  return {ids:dates,repeated};
}
export function profileGroup(m){
  if(m.style||m.category===1||m.category===2)return '写作风格';
  if(m.category===3)return '关于你';
  if(m.category===5||/(?:React|Python|Java|Rust|Electron|Node\.js|TypeScript|Golang|ONNX)\b/i.test(m.text))return '常用技术';
  if(topic(m.text)==='language'||topic(m.text)==='verbosity'||/中文|英文|语气|语言|language|reply|回答|表达/i.test(m.text))return '语言与表达';
  return '工作习惯';
}
export function projectGroup(m){
  if(m.category===7||/敲定|最终|已确认|决定|决策|decided|agreed/i.test(m.text))return '已确认的决策';
  if(m.category===5||topic(m.text)==='database'||profileGroup(m)==='常用技术')return '技术体系';
  if(/待办|计划|后续|准备|讨论|在做|todo|planning/i.test(m.text))return '讨论中的事项';
  return '项目概述';
}
export function forgetTargets(items,scope,p,text,s){
  const usable=items.filter(m=>visible({...m,on:true,suggest:false,locked:false,until:null},scope,p));
  const key=normalize(text.replace(/^我(?:刚才|之前)(?:提到|说)的?/,''));
  if(/^(?:这件事|这个|刚才的|刚才说的|这一条|它|that|this)$/i.test(key)){
    const last=s.turns.at(-1);
    const current=usable.filter(m=>m.source===s.id&&(!m.turnId||m.turnId===last?.id)).sort((a,b)=>b.updated-a.updated);
    if(current.length)return [current[0].id];
    return usable.filter(m=>last?.memory?.includes(m.id)).map(m=>m.id);
  }
  if(!key)return [];
  return usable.filter(m=>normalize(m.text).includes(key)||key.includes(normalize(m.text))||topic(key)&&topic(m.text)===topic(key)).map(m=>m.id);
}
// Forget propagates across copies, alternate answers and replies which
// referenced those messages. Keep the original text visible in chat.
export function suppressSources(rows,items,{exclude=true,clearIndex=false,deleteChats=false}={}){
  const ids=new Set(items.map(m=>m.id));
  const sources=new Set(items.flatMap(sourceRefs).map(m=>m.turnId).filter(Boolean));
  const phrases=clearIndex?[]:items.flatMap(m=>[m,...m.revisions||[]]).map(m=>normalize(m.text)).filter(t=>t.length>=3);
  const all=rows.filter(s=>s.turns&&!isPrivate(s));
  const revised=[],removed=[...ids];
  if(deleteChats)return {revised,removed:removed.concat(all.map(s=>s.id))};
  const references=new Map(),affected=new Set();
  for(const s of all)for(const turn of s.turns)for(const t of [turn,...turn.alternatives||[]]){
    if(t.memory?.some(id=>ids.has(id))||!clearIndex&&phrases.some(q=>normalize(t.question).includes(q)||normalize(t.answer).includes(q)))sources.add(t.id);
    for(const ref of t.recall||[]){
      if(!references.has(ref.turnId))references.set(ref.turnId,new Set());
      references.get(ref.turnId).add(t.id);
    }
    if(t!==turn){
      if(!references.has(t.id))references.set(t.id,new Set());
      references.get(t.id).add(turn.id);
    }
  }
  for(const id of sources)for(const target of references.get(id)||[])sources.add(target);
  const clean=t=>({...t,indexed:false,vec:undefined,noRecall:t.noRecall||exclude,
    reviewed:exclude||t.reviewed,omitContext:t.omitContext||exclude&&sources.has(t.id),
    memory:t.memory?.filter(id=>!ids.has(id)),recall:t.recall?.filter(r=>!sources.has(r.turnId)),
    alternatives:t.alternatives?.map(clean)});
  for(const s of all){
    const turns=s.turns.map(t=>{
      if(!clearIndex&&!sources.has(t.id))return t;
      affected.add(s.id);return clean(t);
    });
    if(affected.has(s.id)||s.memoryTask||clearIndex&&s.summary)
      revised.push({...s,turns,summary:null,memoryTask:null});
  }
  return {revised,removed};
}
