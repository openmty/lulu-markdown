import path from 'node:path';
import fs from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import JSZip from 'jszip';
import catalog from './model-catalog.json' with {type:'json'};

export const packs=catalog.models;
export const sha=data=>createHash('sha256').update(data).digest('hex');
export const need=value=>{if(!value)throw Error('invalid');};
export const mb=1024*1024;
const limits={'manifest.json':0.1,'config.json':1,'model.onnx':512,'tokenizer.json':48,
  'tokenizer_config.json':2,'special_tokens_map.json':1,LICENSE:1,NOTICE:1};
export const names=Object.keys(limits);
export async function hashFile(file) {
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(file))hash.update(chunk);
  return hash.digest('hex');
}
export async function inspect(folder,full=true) {
  const root=await fs.lstat(folder);
  need(root.isDirectory()&&!root.isSymbolicLink());
  const files=await fs.readdir(folder);
  need(files.length===names.length&&files.every(name=>names.includes(name)));
  let bytes=0;
  for(const file of names) {
    const meta=await fs.lstat(path.join(folder,file));
    need(meta.isFile()&&!meta.isSymbolicLink()&&meta.size>0&&meta.size<=limits[file]*mb);
    bytes+=meta.size;
  }
  const data=await fs.readFile(path.join(folder,'manifest.json'));
  const m=JSON.parse(data);
  need(m.schema===1&&m.runtime==='onnx-cpu'&&/^[a-z0-9][a-z0-9.-]{1,84}$/.test(m.id)&&
    typeof m.name==='string'&&m.name.length<=100&&/^\d+\.\d+\.\d+$/.test(m.version)&&
    /^\d+\.\d+\.\d+$/.test(m.minApp)&&m.minApp.localeCompare('0.4.3','en',{numeric:true})<=0&&
    ['x64','arm64','any'].includes(m.arch)&&['baseline','avx2'].includes(m.cpu)&&
    Number.isInteger(m.maxTokens)&&m.maxTokens>=64&&m.maxTokens<=512&&[0,1].includes(m.padId)&&
    ['embedding','rerank'].includes(m.kind)&&Array.isArray(m.inputs)&&[2,3].includes(m.inputs.length)&&
    m.inputs.join(',')===['input_ids','attention_mask','token_type_ids'].slice(0,m.inputs.length).join(',')&&
    typeof m.output==='string'&&m.output.length<100&&typeof m.language==='string'&&typeof m.quantization==='string');
  if(m.kind==='embedding')need(['cls','mean'].includes(m.pooling)&&Number.isInteger(m.dimensions)&&
    m.dimensions>=32&&m.dimensions<=4096&&m.normalize===true&&
    [m.queryPrefix,m.passagePrefix].every(x=>typeof x==='string'&&x.length<=128));
  else need(m.pair===true&&m.pooling==='logits');
  const known=packs.find(p=>p.id===m.id&&p.version===m.version);
  if(known){
    const {url,bytes,sha256,...spec}=known;
    need(JSON.stringify(m)===JSON.stringify(spec));
  }
  for(const f of names.slice(1)){
    need(/^[0-9a-f]{64}$/.test(m.files[f]));
    if(full)need(await hashFile(path.join(folder,f))===m.files[f]);
  }
  return {...m,bytes,folder,key:m.id+'@'+m.version,fingerprint:sha(data),official:!!known};
}
export async function unpack(source,dest) {
  const stat=await fs.lstat(source);
  if(stat.isDirectory()){
    await inspect(source);
    for(const name of names)await fs.copyFile(path.join(source,name),path.join(dest,name),1);
  }else{
    need(stat.isFile()&&stat.size<600*mb);
    const z=await JSZip.loadAsync(await fs.readFile(source),{createFolders:false});
    need(Object.keys(z.files).length===names.length);
    for(const name of names){
      const e=z.files[name];
      need(e&&!e.dir&&e.unsafeOriginalName===name&&e._data.uncompressedSize<=limits[name]*mb);
      let size=0;
      await pipeline(e.nodeStream(),async function*(src){
        for await(const part of src){size+=part.length;need(size<=limits[name]*mb);yield part;}
      },createWriteStream(path.join(dest,name),{flags:'wx'}));
    }
  }
  const model=await inspect(dest);
  if(stat.isFile()&&model.official)need(await hashFile(source)===packs.find(p=>p.id===model.id&&p.version===model.version).sha256);
  return model;
}
export async function install(root,source,test) {
  await fs.mkdir(root,{recursive:true});
  const tmp=await fs.mkdtemp(path.join(root,'.staging-'));
  try{
    const m=await unpack(source,tmp);
    await test(m);
    const dest=path.join(root,m.key);
    const prior=await inspect(dest).catch(()=>null);
    if(prior){need(prior.fingerprint===m.fingerprint);return prior;}
    // Preserve an incomplete previous installation for recovery.
    const present=await fs.lstat(dest).catch(()=>null);
    if(present){
      need(present.isDirectory()&&!present.isSymbolicLink());
      const contents=await fs.readdir(dest);
      need(contents.includes('manifest.json')&&contents.every(x=>names.includes(x)));
    }
    const backup=path.join(root,'.previous-'+randomUUID());
    let moved=false;
    try{await fs.rename(dest,backup);moved=true;}catch(e){if(e.code!=='ENOENT')throw e;}
    try{await fs.rename(tmp,dest);}catch(e){if(moved)await fs.rename(backup,dest);throw e;}
    return {...m,folder:dest};
  }finally{await fs.rm(tmp,{recursive:true,force:true});}
}
