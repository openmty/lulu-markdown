import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import {setImmediate as yieldTask} from 'node:timers/promises';
import {readDocument} from './document-io.js';
import {sections,terms,retrieve} from './knowledge-text.js';

const skip = new Set(['.git','.hg','.svn','node_modules','dist','build','build-output','.env','.ssh']);
const formats = /\.(md|markdown|mdx|txt)$/i;
const key = file=>process.platform==='win32'?file.toLowerCase():file;
const words = value=>terms(value).join(' ');
const bound = (n,max)=>Number.isSafeInteger(n)?Math.max(0,Math.min(n,max)):0;
const params = list=>list.map(()=>'?').join(',');
const stateOf = row=>({...JSON.parse(row.spec),id:row.id,paused:!!row.paused,updated:row.updated,
  failures:JSON.parse(row.failures),files:row.files,chunks:row.chunks});
export function ignored(file) {
  const name=path.basename(file);
  return skip.has(name.toLowerCase()) || /^\.env\.|^\.lulu-/i.test(name);
}
export class KnowledgeStore {
  constructor(location,adapters={}) {
    this.adapters=adapters;
    const db=this.db=new DatabaseSync(location);
    db.exec(`PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS libraries(id TEXT PRIMARY KEY,spec TEXT NOT NULL,paused INTEGER DEFAULT 0,
        updated INTEGER DEFAULT 0,failures TEXT DEFAULT '[]');
      CREATE TABLE IF NOT EXISTS files(file TEXT PRIMARY KEY,stamp TEXT,rev TEXT,metadata TEXT,outline TEXT,summary TEXT DEFAULT '');
      CREATE TABLE IF NOT EXISTS members(library TEXT REFERENCES libraries ON DELETE CASCADE,
        file TEXT REFERENCES files ON DELETE CASCADE,PRIMARY KEY(library,file));
      CREATE INDEX IF NOT EXISTS membership ON members(file);
      CREATE TABLE IF NOT EXISTS chunks(id INTEGER PRIMARY KEY AUTOINCREMENT,file TEXT REFERENCES files ON DELETE CASCADE,
        start INTEGER,line INTEGER,last INTEGER,heading TEXT,body TEXT);
      CREATE INDEX IF NOT EXISTS offsets ON chunks(file,start);
      CREATE VIRTUAL TABLE IF NOT EXISTS fts USING fts5(filename,heading,body,summary,content='',contentless_delete=1);
      CREATE TRIGGER IF NOT EXISTS drop_chunk AFTER DELETE ON chunks BEGIN
        DELETE FROM fts WHERE rowid=old.id;
      END;`);
  }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const value=fn(); this.db.exec('COMMIT'); return value; }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  list() {
    return this.db.prepare(`SELECT l.*,(SELECT COUNT(*) FROM members WHERE library=l.id) files,
      (SELECT COUNT(*) FROM members m JOIN chunks c USING(file) WHERE m.library=l.id) chunks
      FROM libraries l ORDER BY l.rowid`).all().map(stateOf);
  }
  library(id) {
    const row=this.db.prepare('SELECT * FROM libraries WHERE id=?').get(id);
    if (!row) throw Error('知识库不存在');
    return stateOf(row);
  }
  purge() {
    this.db.exec('DELETE FROM files WHERE NOT EXISTS (SELECT 1 FROM members m WHERE m.file=files.file)');
  }
  save(data) {
    const {id,name,description='',sources,auto=true,exclude=''}=data;
    if (typeof name!=='string'||!name.trim()||name.length>80||typeof description!=='string'||description.length>500||
        typeof exclude!=='string'||exclude.length>500||!Array.isArray(sources)||!sources.length||sources.length>100||
        sources.some(s=>typeof s!=='string'||!path.isAbsolute(s)||ignored(s))) throw Error('请检查名称与来源');
    const spec={name:name.trim(),description,sources:[...new Set(sources)],auto:!!auto,exclude};
    const uid=id||randomUUID();
    this.transaction(()=>{
      if (id) {
        const prior=this.library(id);
        if (prior.detached||prior.sources.some(src=>!sources.includes(src))||prior.exclude!==exclude) {
          this.db.prepare('DELETE FROM members WHERE library=?').run(id);
          this.purge();
        }
        this.db.prepare('UPDATE libraries SET spec=? WHERE id=?').run(JSON.stringify(spec),id);
        if(prior.detached)this.db.prepare('UPDATE libraries SET paused=0 WHERE id=?').run(id);
      } else this.db.prepare('INSERT INTO libraries(id,spec) VALUES(?,?)').run(uid,JSON.stringify(spec));
    });
    return uid;
  }
  remove(id) {
    this.transaction(()=>{
      this.db.prepare('DELETE FROM libraries WHERE id=?').run(id);
      this.purge();
    });
  }
  pause(id,paused) {
    this.db.prepare('UPDATE libraries SET paused=? WHERE id=?').run(paused?1:0,id);
  }
  // Reuse matching blocks even if an edit moved all following line numbers.
  index(file,stamp,{text,revision},rebuild) {
    const db=this.db,prior=db.prepare('SELECT * FROM files WHERE file=?').get(file);
    if (!rebuild && prior?.rev===revision) {
      db.prepare('UPDATE files SET stamp=? WHERE file=?').run(stamp,file);
      return;
    }
    const {chunks,metadata,outline}=sections(text,file);
    const reuse=new Map();
    const old=db.prepare('SELECT id,heading,body FROM chunks WHERE file=? ORDER BY start').all(file);
    const drop=db.prepare('DELETE FROM chunks WHERE id=?');
    for (const row of old) {
      if (rebuild || metadata!==prior.metadata || prior.summary) {drop.run(row.id);continue;}
      const token=row.heading+'\0'+row.body;
      if (!reuse.has(token)) reuse.set(token,[]);
      reuse.get(token).push(row.id);
    }
    db.prepare(`INSERT INTO files(file,stamp,rev,metadata,outline) VALUES(?,?,?,?,?)
      ON CONFLICT(file) DO UPDATE SET stamp=excluded.stamp,rev=excluded.rev,
      metadata=excluded.metadata,outline=excluded.outline,summary=''`)
      .run(file,stamp,revision,metadata,JSON.stringify(outline));
    const insert=db.prepare('INSERT INTO chunks(file,start,line,last,heading,body) VALUES(?,?,?,?,?,?)');
    const update=db.prepare('UPDATE chunks SET start=?,line=?,last=? WHERE id=?');
    const fts=db.prepare('INSERT INTO fts(rowid,filename,heading,body,summary) VALUES(?,?,?,?,?)');
    const name=words(path.basename(file)+' '+path.basename(path.dirname(file))+' '+metadata);
    for (const c of chunks) {
      const id=reuse.get(c.heading+'\0'+c.body)?.pop();
      if (id) update.run(c.start,c.line,c.last,id);
      else {
        const row=insert.run(file,c.start,c.line,c.last,c.heading,c.body);
        fts.run(row.lastInsertRowid,name,words(c.heading),words(c.body),'');
      }
    }
    for (const ids of reuse.values()) for (const id of ids) drop.run(id);
  }
  async sync(id,{cancelled=()=>false,progress=()=>{},rebuild=false}={}) {
    const spec=this.library(id);
    const files=new Map(),failures=[];
    const patterns=spec.exclude.split(/[\n,]/).map(s=>s.trim()).filter(Boolean);
    const skipPath=(file,root)=>ignored(file)||patterns.some(p=>
      path.matchesGlob(path.basename(file),p)||path.matchesGlob(path.relative(root,file),p));
    let visited=0;
    async function walk(file,root,entry) {
      if (cancelled() || skipPath(file,root)) return;
      if (++visited%100===0) {progress({scanning:true,total:files.size});await yieldTask();}
      try {
        const info=entry||fs.lstatSync(file);
        if (info.isSymbolicLink()) return;
        if (info.isDirectory()) {
          for (const item of fs.readdirSync(file,{withFileTypes:true})) {
            if (cancelled()) break;
            await walk(path.join(file,item.name),root,item);
          }
        } else if (info.isFile() && formats.test(file)) files.set(key(file),file);
      } catch {failures.push(file);}
    }
    for (const root of spec.sources) {
      try {
        if (key(fs.realpathSync(root))!==key(root)) {failures.push(root);continue;}
        await walk(root,root);
      } catch {failures.push(root);}
    }
    if (cancelled()) return;
    const db=this.db;
    const existing=db.prepare('SELECT file FROM members WHERE library=?').all(id);
    const unlink=db.prepare('DELETE FROM members WHERE library=? AND file=?');
    this.transaction(()=>{
      for (const {file} of existing) if (files.get(key(file))!==file) unlink.run(id,file);
      this.purge();
    });
    let done=0;
    const attach=db.prepare('INSERT OR IGNORE INTO members(library,file) VALUES(?,?)');
    const lookup=db.prepare('SELECT stamp FROM files WHERE file=?');
    for (const file of files.values()) {
      if (cancelled()) return;
      try {
        const stat=fs.lstatSync(file);
        if (!stat.isFile() || stat.size>16*1024*1024 || key(fs.realpathSync(file))!==key(file)) throw Error();
        const stamp=[stat.size,stat.mtimeMs,stat.ctimeMs].join('/');
        const changed=rebuild || lookup.get(file)?.stamp!==stamp;
        const doc=changed ? await readDocument(file) : null;
        if (cancelled()) return;
        this.transaction(()=>{
          if (doc) this.index(file,stamp,doc,rebuild);
          attach.run(id,file);
        });
      } catch {
        if (cancelled()) return;
        failures.push(file);
        unlink.run(id,file);
      }
      progress({done:++done,total:files.size,failed:failures.length});
      if (!(done%8)) await yieldTask();
    }
    if (!cancelled()) {
      this.purge();
      db.prepare('UPDATE libraries SET updated=?,failures=? WHERE id=?')
        .run(Date.now(),JSON.stringify(failures.slice(0,100)),id);
    }
  }
  scope(ids) {
    if (!Array.isArray(ids)||!ids.length||ids.length>100) throw Error('请先选择知识库');
    for (const id of ids) this.library(id);
    return params(ids);
  }
  fileCount(ids) {
    return this.db.prepare('SELECT COUNT(DISTINCT file) AS n FROM members WHERE library IN ('+this.scope(ids)+')').get(...ids).n;
  }
  documents(ids,compact=false) {
    const length=compact?'0':'sum(length(c.body))';
    return this.db.prepare(`SELECT f.file,f.rev,length(f.summary)>0 summarized,count(c.id) chunks,${length} chars
      FROM files f LEFT JOIN chunks c USING(file)
      WHERE f.file IN (SELECT file FROM members WHERE library IN (`+this.scope(ids)+`)) GROUP BY f.file ORDER BY f.file`)
      .all(...ids).map(row=>({...row,name:path.basename(row.file)}));
  }
  decorate(row,query='') {
    const {file,body,start}=row;
    const match=[query,...terms(query,true).sort((a,b)=>b.length-a.length)]
      .find(s=>s && body.toLowerCase().includes(s.toLowerCase()));
    const offset=match?body.toLowerCase().indexOf(match.toLowerCase()):0;
    const text=match?body.slice(offset,offset+match.length):body.split('\n')[0].slice(0,100);
    return {...row,name:path.basename(file),from:start+offset,to:start+offset+text.length,text};
  }
  search({ids,query,expansion='',limit=36}) {
    this.scope(ids);
    const q=query.trim().slice(0,512);
    return retrieve(this.db,ids,q,expansion.slice(0,512),bound(limit,100),this.adapters).map(row=>this.decorate(row,q));
  }
  detail({ids,file}) {
    const doc=this.db.prepare(`SELECT outline,summary,rev FROM files WHERE file=? AND file IN
      (SELECT file FROM members WHERE library IN (`+this.scope(ids)+'))').get(file,...ids);
    if (!doc) throw Error('文件内容已变化，请重新搜索。');
    return {...doc,outline:JSON.parse(doc.outline)};
  }
  async verify(ids,file,rev) {
    const detail=this.detail({ids,file});
    if(file.startsWith('lulu-index://')&&(!rev||rev===detail.rev))return;
    if ((rev && rev!==detail.rev) || key(fs.realpathSync(file))!==key(file) ||
        fs.statSync(file).size>16*1024*1024 || (await readDocument(file)).revision!==detail.rev ||
        this.detail({ids,file}).rev!==detail.rev)
      throw Error('文件内容已变化，请重新搜索。');
  }
  async read({ids,file,offset=0,rev}) {
    await this.verify(ids,file,rev);
    return this.db.prepare('SELECT * FROM chunks WHERE file=? ORDER BY start LIMIT 16 OFFSET ?')
      .all(file,bound(offset,1000000)).map(row=>this.decorate(row));
  }
  async evidence({ids,rows,query,adjacent=true}) {
    const pins=this.scope(ids);
    const get=this.db.prepare('SELECT * FROM chunks WHERE id=? AND EXISTS (SELECT 1 FROM members m WHERE m.file=chunks.file AND m.library IN ('+pins+'))');
    const next=this.db.prepare('SELECT * FROM chunks WHERE file=? AND start>? ORDER BY start LIMIT 1');
    const seen=new Set(), verified=new Set(), results=[];
    for (const id of rows.slice(0,16)) {
      const c=get.get(id,...ids);
      if (!c || seen.has(c.id)) continue;
      if (!verified.has(c.file)) {
        await this.verify(ids,c.file);
        verified.add(c.file);
      }
      results.push(this.decorate(c,query));
      seen.add(c.id);
      if (!adjacent) continue;
      const sibling=next.get(c.file,c.start);
      if (sibling && !seen.has(sibling.id) && c.heading &&
          (sibling.heading===c.heading||sibling.heading.startsWith(c.heading+' › '))) {
        results.push(this.decorate(sibling,query));
        seen.add(sibling.id);
      }
    }
    if (results.some(c=>!get.get(c.id,...ids))) throw Error('文件内容已变化，请重新搜索。');
    return results;
  }
  summarize({ids,file,rev,summary}) {
    if (this.detail({ids,file}).rev!==rev || typeof summary!=='string') throw Error('文件内容已变化，请重新搜索。');
    const db=this.db;
    this.transaction(()=>{
      const value=summary.trim().slice(0,1600);
      db.prepare('UPDATE files SET summary=? WHERE file=?').run(value,file);
      const {metadata}=db.prepare('SELECT metadata FROM files WHERE file=?').get(file);
      const first=db.prepare('SELECT * FROM chunks WHERE file=? ORDER BY start LIMIT 1').get(file);
      if (!first) return;
      db.prepare('DELETE FROM fts WHERE rowid=?').run(first.id);
      db.prepare('INSERT INTO fts(rowid,filename,heading,body,summary) VALUES(?,?,?,?,?)')
        .run(first.id,words(path.basename(file)+' '+path.basename(path.dirname(file))+' '+metadata),
          words(first.heading),words(first.body),words(value));
    });
  }
  close() {this.db.close();}
}
