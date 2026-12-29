import {parentPort} from 'node:worker_threads';
import {CAPACITY,dotProduct} from '../shared/vector-blocks.js';

parentPort.on('message',({seq,q,bytes,values})=>{
  for(let i=0;i<bytes.length;i++){
    const block=bytes[i];
    for(let slot=0;slot<CAPACITY;slot++){
      const offset=i*CAPACITY+slot,norm=values[offset];
      if(norm>0)values[offset]=dotProduct(block,slot*q.length,q)/norm;
    }
  }
  parentPort.postMessage({seq,value:true});
});
