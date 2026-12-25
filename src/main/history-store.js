import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import {capture,currentMedia,installImages,toData,sha,putResource,rewrite,relative,imageType,stamp,imageStamp,references} from './history-images.js';
import {compare} from '../shared/history-diff.js';
import {readDocument,replaceFile} from './document-io.js';
import {writeArchive,readArchive} from './history-archive.js';
import {absolute,documentPath,exportHistory,importHistory} from './history-backup.js';
import {validate} from './backup-file.js';
import {exportMigration,importMigration} from './migration.js';

const day=86400000;
// Keep the legacy keys in settings and migration archives for older readers.
const allDocuments={scope:'all',roots:[]};
const defaults={...allDocuments,save:true,merge:60,draft:5,days:90,trashDays:30,quota:5120,external:true,watchImages:true,ai:true,cleanup:true};
const key=file=>process.platform==='win32'?path.resolve(file).toLowerCase():path.resolve(file);
const same=(a,b)=>key(a)===key(b);
const contains=(root,file)=>same(root,file)||key(file).startsWith(key(root).replace(/[\\/]$/,'')+path.sep);
const markdown=file=>typeof file==='string'&&path.isAbsolute(file)&&/\.(md|markdown|mdx)$/i.test(file);
const imageKey=images=>sha(JSON.stringify(images.map(i=>[i.src,i.hash])));
const protectedVersion=v=>!!(v.name||v.note||v.star||v.kind==='manual'||v.kind==='initial');
const summary=v=>({...v,images:undefined,count:v.images.length,missing:v.images.filter(i=>i.missing).length});
const identity=p=>{const s=fs.statSync(p,{bigint:true});return s.dev+'-'+s.ino;};
function settings(input,global=false) {
  const value={};
  if(global) {
    if(['off','manual','workspaces','all'].includes(input.scope))value.scope=input.scope;
    if(Array.isArray(input.roots))value.roots=[...new Map(input.roots.filter(absolute).map(r=>[key(r),r])).values()];
  }
  for(const [k,v] of Object.entries(defaults)) {
    if(['roots','scope'].includes(k))continue;
    if(input[k]===undefined) continue;
    if(typeof v==='boolean') value[k]=!!input[k];
    else if(Number.isFinite(input[k])) value[k]=Math.max(k==='quota'?1:0,Math.min(100000,Math.floor(input[k])));
  }
  return value;
}
export class HistoryStore {
  constructor(directory) {
    this.resources=path.join(directory,'resources');
    fs.mkdirSync(this.resources,{recursive:true});
    this.db=new DatabaseSync(path.join(directory,'history.sqlite'));
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS docs(id TEXT PRIMARY KEY, info TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS texts(hash TEXT PRIMARY KEY, bytes BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS versions(id TEXT PRIMARY KEY, doc TEXT REFERENCES docs(id) ON DELETE CASCADE,
        seq INTEGER, hash TEXT REFERENCES texts(hash), info TEXT NOT NULL, UNIQUE(doc,seq));
      CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY, data TEXT);
      CREATE TABLE IF NOT EXISTS exclusions(id TEXT PRIMARY KEY, file TEXT NOT NULL);
    `);
    const stored=settings(JSON.parse(this.db.prepare('SELECT data FROM config').get()?.data||'{}'),true);
    this.config={...defaults,...stored,...allDocuments};
    this.excluded=new Map(this.db.prepare('SELECT id,file FROM exclusions').all().map(r=>[r.id,r.file]));
    if(!this.db.prepare('PRAGMA user_version').get().user_version)this.db.exec('PRAGMA user_version=1');
    this.lastClean=0;
    this.watched=new Map();
    if((stored.scope&&stored.scope!=='all')||stored.roots?.length) {
      // Previously untracked changes must not be backfilled on the first poll.
      this.tx(()=>{
        for(const d of this.docs()) {
          if(d.deleted||this.blocked(d)||d.state!=='active')continue;
          if(stored.scope==='off'||d.automatic&&(stored.scope==='manual'||
            stored.scope==='workspaces'&&!stored.roots?.some(root=>contains(root,d.path)))) {
            d.rebase=true;
            this.put(d);
          }
        }
        this.configure({},[],true);
      });
    }
    this.gc();
  }
  tx(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result=fn();this.db.exec('COMMIT');return result; }
    catch(error) {this.db.exec('ROLLBACK');throw error;}
  }
  docs() { return this.db.prepare('SELECT info FROM docs').all().map(row=>JSON.parse(row.info)); }
  find(file) {return file&&this.docs().find(d=>!d.deleted&&same(d.path,file));}
  blocked(d) {
    return d.state==='off'||this.excluded.has(key(d.path))?'excluded':'';
  }
  exclude(file,on) {
    const id=key(file);
    if(on) {
      this.db.prepare('INSERT OR REPLACE INTO exclusions VALUES(?,?)').run(id,file);
      this.excluded.set(id,file);
    }else{
      this.db.prepare('DELETE FROM exclusions WHERE id=?').run(id);
      this.excluded.delete(id);
    }
  }
  configure(fields,files=[],inTransaction=false) {
    const next={...this.config,...fields,...allDocuments};
    const excluded=new Map(this.excluded);
    const apply=()=>{
      for(const file of files) {
        excluded.set(key(file),file);
        this.db.prepare('INSERT OR REPLACE INTO exclusions VALUES(?,?)').run(key(file),file);
      }
      if(files.length)for(const d of this.docs()) {
        if(d.deleted||this.blocked(d)||!excluded.has(key(d.path)))continue;
        d.rebase=true;
        this.watched.delete(d.id);
        this.put(d);
      }
      this.db.prepare('INSERT OR REPLACE INTO config VALUES(1,?)').run(JSON.stringify(next));
    };
    if(inTransaction)apply();else this.tx(apply);
    this.config=next;
    this.excluded=excluded;
  }
  async firstEdit(p) {
    if(!markdown(p.path)||this.excluded.has(key(p.path))||this.find(p.path))return;
    const d=this.create(p.path,p.root);
    const disk=await readDocument(d.path);
    // The first edit may be followed immediately by Save. Prefer the exact
    // original bytes if the on-disk revision is still the one in the editor.
    const text=!p.dirty&&disk.revision===p.revision?disk.text:p.text;
    if(typeof text!=='string')throw Error('文件内容已变化，请重试');
    d.automatic=true;
    this.tx(()=>{
      this.append(d,text,{kind:'initial',name:'V1.0',star:true,disk:true});
      if(p.dirty&&disk.revision===p.revision) {
        d.disk=disk.revision;d.picture=imageKey(capture(d,disk.text));this.put(d);
      }
    });
    return d.id;
  }
  doc(id) {
    const row=this.db.prepare('SELECT info FROM docs WHERE id=?').get(id);
    if(!row) throw Error('找不到历史记录');
    return JSON.parse(row.info);
  }
  put(d) {
    this.db.prepare('INSERT INTO docs VALUES(?,?) ON CONFLICT(id) DO UPDATE SET info=excluded.info').run(d.id,JSON.stringify(d));
  }
  create(file,root) {
    if(!path.isAbsolute(file)||!/\.(md|markdown|mdx)$/i.test(file)||this.find(file)) throw Error('请检查文件路径');
    return {id:randomUUID(),path:file,paths:[],root,seq:0,options:{},state:'active',updated:Date.now()};
  }
  versions(id,limit=-1) {
    return this.db.prepare('SELECT info FROM versions WHERE doc=? ORDER BY seq DESC LIMIT ?').all(id,limit).map(v=>JSON.parse(v.info));
  }
  version(id,doc) {
    const row=this.db.prepare('SELECT info FROM versions WHERE id=? AND doc=?').get(id,doc);
    if(!row) throw Error('找不到历史记录');
    return JSON.parse(row.info);
  }
  text(hash) {
    const data=gunzipSync(this.db.prepare('SELECT bytes FROM texts WHERE hash=?').get(hash).bytes);
    if(sha(data)!==hash) throw Error('历史数据校验失败');
    return data.toString();
  }
  load=hash=>{
    if(!/^[a-f0-9]{64}$/.test(hash)) throw Error('历史数据校验失败');
    const bytes=fs.readFileSync(path.join(this.resources,hash));
    if(sha(bytes)!==hash) throw Error('历史数据校验失败');
    return bytes;
  };
  detail(v) {return {...v,text:this.text(v.hash),images:toData(v.images,this.load)};}
  putVersion(d,v) {
    this.db.prepare(`INSERT INTO versions VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
      hash=excluded.hash, info=excluded.info`).run(v.id,d.id,v.seq,v.hash,JSON.stringify(v));
  }
  usage() {
    const texts=new Map(this.db.prepare('SELECT hash,length(bytes) size FROM texts').all().map(r=>[r.hash,r.size]));
    const resources=new Map();
    for(const f of fs.readdirSync(this.resources,{withFileTypes:true})) if(f.isFile()) resources.set(f.name,fs.statSync(path.join(this.resources,f.name)).size);
    const sum=m=>[...m.values()].reduce((a,b)=>a+b,0);
    const text=sum(texts),images=sum(resources);
    return {texts,resources,text,images,total:text+images};
  }
  list() {
    const {texts,resources,text,images,total}=this.usage();
    // Attribute each physical blob once. Live versions take precedence over
    // draft-only data and trash. Document totals include shared references.
    const owners=new Map(),groups=['history','images','drafts','trash'];
    const breakdown={history:0,images:0,drafts:0,trash:0,unused:total};
    let logical=0;
    const docs=this.docs().map(d=>{
      const versions=this.versions(d.id),files=new Set(),latest=versions[0],pictures=new Set();
      const track=(hash,size,group)=>{
        let owner=owners.get(hash);
        if(!owner) {owner={size,group,count:0};owners.set(hash,owner);}
        if(!files.has(hash))owner.count++;
        owner.group=Math.min(owner.group,group);
        files.add(hash);
      };
      for(const v of versions) {
        const group=d.deleted?3:v.kind==='draft'?2:0;
        logical+=v.size;
        track('t/'+v.hash,texts.get(v.hash)||0,group);
        for(const item of v.images) if(item.hash) {
          logical+=item.size;
          pictures.add(item.hash);
          track('r/'+item.hash,resources.get(item.hash)||0,group||1);
        }
      }
      const stars=versions.filter(v=>v.star).length;
      const named=versions.find(v=>v.name);
      return {...d,blocked:this.blocked(d),options:settings(d.options),files,count:versions.length,latest:latest&&summary(latest),
        named:named?.name,baseHash:named?.hash,star:stars>0,stars,pictures:pictures.size,
        missingImages:latest?.images.filter(i=>i.missing).length||0};
    });
    for(const {group,size} of owners.values()){
      breakdown[groups[group]]+=size;breakdown.unused-=size;
    }
    for(const d of docs) {
      d.size=0;d.unique=0;
      for(const hash of d.files) {
        const {size,count}=owners.get(hash);
        d.size+=size;if(count===1)d.unique+=size;
      }
      delete d.files;
    }
    const excluded=new Map(this.excluded);
    for(const d of docs)if(!d.deleted&&d.state==='off')excluded.set(key(d.path),d.path);
    return {docs,excluded:[...excluded.values()],config:this.config,defaults,text,images,total,breakdown,saved:Math.max(0,logical-total+breakdown.unused)};
  }
  gc() {
    this.db.exec('DELETE FROM texts WHERE hash NOT IN (SELECT hash FROM versions)');
    const used=new Set();
    for(const d of this.docs()) for(const v of this.versions(d.id)) for(const i of v.images) if(i.hash) used.add(i.hash);
    for(const f of fs.readdirSync(this.resources)) if((/^[a-f0-9]{64}$/.test(f)||f.endsWith('.tmp'))&&!used.has(f))
      fs.unlinkSync(path.join(this.resources,f));
  }
  cleanup({id,before,orphans,preview,scope='auto',includeProtected=false}={}) {
    const now=Date.now(),remove=[],trash=[];
    if(!orphans) for(const d of this.docs()) {
      if(id&&id!==d.id) continue;
      if(scope==='trash'&&!d.deleted||scope==='ordinary'&&d.deleted)continue;
      const vs=this.versions(d.id), buckets=new Set(),{days,trashDays}={...this.config,...d.options};
      const expired=d.deleted&&(scope==='trash'||(trashDays&&now-d.deleted>trashDays*day));
      if(d.deleted&&!expired)continue;
      const important=v=>v.note||v.star||v.kind==='manual'||(v.name&&!(v.kind==='initial'&&v.name==='V1.0'));
      if(expired&&((scope==='trash'&&includeProtected)||!vs.some(important))) {
        trash.push(d.id);continue;
      }
      for(const v of vs) {
        if(expired){if(!important(v))remove.push(v.id);continue;}
        if(v===vs[0]||protectedVersion(v)||d.pending===v.id) continue;
        const age=now-v.time;
        if(before) {if(v.time<before) remove.push(v.id);continue;}
        if(days&&age>days*day) {remove.push(v.id); continue;}
        if(age<day||['ai','diagram','before','restore','external'].includes(v.kind)) continue;
        const period=age<7*day?day/24:age<30*day?day:day*7;
        const bucket=period+'-'+Math.floor(v.time/period);
        if(buckets.has(bucket)) remove.push(v.id);
        else buckets.add(bucket);
      }
    }
    if(!preview) {
      this.tx(()=>{
        for(const i of remove) this.db.prepare('DELETE FROM versions WHERE id=?').run(i);
        for(const i of trash) this.db.prepare('DELETE FROM docs WHERE id=?').run(i);
      });
      this.gc();this.lastClean=now;
    }
    return remove.length+trash.length;
  }
  append(d,text,{kind,name='',note='',star=false,disk=false,from,force=false,operation},archived) {
    const opts={...this.config,...d.options},now=Date.now();
    const hash=sha(text),blobs=archived?.blobs||new Map();
    const images=archived?.images??capture(d,text,blobs);
    const pic=imageKey(images),[last,prior]=this.versions(d.id,2);
    if(disk) {
      delete d.rebase;
      this.watched.delete(d.id);
      const unchanged=kind==='save'&&d.disk===hash&&d.picture===pic;
      d.disk=hash;d.picture=pic;d.identity=identity(d.path);d.pending=null;d.missing=false;
      if(unchanged&&!force&&last) {delete d.error;this.put(d);return last;}
    }
    if(!force&&last?.hash===hash&&imageKey(last.images)===pic) {
      if(kind==='draft')d.pending=d.disk===hash?null:last.id;
      delete d.error;this.put(d);return last;
    }
    const merge=kind==='save'&&last?.kind==='save'&&!protectedVersion(last)&&!last.note&&
      opts.merge>0&&now-last.start<opts.merge*1000;
    const base=merge?prior:last;
    const {added,removed,inserted,deleted}=compare(base?this.text(base.hash):'',text);
    const zipped=gzipSync(text);
    const {texts,resources,total}=this.usage();
    let delta=texts.has(hash)?0:zipped.length;
    for(const [h,bytes] of blobs) if(!resources.has(h)) delta+=bytes.length;
    if(total+delta>this.config.quota*1024**2) throw Error('历史空间不足，请清理或提高上限');
    for(const [h,bytes] of blobs) putResource(this.resources,h,bytes);
    const v={id:merge?last.id:randomUUID(),seq:merge?last.seq:++d.seq,kind,hash,
      start:merge?last.start:now,time:archived?.time||now,name:name.trim().slice(0,120),note:note.trim().slice(0,2000),
      star:!!star,from,operation,added,removed,inserted,deleted,images,size:Buffer.byteLength(text)};
    d.updated=now;delete d.error;
    if(kind==='draft'&&!archived) d.pending=v.id;
    this.put(d);
    this.db.prepare('INSERT OR IGNORE INTO texts VALUES(?,?)').run(hash,zipped);
    this.putVersion(d,v);
    return v;
  }
  record(d,text,params) {
    try {
      if(this.config.cleanup&&(Date.now()-this.lastClean>day||this.usage().total>=this.config.quota*1024**2*0.9)) this.cleanup();
      const result=this.tx(()=>this.append(d,text,params));
      if(params.kind==='save')this.gc();
      return summary(result);
    } catch(error) {
      if(this.docs().some(x=>x.id===d.id)) this.put({...this.doc(d.id),error:error.message});
      throw error;
    }
  }
  relocate(d,file,root) {
    if(this.find(file)&&this.find(file).id!==d.id) throw Error('此文件已有历史记录');
    const blocked=this.blocked(d);
    d.paths.push({path:d.path,time:Date.now()});
    this.watched.delete(d.id);
    Object.assign(d,{path:file,root,missing:false,unavailable:false,deleted:null,identity:identity(file)});
    if(this.excluded.has(key(file)))d.state='off';
    if(!!blocked!==!!this.blocked(d))d.rebase=true;
    this.put(d);
  }
  async renamed(d,poll) {
    if(!d.identity||!d.disk||d.identity.endsWith('-0'))return;
    const parent=path.dirname(d.path),directory=stamp(parent);
    if(!directory||poll&&this.watched.get(d.id)?.directory===directory)return;
    this.watched.set(d.id,{directory});
    // Only follow one unique file in the same directory. Never infer a
    // move across directories from a matching name or matching text alone.
    const candidates=[];
    for(const entry of fs.readdirSync(parent,{withFileTypes:true})) {
      if(!entry.isFile()||!/\.(md|markdown|mdx)$/i.test(entry.name))continue;
      const file=path.join(parent,entry.name);
      try {if(identity(file)===d.identity)candidates.push(file);} catch {}
      if(candidates.length>1)return;
    }
    const file=candidates[0];
    if(!file||this.find(file)||(await readDocument(file)).revision!==d.disk)return;
    if(!fs.existsSync(d.path)&&identity(file)===d.identity)return file;
  }
  async check(d,confirmed=false,poll=false) {
    if(d.deleted||!path.isAbsolute(d.path)||d.unavailable&&/^[\\/]{2}/.test(d.path)) return;
    if(poll&&!d.missing&&(d.state!=='active'||this.blocked(d))&&fs.existsSync(d.path))return;
    if(!fs.existsSync(d.path)) {
      let file;
      try {file=await this.renamed(d,poll);}catch {}
      if(file) {
        this.relocate(d,file,d.root);
        d.paths.at(-1).external=true;
        this.put(d);
      } else {
        d.unavailable=!fs.existsSync(path.parse(d.path).root);
        d.missing||=Date.now();this.put(d);
        return;
      }
    }
    const opts={...this.config,...d.options};
    const seen=this.watched.get(d.id),signature=stamp(d.path);
    if(poll&&!d.missing&&seen&&seen.stamp===signature&&seen.enabled===opts.watchImages&&
      (!opts.watchImages||seen.pictures===imageStamp(d,seen.images))) return;
    const {text,revision}=await readDocument(d.path);
    if(d.missing&&identity(d.path)!==d.identity&&revision!==d.disk&&!confirmed) return;
    const wasMissing=d.missing;
    d.missing=false;d.unavailable=false;d.identity=identity(d.path);
    if(d.state!=='active'||this.blocked(d)) {if(wasMissing)this.put(d);return;}
    const images=capture(d,text);
    const pic=imageKey(images);
    if(d.rebase) {
      d.disk=revision;d.picture=pic;delete d.rebase;
    }else if(revision!==d.disk||pic!==d.picture) {
      if(revision!==d.disk?opts.external:opts.watchImages) {
        const pending=d.pending;
        this.record(d,text,{kind:revision===d.disk?'image':'external',disk:true});
        d.pending=pending;
      } else {d.disk=revision;d.picture=pic;}
    }
    this.watched.set(d.id,{stamp:signature,enabled:opts.watchImages,images,pictures:imageStamp(d,images)});
    this.put(d);
  }

  async run(action,p={}) {
    if(action==='backup:pack')return exportMigration(this,p);
    if(action==='backup:unpack') {
      const result=await importMigration(this,p,settings,key);
      if(result.history)await this.reconnect();
      return result;
    }
    if(action==='backup:export')return exportHistory(this,p);
    if(action==='backup:import') {
      const result=await importHistory(this,p,settings,key);
      await this.reconnect();
      return result;
    }
    if(action==='backup:settings') {
      const excluded=new Set(this.excluded.values());
      for(const d of this.docs())if(!d.deleted&&d.state==='off')excluded.add(d.path);
      return {config:this.config,excluded:[...excluded]};
    }
    if(action==='backup:configure') {
      const {config,excluded}=p;
      const clean=settings(config,true);
      validate(Object.keys(defaults).every(k=>JSON.stringify(clean[k])===JSON.stringify(config[k])&&k in clean)
        &&Array.isArray(excluded)&&excluded.every(documentPath));
      this.configure(clean,excluded);
      return;
    }
    if(action==='list') return this.list();
    if(action==='firstEdit')return this.firstEdit(p);
    if(action==='exclude') {
      if(!markdown(p.path))throw Error('请检查文件路径');
      const d=this.find(p.path);
      if(!d||!p.on)this.exclude(p.path,!!p.on);
      if(d) {
        d.state=p.on?'off':'active';d.rebase=true;
        this.watched.delete(d.id);this.put(d);
      }
      return;
    }
    if(action==='compare') return compare(p.left,p.right,p.ignore);
    if(action==='cleanup') return this.cleanup(p);
    if(action==='settings') {
      const fields=settings(p.options,!p.id);
      if(p.id) {
        const d=this.doc(p.id);delete fields.quota;
        d.options=fields;this.put(d);
      } else {
        this.configure(fields);
      }
      return;
    }
    if(action==='poll') {
      if(this.config.cleanup&&Date.now()-this.lastClean>day)this.cleanup();
      for(const d of this.docs()) {
        try {await this.check(d,false,true);} catch(error) { this.put({...this.doc(d.id),error:error.message}); }
      }
      return this.list();
    }
    if(action==='relocate'||action==='trash') {
      if(action==='relocate')for(const file of [...this.excluded.values()]) {
        if(!contains(p.path,file))continue;
        const to=path.join(p.to,path.relative(p.path,file));
        this.exclude(to,true);
        if(!same(file,to))this.exclude(file,false);
      }
      for(const d of this.docs()) {
        if(d.deleted||(!same(d.path,p.path)&&!key(d.path).startsWith(key(p.path)+path.sep))) continue;
        if(action==='relocate') this.relocate(d,path.join(p.to,path.relative(p.path,d.path)),p.root);
        else {
          if(d.state==='off')this.exclude(d.path,true);
          if(p.purge)this.db.prepare('DELETE FROM docs WHERE id=?').run(d.id);
          else {d.deleted=Date.now();d.pending=null;this.put(d);}
        }
      }
      if(p.purge) this.gc();
      return;
    }
    if(action==='inspect') {
      const d={path:p.path,root:p.root};
      const text=p.text??(await readDocument(p.path)).text,blobs=p.estimate?new Map():undefined;
      const images=capture(d,text,blobs);
      const result={text,size:Buffer.byteLength(text),images};
      if(p.estimate) {
        const prev=this.find(p.path),vs=prev?this.versions(prev.id):[];
        const base=vs.find(v=>v.name)||vs[0];
        const digest=sha(text);
        result.estimate=this.db.prepare('SELECT 1 FROM texts WHERE hash=?').get(digest)?0:gzipSync(text).length;
        result.pictureSize=0;
        for(const [hash,b] of blobs) {
          result.pictureSize+=b.length;
          if(!fs.existsSync(path.join(this.resources,hash)))result.estimate+=b.length;
        }
        if(base) {
          result.base=this.text(base.hash);
          result.diff=compare(result.base,text);
          const old=new Map(base.images.map(i=>[i.src,i.hash]));
          result.changed=images.filter(i=>!old.has(i.src)||i.hash!==old.get(i.src)).length+
            base.images.filter(i=>!images.some(j=>j.src===i.src)).length;
        }
      }
      return result;
    }
    if(action==='importPreview') {
      const {manifest:m,blobs,contents}=await readArchive(p.source);
      let estimate=0;
      for(const [hash,text] of contents)if(!this.db.prepare('SELECT 1 FROM texts WHERE hash=?').get(hash))estimate+=gzipSync(text).length;
      for(const [hash,b] of blobs)if(!fs.existsSync(path.join(this.resources,hash)))estimate+=b.length;
      const times=m.versions.map(v=>v.time);
      return {title:m.title,id:m.id,count:m.versions.length,first:Math.min(...times),last:Math.max(...times),
        created:m.created||fs.statSync(p.source).mtimeMs,pictures:blobs.size,estimate,digest:sha(JSON.stringify(m))};
    }
    if(action==='import') return this.importArchive(p);
    let d=p.id?this.doc(p.id):this.find(p.path);
    if(action==='record'&&!d&&['ai','diagram'].includes(p.kind)) {
      const id=await this.firstEdit(p);
      if(id)d=this.doc(id);
    }
    if(action==='enable') {
      const file=d||this.create(p.path,p.root);
      if(this.blocked(file))throw Error('此文件已排除，无法记录新版本');
      // A first edit may have enabled history while the confirmation was open.
      if(d)return d.id;
      const {text}=await readDocument(file.path);
      file.automatic=false;
      if(p.options)file.options=Object.fromEntries(Object.entries(settings(p.options))
        .filter(([key,value])=>!['quota','cleanup','trashDays'].includes(key)&&value!==this.config[key]));
      return this.tx(()=>{
        if(p.text!=null&&p.text!==text) this.append(file,text,{kind:'initial',disk:true});
        this.append(file,p.text??text,{...p,kind:'initial',force:true,disk:p.text==null||p.text===text});
        return file.id;
      });
    }
    if(action==='record') {
      if(!d||d.deleted||d.missing||this.blocked(d)||(d.state==='paused'&&!['manual','restore'].includes(p.kind)))return;
      const opts={...this.config,...d.options};
      if(p.kind==='draft'&&!opts.draft)return;
      if(p.kind==='save'&&!opts.save) {
        d.disk=sha(p.text);d.picture=imageKey(capture(d,p.text));d.identity=identity(d.path);
        d.pending=null;this.watched.delete(d.id);this.put(d);return;
      }
      if((p.kind==='ai'||p.kind==='diagram')&&!opts.ai) return;
      if(p.root) d.root=p.root;
      return this.record(d,p.text??(await readDocument(d.path)).text,{...p,
        force:['manual','restore','ai','diagram','before'].includes(p.kind),disk:['save','restore'].includes(p.kind)||p.kind==='manual'&&p.written});
    }
    if(!d) return;
    if(action==='currentMedia')return currentMedia(d,p.src,p.hash);
    if(action==='check') {await this.check(d,p.confirmed);return;}
    if(action==='dismiss') {d.pending=null;this.put(d);return;}
    if(action==='state') {
      if(p.state==='manual'&&!this.blocked(d)) {d.automatic=false;this.put(d);return;}
      if(!['paused','active','off'].includes(p.state)) throw Error('状态无效');
      if(p.state==='active'){
        this.exclude(d.path,false);
      }
      d.rebase=true;this.watched.delete(d.id);
      d.state=p.state; d.pending=null;this.put(d); await this.check(d);return;
    }
    if(action==='remove') {
      if(!d.deleted&&(p.exclude||d.state==='off'))this.exclude(d.path,true);
      this.db.prepare('DELETE FROM docs WHERE id=?').run(d.id);this.gc();return;
    }
    if(action==='link') {
      await readDocument(p.target);
      this.relocate(d,p.target,p.root);await this.check(d,true);return;
    }
    if(action==='clone') {
      if(this.blocked(d)||this.excluded.has(key(p.to)))throw Error('此文件已排除，无法记录新版本');
      const copy=this.create(p.to,p.root);
      const {text}=await readDocument(copy.path);
      this.tx(()=>{
        this.put(copy);
        for(const v of this.versions(d.id).reverse()) this.putVersion(copy,{...v,id:randomUUID(),seq:++copy.seq});
        this.append(copy,text,{kind:'save',disk:true,force:true});
      });
      return copy.id;
    }
    if(action==='versions') return this.versions(d.id).map(summary);
    if(action==='recovery') {
      const v=this.version(d.pending,d.id),disk=await readDocument(d.path);
      const modified=fs.statSync(d.path).mtimeMs;
      if(v.hash===disk.revision) {d.pending=null;this.put(d);return null;}
      return {version:summary(v),modified,diff:compare(disk.text,this.text(v.hash))};
    }
    if(action==='backup'||action==='backupInfo') {
      const selected=new Set(p.ids);
      const vs=this.versions(d.id).filter(v=>selected.has(v.id)).reverse();
      if(action==='backupInfo'){
        const images=new Map();
        let estimate=0;
        for(const v of vs){
          estimate+=this.db.prepare('SELECT length(bytes) n FROM texts WHERE hash=?').get(v.hash).n;
          for(const i of v.images)if(i.hash)images.set(i.hash,i.size);
        }
        for(const n of images.values())estimate+=n;
        return {pictures:images.size,stars:vs.filter(v=>v.star).length,estimate};
      }
      if(!vs.length) throw Error('请选择版本');
      return writeArchive(p.target,d,vs,h=>this.text(h),this.load);
    }
    const v=this.version(p.version,d.id);
    if(action==='deleteVersion') {
      if(this.versions(d.id,2).length<=1)throw Error('至少保留一个版本');
      this.tx(()=>{
        this.db.prepare('DELETE FROM versions WHERE doc=? AND id=?').run(d.id,v.id);
        if(d.pending===v.id)d.pending=null;
        d.updated=Date.now();this.put(d);
      });
      this.gc();return;
    }
    if(action==='detail') return p.metadata?{...v,text:this.text(v.hash)}:this.detail(v);
    if(action==='media')return toData(v.images.filter(i=>i.hash===p.hash),this.load)[0];
    if(action==='edit') {
      if(typeof p.name==='string') v.name=p.name.trim().slice(0,120);
      if(typeof p.note==='string') v.note=p.note.trim().slice(0,2000);
      if(p.star!==undefined) v.star=!!p.star;
      this.putVersion(d,v);d.updated=Date.now();this.put(d);return;
    }
    if(action==='image') {
      const item=v.images.find(i=>i.hash===p.hash);
      if(!item) throw Error('找不到图片');
      const data=this.load(item.hash);
      if(path.extname(p.target).toLowerCase()!=='.'+imageType(data)) throw Error('图片格式不支持');
      await replaceFile(p.target,data,null).then(checkWrite);return;
    }
    if(action==='export'||action==='revive') {
      const target=action==='revive'&&!p.target?d.path:p.target;
      if(action==='revive'&&(this.blocked(d)||this.excluded.has(key(target))))throw Error('此文件已排除，无法记录新版本');
      if(!/\.(mdx?|markdown)$/i.test(target)||fs.existsSync(target)) throw Error('请选择未使用的文件名');
      const raw=this.text(v.hash);
      const text=p.raw?raw:await installImages({path:target},raw,v.images,this.load,'assets');
      checkWrite(await replaceFile(target,Buffer.from(text),null));
      if(action==='revive') {this.relocate(d,target);this.record(d,text,{kind:'restore',disk:true,force:true,from:v.seq});}
      return target;
    }
    if(action==='restore') {
      if(this.blocked(d))throw Error('此文件已排除，无法记录新版本');
      if(d.deleted||d.missing||!same(d.path,p.path)) throw Error('请先重新关联文件');
      const current=await readDocument(d.path);
      if(current.revision!==p.revision) throw Error('文件内容已变化，请重试');
      let text=p.partial??this.text(v.hash);
      if(p.single&&!references(text).some(r=>r.src===p.single)) {
        if(!v.images.some(i=>i.src===p.single))throw Error('找不到图片');
        // Restore the reference too if this image was removed from the editor.
        const eol=text.match(/\r\n?|\n/)?.[0]||'\n';
        const src=p.single.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
        if(src!==p.single)throw Error('请使用副本恢复图片');
        text+=eol+eol+'<img src="'+src+'">';
      }
      const expected=capture(d,p.current);
      const decisions=new Map((p.decisions||[]).map(item=>[item.src,item]));
      const overwrite=src=>(decisions.get(src)?.mode??p.mode)==='overwrite'&&(!decisions.has(src)||decisions.get(src).hash);
      for(const [src,item] of decisions) {
        if(item.mode==='overwrite'&&item.hash&&item.hash!==expected.find(i=>i.src===src)?.hash)
          throw Error('文件内容已变化，请重试');
      }
      // Restoring one paragraph must not rewind unrelated images elsewhere.
      const images=p.partial==null||p.single?v.images:v.images.filter(i=>!expected.some(j=>i.src===j.src));
      // Include an existing conflict even if the current text stopped referencing it.
      const conflicts=capture(d,text).filter(i=>i.hash&&images.some(j=>j.src===i.src&&j.hash!==i.hash)&&!expected.some(j=>j.src===i.src));
      if(conflicts.some(i=>overwrite(i.src)&&(!p.single||i.src===p.single)))throw Error('请使用副本恢复图片');
      this.record(d,p.current,{kind:'before',force:true,from:v.seq});
      if(images.some(i=>overwrite(i.src))) {
        const protectedImages=this.versions(d.id,1)[0].images;
        if(expected.some(i=>overwrite(i.src)&&i.hash&&images.some(j=>i.src===j.src&&i.hash!==j.hash)&&
          !protectedImages.some(j=>j.src===i.src&&j.hash===i.hash)))throw Error('文件内容已变化，请重试');
      }
      if(p.relink) {
        const data=fs.readFileSync(p.target);imageType(data);
        return rewrite(text,new Map([[p.single,relative(path.dirname(d.path),p.target)]]));
      }
      return installImages(d,text,images,this.load,p.mode,expected,p.single,decisions);
    }
    throw Error('操作不可用');
  }

  async reconnect() {
    for(const d of this.docs())if(d.missing&&d.rebase&&!d.deleted) {
      try {await this.check(d);} catch { /* Keep the history available for manual relinking. */ }
    }
  }
  async importArchive(p) {
    const {manifest:m,contents,blobs}=await readArchive(p.source);
    if(sha(JSON.stringify(m))!==p.digest) throw Error('历史数据校验失败');
    let d=p.id?this.doc(p.id):this.create(p.target);
    if(this.blocked(d))throw Error('此文件已排除，无法记录新版本');
    const existing=p.id||p.attach;
    if(p.id&&d.id!==m.id) throw Error('无法合并不同文档');
    if(!existing&&fs.existsSync(p.target)) throw Error('请选择未使用的文件名');
    const current=existing?await readDocument(d.path):null;
    if(!p.id&&!this.docs().some(x=>x.id===m.id)) d.id=m.id;
    const known=new Set(this.versions(d.id).map(v=>[v.hash,v.time,imageKey(v.images)].join('/')));
    let count=0;
    this.tx(()=>{
      for(const v of m.versions) {
        if(known.has([v.hash,v.time,imageKey(v.images)].join('/'))) continue;
        const parts=new Map(v.images.filter(i=>i.hash).map(i=>[i.hash,blobs.get(i.hash)]));
        this.append(d,contents.get(v.hash),{...v,force:true,disk:false},{time:v.time,images:v.images,blobs:parts});
        count++;
      }
      if(p.attach) this.append(d,current.text,{kind:'initial',disk:true,force:true});
    });
    if(!existing) {
      try {
        const v=m.versions.at(-1);
        const raw=await installImages(d,contents.get(v.hash),v.images,this.load,'assets');
        checkWrite(await replaceFile(d.path,Buffer.from(raw),null));
        d.disk=sha(raw);d.picture=imageKey(capture(d,raw));d.identity=identity(d.path);this.put(d);
      } catch(e) {this.db.prepare('DELETE FROM docs WHERE id=?').run(d.id);this.gc();throw e;}
    }
    return {id:d.id,count,path:d.path};
  }
}
function checkWrite(result) {if(!result.ok) throw Error('请选择未使用的文件名');}
