import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {isUtf8} from 'node:buffer';
import {imageType,putResource,references,sha} from './history-images.js';
import {readBundle,writeBundle,validate,textLimit} from './backup-file.js';

const uuid=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
const digest=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
const natural=n=>Number.isSafeInteger(n)&&n>=0;
export const absolute=p=>typeof p==='string'&&p.length<32768&&!p.includes('\0')&&(path.posix.isAbsolute(p)||path.win32.isAbsolute(p));
export const documentPath=p=>absolute(p)&&/\.(md|markdown|mdx)$/i.test(p);
const kinds=['initial','manual','save','draft','external','image','before','restore','ai','diagram'];
const key=v=>JSON.stringify([v.time,v.hash,v.images.map(i=>[i.src,i.hash])]);

// Store the compressed text and original image bytes once across all documents.
// The history worker serializes this operation with edits, polling and cleanup.
export function exportHistory(store,{target,password}) {
  return writeBundle(target,'history',password,write=>writeHistory(store,write));
}
export function writeHistory(store,write) {
    const docs=store.docs();
    const count=store.db.prepare('SELECT count(*) n FROM versions').get().n;
    const text=store.db.prepare('SELECT bytes FROM texts WHERE hash=?');
    const texts=new Set(),images=new Set();
    const summary={docs:docs.length,count,created:Date.now()};
    write(summary);
    write([...store.excluded.values()]);
    for(const doc of docs) {
      const versions=store.versions(doc.id).reverse();
      write({doc,count:versions.length});
      for(const v of versions) {
        write(v);
        if(!texts.has(v.hash)) {
          const data=text.get(v.hash).bytes;
          if(v.size>textLimit)throw Error('备份记录过大');
          validate(sha(gunzipSync(data,{maxOutputLength:textLimit}))===v.hash);
          write(Buffer.from(data));texts.add(v.hash);
        }
        for(const i of v.images)if(i.hash&&!images.has(i.hash)) {
          write(store.load(i.hash));images.add(i.hash);
        }
      }
    }
    return summary;
}

function checkDoc(d) {
  validate(uuid(d.id)&&documentPath(d.path)&&(!d.root||absolute(d.root))&&
    ['active','paused','off'].includes(d.state)&&natural(d.seq)&&natural(d.updated)&&
    (!d.pending||uuid(d.pending))&&(!d.deleted||natural(d.deleted))&&(!d.disk||digest(d.disk))&&
    Array.isArray(d.paths)&&d.paths.every(it=>documentPath(it.path)&&natural(it.time))&&
    d.options&&typeof d.options==='object'&&!Array.isArray(d.options));
}
function checkVersion(v) {
  validate(uuid(v.id)&&digest(v.hash)&&natural(v.seq)&&natural(v.start)&&natural(v.time)&&
    typeof v.name==='string'&&typeof v.note==='string'&&typeof v.star==='boolean'&&
    (!v.operation||typeof v.operation==='string')&&(!v.from||natural(v.from))&&
    kinds.includes(v.kind)&&Array.isArray(v.images)&&[v.added,v.removed,v.inserted,v.deleted].every(n=>n==null||natural(n)));
}

