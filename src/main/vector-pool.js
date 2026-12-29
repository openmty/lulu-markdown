import {availableParallelism} from 'node:os';
import {Worker} from 'node:worker_threads';
import {CAPACITY,similarity} from '../shared/vector-blocks.js';
import {WorkerChannel} from './worker-channel.js';

const batchSize=96;

// Only the owning memory worker reads source text and checks permissions.
// Helpers receive shared numeric blocks, a query and the allowed slots.
export class VectorPool {
  constructor(count=Math.min(3,Math.floor(availableParallelism()/3)),spawn=()=>new Worker(new URL('./vector-worker.js',import.meta.url))){
    this.channels=Array.from({length:count},()=>new WorkerChannel(spawn,{failure:'Vector scan failed'}));
  }

  async scan(blocks,q,eligible,ticket,threshold,score){
    clearTimeout(this.idle);
    const batches=[];
    let next=0;
    for(let base=0;base<blocks.length;base+=batchSize){
      const part=blocks.slice(base,base+batchSize);
      const values=new Float64Array(new SharedArrayBuffer(part.length*CAPACITY*8));
      let pending=false;
      for(let i=0;i<part.length;i++){
        for(const entry of part[i].entries){
          const slot=i*CAPACITY+entry.slot;
          if(!eligible(entry)){values[slot]=NaN;continue;}
          if(entry.memo)values[slot]=-Infinity;
          else {values[slot]=entry.norm;pending=true;}
        }
      }
      const channel=pending&&this.channels.length?this.channels[next++%this.channels.length]:null;
      const job=!pending||channel?.request({values,q,bytes:part.map(b=>b.bytes)}).catch(()=>false);
      batches.push({part,values,job});
    }
    // Consume in original order, including ties. Recompute a failed batch
    // locally. No partially written scores are used after a helper exits.
    for(const {part,values,job} of batches){
      const done=await job;
      for(let i=0;i<part.length;i++){
        for(const entry of part[i].entries){
          const value=values[i*CAPACITY+entry.slot];
          if(!done){
            if(!eligible(entry))continue;
          }else if(value!==-Infinity&&!(value>threshold))continue;
          const sim=done&&value!==-Infinity?value:similarity(entry,q,ticket);
          if(sim>threshold)score(entry,sim);
        }
      }
    }
    this.idle=setTimeout(()=>this.close(),60000);
    this.idle.unref();
  }

  close(){
    clearTimeout(this.idle);
    for(const channel of this.channels)void channel.close();
  }
}
