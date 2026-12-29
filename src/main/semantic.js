import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {setImmediate as pause} from 'node:timers/promises';
const hash=text=>createHash('sha256').update(text).digest('hex');
const pins=ids=>ids.map(()=>'?').join(',');
export function semanticText(c) {
  // Preserve original offsets for citations. Only sanitize the embedding view.
  const text=c.body.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/<img\b[^>]*>/gi,s=>s.match(/\balt=["']([^"']*)/i)?.[1]||' ')
    .replace(/^\s*\x60{3}mermaid\b([\s\S]*?)\x60{3}/gm,(_,graph)=>graph.replace(/[-=.]+>|[()[\]{}]/g,' '))
    .replace(/^\s*\|?[-: ]+\|[-: |]+$/gm,'').replace(/\s+/g,' ').trim();
  return [c.metadata,c.heading,text].filter(Boolean).join('\n')||' ';
}
export function cacheDB(dir){
  mkdirSync(dir,{recursive:true});
  const db=new DatabaseSync(path.join(dir,'vectors-v1.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;'+
    'CREATE TABLE IF NOT EXISTS vectors(space TEXT,digest TEXT,data BLOB NOT NULL,PRIMARY KEY(space,digest)) WITHOUT ROWID;'+
    'CREATE TABLE IF NOT EXISTS live(library TEXT PRIMARY KEY,space TEXT);');
  return db;
}
export function spaceOf(m){return hash('lulu-v1:'+m.fingerprint);}
const normalized=row=>row instanceof Float32Array?row:Float32Array.from(Object.values(row));
export function similarity(bytes,q) {
  const data=bytes.byteOffset%4?new Float32Array(Uint8Array.from(bytes).buffer):new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
  if(!q.length||data.length%q.length)return -Infinity;
  let best=-Infinity;
  for(let i=0;i<data.length;i+=q.length){
    let dot=0;
    for(let j=0;j<q.length;j++)dot+=data[i+j]*q[j];
    if(Number.isFinite(dot))best=Math.max(best,dot);
  }
  return best;
}
export function fuse(lex,groups,mode,limit){
  const rows=new Map();
  for(const [index,row] of lex.entries()){
    if(mode==='semantic'&&groups.length)break;
    rows.set(row.id,{...row,keywordRank:index+1,fusion:1/(60+index)});
  }
  for(const group of groups)for(const [index,item] of group.entries()){
    const row=rows.get(item.id)||{...item,fusion:0};
    if(!row.semanticRank||row.semanticRank>index+1){
      row.fusion+=1/(60+index)-(row.semanticRank?1/(59+row.semanticRank):0);
      row.semanticRank=index+1;row.similarity=item.similarity;
    }
    rows.set(row.id,row);
  }
  const unique=new Set();
  return [...rows.values()].sort((a,b)=>b.fusion-a.fusion||a.id-b.id).filter(row=>{
    const key=row.heading+'\n'+row.body;
    if(unique.has(key))return false;
    unique.add(key);return true;
  }).slice(0,limit);
}
export class Semantic {
  constructor(store,infer,notify){
    this.store=store;this.infer=infer;this.notify=notify;
    this.jobs=new Map();this.stats=new Map();this.cache=new Map();
    this.hot=new Map();this.hotBytes=0;
  }
  configure(cfg) {
    const previous=this.cfg;
    const moved=previous?.index!==cfg.index;
    if(moved){
      this.db?.close();this.db=null;
      this.hot.clear();this.hotBytes=0;
    }
    this.cfg=cfg;
    for(const lib of this.store.list()){
      const id=lib.id;
      const before=this.model(id,previous),now=this.model(id);
      // Reranking, guard and presentation preferences never invalidate vectors.
      if(!moved&&before?.fingerprint===now?.fingerprint&&before?.key===now?.key&&
         (this.jobs.has(id)||this.stats.get(id)?.ready||!now))continue;
      if(this.jobs.has(id))this.notify(id,null);
      this.cancel(id);
      this.stats.delete(id);
      if(!now)continue;
      if(lib.paused||lib.detached)this.bindCached(lib);
      else this.schedule(id);
    }
  }
  // A snapshot has no authorized source. Reuse a complete local cache only,
  // without sending any restored document to a service or resuming a paused job.
  bindCached(lib){
    const model=this.model(lib.id);
    if(!model||model.provider)return;
    try{
      const db=this.database(),space=spaceOf(model);
      const has=db.prepare('SELECT 1 FROM vectors WHERE space=? AND digest=?');
      const rows=this.rows([lib.id]);
      if(!rows.length||!rows.every(c=>has.get(space,hash(semanticText(c)))))return;
      db.prepare('INSERT OR REPLACE INTO live VALUES(?,?)').run(lib.id,space);
      this.stats.set(lib.id,{ready:true,total:rows.length,done:rows.length,reused:rows.length,ms:0});
    }catch{this.stats.set(lib.id,{failed:true});}
  }
  database(){return this.db??=cacheDB(this.cfg.index);}
  model(id,cfg=this.cfg) {
    const m=cfg?.models.find(m=>m.kind==='embedding'&&m.key===(cfg.overrides[id]||cfg.embedding));
    return m?.provider&&this.store.library(id).detached?null:m;
  }
  effective(id){
    const chosen=this.model(id);
    if(!chosen)return {};
    const live=this.database().prepare('SELECT space FROM live WHERE library=?').get(id)?.space;
    const old=this.cfg.models.find(x=>x.kind==='embedding'&&spaceOf(x)===live);
    const building=this.jobs.has(id),failed=this.stats.get(id)?.failed;
    // Preserve the previous local index until its replacement is committed.
    const model=old&&!old.provider&&(building||failed)?old:chosen;
    return {model,ready:spaceOf(model)===live};
  }
  describe(lib){
    const cfg=this.cfg;
    if(!cfg)return {};
    let current;
    try{current=this.effective(lib.id);}catch{current={};}
    const ranker=cfg.models.find(x=>x.kind==='rerank'&&x.key===cfg.rerank);
    const summary=m=>m&&({name:m.name||m.key,remote:!!m.provider,endpoint:m.endpoint});
    const key=cfg.overrides[lib.id]||cfg.embedding;
    return {mode:cfg.mode,rank:cfg.rank,off:key==='off',configured:!!key&&key!=='off',
      embedding:summary(current.model),ready:!!current.ready,building:this.jobs.has(lib.id),
      ranker:summary(lib.detached&&ranker?.provider?null:ranker)};
  }
  rows(ids){
    return this.store.db.prepare('SELECT c.*,f.metadata FROM chunks c JOIN files f USING(file) WHERE c.file IN (SELECT file FROM members WHERE library IN ('+pins(ids)+')) ORDER BY c.id').all(...ids);
  }
  cancel(id){this.jobs.delete(id);if(!this.stats.get(id)?.ready)this.stats.delete(id);}
  schedule(id){
    this.cancel(id);
    const m=this.model(id);
    if(!m)return;
    const job={};this.jobs.set(id,job);
    const run=async()=>{
      if(this.jobs.get(id)!==job)return;
      try{await this.build(id,m,job);}
      catch{if(this.jobs.get(id)===job)this.stats.set(id,{...this.stats.get(id),failed:true});}
      if(this.jobs.get(id)===job){this.jobs.delete(id);this.notify(id,null);}
    };
    this.queue=(this.queue||Promise.resolve()).then(run,run);
  }
  async build(id,m,job){
    const db=this.database(),space=spaceOf(m),cfg=this.cfg,start=Date.now();
    const records=this.rows([id]),missing=new Map();
    const has=db.prepare('SELECT 1 FROM vectors WHERE space=? AND digest=?');
    for(const row of records){
      const text=semanticText(row),digest=hash(text);
      if(!has.get(space,digest))missing.set(digest,{text,file:path.basename(row.file)});
    }
    const items=[...missing],write=db.prepare('INSERT OR IGNORE INTO vectors VALUES(?,?,?)');
    const total=items.length;
    let last=0;
    for(let n=0;n<total;n+=cfg.batch){
      if(this.jobs.get(id)!==job)return;
      const batch=items.slice(n,n+cfg.batch);
      const state={semantic:true,total,done:n,file:batch[0][1].file,eta:n?Math.ceil((Date.now()-start)*(total-n)/n/1000):null};
      this.stats.set(id,state);
      if(Date.now()-last>=200){this.notify(id,state);last=Date.now();}
      const out=await this.infer({...m,texts:batch.map(([,x])=>x.text),background:true});
      if(this.jobs.get(id)!==job)return;
      db.exec('BEGIN IMMEDIATE');
      try{
        for(let i=0;i<out.length;i++){
          const windows=out[i].map(normalized);
          if(!windows.length||windows.some(v=>v.length!==m.dimensions||!v.every(Number.isFinite)))throw Error();
          write.run(space,batch[i][0],Buffer.concat(windows.map(v=>Buffer.from(v.buffer,v.byteOffset,v.byteLength))));
        }
        db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');throw e;}
      await pause();
    }
    if(this.jobs.get(id)!==job)return;
    db.prepare('INSERT OR REPLACE INTO live VALUES(?,?)').run(id,space);
    this.stats.set(id,{ready:true,total:records.length,done:records.length,reused:records.length-total,ms:Date.now()-start});
  }
  info(clean=false){
    if(!this.cfg)return {};
    const db=this.database();
    if(clean&&!this.jobs.size){
      const keep=new Set(),libraries=this.store.list();
      const active=new Set(libraries.map(lib=>lib.id));
      const forget=db.prepare('DELETE FROM live WHERE library=?');
      for(const {library} of db.prepare('SELECT library FROM live').all())if(!active.has(library))forget.run(library);
      this.hot.clear();this.hotBytes=0;
      for(const lib of libraries){
        const spaces=[this.model(lib.id)&&spaceOf(this.model(lib.id)),db.prepare('SELECT space FROM live WHERE library=?').get(lib.id)?.space].filter(Boolean);
        for(const c of this.rows([lib.id]))for(const space of spaces)keep.add(space+hash(semanticText(c)));
      }
      const del=db.prepare('DELETE FROM vectors WHERE space=? AND digest=?');
      for(const row of db.prepare('SELECT space,digest FROM vectors').all())if(!keep.has(row.space+row.digest))del.run(row.space,row.digest);
      db.exec('VACUUM');
    }
    return {...db.prepare('SELECT COUNT(*) count,COALESCE(SUM(length(data)),0) bytes FROM vectors').get(),
      libraries:Object.fromEntries(this.stats),running:this.jobs.size};
  }
  nearest(space,ids,q,limit){
    // Membership always comes from SQLite. Immutable chunk IDs let us reuse vectors
    // after line shifts, without retaining file paths or Markdown text in memory.
    const rows=this.store.db.prepare('SELECT id FROM chunks WHERE file IN (SELECT file FROM members WHERE library IN ('+pins(ids)+'))').all(...ids);
    const select=this.store.db.prepare('SELECT c.*,f.metadata FROM chunks c JOIN files f USING(file) WHERE c.id=?');
    const read=this.database().prepare('SELECT data FROM vectors WHERE space=? AND digest=?');
    const top=[];
    for(const {id} of rows){
      const key=space+':'+id;
      let bytes=this.hot.get(key);
      if(!bytes){
        bytes=read.get(space,hash(semanticText(select.get(id))))?.data;
        if(!bytes)continue;
        if(this.hotBytes+bytes.length<=64*1024*1024){this.hot.set(key,bytes);this.hotBytes+=bytes.length;}
      }
      const score=similarity(bytes,q);
      if(!Number.isFinite(score)||top.length===limit&&score<=top.at(-1).similarity)continue;
      top.push({id,similarity:score});top.sort((a,b)=>b.similarity-a.similarity);
      if(top.length>limit)top.pop();
    }
    return top.map(r=>({...select.get(r.id),similarity:r.similarity}));
  }
  async search(input,cancelled=()=>false){
    const cfg=this.cfg,query=input.query.trim().slice(0,512),ids=[...new Set(input.ids)];
    const start=performance.now(),mode=input.mode||cfg?.mode||'keyword',warnings=[];
    const limit=Math.min(100,Math.max(1,input.limit||36));
    const lex=this.store.search({...input,query,limit:Math.max(limit,cfg?.top||0)});
    const keywordMs=performance.now()-start;
    const groups=[],spaces=new Map(),models=[],covered=new Set();
    const check=()=>{if(this.cfg!==cfg||cancelled())throw Error('文件内容已变化，请重新搜索。');};
    if(query&&cfg&&mode!=='keyword'){
      for(const id of ids){
        try{
          const {model:m,ready}=this.effective(id);
          if(!m||!ready){
            const choice=cfg.overrides[id]||cfg.embedding;
            if(choice!=='off'&&(choice||mode==='semantic'||input.mode==='hybrid'))warnings.push('index');
            continue;
          }
          const key=spaceOf(m);
          if(!spaces.has(key))spaces.set(key,{m,ids:[]});
          spaces.get(key).ids.push(id);
        }catch{warnings.push('index');}
      }
      // Semantic-only searches do not consume lexical hits. Include expansion
      // terms in the embedding so a second pass actually changes the query.
      const vectorQuery=mode==='semantic'&&input.expansion?query+'\n'+input.expansion.slice(0,240):query;
      for(const [space,group] of spaces)try{
        check();
        const cacheKey=space+hash(vectorQuery);
        let q=this.cache.get(cacheKey);
        if(!q){
          q=normalized((await this.infer({...group.m,texts:[vectorQuery],queryOnly:true}))[0][0]);
          check();
          if(q.length!==group.m.dimensions||!q.every(Number.isFinite))throw Error('embedding');
          if(this.cache.size>=80)this.cache.delete(this.cache.keys().next().value);
          this.cache.set(cacheKey,q);
        }
        const hits=this.nearest(space,group.ids,q,cfg.top);
        if(hits.length){groups.push(hits);models.push(group.m.name||group.m.key);for(const id of group.ids)covered.add(id);}
      }catch{warnings.push('embedding');}
      if(!groups.length&&warnings.length)warnings.push('keyword');
    }
    const semanticMs=performance.now()-start-keywordMs;
    check();
    const missing=ids.filter(id=>!covered.has(id));
    const mixed=mode==='semantic'&&groups.length&&missing.length;
    const effective=groups.length?(mixed?'hybrid':mode):'keyword';
    // A semantic search spanning keyword-only libraries must still cover them.
    const keywordRows=mixed?this.store.search({...input,ids:missing,query,limit:Math.max(limit,cfg.top)}):lex;
    let rows=groups.length?fuse(keywordRows,groups,effective,Math.max(limit,cfg.top)):lex;
    const candidates=rows.length,fusedAt=performance.now();
    let ranked=false,ranker,rankCount=0;
    if((input.localRank??cfg?.rank)&&rows.length){
      try{
        const m=cfg.models.find(x=>x.kind==='rerank'&&x.key===cfg.rerank);
        if(!m||m.provider&&ids.some(id=>this.store.library(id).detached))throw Error();
        const top=rows.slice(0,cfg.rerankCount);
        rankCount=top.length;
        const scores=await this.infer({...m,query,texts:top.map(semanticText)});
        if(!scores||scores.length!==top.length||!scores.every(Number.isFinite))throw Error('rerank');
        if(this.cfg!==cfg)throw Error();
        const sorted=top.map((r,i)=>({...r,logit:scores[i]})).sort((a,b)=>b.logit-a.logit);
        rows=sorted.concat(rows.slice(top.length));ranked=true;ranker=m.name||m.key;
      }catch{warnings.push('rerank');}
    }
    check();
    const finished=performance.now(),ms=finished-start;
    const result=rows.slice(0,limit).map(r=>this.store.decorate(r,query));
    const weak=!result.length||(!lex.length&&!result.some(row=>row.logit>0))||
      (ranked&&result.every(row=>row.logit!=null&&row.logit<0));
    return {rows:result,warnings:[...new Set(warnings)],weak,mode:effective,ranked,guard:cfg?.guard||'ask',
      final:cfg?.final||8,ms,keywordMs,semanticMs,rankMs:finished-fusedAt,
      metrics:{keyword:keywordRows.length,semantic:groups.reduce((n,list)=>n+list.length,0),models,
        candidates,fusionMs:fusedAt-start-keywordMs-semanticMs,ranker,rankCount}};
  }
}
