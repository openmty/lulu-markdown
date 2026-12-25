import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import {isUtf8} from 'node:buffer';
import {imageType,references,sha} from './history-images.js';
import {replaceFile} from './document-io.js';

const number=n=>String(n).padStart(6,'0');
const checksums=map=>[...map.keys()].sort().map(k=>map.get(k)+'  '+k+'\n').join('');

export async function writeArchive(file,d,vs,text,load) {
  if(path.extname(file).toLowerCase()!=='.zip') throw Error('请选择 ZIP 文件');
  const zip=new JSZip();
  const manifest={format:'Lulu MD',schema:2,id:d.id,created:Date.now(),title:path.basename(d.path),versions:vs};
  const sums=new Map();
  function add(name,content) {zip.file(name,content);sums.set(name,sha(content));}
  const json=JSON.stringify(manifest,null,2);
  add('manifest.json',json);
  add('manifest.sha256',sha(json));
  add('README.txt','Lulu MD · '+manifest.title+'\n\n在历史中心选择「导入历史」，打开原始 ZIP。请保管好未加密的文档和图片。\n'+
    'Open this ZIP from the history center in Lulu MD. This backup contains unencrypted documents and images.\n'+
    'versions/ — Markdown\nmetadata/ — version information\nresources/ — images\nSHA256SUMS.txt — file checksums\n');
  for(const v of vs) {
    add('versions/'+number(v.seq)+'.md',text(v.hash));
    add('metadata/'+number(v.seq)+'.json',JSON.stringify(v,null,2));
    for(const i of v.images) if(i.hash) {
      const name='resources/'+i.hash+'.'+i.ext;
      if(!sums.has(name))add(name,load(i.hash));
    }
  }
  zip.file('SHA256SUMS.txt',checksums(sums));
  const data=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:5}});
  if(!(await replaceFile(file,data,null)).ok) throw Error('请选择未使用的文件名');
}
function requireValid(ok) {if(!ok) throw Error('历史数据校验失败');}
const digest=h=>typeof h==='string'&&/^[0-9a-f]{64}$/.test(h);
export async function readArchive(file) {
  const max=512*1024**2;
  requireValid((await fs.stat(file)).size<=max);
  const zip=await JSZip.loadAsync(await fs.readFile(file));
  let left=max;
  const names=new Set(['manifest.json','manifest.sha256','resources/','versions/']);
  const sums=new Map();
  // Never extract archive paths. Bound actual inflated bytes as well as headers.
  async function read(name,limit=32*1024**2) {
    const entry=zip.file(name);
    requireValid(entry&&entry.unsafeOriginalName===name);
    names.add(name);
    const stream=entry.nodeStream('nodebuffer'), parts=[];
    await new Promise((resolve,reject)=>{
      stream.on('error',reject).on('end',resolve).on('data',chunk=>{
        left-=chunk.length;limit-=chunk.length;
        if(limit<0||left<0) {stream.pause();reject(Error('历史数据校验失败'));return;}
        parts.push(chunk);
      });
    });
    const data=Buffer.concat(parts);
    if(name!=='SHA256SUMS.txt')sums.set(name,sha(data));
    return data;
  }
  const json=await read('manifest.json',16*1024**2);
  requireValid(sha(json)===(await read('manifest.sha256',64)).toString());
  const m=JSON.parse(json.toString());
  requireValid(m.format==='Lulu MD'&&[1,2].includes(m.schema)&&/^[a-f0-9-]{36}$/.test(m.id)&&typeof m.title==='string'&&
    Array.isArray(m.versions)&&m.versions.length>0&&m.versions.length<=10000);
  const modern=m.schema===2;
  if(modern) {names.add('metadata/');await read('README.txt',65536);}
  const contents=new Map(),blobs=new Map();
  let seq=0;
  for(const v of m.versions) {
    requireValid(Number.isSafeInteger(v.seq)&&v.seq>seq&&Number.isSafeInteger(v.time)&&v.time>0&&
      typeof v.name==='string'&&typeof v.note==='string'&&Array.isArray(v.images)&&digest(v.hash)&&
      ['initial','manual','save','draft','external','image','before','restore','ai','diagram'].includes(v.kind));
    seq=v.seq;
    if(modern)requireValid((await read('metadata/'+number(seq)+'.json')).toString()===JSON.stringify(v,null,2));
    const b=await read('versions/'+(modern?number(seq):seq)+'.md',128*1024**2);
    requireValid(isUtf8(b)&&!b.includes(0)&&sha(b)===v.hash);
    const text=b.toString(),refs=references(text);
    contents.set(v.hash,text);
    const seen=new Set();
    v.images=v.images.map(i=>{
      const ref=refs.find(r=>r.src===i.src);
      requireValid(ref&&!seen.has(i.src)&&(!i.hash||(!ref.remote&&digest(i.hash))));
      seen.add(i.src);
      return {src:ref.src,line:ref.line,lines:refs.filter(r=>r.src===i.src).map(r=>r.line),remote:ref.remote,
        ...(i.hash?{hash:i.hash,ext:i.ext}:ref.remote?{}:{missing:true})};
    });
    for(const i of v.images) if(i.hash) {
      if(modern)requireValid(['png','svg','webp','bmp','gif','jpg'].includes(i.ext));
      const data=blobs.get(i.hash)||await read('resources/'+i.hash+(modern?'.'+i.ext:''));
      requireValid(sha(data)===i.hash&&(!modern||i.ext===imageType(data)));
      i.ext=imageType(data);i.size=data.length;
      blobs.set(i.hash,data);
    }
  }
  if(modern)requireValid((await read('SHA256SUMS.txt')).toString()===checksums(sums));
  requireValid(Object.keys(zip.files).every(n=>names.has(n)&&(!zip.files[n].unsafeOriginalName||zip.files[n].unsafeOriginalName===n)));
  return {manifest:m,contents,blobs};
}
