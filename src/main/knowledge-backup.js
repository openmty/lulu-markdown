import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {validate} from './backup-file.js';
import {terms} from './knowledge-text.js';

const words=text=>terms(text).join(' ');
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const base=file=>file.split(/[\\/]/).at(-1);

// Logical rows only. Never open an imported SQLite file or run its schema.
export function knowledgeSnapshot(db) {
  const libraries=db.prepare('SELECT * FROM kb.libraries ORDER BY rowid').all().map(row=>({
    ...JSON.parse(row.spec),id:row.id,updated:row.updated,paused:!!row.paused,failures:JSON.parse(row.failures),
  }));
  const files=db.prepare('SELECT file,rev FROM kb.files WHERE EXISTS(SELECT 1 FROM kb.members m WHERE m.file=files.file)').all();
  const sources=new Map();
  for(const l of libraries)if(!l.detached)for(const root of l.sources) {
    if(!sources.has(root))sources.set(root,[]);
    for(const row of db.prepare('SELECT file,rev FROM kb.members JOIN kb.files USING(file) WHERE library=?').all(l.id)) {
      if(row.file===root||row.file.startsWith(root.replace(/[\\/]$/,'')+path.sep))sources.get(root).push(row);
    }
  }
  const info={libraries:libraries.length,indexed:files.length};
  return {info,sources:Array.from(sources,([root,documents])=>({root,documents})),write(write) {
    write({libraries,count:files.length});
    const doc=db.prepare('SELECT * FROM kb.files WHERE file=?');
    const chunks=db.prepare('SELECT start,line,last,heading,body FROM kb.chunks WHERE file=? ORDER BY start');
    const members=db.prepare('SELECT library FROM kb.members WHERE file=?');
    for(const {file} of files) {
      const rows=chunks.all(file);
      write({...doc.get(file),members:members.all(file).map(r=>r.library),count:rows.length});
      for(const row of rows)write(row);
    }
  }};
}

export function restoreKnowledge(db,reader,files) {
  const {libraries,count}=reader.json();
  validate(Array.isArray(libraries)&&natural(count));
  const targets=new Map(),existing=new Set(db.prepare('SELECT id FROM kb.libraries').all().map(r=>r.id));
  for(const lib of libraries) {
    validate(typeof lib.id==='string'&&!targets.has(lib.id)&&typeof lib.name==='string'&&lib.name.length<=80&&
      typeof lib.description==='string'&&typeof lib.exclude==='string'&&Array.isArray(lib.sources)&&lib.sources.length&&
      lib.sources.every(s=>typeof s==='string')&&natural(lib.updated));
    const id=existing.has(lib.id)?randomUUID():lib.id;
    existing.add(id);
    const sources=lib.detached?[]:lib.sources.map(s=>files?.map(s,true));
    targets.set(lib.id,{id,lib,sources,detached:!sources.length||sources.some(s=>!s)});
  }
  const add=db.prepare('INSERT OR IGNORE INTO kb.files(file,stamp,rev,metadata,outline,summary) VALUES(?,?,?,?,?,?)');
  const addChunk=db.prepare('INSERT INTO kb.chunks(file,start,line,last,heading,body) VALUES(?,?,?,?,?,?)');
  const addTerms=db.prepare('INSERT INTO kb.fts(rowid,filename,heading,body,summary) VALUES(?,?,?,?,?)');
  const memberships=[];
  for(let i=0;i<count;i++) {
    const row=reader.json();
    validate(typeof row.file==='string'&&Array.isArray(row.members)&&row.members.length&&row.members.every(id=>targets.has(id))&&
      natural(row.count)&&/^[a-f0-9]{64}$/.test(row.rev)&&typeof row.metadata==='string'&&typeof row.summary==='string'&&
      Array.isArray(JSON.parse(row.outline)));
    const mapped=!row.file.startsWith('lulu-index://')&&files?.map(row.file,true);
    const file=mapped||'lulu-index://'+randomUUID()+'/'+base(row.file);
    for(const id of row.members) {
      const target=targets.get(id);
      if(!mapped)target.detached=true;
      memberships.push([target.id,file]);
    }
    const fresh=add.run(file,'',row.rev,row.metadata,row.outline,row.summary).changes;
    const filename=words(base(file)+' '+base(path.dirname(file))+' '+row.metadata);
    for(let j=0;j<row.count;j++) {
      const c=reader.json();
      validate(natural(c.start)&&natural(c.line)&&natural(c.last)&&typeof c.heading==='string'&&typeof c.body==='string');
      if(fresh) {
        const result=addChunk.run(file,c.start,c.line,c.last,c.heading,c.body);
        addTerms.run(result.lastInsertRowid,filename,words(c.heading),words(c.body),j?'':words(row.summary));
      }
    }
  }
  const insert=db.prepare('INSERT INTO kb.libraries(id,spec,paused,updated,failures) VALUES(?,?,?,?,?)');
  const ids=[];
  for(const {id,lib,sources,detached} of targets.values()) {
    const {name,description,auto,exclude}=lib;
    const spec={name,description,auto:!!auto,exclude,sources:detached?lib.sources:sources,detached};
    insert.run(id,JSON.stringify(spec),Number(detached||lib.paused),lib.updated,
      JSON.stringify((lib.failures||[]).map(p=>files?.map(p)||p)));
    ids.push(id);
  }
  const member=db.prepare('INSERT INTO kb.members(library,file) VALUES(?,?)');
  for(const [id,file] of memberships)member.run(id,file);
  return {ids,libraryIds:Object.fromEntries([...targets].map(([old,{id}])=>[old,id])),libraries:ids.length,indexed:count,detached:[...targets.values()].filter(t=>t.detached).length};
}
