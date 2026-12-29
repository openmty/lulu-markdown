import {workerData,parentPort} from 'node:worker_threads';
import {watch} from 'chokidar';
import {Semantic} from './semantic.js';
import {KnowledgeStore,ignored} from './knowledge-store.js';

const store=new KnowledgeStore(workerData.file);
const watchers=new Map(), jobs=new Map(), queued=new Map(), timers=new Map();
const notify=(id,progress)=>parentPort.postMessage({event:{id,progress}});
let active=false,serial=0;
const pending=new Map(),searches=new Map();
const semantic=new Semantic(store,data=>new Promise((resolve,reject)=>{
  pending.set(++serial,value=>value?resolve(value):reject(Error()));
  parentPort.postMessage({inference:serial,data});
}),(id,state)=>{if(!jobs.has(id))notify(id,state);});

function schedule(id,rebuild=false) {
  if (store.library(id).paused) return;
  queued.set(id,rebuild||queued.get(id)||false);
  if (!jobs.has(id)) notify(id,{queued:true});
  if (!active) void drain();
}
async function drain() {
  active=true;
  while (queued.size) {
    const [id,rebuild]=queued.entries().next().value;
    queued.delete(id);
    let time=0;
    const job={};
    jobs.set(id,job);
    const progress=data=>{
      if (jobs.get(id)!==job || (Date.now()-time<140 && data.done!==data.total)) return;
      time=Date.now();
      notify(id,data);
    };
    try {
      notify(id,{scanning:true,total:0});
      await store.sync(id,{progress,rebuild,cancelled:()=>jobs.get(id)!==job});
      if (jobs.get(id)===job) {notify(id,null);semantic.schedule(id);}
    } catch { if (jobs.get(id)===job) notify(id,{error:true}); }
    if (jobs.get(id)===job) jobs.delete(id);
  }
  active=false;
}
function cancel(id) {
  semantic.cancel(id);
  jobs.delete(id);
  queued.delete(id);
  clearTimeout(timers.get(id));
  timers.delete(id);
  const watcher=watchers.get(id);
  watchers.delete(id);
  if (watcher) void watcher.close();
  notify(id,null);
}
function start(spec,rebuild=false) {
  const {id,auto,sources,paused}=spec;
  if (paused) return;
  if (auto && !watchers.has(id)) {
    const watcher=watch(sources,{ignoreInitial:true,followSymlinks:false,ignored:ignored,persistent:true});
    watchers.set(id,watcher);
    const update=()=>{
      if (watchers.get(id)!==watcher) return;
      clearTimeout(timers.get(id));
      timers.set(id,setTimeout(()=>{timers.delete(id);schedule(id);},480));
    };
    watcher.on('all',(event,file)=>{
      if (event.endsWith('Dir')||/\.(md|markdown|mdx|txt)$/i.test(file)) update();
    }).on('error',()=>{if (watchers.get(id)===watcher) notify(id,{error:true});});
    // Rescan after registration to cover changes during initial enumeration.
    watcher.once('ready',update);
  }
  schedule(id,rebuild);
}
async function run(action,input) {
  const {id}=input;
  switch (action) {
    case 'restored':
      for(const uid of input.ids) {
        const item=store.library(uid);
        notify(uid,null);
        if(item.detached||item.paused)semantic.bindCached(item);
        else if(item.auto)start(item);
        else semantic.schedule(uid);
      }
      break;
    case 'configure': semantic.configure(input);break;
    case 'stats': return semantic.info();
    case 'clean': return semantic.info(true);
    case 'list': return store.list().map(lib=>({...lib,vector:semantic.stats.get(lib.id),retrieval:semantic.describe(lib)}));
    case 'save': {
      const uid=store.save(input);
      cancel(uid);
      start(store.library(uid));
      return uid;
    }
    case 'remove': cancel(id);store.remove(id);semantic.stats.delete(id);break;
    case 'pause': store.pause(id,true);cancel(id);break;
    case 'sync': case 'rebuild':
      if(store.library(id).detached)throw Error('请先授权知识来源');
      store.pause(id,false);
      if (action==='rebuild') cancel(id);
      start(store.library(id),action==='rebuild');
      break;
    case 'fileCount': return store.fileCount(input.ids);
    case 'documents': return store.documents(input.ids,input.compact===true);
    case 'search': return (await semantic.search(input)).rows;
    case 'cancelSearch': searches.delete(input.token);break;
    case 'retrieve': {
      const {token}=input;
      if(!token)return semantic.search(input);
      const job={};
      searches.set(token,job);
      const cancelled=()=>searches.get(token)!==job;
      try{return await semantic.search(input,cancelled);}
      finally{if(!cancelled())searches.delete(token);}
    }
    case 'detail': return store.detail(input);
    case 'read': return store.read(input);
    case 'evidence': return store.evidence(input);
    case 'summarize': return store.summarize(input);
    default: throw Error();
  }
}
parentPort.on('message',async ({seq,action,input,reply,output})=>{
  if(reply){pending.get(reply)?.(output);pending.delete(reply);return;}
  try {parentPort.postMessage({seq,value:await run(action,input)});}
  catch(e) {
    const safe=['知识库不存在','请检查名称与来源','请先选择知识库','文件内容已变化，请重新搜索。'];
    parentPort.postMessage({seq,error:safe.includes(e.message)?e.message:'知识库操作失败，请检查文件和索引'});
  }
});
for (const spec of store.list()) if (spec.auto||!spec.updated) start(spec);
