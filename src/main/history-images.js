import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {fromMarkdown} from 'mdast-util-from-markdown';
import {replaceFile} from './document-io.js';

export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const mimes={png:'png',jpg:'jpeg',jpeg:'jpeg',webp:'webp',bmp:'bmp',gif:'gif',svg:'svg+xml'};
export function imageType(b) {
  if(b.subarray(0,8).toString('hex')==='89504e470d0a1a0a') return 'png';
  if(b[0]===255&&b[1]===216&&b[2]===255) return 'jpg';
  const header=b.subarray(0,1024).toString();
  if(/^GIF8[79]a/.test(header)) return 'gif';
  if(/^RIFF....WEBP/s.test(header)) return 'webp';
  if(/^BM/.test(header)) return 'bmp';
  if(/^\s*(?:<\?xml[^>]*>\s*|<!--.*?-->\s*|<!DOCTYPE[^>]*>\s*)*<svg\b/is.test(header)) return 'svg';
  throw Error('图片格式不支持');
}

// Record source ranges, including reference definitions. Recompute ranges on
// restore so positions and paths supplied by a backup are never trusted.
export function references(raw) {
  const bom=raw.startsWith('\uFEFF')?1:0, text=raw.slice(bom);
  if(!/!\[|<img\b/i.test(text)) return [];
  const defs=new Map(), refs=[], excluded=[], found=[];
  function visit(n) {
    const start=n.position.start.offset,end=n.position.end.offset;
    if(n.type==='definition') defs.set(n.identifier,{start,end});
    if(n.type==='imageReference') refs.push(n);
    if(['inlineCode','code'].includes(n.type)) excluded.push([start,end]);
    n.children?.forEach(visit);
  }
  visit(fromMarkdown(text));
  function add(src,pos,line) {
    if(!src||/^data:/i.test(src)) return;
    found.push({src,start:pos+bom,end:pos+bom+src.length,line,remote:/^(https?:|\/\/)/i.test(src)});
  }
  let at=0,line=1,i=0;
  for(const m of text.matchAll(/!\[[^\]\n]*\]\(\s*(<[^>\n]+>|(?:[^()\n]|\([^()\n]*\))+)\s*\)|<img\s+(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    while(i<excluded.length&&excluded[i][1]<=m.index) i++;
    if(excluded[i]?.[0]<=m.index||text[m.index-1]==='\\') continue;
    line+=text.slice(at,m.index).split('\n').length-1; at=m.index;
    if(m[1]) {
      const src=m[1].trim().replace(/\s+(?:"[^"]*"|'[^']*')$/,'').replace(/^<(.*)>$/,'$1');
      add(src,at+m[0].indexOf(src,m[0].indexOf('](')+2),line);
    } else {
      const s=/\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[0]);
      if(s) { const src=s[1]??s[2]??s[3]; add(src,at+s.index+s[0].indexOf(src,s[0].indexOf('=')+1),line); }
    }
  }
  for(const n of refs) {
    const d=defs.get(n.identifier);
    if(!d) continue;
    const m=/^\s*\[.*?\]:\s*(?:<([^>]+)>|(\S+))/.exec(text.slice(d.start,d.end));
    if(m) {
      const src=m[1]??m[2];
      add(src,d.start+m[0].lastIndexOf(src),n.position.start.line);
    }
  }
  return found.sort((a,b)=>a.line-b.line);
}

export function rewrite(text,changes) {
  if(!changes.size) return text;
  const done=new Set();
  for(const {src,start,end} of references(text).sort((a,b)=>b.start-a.start)) {
    if(!changes.has(src)||done.has(start)) continue;
    done.add(start);
    text=text.slice(0,start)+changes.get(src)+text.slice(end);
  }
  return text;
}
function resolveImage(doc,src) {
  const dir=path.dirname(doc.path),root=doc.root||dir;
  let name=src.replaceAll('&amp;','&');
  if(/^file:/i.test(name)) name=fileURLToPath(name);
  else { try { name=decodeURIComponent(name); } catch {} }
  if(/^[/\\]{2}/.test(name)) throw Error('路径不可用');
  for(const file of new Set([name,name.split(/[?#]/)[0]])) {
    if(!Object.hasOwn(mimes,path.extname(file).slice(1).toLowerCase())) continue;
    for(const p of file.startsWith('/')?[path.resolve(root,file.slice(1)),file]:[path.resolve(dir,file),path.resolve(root,file)]) {
      if(fs.existsSync(p)) return p;
    }
  }
}
// Use stat metadata for the idle poll. Re-read image bytes on actual saves
// and when a watched image changes, including replacements at the same path.
export function stamp(file) {
  try {
    const s=fs.statSync(file,{bigint:true});
    return [s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':');
  } catch {return '';}
}
export function imageStamp(doc,images) {
  return images.filter(i=>!i.remote).map(i=>{
    try {return stamp(resolveImage(doc,i.src));}catch{return '';}
  }).join('|');
}
export function capture(doc,text,blobs) {
  const images=[];
  const seen=new Map();
  for(const {src,line,remote} of references(text)) {
    if(seen.has(src)) { seen.get(src).lines.push(line);continue; }
    const item={src,line,lines:[line],remote};
    images.push(item); seen.set(src,item);
    if(remote) continue;
    try {
      const file=resolveImage(doc,src), stat=fs.statSync(file);
      if(!stat.isFile()||stat.size>32*1024**2) throw Error();
      const bytes=fs.readFileSync(file),ext=imageType(bytes),hash=sha(bytes);
      blobs?.set(hash,bytes);
      Object.assign(item,{hash,size:bytes.length,ext});
    } catch { item.missing=true; }
  }
  return images;
}

export function toData(images,load) {
  return images.map(item=>{
    if(!item.hash) return item;
    try {
      const b=load(item.hash);
      return {...item,url:'data:image/'+mimes[imageType(b)]+';base64,'+b.toString('base64')};
    } catch { return {...item,missing:true}; }
  });
}

export function currentMedia(doc,src,hash) {
  const file=resolveImage(doc,src),stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>32*1024**2)throw Error('找不到图片');
  const data=fs.readFileSync(file);
  if(sha(data)!==hash)throw Error('文件内容已变化，请重试');
  return toData([{src,hash,ext:imageType(data),size:stat.size}],()=>data)[0];
}

export function putResource(root,hash,bytes) {
  const target=path.join(root,hash);
  if(fs.existsSync(target)) return;
  const tmp=path.join(root,randomUUID()+'.tmp');
  fs.writeFileSync(tmp,bytes,{flag:'wx'});
  fs.renameSync(tmp,target);
}

// A copy is always given an application-generated safe name. Overwrite only
// a file inside this document's directory after checking its expected hash.
export async function installImages(doc,text,images,load,fallback,expected=[],single,decisions=new Map()) {
  const dir=path.dirname(doc.path), changes=new Map();
  const srcs=new Set(references(text).map(r=>r.src));
  const pending=[];
  for(const item of images) {
    const {hash,src}=item;
    const choice=decisions.get(src);
    const mode=choice?.mode==='overwrite'&&!choice.hash?'copy':choice?.mode??fallback;
    if(!hash||!srcs.has(src)||(single&&single!==src)||mode==='keep') continue;
    const old=expected.find(i=>i.src===src);
    if(mode!=='assets'&&old?.hash===hash) continue;
    const bytes=load(hash),ext=imageType(bytes);
    if(mode==='overwrite'&&old?.hash) {
      const dest=resolveImage(doc,src);
      if(!dest||!fs.realpathSync(dest).startsWith(fs.realpathSync(dir)+path.sep)||
         fs.lstatSync(dest).isSymbolicLink()||!Object.hasOwn(mimes,path.extname(dest).slice(1).toLowerCase()))
        throw Error('请使用副本恢复图片');
      if(sha(fs.readFileSync(dest))!==old.hash)throw Error('文件内容已变化，请重试');
      pending.push({dest,hash,prior:old.hash});
      continue;
    }
    pending.push({src,hash,ext});
  }
  // Validate every referenced archive and destination before overwriting
  // any originals. Recheck revisions on write in case another app edited one.
  for(const {src,hash,ext,dest:existing,prior} of pending) {
    const bytes=load(hash);
    if(existing) {
      if(!(await replaceFile(existing,bytes,prior)).ok)throw Error('文件内容已变化，请重试');
      continue;
    }
    const folder=path.join(dir,path.parse(doc.path).name+'.assets');
    if(!fs.existsSync(folder)) fs.mkdirSync(folder);
    if(fs.lstatSync(folder).isSymbolicLink()||!fs.statSync(folder).isDirectory()) throw Error('路径不可用');
    let dest=path.join(folder,hash.slice(0,16)+'.'+ext);
    if(fs.existsSync(dest)) {
      if(fs.lstatSync(dest).isSymbolicLink()||!fs.statSync(dest).isFile()||fs.statSync(dest).size!==bytes.length||
        sha(fs.readFileSync(dest))!==hash) dest=path.join(folder,randomUUID()+'.'+ext);
      else { changes.set(src,relative(dir,dest)); continue; }
    }
    fs.writeFileSync(dest,bytes,{flag:'wx'});
    changes.set(src,relative(dir,dest));
  }
  return rewrite(text,changes);
}
export function relative(dir,dest) {
  return path.relative(dir,dest).split(path.sep).map(s=>encodeURIComponent(s).replaceAll('(','%28').replaceAll(')','%29')).join('/');
}