export function importHistory(store,{source,password,token},settings,pathKey) {
  return readBundle(source,'history',password,reader=>restoreHistory(store,reader,token,settings,pathKey));
}
export function restoreHistory(store,reader,token,settings,pathKey,migration={}) {
    const {docs,count}=reader.json();
    validate(reader.token===token&&natural(docs)&&natural(count));
    const exclusions=reader.json();
    validate(Array.isArray(exclusions)&&exclusions.every(documentPath));
    const excluded=new Map(store.excluded);
    for(const source of [...exclusions,...(migration.excluded||[])]) {
      const file=migration.map?.(source)||source;
      excluded.set(pathKey(file),file);
    }
    const existing=store.docs();
    const byId=new Map(existing.map(d=>[d.id,d]));
    const byPath=new Map(existing.filter(d=>!d.deleted).map(d=>[pathKey(d.path),d]));
    const seen=new Set(),texts=new Map(),images=new Map(),created=[];
    const addText=store.db.prepare('INSERT OR IGNORE INTO texts VALUES(?,?)');
    const hasVersion=store.db.prepare('SELECT 1 FROM versions WHERE id=?');
    const quota=(migration.config||store.config).quota*1024**2;
    let total=store.usage().total,added=0,read=0;
    function reserve(n) {
      if(total+n>quota)throw Error('历史空间不足，请清理或提高上限');
      total+=n;
    }
    function content(v) {
      if(!texts.has(v.hash)) {
        const bytes=reader.bytes();
        const data=gunzipSync(bytes,{maxOutputLength:textLimit});
        validate(isUtf8(data)&&!data.includes(0)&&sha(data)===v.hash);
        if(addText.run(v.hash,bytes).changes)reserve(bytes.length);
        const refs=new Map();
        for(const r of references(data.toString())) {
          if(!refs.has(r.src))refs.set(r.src,{src:r.src,remote:r.remote,line:r.line,lines:[]});
          refs.get(r.src).lines.push(r.line);
        }
        texts.set(v.hash,{size:data.length,refs});
      }
      const {size,refs}=texts.get(v.hash);
      v.size=size;
      const sources=new Set();
      v.images=v.images.map(({src,hash})=>{
        const ref=refs.get(src);
        validate(ref&&!sources.has(src));
        sources.add(src);
        if(!hash)return ref.remote?ref:{...ref,missing:true};
        validate(!ref.remote&&digest(hash));
        if(!images.has(hash)) {
          const data=reader.bytes(32*1024**2);
          validate(sha(data)===hash);
          images.set(hash,{hash,ext:imageType(data),size:data.length});
          const file=path.join(store.resources,hash);
          if(fs.existsSync(file))store.load(hash);
          else {
            reserve(data.length);
            putResource(store.resources,hash,data);
            created.push(file);
          }
        }
        return {...ref,...images.get(hash)};
      });
    }
    function restoreDoc() {
      const {doc:incoming,count:n}=reader.json();
      checkDoc(incoming);
      validate(natural(n)&&n<=count-read&&!seen.has(incoming.id));
      seen.add(incoming.id);
      if(migration.map) {
        const mapped=migration.map(incoming.path);
        if(mapped) {
          if(byId.has(incoming.id)&&pathKey(byId.get(incoming.id).path)!==pathKey(mapped))incoming.id=randomUUID();
          incoming.path=mapped;
          incoming.root=migration.map(incoming.root);
          incoming.paths=incoming.paths.map(item=>({...item,path:migration.map(item.path)||item.path}));
        }
      }
      const old=byId.get(incoming.id)||(!incoming.deleted&&byPath.get(pathKey(incoming.path)));
      const d=old||incoming;
      if(!old) {
        // Machine-local inode IDs must never be used for rename detection on
        // a different computer. Reconnect only when the saved revision matches.
        delete d.identity;delete d.error;
        d.options=settings(d.options);
        if(!d.deleted) {
          d.missing=Date.now();d.rebase=true;
          d.unavailable=!path.isAbsolute(d.path)||/^[\\/]{2}/.test(d.path);
          byPath.set(pathKey(d.path),d);
        }
        store.put(d);
      }
      const known=new Map(old?store.versions(d.id).map(v=>[key(v),v.id]):[]);
      const remap=new Map();
      let prior=0;
      for(let i=0;i<n;i++) {
        const v=reader.json();
        checkVersion(v);
        validate(v.seq>prior&&v.seq<=incoming.seq);
        prior=v.seq;read++;
        content(v);
        const identity=key(v);
        const originalId=v.id;
        if(old&&known.has(identity)) {
          remap.set(originalId,known.get(identity));continue;
        }
        if(hasVersion.get(v.id))v.id=randomUUID();
        if(old)v.seq=++d.seq;
        remap.set(originalId,v.id);
        store.putVersion(d,v);added++;
      }
      if(incoming.pending) {
        validate(remap.has(incoming.pending));
        if(!old||!d.pending)d.pending=remap.get(incoming.pending);
      }
      if(old)d.updated=Math.max(d.updated,incoming.updated);
      store.put(d);
    }
    try {
      store.tx(()=>{
        for(let i=0;i<docs;i++)restoreDoc();
        validate(read===count);
        migration.restoreIndex?.();
        reader.end();
        const insert=store.db.prepare('INSERT OR IGNORE INTO exclusions VALUES(?,?)');
        for(const [id,file] of excluded)insert.run(id,file);
        migration.commit?.(excluded);
      });
    } catch(e) {
      // SQLite rolls back metadata and texts. Only unlink new content blobs.
      for(const file of created)try {fs.unlinkSync(file);} catch {}
      throw e;
    }
    store.excluded=excluded;
    store.watched.clear();
    store.lastClean=Date.now();
    return {docs,count,added};
}
