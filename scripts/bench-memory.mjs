// Measures worker-side lexical search only, excluding disk I/O, UI and model startup.
import assert from 'node:assert/strict';
import {RecallIndex} from '../src/shared/memory-search.js';
import {options} from '../src/shared/conversations.js';

const index=new RecallIndex(),p=options(),updated=Date.now();
const scope={action:'ask',project:'',boundary:'',session:'other'};
let start=0;
for(const n of [100,1000,10000,50000]){
  const then=performance.now();
  for(let i=start;i<n;i++){
    const rows=[{id:'m'+i,on:true,scope:'global',category:i===0?0:4,text:'参考规范 corpus'+i,updated}];
    for(let j=0;j<10;j++){
      rows.push({id:'t'+i+'-'+j,source:'s'+i,turnId:'a'+j,history:true,on:true,scope:'global',updated,
        text:'第 '+j+' 周的讨论 agenda'+i+'r'+j+' 最终决定采用分阶段交付'});
    }
    index.update({rows});
  }
  const build=performance.now()-then;
  const times=[];
  for(let k=0;k<65;k++){
    const i=(k*7187+n-1)%n;
    const t=performance.now();
    const {matches}=index.search({scope:{...scope,query:'上次讨论 agenda'+i+'r3'},p});
    if(k>=5)times.push(performance.now()-t);
    assert.ok(matches.some(r=>r.source==='s'+i&&r.turnId==='a3'));
  }
  times.sort((a,b)=>a-b);
  console.log({memories:n,turns:n*10,incrementMs:Math.round(build),p50:times[29].toFixed(2),
    p95:times[56].toFixed(2),rssMiB:Math.round(process.memoryUsage().rss/1048576)});
  start=n;
}
