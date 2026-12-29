import {parentPort} from 'node:worker_threads';
import {VectorPool} from './vector-pool.js';
import {RecallIndex} from '../shared/memory-search.js';

// Index only authorized excerpts in worker memory. No plaintext FTS files.
const pool=new VectorPool();
const index=new RecallIndex(pool.channels.length?pool:null);
let pending=Promise.resolve();
parentPort.on('message',({seq,data})=>{
  pending=pending.then(async()=>{
    try{
      if(data.drop)index.update(data);
      const value=data.drop?true:await index.search(data);
      parentPort.postMessage({seq,value});
    }catch{parentPort.postMessage({seq,error:'Memory index unavailable'});}
  });
});
