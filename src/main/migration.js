import path from 'node:path';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {readBundle,writeBundle,validate} from './backup-file.js';
import {documentPath,writeHistory,restoreHistory} from './history-backup.js';
import {knowledgeSnapshot,restoreKnowledge} from './knowledge-backup.js';
import {readAssets,writeAssets} from './model-migration.js';
import {extractFiles,inventory} from './migration-files.js';

import {checkRecord} from './conversation-store.js';

const chunk=4*1024*1024;
export function writeChats(write,groups,records=[]) {
  for(const {turns,...profile} of groups) {
    write({...profile,count:turns.length});
    for(const turn of turns)write(turn);
  }
  for(const row of records) {
    const bytes=Buffer.from(JSON.stringify(row));
    validate(bytes.length<=256*1024**2);
    write({size:bytes.length});
    for(let i=0;i<bytes.length;i+=chunk)write(bytes.subarray(i,i+chunk));
  }
}
export function readChats(reader,header,skip=false) {
  validate(Number.isSafeInteger(header.models)&&header.models>=0&&header.models<=20);
  const result=[];
  let read=0;
  for(let i=0;i<header.models;i++) {
    const {id,kind,model,endpoint,count}=reader.json();
    validate(Number.isSafeInteger(count)&&count>0&&[id,kind,model,endpoint].every(s=>typeof s==='string'));
    const turns=[];
    for(let j=0;j<count;j++) {
      const turn=reader.json();
      validate(typeof turn.question==='string'&&typeof turn.answer==='string');
      if(!skip)turns.push(turn);
      read++;
    }
    result.push({id,kind,model,endpoint,turns});
  }
  const count=header.libraryCount??0;
  validate(Number.isSafeInteger(count)&&count>=0);
  const records=[];
  for(let i=0;i<count;i++) {
    const {size}=reader.json();
    validate(Number.isSafeInteger(size)&&size>0&&size<=256*1024**2);
    const parts=[];
    for(let j=0;j<size;j+=chunk) {
      const bytes=reader.bytes(chunk);
      validate(bytes.length===Math.min(size-j,chunk));
      if(!skip)parts.push(bytes);
    }
    if(!skip) {
      const row=checkRecord(JSON.parse(Buffer.concat(parts).toString()));
      read+=row.turns?.length||0;
      records.push(row);
    }
  }
  if(!skip||!count)validate(read===header.turns);
  result.records=records;
  return result;
}

// The knowledge worker owns the live watchers. Attach its local database
// only for the duration of the worker's consistent export or import transaction.
function attached(store,kind,fn) {
  if(kind==='files')return fn();
  const file=path.resolve(store.resources,'../../knowledge.sqlite');
  store.db.prepare('ATTACH DATABASE ? AS kb').run(file);
  try {return fn();}
  finally {store.db.exec('DETACH DATABASE kb');}
}
export function exportMigration(store,p) {
  const {target,kind,password,header,chats}=p;
  return writeBundle(target,kind,password,write=>attached(store,kind,()=>store.tx(()=>{
    const index=kind!=='files'&&knowledgeSnapshot(store.db);
    let files;
    if(kind!=='knowledge') {
      try {files=inventory({...p,profile:path.resolve(store.resources,'../..')},index?.sources);}
      catch(e) {
        if(['EACCES','EPERM','ENOENT','ENOTDIR'].includes(e.code))throw Error('请检查工作区和临时文件是否可读取');
        throw e;
      }
    }
    const info={files:files?.meta.files,skipped:files?.meta.skipped,...index?.info};
    if(kind==='all') {
      info.docs=store.docs().length;
      info.count=store.db.prepare('SELECT count(*) n FROM versions').get().n;
    }
    write({...header,...info});
    writeChats(write,chats,p.records);
    files?.write(write);
    if(kind==='all')writeHistory(store,write);
    if(index)index.write(write);
    if(index&&p.assets)writeAssets(store.db,write,p.assets);
    return info;
  })));
}

function workspaceWriter(store,mounted) {
  const file=path.resolve(store.resources,'../../workspaces.json');
  const original=fs.existsSync(file)?fs.readFileSync(file):null;
  const entries=original?JSON.parse(original.toString().replace(/^\uFEFF/,'')):[];
  validate(Array.isArray(entries));
  let published=false;
  function replace(data) {
    const tmp=file+'.'+randomUUID()+'.tmp';
    try {
      fs.writeFileSync(tmp,data,{flag:'wx',mode:0o600});
      fs.renameSync(tmp,file);
    } finally {if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
  }
  return {
    publish() {
      if(!mounted.length)return;
      // Avoid discarding another window's changes while extracting large files.
      const current=fs.existsSync(file)?fs.readFileSync(file):null;
      if(original?!current?.equals(original):current)throw Error('文件内容已变化，请重试');
      replace(JSON.stringify([...entries,...mounted],null,2));published=true;
    },
    rollback() {
      if(!published)return;
      if(original)replace(original);else fs.unlinkSync(file);
    },
  };
}

export function importMigration(store,{source,password,token,kind,directory,folderName,vectorDir},settings,pathKey) {
  return readBundle(source,kind,password,reader=>{
    validate(token===reader.token);
    const header=reader.json();
    readChats(reader,header,true);
    const prior={config:store.config,excluded:store.excluded};
    let root,workspaces;
    try {
      const result={};
      let files;
      if(kind!=='knowledge') {
        if(folderName) {
          validate(/^Lulu MD-[a-f0-9-]{36}$/.test(folderName));
          const proposed=path.join(directory,folderName);
          fs.mkdirSync(proposed);
          root=proposed;
        }else root=fs.mkdtempSync(path.join(directory,'Lulu MD-'));
        files=extractFiles(reader,root);
        validate(files.files===header.files);
        workspaces=workspaceWriter(store,files.mounted);
        result.files={root,mounted:files.mounted,loose:files.loose,count:files.files};
      }
      attached(store,kind,()=>{
        const restoreIndex=()=>{
          result.knowledge=restoreKnowledge(store.db,reader,files);
          if(header.assets)readAssets(reader,header,root,vectorDir);
          validate(result.knowledge.libraries===header.libraries&&result.knowledge.indexed===header.indexed);
        };
        if(kind==='all') {
          const {config,excluded}=header.history;
          const clean=settings(config,true);
          validate(Object.keys(store.config).every(k=>k in clean)&&Array.isArray(excluded)&&excluded.every(documentPath));
          result.history=restoreHistory(store,reader,token,settings,pathKey,{
            map:files.map,config:clean,excluded,restoreIndex,
            commit(combined) {
              store.configure(clean,[...combined.values()],true);
              workspaces.publish();
            },
          });
        } else if(kind==='knowledge')store.tx(()=>{restoreIndex();reader.end();});
        else {reader.end();workspaces.publish();}
      });
      return result;
    } catch(e) {
      store.config=prior.config;store.excluded=prior.excluded;
      workspaces?.rollback();
      // Only the previously nonexistent private child may be removed on failure.
      if(root&&path.dirname(root)===path.resolve(directory)&&path.basename(root).startsWith('Lulu MD-'))
        fs.rmSync(root,{recursive:true,force:true});
      throw e;
    }
  });
}
