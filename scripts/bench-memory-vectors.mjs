// Stress the actual in-memory vector search with repeated CPU model outputs.
// No user data. This measures scan cost, not retrieval quality on a large corpus.
import assert from 'node:assert/strict';
import {VectorPool} from '../src/main/vector-pool.js';
import {RecallIndex} from '../src/shared/memory-search.js';
import {options} from '../src/shared/conversations.js';

export async function measureVectors({embedding,key,rows,queries,queryVectors,rank}){
  const pool=new VectorPool();
  const index=new RecallIndex(pool.channels.length?pool:null),p=options(),threshold=embedding.includes('e5')?.84:.62;
  let filled=0;
  for(const size of [100,1000,10000,50000]){
    const start=performance.now();
    for(;filled<size;filled++){
      const block=[];
      for(let n=0;n<11;n++){
        const ref=rows[(filled+n)%rows.length];
        block.push({...ref,id:'r'+filled+'_'+n,history:n>0,source:'s'+filled,turnId:'u'+n,
          text:ref.text+' ref'+filled+'_'+n});
      }
      index.update({rows:block});
    }
    const incrementMs=Math.round(performance.now()-start),scan=[],ranked=[];
    for(let i=0;i<queries.length;i++){
      const scope={action:'ask',project:'',session:'bench',boundary:'',query:queries[i]};
      const begin=performance.now();
      const {matches}=await index.search({scope,key,p,threshold,vector:queryVectors[i]});
      const elapsed=performance.now()-begin;
      assert.ok(matches.length);
      scan.push(elapsed);
      await rank(queries[i],matches.slice(0,8).map(m=>m.text));
      ranked.push(performance.now()-begin);
    }
    const median=a=>{
      const sorted=a.slice().sort((a,b)=>a-b);
      return Math.round((sorted[3]+sorted[4])*5)/10;
    };
    console.log('MemoryScale',JSON.stringify({embedding,size,incrementMs,scanMs:median(scan),
      scanPlusRankMs:median(ranked),rssMiB:Math.round(process.memoryUsage().rss/1048576)}));
  }
  pool.close();
}
