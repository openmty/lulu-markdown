import {WorkerChannel} from './worker-channel.js';
import {createHash} from 'node:crypto';
import {Worker} from 'node:worker_threads';
import {access,unsafe} from '../shared/memory.js';

export function memoryEngine(host,spawn=()=>new Worker(new URL('./memory-worker.js',import.meta.url))){
  const cache=new Map();
  let lost=false,epoch=0,session=0;
  function invalidate(){
    epoch++;
    cache.clear();
    host?.clearQuery?.();
  }
  const channel=new WorkerChannel(spawn,{
    failure:'Memory index unavailable',
    onDisconnect(){session++;lost=true;invalidate();},
  });
  async function dispatch(data){
    const owner=session;
    try{return await channel.request({data});}
    catch{
      // An incomplete update cannot be repaired by subsequent deltas.
      if(data.drop&&owner===session){lost=true;void channel.close();}
      return null;
    }
  }
  return async(input,p)=>{
    const {op}=input;
    if(op==='reset'){void channel.close();invalidate();lost=false;return;}
    if(!p.memory)return;
    if(op==='update'){
      if(input.full){void channel.close();lost=false;}
      if(lost)return false;
      invalidate();
      return dispatch({rows:input.rows,drop:input.drop});
    }
    if(op==='search'){
      if(lost)return {rebuild:true};
      const result=await dispatch({...input,p});
      return lost?{rebuild:true}:result;
    }
    if(!['config','index','query','rank'].includes(op))return;
    const started=epoch;
    await host.ready();
    const cfg=host.config();
    const selected=kind=>cfg.models.find(m=>m.kind===kind&&m.key===cfg[kind]);
    if(op==='config')return {embedding:selected('embedding'),rerank:selected('rerank'),level:cfg.level};
    const kind=op==='rank'?'rerank':'embedding',m=selected(kind);
    if(!m||input.key!==m.fingerprint||m.provider&&(input.boundary||access(p,kind,m)!=='allow'))return;
    const {texts,query}=input;
    if(!Array.isArray(texts)||!texts.length||texts.length>12||texts.some(s=>typeof s!=='string'||s.length>3000||unsafe(s))||query&&unsafe(query))return;
    const tag=op==='query'&&createHash('sha256').update(JSON.stringify([m.fingerprint,input.boundary,texts])).digest('hex');
    if(op==='query'&&cache.has(tag))return cache.get(tag);
    const out=await host.run({...m,texts,query,queryOnly:op==='query',isolated:!!input.boundary,background:op==='index'});
    if(op==='query'&&started===epoch){
      if(cache.size>=48)cache.delete(cache.keys().next().value);
      cache.set(tag,out);
    }
    return out;
  };
}