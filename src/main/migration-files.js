import fs from 'node:fs';
import path from 'node:path';
import {validate} from './backup-file.js';
import {references,sha} from './history-images.js';

const chunk=4*1024**2;
const slash=p=>p.replaceAll('\\','/').replace(/\/+$/,'');
const id=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
const native=(root,file)=>path.relative(root,file).split(path.sep).join('/');
const child=(root,file)=>{const r=path.relative(root,file);return !path.isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+path.sep);};
const backup=/\.lulu-(?:files|history|all|knowledge|chats|settings)$/i;
const markdown=/\.(?:mdx?|markdown)$/i;
const absolute=p=>typeof p==='string'&&!p.includes('\0')&&(path.posix.isAbsolute(p)||path.win32.isAbsolute(p));
function parts(rel) {
  validate(typeof rel==='string'&&rel.length<=32768);
  const entries=rel.split('/');
  for(const p of entries) {
    validate(p&&p!=='.'&&p!=='..'&&!/[\\:\0]/.test(p));
    if(process.platform==='win32')validate(!/[<>|"*?]|[. ]$/.test(p)&&!/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(p));
  }
  return entries;
}

// Enumerate before opening the output. Never follow symlinks, junctions or
// include the profile, an earlier backup, or the archive we are writing.
export function inventory({workspaces,temporary,target,profile},sources=[]) {
  const entries=new Map(),mappings=[],mounted=[],loose=[],buckets=new Map();
  let skipped=0,files=0;
  const folder=(from,rel)=>mappings.push({from,rel,folder:true});
  function scan(file,rel,recursive=true) {
    if(entries.has(rel))return;
    parts(rel);
    const st=fs.lstatSync(file);
    if(st.isSymbolicLink()||id(file)===id(profile)||id(file)===id(target)||backup.test(file)||
        /^\.lulu-.*\.tmp$/i.test(path.basename(file))) {skipped++;return;}
    if(st.isDirectory()) {
      entries.set(rel,{rel,directory:true});
      if(recursive)for(const name of fs.readdirSync(file))scan(path.join(file,name),rel+'/'+name);
    } else if(st.isFile()) {
      entries.set(rel,{rel,file,size:st.size,mtime:st.mtimeMs});files++;
    } else skipped++;
  }
  function match(file) {
    const root=mappings.find(m=>m.folder&&child(m.from,file));
    return root&&[root.rel,native(root.from,file)].filter(Boolean).join('/');
  }
  for(const {rootPath} of [...workspaces].sort((a,b)=>a.rootPath.length-b.rootPath.length)) {
    if(match(rootPath))continue;
    const rel='W'+(mappings.length+1)+'-'+(path.basename(rootPath)||'Workspace');
    if(fs.lstatSync(rootPath).isSymbolicLink())throw Error('请检查工作区和临时文件是否可读取');
    scan(rootPath,rel);
    validate(entries.get(rel)?.directory);folder(rootPath,rel);
  }
  for(const {name,rootPath} of workspaces)mounted.push({name,rel:match(rootPath)});
  function addFile(file,rel,base) {
    const parent=path.dirname(file);
    if(parent!==base&&child(base,parent))addParents(parent,path.posix.dirname(rel),base);
    scan(file,rel,false);
    if(entries.has(rel))mappings.push({from:file,rel});
  }
  function addParents(dir,rel,base) {
    if(id(dir)===id(base))return;
    validate(child(base,dir)&&path.dirname(dir)!==dir);
    addParents(path.dirname(dir),path.posix.dirname(rel),base);
    validate(fs.lstatSync(dir).isDirectory());
    scan(dir,rel,false);
  }
  for(const entry of temporary) {
    const {file}=entry;
    validate(path.isAbsolute(file)&&markdown.test(file));
    let rel=match(file);
    if(!rel) {
      const dir=path.dirname(file);
      if(!buckets.has(dir)) {
        const name='T'+(buckets.size+1)+'-'+(path.basename(dir)||'Markdown');
        buckets.set(dir,name);entries.set(name,{rel:name,directory:true});
      }
      const bucket=buckets.get(dir);
      rel=bucket+'/'+path.basename(file);
      addFile(file,rel,dir);
      // Only include explicitly referenced local images within this directory.
      if(entries.has(rel))for(const {src,remote} of references(fs.readFileSync(file,'utf8'))) {
        if(remote||path.isAbsolute(src)||/^[a-z]+:/i.test(src))continue;
        let name;
        try {name=decodeURIComponent(src.split(/[?#]/)[0]);}catch {continue;}
        const image=path.resolve(dir,name);
        if(!child(dir,image)||!/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(image)||!fs.existsSync(image)||
            !child(fs.realpathSync(dir),fs.realpathSync(image))||!fs.lstatSync(image).isFile())continue;
        addFile(image,bucket+'/'+native(dir,image),dir);
      }
    }
    if(entries.has(rel))loose.push({rel,closed:!!entry.closed,active:!!entry.active});
  }
  // Outside workspaces only the files actually indexed are eligible, never
  // arbitrary siblings or files excluded from the library.
  const external=[];
  for(const {root,documents} of [...sources].sort((a,b)=>a.root.length-b.root.length)) {
    if(workspaces.some(w=>child(w.rootPath,root))||!fs.existsSync(root)||id(fs.realpathSync(root))!==id(root))continue;
    // Nested libraries can have different exclusion rules. Collect the union
    // of indexed members, preserving a single directory tree.
    const parent=external.find(m=>child(m.from,root));
    const rel=parent?match(root):'K'+(mappings.length+1)+'-'+(path.basename(root)||'Knowledge');
    const dir=fs.lstatSync(root).isDirectory();
    if(dir) {
      if(parent)addParents(root,rel,parent.from);
      else {entries.set(rel,{rel,directory:true});folder(root,rel);external.push({from:root});}
    }
    for(const {file,rev} of documents) {
      if(workspaces.some(w=>child(w.rootPath,file))||!child(root,file)||!fs.existsSync(file)||id(fs.realpathSync(file))!==id(file))continue;
      const stat=fs.lstatSync(file);
      if(!stat.isFile()||stat.size>16*1024**2||sha(fs.readFileSync(file))!==rev)continue;
      if(dir)addFile(file,rel+'/'+native(root,file),root);
      else addFile(file,rel,parent?.from||path.dirname(file));
    }
  }
  const meta={mounted,loose,mappings,windows:process.platform==='win32',entries:entries.size,files,skipped};
  return {meta,write(write) {
    write(meta);
    for(const {rel,directory,file,size,mtime} of entries.values()) {
      write({rel,directory,size});
      if(directory)continue;
      const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
      try {
        const check=()=>{
          const stat=fs.fstatSync(fd);
          if(!stat.isFile()||stat.size!==size||stat.mtimeMs!==mtime)throw Error('文件内容已变化，请重试');
        };
        check();
        for(let pos=0;pos<size;) {
          const data=Buffer.allocUnsafe(Math.min(chunk,size-pos));
          const n=fs.readSync(fd,data,0,data.length,pos);
          validate(n===data.length);write(data);pos+=n;
        }
        check();
      } finally {fs.closeSync(fd);}
    }
  }};
}

// The destination is a new private directory chosen by the application.
// Entries are created in parent-first order and never overwrite an existing path.
export function extractFiles(reader,root) {
  const meta=reader.json(),known=new Map();
  validate(Number.isSafeInteger(meta.entries)&&meta.entries>=0&&Array.isArray(meta.mounted)&&
    Array.isArray(meta.loose)&&Array.isArray(meta.mappings));
  const resolve=rel=>path.join(root,...parts(rel));
  let count=0;
  for(let i=0;i<meta.entries;i++) {
    const {rel,directory,size}=reader.json();
    const output=resolve(rel);
    const parent=path.posix.dirname(rel);
    validate(!known.has(rel)&&(parent==='.'||known.get(parent)===true));
    if(directory===true)fs.mkdirSync(output);
    else {
      validate(Number.isSafeInteger(size)&&size>=0);
      const fd=fs.openSync(output,'wx',0o600);
      try {
        for(let pos=0;pos<size;) {
          const data=reader.bytes(chunk);
          validate(data.length===Math.min(chunk,size-pos));
          fs.writeFileSync(fd,data);pos+=data.length;
        }
      } finally {fs.closeSync(fd);}
      count++;
    }
    known.set(rel,directory===true);
  }
  validate(count===meta.files);
  const mounted=meta.mounted.map(({name,rel})=>{
    validate(typeof name==='string'&&known.get(rel)===true);
    return {name,rootPath:resolve(rel)};
  });
  const loose=meta.loose.map(({rel,closed,active})=>{
    validate(known.get(rel)===false&&markdown.test(rel));
    return {path:resolve(rel),closed:!!closed,active:!!active};
  });
  return {map:fileMapper(meta,root,known),mounted,loose,root,files:count};
}

export function fileMapper(meta,root,known) {
  const resolve=rel=>path.join(root,...parts(rel));
  const normalize=p=>meta.windows?slash(p).toLowerCase():slash(p);
  const mappings=meta.mappings.map(({from,rel,folder})=>{
    validate(absolute(from)&&(!known||known.get(rel)===!!folder));
    return {src:normalize(from),rel,folder};
  }).sort((a,b)=>b.src.length-a.src.length);
  function map(p,required=false) {
    if(!p)return;
    validate(absolute(p));
    const file=normalize(p);
    const item=mappings.find(m=>m.src===file||m.folder&&file.startsWith(m.src+'/'));
    if(!item)return;
    const rel=item.rel+slash(p).slice(item.src.length);
    if(required&&!known.has(rel))return;
    return resolve(rel);
  }
  return map;
}
