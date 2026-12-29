import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import JSZip from 'jszip';
import {KnowledgeStore} from '../src/main/knowledge-store.js';
import {Semantic,cacheDB,semanticText,similarity,fuse} from '../src/main/semantic.js';
import {writeAssets,readAssets,assetPlan} from '../src/main/model-migration.js';
import {download,remote,serviceURL} from '../src/main/model-services.js';
import {install,inspect,names,packs,sha} from '../src/main/model-pack.js';
import {setNetwork} from '../src/main/network-policy.js';

async function scratch(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'lulu-vectors-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  return dir;
}
test('locked models, no outbound service on offline mode, no credentials in URLs',()=>{
  assert.equal(packs.length,4);
  for(const m of packs){
    assert.equal(m.files['model.onnx'].length,64);
    assert.equal(m.sha256.length,64);
    assert.equal(new URL(m.url).hostname,'github.com');
  }
  setNetwork({mode:'offline',origins:[]});
  assert.throws(()=>serviceURL(packs[0].url));
  assert.throws(()=>serviceURL('https://a:b@localhost/'));
  assert.throws(()=>serviceURL('file:///x'));
  assert.throws(()=>serviceURL('http://10.3.4.5:8080/v1'));
  setNetwork({mode:'intranet',origins:['http://10.3.4.5:8080']});
  assert.equal(serviceURL('http://10.3.4.5:8080/v1').pathname,'/v1');
  setNetwork({mode:'standard',origins:[]});
});
test('Markdown embedding view, best window similarity and RRF deduplication',()=>{
  const text=semanticText({body:'![流程](http://private/) <script>hidden</script> 表格',heading:'课程',metadata:'tags: md'});
  assert.match(text,/流程/);assert.doesNotMatch(text,/private|hidden/);
  assert.equal(similarity(new Uint8Array(new Float32Array([0,1,1,0]).buffer),[1,0]),1);
  const rows=[{id:1,body:'a'},{id:2,body:'b'}];
  assert.deepEqual(fuse(rows,[[rows[1],{id:3,body:'b'}]],'hybrid',5).map(x=>x.id),[2,1]);
});
test('valid import, tampering, extra executable, truncated ZIP and preservation of installed copy',async t=>{
  const dir=await scratch(t),root=path.join(dir,'models'),zip=new JSZip();
  const doc={...packs[0],id:'custom-test',files:{}};
  for(const name of names.slice(1)){zip.file(name,'content');doc.files[name]=sha('content');}
  zip.file('manifest.json',JSON.stringify(doc));
  const file=path.join(dir,'test.zip');
  const save=async()=>fs.writeFile(file,await zip.generateAsync({type:'nodebuffer'}));
  await save();
  const good=await install(root,file,async m=>assert.equal(m.official,false));
  zip.file('model.onnx','corrupt');await save();
  await assert.rejects(install(root,file,async()=>{}));
  zip.file('model.onnx','content');zip.file('index.js','throw Error()');await save();
  await assert.rejects(install(root,file,async()=>{}));
  await fs.writeFile(file,'bad');await assert.rejects(install(root,file,async()=>{}));
  assert.equal((await inspect(good.folder)).fingerprint,good.fingerprint);
});
test('resume, reuse, hybrid, multiple models, migration, missing runtime, scoped removal',async t=>{
  const dir=await scratch(t),file=path.join(dir,'sample.md');
  await fs.writeFile(file,'# 春天\n\n鲜花盛开\n\n# 软件\n\n恢复编辑前的内容');
  const kb=new KnowledgeStore(path.join(dir,'kb.db'));
  const id=kb.save({name:'A',sources:[file]});
  const second=kb.save({name:'B',sources:[file]});
  await kb.sync(id);await kb.sync(second);
  let calls=0,fail=false,cancel=true;
  const index=path.join(dir,'index');
  const cfg={index,mode:'hybrid',embedding:'a',rank:true,rerank:'r',top:10,rerankCount:5,batch:1,overrides:{[second]:'b'},
    models:['a','b','r'].map(key=>({key,kind:key==='r'?'rerank':'embedding',dimensions:2,fingerprint:key}))};
  const sem=new Semantic(kb,async data=>{
    if(fail)throw Error();
    if(data.kind==='rerank')return data.texts.map(v=>v.includes('软件')?3:-2);
    if(data.background)calls++;
    return data.texts.map(text=>[new Float32Array(text.includes('春天')?[0,1]:[1,0])]);
  },uid=>{if(cancel)sem.cancel(uid);});
  sem.configure(cfg);await sem.queue;
  assert.equal(sem.info().count,0);
  cancel=false;sem.configure(cfg);await sem.queue;
  assert.equal(sem.info().count,4);
  const prior=calls;sem.schedule(id);await sem.queue;assert.equal(prior,calls);
  const oldRows=sem.rows;
  let scans=0;
  sem.rows=function(ids){scans++;return oldRows.call(this,ids);};
  sem.configure({...cfg,guard:'strict',rank:false});await sem.queue;
  sem.configure(cfg);await sem.queue;
  assert.equal(scans,0,'changing rank and guard must not rescan a library');
  sem.rows=oldRows;
  const input={ids:[id,second],query:'回滚文章'};
  assert.equal(kb.fileCount(input.ids),1);
  const hit=await sem.search(input);
  assert.equal(hit.mode,'hybrid');assert.equal(hit.ranked,true);assert.equal(hit.rows[0].heading,'软件');
  assert.equal(hit.rows.length,2);
  assert.deepEqual(hit.metrics.models,['a','b']);
  assert.equal(hit.metrics.semantic,4);
  assert.equal(hit.metrics.candidates,2);
  assert.equal(hit.metrics.rankCount,2);
  assert.equal(hit.metrics.ranker,'r');
  assert.ok(hit.metrics.fusionMs>=0 && hit.rankMs>=0);
  assert.equal(sem.describe(kb.library(id)).embedding.name,'a');
  assert.equal(sem.describe(kb.library(second)).embedding.name,'b');
  await assert.rejects(sem.search(input,()=>true));
  const unranked=await sem.search({...input,localRank:false});
  assert.equal(unranked.ranked,false);
  assert.equal(unranked.metrics.rankCount,0);
  const expanded=await sem.search({...input,mode:'semantic',expansion:'春天',localRank:false});
  assert.equal(expanded.rows[0].heading,'春天');
  kb.db.prepare('ATTACH DATABASE ? AS kb').run(path.join(dir,'kb.db'));
  const records=[];
  writeAssets(kb.db,v=>records.push(v),assetPlan(cfg,[],kb.list(),true));
  kb.db.exec('DETACH DATABASE kb');
  const restored=path.join(dir,'restored');
  readAssets({json:()=>records.shift(),bytes:()=>records.shift(),end:()=>assert.equal(records.length,0)},{assets:[]},null,restored);
  const db=cacheDB(restored);assert.equal(db.prepare('select count(*) n from vectors').get().n,4);db.close();
  sem.configure({...cfg,overrides:{[second]:'off'}});
  assert.equal(sem.describe(kb.library(second)).off,true);
  const mixed=await sem.search({...input,mode:'semantic',query:'鲜花',localRank:false});
  assert.equal(mixed.mode,'hybrid');
  assert.ok(mixed.rows.some(hit=>hit.heading==='春天'&&hit.keywordRank));
  sem.configure(cfg);await sem.queue;
  sem.cache.clear();
  fail=true;
  const fallback=await sem.search({ids:[id],query:'鲜花'});
  assert.equal(fallback.mode,'keyword');assert.ok(fallback.warnings.includes('rerank'));
  assert.equal(fallback.rows[0].heading,'春天');
  kb.remove(second);await assert.rejects(sem.search(input));
  kb.remove(id);assert.equal(sem.info(true).count,0);sem.db.close();kb.close();
});
test('local HTTP adapters, output ordering, failure and resumable pinned downloads',async t=>{
  const dir=await scratch(t),target=path.join(dir,'test.part');
  const server=createServer(async(req,res)=>{
    if(req.url==='/signed'){res.writeHead(302,{Location:'/pack?signature=short-lived'});res.end();return;}
    if(req.url==='/pack'||req.url==='/pack?signature=short-lived'){
      const range=req.headers.range==='bytes=3-';
      res.writeHead(range?206:200,range?{'Content-Range':'bytes 3-5/6'}:{});
      res.end(range?'def':'abcdef');return;
    }
    if(req.url==='/redirect'){res.writeHead(302,{Location:'https://blocked.invalid/file'});res.end();return;}
    let data='';for await(const b of req)data+=b;
    const body=JSON.parse(data);
    if(body.model==='error'){res.writeHead(400);res.end();return;}
    res.end(JSON.stringify(body.documents?{results:[{index:1,relevance_score:0},{index:0,relevance_score:1}]}:
      req.url==='/ollama'?{embeddings:[[2,0],[0,2]]}:{data:[{index:1,embedding:[0,3]},{index:0,embedding:[3,0]}]}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close();setNetwork({mode:'standard',origins:[]});});
  const url='http://127.0.0.1:'+server.address().port;
  setNetwork({mode:'offline',origins:[]});
  const input={texts:['a','b'],query:'q'},spec={kind:'embedding',dimensions:2,model:'test',queryPrefix:'',passagePrefix:'',endpoint:url};
  for(const provider of ['openai','ollama']){
    const result=await remote({...spec,provider,endpoint:url+'/'+provider},'',input);
    assert.deepEqual([...result.output[0][0]],[1,0]);
  }
  assert.deepEqual((await remote({...spec,kind:'rerank'},'',input)).output,[1,0]);
  await assert.rejects(remote({...spec,model:'error'},'',input));
  const pack={url:url+'/pack',bytes:6,sha256:createHash('sha256').update('abcdef').digest('hex')};
  await fs.writeFile(target,'abc');
  await download(pack,target,undefined,()=>{},url+'/signed');
  assert.equal(await fs.readFile(target,'utf8'),'abcdef');
  await assert.rejects(download(pack,target,undefined,()=>{},url+'/redirect'));
  await assert.rejects(download({...pack,sha256:'bad'},target,undefined,()=>{}));
});
