import {KnowledgeStore} from '../src/main/knowledge-store.js';
import {terms} from '../src/main/knowledge-text.js';
import {Semantic} from '../src/main/semantic.js';
import {install,packs} from '../src/main/model-pack.js';
import {runLocal} from '../src/main/model-runtime.js';
import fs from 'node:fs';
import path from 'node:path';
// Args: PoC folder with results/data.json and questions.tsv, directory of verified release ZIPs.
// Use an AVX2 CPU on x64. The staged files are owned by this benchmark.
if(!process.argv[3])throw Error('Usage: node scripts/benchmark-retrieval.mjs <PoC> <model ZIP directory>');
const root=process.argv[2],mdir=process.argv[3],dir=fs.mkdtempSync(path.resolve('build-output/quality-'));
try{
const corpus=JSON.parse(fs.readFileSync(path.join(root,'results/data.json'))).filter(r=>r.source.endsWith('cn'));
const qs=fs.readFileSync(path.join(root,'questions.tsv'),'utf8').trim().split(/\r?\n/).map(s=>s.split('|'));
const models=[];
for(const pack of packs.filter(m=>m.id.startsWith('bge-')||m.kind==='rerank'&&m.arch===process.arch)){
  models.push(await install(path.join(dir,'models'),path.join(mdir,pack.url.split('/').at(-1)),async()=>{}));
}
if(models.length!==2||!qs.length||!corpus.length)throw Error('Missing benchmark inputs');
const kb=new KnowledgeStore(':memory:');
const id=kb.save({name:'PoC',sources:[dir]});
const file=kb.db.prepare("INSERT OR IGNORE INTO files(file,metadata) VALUES(?,'')");
const member=kb.db.prepare('INSERT OR IGNORE INTO members(library,file) VALUES(?,?)');
const chunk=kb.db.prepare('INSERT INTO chunks(file,start,line,last,heading,body) VALUES(?,0,1,1,?,?)');
const term=kb.db.prepare("INSERT INTO fts(rowid,filename,heading,body,summary) VALUES(?,?,?,?,'')");
const words=s=>terms(s).join(' ');
kb.transaction(()=>{for(const r of corpus){
  const f=r.source+'/'+r.path+'.md',heading=r.text.split('\n')[0];
  file.run(f);member.run(id,f);
  const {lastInsertRowid:n}=chunk.run(f,heading,r.text);
  term.run(n,words(path.basename(f)),words(heading),words(r.text));
}});
const sem=new Semantic(kb,async req=>(await runLocal({...req,threads:4,batch:8,spec:models.find(m=>m.key===req.key)})).output,()=>{});
sem.configure({models,embedding:models[0].key,rerank:models[1].key,batch:8,rerankCount:10,top:30,index:dir,overrides:{}});
await sem.queue; console.log(corpus.length,sem.info());
for(const [mode,localRank] of [['keyword',false],['semantic',false],['hybrid',false],['hybrid',true]]){
  const counts=[0,0,0],times=[];
  for(const [cat,fn,sec,query] of qs){
    sem.cache.clear();
    const {rows,ms,warnings}=await sem.search({ids:[id],mode,localRank,query,limit:10});
    if(warnings.length)throw Error(warnings.join());
    times.push(ms);
    const rank=rows.findIndex(x=>corpus[x.id-1].section===sec&&corpus[x.id-1].path.split('/').at(-1)===fn);
    if(rank===0)counts[0]++;
    if(rank>=0&&rank<5){counts[1]++;if(cat==='情境')counts[2]++;}
  }
  times.sort((a,b)=>a-b);
  console.log({mode,localRank,top1:counts[0],top5:counts[1],scenarioTop5:counts[2],p50:times[24],p95:times[47]});
}
sem.db.close();kb.close();

}finally{fs.rmSync(dir,{force:true,recursive:true});}
