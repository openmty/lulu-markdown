// Utility process only. No provider selection or executable code from model packs.
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {Tokenizer} from '@huggingface/tokenizers';
import {inspect,need} from './model-pack.js';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const ort=require(process.argv.find(s=>s.startsWith('--lulu-ort='))?.slice(11)||
  (process.platform==='darwin'&&process.arch==='x64'?'ort-mac-intel':'onnxruntime-node'));
const sessions=new Map();
const read=async(dir,name)=>JSON.parse(await readFile(path.join(dir,name)));
export function unit(values) {
  const norm=Math.hypot(...values);
  need(Number.isFinite(norm)&&norm>1e-10);
  return Float32Array.from(values,x=>x/norm);
}
async function load(spec,threads) {
  const {folder,fingerprint}=spec;
  const key=fingerprint+':'+threads;
  if(sessions.has(key))return sessions.get(key);
  const m=await inspect(folder);
  need(m.fingerprint===fingerprint);
  const tokenizer=new Tokenizer(await read(folder,'tokenizer.json'),await read(folder,'tokenizer_config.json'));
  // Load from bytes so an untrusted graph cannot reference external tensor paths.
  const session=await ort.InferenceSession.create(await readFile(path.join(folder,'model.onnx')),{
    executionProviders:['cpu'],intraOpNumThreads:threads,interOpNumThreads:1,executionMode:'sequential',
    extra:{session:{intra_op:{allow_spinning:'0'}}}
  });
  need(session.inputNames.length===m.inputs.length&&session.inputNames.every(x=>m.inputs.includes(x))&&session.outputNames.includes(m.output));
  if(sessions.size>=2){
    const [old,entry]=sessions.entries().next().value;
    sessions.delete(old);
    await entry.session.release();
  }
  const entry={session,tokenizer,m};
  sessions.set(key,entry);
  return entry;
}
export async function runLocal({spec,threads=2,texts,query='',batch=8,queryOnly=false}) {
  const tick=performance.now(),cpu=process.cpuUsage();
  const {session,tokenizer,m}=await load(spec,threads);
  const loadMs=performance.now()-tick;
  const rank=m.kind==='rerank',windows=[],output=texts.map(()=>[]);
  for(const [index,text] of texts.entries()){
    const prefix=queryOnly?m.queryPrefix:m.passagePrefix;
    const ids=rank?tokenizer.encode(query.slice(0,128),{text_pair:text}).ids:tokenizer.encode(prefix+text).ids;
    const limit=queryOnly||rank?m.maxTokens:Math.min(384,m.maxTokens);
    if(ids.length<=limit||rank||queryOnly) {
      windows.push({index,ids:ids.length<=limit?ids:ids.slice(0,limit-1).concat(ids.at(-1))});
    }else{
      const start=tokenizer.encode(prefix).ids.slice(0,-1);
      const n=Math.min(256,limit)-start.length-1;
      need(n>32);
      for(let pos=start.length;pos<ids.length-1;pos+=n-32){
        windows.push({index,ids:[...start,...ids.slice(pos,Math.min(ids.length-1,pos+n)),ids.at(-1)]});
        if(pos+n>=ids.length-1)break;
      }
    }
  }
  windows.sort((a,b)=>a.ids.length-b.ids.length);
  for(let offset=0;offset<windows.length;offset+=batch){
    const rows=windows.slice(offset,offset+batch),width=rows.at(-1).ids.length;
    const shape=[rows.length,width],ids=new BigInt64Array(width*rows.length).fill(BigInt(m.padId));
    const mask=new BigInt64Array(ids.length);
    rows.forEach((r,i)=>{ids.set(r.ids.map(BigInt),i*width);mask.fill(1n,i*width,i*width+r.ids.length);});
    const tensor=data=>new ort.Tensor('int64',data,shape);
    const feeds={input_ids:tensor(ids),attention_mask:tensor(mask)};
    if(m.inputs.includes('token_type_ids'))feeds.token_type_ids=tensor(new BigInt64Array(ids.length));
    const result=(await session.run(feeds))[m.output];
    const y=result.data,d=m.dimensions;
    need(result.dims[0]===rows.length&&y.length===(rank?rows.length:rows.length*width*d));
    rows.forEach(({index,ids},i)=>{
      if(rank){need(Number.isFinite(y[i]));output[index]=y[i];return;}
      const v=new Float32Array(d),count=m.pooling==='mean'?ids.length:1;
      for(let j=0;j<count;j++)for(let k=0;k<d;k++)v[k]+=y[(i*width+j)*d+k];
      output[index].push(unit(v));
    });
  }
  const used=process.cpuUsage(cpu);
  return {output,loadMs,ms:performance.now()-tick,cpuMs:(used.user+used.system)/1000,rss:process.memoryUsage().rss,windows:windows.length};
}
if(process.parentPort)process.parentPort.on('message',async({data})=>{
  try{process.parentPort.postMessage({result:await runLocal(data)});}
  catch{process.parentPort.postMessage({error:true});}
});
