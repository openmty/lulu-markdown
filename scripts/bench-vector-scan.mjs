// Independent synthetic vectors. Measures in-process exact retrieval, not model quality.
import assert from 'node:assert/strict';
import {VectorPool} from '../src/main/vector-pool.js';
import {RecallIndex} from '../src/shared/memory-search.js';
import {options} from '../src/shared/conversations.js';

const pool=new VectorPool();
const index=new RecallIndex(pool.channels.length?pool:null),p=options(),now=Date.now(),key='local';
const scope={action:'ask',project:'',boundary:'',session:'other',query:'technical criteria'};
const size=Number(process.argv[2]||550000),dims=Number(process.argv[3]||384);
const bytes=Buffer.alloc(dims);
let seed=314159;
function next(){
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  return seed>>>24;
}
const samples=[];
const start=performance.now();
for(let i=0;i<size;i++){
  for(let j=0;j<dims;j++)bytes[j]=next();
  const id='t'+i;
  if(i%Math.ceil(size/16)===0){
    const norm=Math.sqrt(bytes.reduce((sum,x)=>sum+(x-128)**2,0));
    samples.push({id,vector:Array.from(bytes,x=>(x-128)/norm)});
  }
  index.update({rows:[{id,scope:'global',history:true,source:'s'+Math.floor(i/10),turnId:id,on:true,updated:now,
    text:'项目计划 qu'+i,vec:{key,data:bytes.toString('base64')}}]});
}
const buildMs=Math.round(performance.now()-start);
const times=[];
for(const {id,vector} of samples){
  const before=performance.now();
  const {matches}=await index.search({scope,p,key,vector});
  times.push(performance.now()-before);
  assert.equal(matches[0]?.id,id);
}
pool.close();
const scans=times.slice(2).sort((a,b)=>a-b);
console.log(JSON.stringify({size,dims,buildMs,medianMs:+scans[Math.floor(scans.length/2)].toFixed(1),
  maxMs:+scans.at(-1).toFixed(1),rssMiB:Math.round(process.memoryUsage().rss/1048576)}));
