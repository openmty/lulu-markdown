import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {validate} from './backup-file.js';
import {names,packs} from './model-pack.js';
import {cacheDB,semanticText,spaceOf} from './semantic.js';

const digest=v=>createHash('sha256').update(v).digest('hex');
const hash=/^[a-f0-9]{64}$/;
function selected(rows){
  return rows.map(({id,version})=>{
    const p=packs.find(x=>x.id===id&&x.version===version);
    validate(p);return p;
  });
}
// Append authenticated logical records after the knowledge snapshot. Never accept
// a database, executable, absolute path or unverified model from a backup.
export function writeAssets(db,write,plan){
  const {models,index,spaces}=plan;
  for(const [i,m] of selected(models).entries()){
    for(const name of names){
      const source=path.join(models[i].folder,name);
      const info=fs.lstatSync(source);
      validate(info.isFile()&&info.size<m.bytes);
      const bytes=fs.readFileSync(source);
      if(name==='manifest.json')validate(digest(bytes)===models[i].fingerprint);
      else validate(digest(bytes)===m.files[name]);
      write(bytes);
    }
  }
  const used=new Set();
  if(index&&spaces.length&&fs.existsSync(path.join(index,'vectors-v1.sqlite'))){
    const store=cacheDB(index);
    try{
      const vector=store.prepare('SELECT data FROM vectors WHERE space=? AND digest=?');
      const chunks=db.prepare('SELECT c.body,c.heading,f.metadata FROM kb.chunks c JOIN kb.files f USING(file) WHERE EXISTS(SELECT 1 FROM kb.members x WHERE x.file=c.file AND x.library=?)');
      for(const [id,space] of spaces)for(const c of chunks.iterate(id)){
        const key=digest(semanticText(c));
        if(used.has(space+key))continue;
        const row=vector.get(space,key);
        if(row){
          used.add(space+key);
          write({space,key});write(Buffer.from(row.data));
        }
      }
    }finally{store.close();}
  }
  write({end:true});
}
export function assetPlan(cfg,models,libs,include){
  const spaces=[];
  if(include)for(const lib of libs){
    const key=cfg.overrides[lib.id]||cfg.embedding;
    const m=cfg.models.find(item=>item.kind==='embedding'&&item.key===key);
    if(m)spaces.push([lib.id,spaceOf(m)]);
  }
  return {models,index:cfg.index,spaces};
}
export function readAssets(reader,header,root,index){
  if(!header.assets)return;
  validate(Array.isArray(header.assets)&&header.assets.length<=packs.length);
  if(header.assets.length)validate(root);
  for(const m of selected(header.assets)){
    const folder=path.join(root,'.lulu-models',m.id+'@'+m.version);
    fs.mkdirSync(folder,{recursive:true});
    for(const name of names){
      const data=reader.bytes(m.bytes);
      if(name==='manifest.json'){
        const {url,bytes,sha256,...spec}=m;
        validate(JSON.stringify(JSON.parse(data))===JSON.stringify(spec));
      }else validate(digest(data)===m.files[name]);
      fs.writeFileSync(path.join(folder,name),data,{flag:'wx'});
    }
  }
  let cache;
  try{
    while(true){
      const row=reader.json();if(row.end===true)break;
      validate(hash.test(row.space)&&hash.test(row.key));
      const data=reader.bytes(2*1024*1024);
      validate(data.length>0&&data.length%4===0&&new Float32Array(Uint8Array.from(data).buffer).every(Number.isFinite));
      if(!cache){cache=cacheDB(index);cache.exec('BEGIN IMMEDIATE');}
      cache.prepare('INSERT OR IGNORE INTO vectors VALUES(?,?,?)').run(row.space,row.key,data);
    }
    reader.end();
    cache?.exec('COMMIT');
  }finally{cache?.close();}
}
