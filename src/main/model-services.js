import {allowed,httpModelAllowed} from './network-policy.js';
import {need,mb,hashFile} from './model-pack.js';
import fs from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';

export function serviceURL(value,asset=false){
  const url=new URL(value);
  // GitHub Release assets redirect to short-lived signed URLs. Never persist these.
  need(!url.username&&!url.password&&(asset||!url.search)&&!url.hash&&
    (url.protocol==='https:'||url.protocol==='http:'&&httpModelAllowed(url))&&allowed(url.href));
  return url;
}
export async function remote(spec,secret,{texts,query,queryOnly},signal) {
  const start=performance.now();
  const {model,kind,provider}=spec;
  const rank=kind==='rerank',ollama=provider==='ollama';
  const body=rank?{model,query,documents:texts,top_n:texts.length,return_documents:false}:
    {model,input:texts.map(t=>(queryOnly?spec.queryPrefix:spec.passagePrefix)+t)};
  const res=await fetch(serviceURL(spec.endpoint),{method:'POST',redirect:'error',signal,
    headers:{'content-type':'application/json',...(secret?{authorization:'Bearer '+secret}:{})},body:JSON.stringify(body)});
  need(res.ok);
  let size=0;
  const parts=[];
  for await(const b of res.body){size+=b.length;need(size<=8*mb);parts.push(b);}
  const json=JSON.parse(Buffer.concat(parts));
  const ordered=list=>list.sort((a,b)=>a.index-b.index).map((v,i)=>{need(v.index===i);return v;});
  const output=rank?ordered(json.results).map(v=>v.relevance_score):
    (ollama?json.embeddings:ordered(json.data).map(v=>v.embedding)).map(v=>{
      need(v.length===spec.dimensions&&v.every(Number.isFinite));
      const norm=Math.hypot(...v);need(norm>0);
      return [Float32Array.from(v,x=>x/norm)];
    });
  need(output.length===texts.length&&(!rank||output.every(Number.isFinite)));
  return {output,ms:performance.now()-start,loadMs:0,rss:0};
}

// Only explicit downloads, pinned whole-archive digest, re-check policy on every hop.
export async function download(spec,target,signal,notify,mirror=''){
  let url=new URL(mirror||spec.url),offset=(await fs.stat(target).catch(()=>null))?.size||0;
  if(offset>=spec.bytes)offset=0;
  for(let n=0;n<6;n++){
    const res=await fetch(serviceURL(url,true),{signal,redirect:'manual',headers:offset?{Range:'bytes='+offset+'-'}:{}});
    if([301,302,303,307,308].includes(res.status)){
      await res.body?.cancel();
      const next=new URL(res.headers.get('location'),url);
      need(url.protocol!=='https:'||next.protocol==='https:');
      url=next;continue;
    }
    if(res.status===200)offset=0;
    else need(res.status===206&&res.headers.get('content-range')?.startsWith('bytes '+offset+'-'));
    await pipeline(res.body,async function*(stream){
      for await(const part of stream){
        offset+=part.length;need(offset<=spec.bytes&&allowed(url.href));notify(offset);yield part;
      }
    },createWriteStream(target,{flags:offset?'a':'w'}),{signal});
    need(offset===spec.bytes&&await hashFile(target)===spec.sha256);
    return;
  }
  throw Error('redirect');
}
