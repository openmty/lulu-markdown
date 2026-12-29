import {VectorPool} from '../src/main/vector-pool.js';
import {RecallIndex} from '../src/shared/memory-search.js';
import {packVector,unpackVector} from '../src/shared/memory.js';
import {ConversationCatalog} from '../src/shared/conversation-catalog.js';
import {makeSession,options,persisted,within} from '../src/shared/conversations.js';
import {indexRecords,record,serviceKey} from '../src/shared/memory.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import {readDocument,replaceFile,writeDocument} from '../src/main/document-io.js';
import {searchFiles} from '../src/main/search-files.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {EventEmitter} from 'node:events';
import {WorkerChannel} from '../src/main/worker-channel.js';
import {memoryEngine} from '../src/main/memory-engine.js';
import {RendererIpc} from '../src/main/renderer-ipc.js';

test('desktop requests and notifications are limited to the current local editor frame',()=>{
  const file=path.resolve('some folder','编辑器.html');
  const frame={url:pathToFileURL(file).href};
  const sender={mainFrame:frame,isDestroyed:()=>false};
  const owner={webContents:sender,isDestroyed:()=>false};
  let win=owner,invoke,notify,calls=0;
  const ipc=new RendererIpc({handle:(_,fn)=>invoke=fn,on:(_,fn)=>notify=fn},()=>win,file);
  ipc.handle('save',(_,value)=>{calls++;return value;});
  ipc.on('changed',()=>calls++);
  const valid={sender,senderFrame:frame};
  assert.equal(invoke(valid,'ok'),'ok');
  notify(valid);
  const denied=event=>{
    assert.deepEqual(invoke(event),{ok:false});
    notify(event);
    assert.equal(calls,2);
  };
  denied({...valid,senderFrame:null});
  denied({...valid,senderFrame:{...frame}});
  denied({...valid,sender:{...sender}});
  frame.url='about:blank';
  denied(valid);
  frame.url=ipc.url;
  win=null;
  denied(valid);
  win={...owner,isDestroyed:()=>true};
  denied(valid);
  win={...owner,webContents:{...sender}};
  denied(valid);
  assert.equal(invoke({...valid,sender:win.webContents},'new'),'new');
});

class TestThread extends EventEmitter {
  messages=[];
  postMessage(data) { this.messages.push(structuredClone(data)); }
  terminate(){this.emit('exit',0);}
  respond(value){this.emit('message',{seq:this.messages.at(-1).seq,value});}
}

test('worker disconnect settles all outstanding requests, ignores stale replies and never replays writes',async()=>{
  const threads=[];
  let reply,disconnected=0;
  const channel=new WorkerChannel(()=>{
    const thread=new TestThread();
    threads.push(thread);
    return thread;
  },{failure:'unavailable',onEvent:(_,send)=>reply=send,onDisconnect:()=>disconnected++});
  const a=channel.request({action:'write'}),b=channel.request({action:'list'});
  const first=threads[0];
  first.emit('message',{inference:1});
  first.emit('error',Error('worker lost'));
  await Promise.all([assert.rejects(a,/unavailable/),assert.rejects(b,/unavailable/)]);
  assert.equal(channel.connected,false);
  const result=channel.request({action:'next'});
  first.emit('exit',1);
  first.emit('message',{seq:3,value:'stale'});
  reply({reply:1});
  assert.equal(disconnected,1);
  assert.deepEqual(threads[1].messages,[{action:'next',seq:3}]);
  threads[1].respond('ok');
  assert.equal(await result,'ok');
  await assert.rejects(channel.request({broken:()=>{}}),{name:'DataCloneError'});
  const pending=channel.request({});
  channel.close();
  await assert.rejects(pending,/unavailable/);
});

test('memory failure requires a full rebuild and an old update cannot tear down the replacement',async()=>{
  let thread;
  const engine=memoryEngine(null,()=>thread=new TestThread());
  const send=(op,extra={})=>engine({op,...extra},{memory:true});
  const update=()=>send('update',{drop:[],rows:[],full:true});
  const start=update();
  thread.respond(true);
  assert.ok(await start);
  thread.emit('exit',1);
  assert.deepEqual(await send('search'),{rebuild:true});
  assert.equal(await send('update',{drop:[],rows:[]}),false);
  const old=update();
  const latest=update();
  assert.equal(await old,null);
  thread.respond(true);
  assert.ok(await latest);
  const query=send('search');
  thread.respond({matches:['current']});
  assert.deepEqual(await query,{matches:['current']});
  await send('reset');
});

async function fixture(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'lulu-io-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  return dir;
}

test('concurrent writes through a directory alias cannot both replace the same revision',async t=>{
  const dir=await fixture(t);
  const real=path.join(dir,'real'),alias=path.join(dir,'alias');
  await fs.mkdir(real);
  await fs.symlink(real,alias,process.platform==='win32'?'junction':'dir');
  const file=path.join(real,'test.md');
  await fs.writeFile(file,'old');
  const {revision}=await readDocument(file);
  const changes=await Promise.all([writeDocument(file,'a',revision),writeDocument(path.join(alias,'test.md'),'b',revision)]);
  assert.equal(changes.filter(x=>x.ok).length,1);
  assert.equal(changes.find(x=>x.conflict).revision,(await readDocument(file)).revision);
  assert.deepEqual(await fs.readdir(real),['test.md']);
});

test('exclusive publication preserves a competing creation, including empty files',async t=>{
  const dir=await fixture(t);
  const file=path.join(dir,'new.md');
  const results=await Promise.all(['','正文','another'].map(text=>replaceFile(file,text,null)));
  assert.equal(results.filter(r=>r.ok).length,1);
  assert.equal(results.filter(r=>r.conflict).length,2);
  assert.deepEqual(await fs.readdir(dir),['new.md']);
});

test('content search skips binary and invalid UTF-8 files that cannot be opened',async t=>{
  const dir=await fixture(t);
  for(const [name,text] of [['ok.md','\uFEFFabc\r\nabc'],['nul.md','abc\0'],['bad.md',Buffer.from([97,98,99,255])]]){
    await fs.writeFile(path.join(dir,name),text);
  }
  const page=await searchFiles({query:'abc',mode:'content',roots:[dir]});
  assert.equal(page.skipped,2);
  assert.equal(page.total,2);
  assert.deepEqual(page.results[0].hits.map(x=>x.from),[0,4]);
});

test('recall checks the live passage, source revisions and privacy boundary before using a worker hit',()=>{
  const p=options(),scope={action:'ask',session:'other',boundary:''};
  const turn={id:'t',indexed:true,question:'项目验收标准',answer:'原始内容'};
  const row={...makeSession(),turns:[turn]};
  const [item]=indexRecords(row);
  const eligible=(session,more=[])=>new ConversationCatalog([session,...more]).permits(item,scope,p);
  assert.ok(eligible(row));
  assert.ok(!eligible({...row,turns:[{...turn,answer:'已修改'}]}));
  assert.ok(!eligible({...row,boundary:'/private'}));
  assert.ok(!eligible({...row,turns:[{...turn,noRecall:true}]}));
  const corrected=record('替换内容',{revisions:[{turnId:'t',source:row.id}]});
  assert.ok(!eligible(row,[corrected]));
  const catalog=new ConversationCatalog([row,corrected]);
  assert.deepEqual(catalog.vectorBatch({fingerprint:'x'},p,()=>true).map(([r])=>r.id),[corrected.id]);
  assert.ok(within('/','/foo'));
  assert.ok(!within('/foo','/foo2'));
});

test('vector and activity switches also cover alternative responses without changing the running chat',()=>{
  const alt={id:'a',vec:{key:'v'},activity:'private'};
  const s={turns:[{...alt,id:'b',alternatives:[alt]}]};
  const saved=persisted(s,false,false).turns[0];
  assert.deepEqual(saved,{id:'b',alternatives:[{id:'a'}]});
  assert.equal(persisted(s,true,true).turns[0].alternatives[0].vec.key,'v');
  assert.equal(alt.activity,'private');
});

test('real memory worker adds, searches and forgets records and rejects remote inference inside isolated boundaries',async t=>{
  const model={provider:'test',key:'x',kind:'embedding',fingerprint:'embedding-key'};
  const p=options();
  p.grants[serviceKey('embedding',model)]='allow';
  let calls=0;
  const engine=memoryEngine({ready:async()=>{},config:()=>({models:[model],embedding:'x'}),run:async()=>{calls++;return [];}});
  t.after(()=>engine({op:'reset'},p));
  const item=record('我喜欢简明的回答');
  const search=()=>engine({op:'search',scope:{query:'简明',action:'ask',session:'other'}},p);
  assert.ok(await engine({op:'update',full:true,drop:[],rows:[item]},p));
  assert.equal((await search()).matches[0].id,item.id);
  assert.ok(await engine({op:'update',drop:[item.id],rows:[]},p));
  assert.deepEqual((await search()).matches,[]);
  const query={op:'query',key:model.fingerprint,texts:['项目验收标准']};
  await engine({...query,boundary:'/private'},p);
  assert.equal(calls,0);
  await engine(query,p);
  assert.equal(calls,1);
});

test('dense vector blocks preserve exact scores across boundaries, model changes, replacement and deletion',()=>{
  const index=new RecallIndex(),key='local',p=options();
  const scope={action:'ask',query:'not-in-source',session:'next',boundary:''};
  const rows=Array.from({length:529},(_,i)=>{
    const values=Array.from({length:17},(_,d)=>Math.sin((i%121+1)*(d+5)));
    return {id:'h'+i,scope:'global',history:true,source:'s'+i,turnId:'t'+i,on:true,text:'独立记录',
      updated:Date.now(),vec:packVector(values,i%11?key:'other')};
  });
  index.update({rows});
  const replacement={...rows[1],source:'replacement',vec:rows[2].vec};
  index.update({rows:[replacement]});
  rows[1]=replacement;
  index.update({drop:['s1','s0','s12','s258','s528']});
  assert.equal(index.vectorized.size,525);
  assert.equal(index.rows.get('h1').m.source,'replacement');
  for(const i of [1,64,231,498]){
    const v=unpackVector(rows[i].vec);
    const norm=Math.hypot(...v);
    const vector=Float32Array.from(v,x=>x/norm);
    const {matches}=index.search({scope,key,p,vector,limit:600,threshold:.12});
    const found=new Map(matches.map(m=>[m.id,m.similarity]));
    for(const row of rows){
      const w=unpackVector(row.vec);
      const expected=w.reduce((sum,x,j)=>sum+x*vector[j],0)/Math.hypot(...w);
      if(!index.rows.has(row.id)||row.vec.key!==key||expected<=.12)assert.ok(!found.has(row.id));
      else assert.ok(Math.abs(found.get(row.id)-expected)<1e-9);
    }
  }
  index.update({drop:rows.map(r=>r.source)});
  assert.equal(index.rows.size+index.postings.size+index.owner.size+index.vectorized.size,0);
});

test('parallel search matches a serial scan, including revoked slots, repeated vectors, ties and a failed helper',async t=>{
  const pool=new VectorPool(2),broken=new VectorPool(1,()=>{throw Error('test unavailable');});
  t.after(()=>{pool.close();broken.close();});
  const serial=new RecallIndex(),parallel=new RecallIndex(pool);
  // Keep the age bonus constant between scans.
  const key='test',p=options(),updated=Date.now()+60000;
  const scope={action:'ask',session:'active',query:'missing',boundary:''};
  // Cross the worker threshold with a mix of duplicated and unique vectors.
  const rows=Array.from({length:33000},(_,i)=>({
    id:'t'+i,scope:'global',history:true,source:'s'+(i>>4),turnId:'a'+i,on:true,updated,text:'记忆样本',
    boundary:i%7===0?'/private':'',vec:packVector([1,i%13?.25:0,(i%127)/127,(i%17)/17],key),
  }));
  serial.update({rows});parallel.update({rows});
  const input={scope,p,key,vector:[1,0,0,0],threshold:.8,omit:['t1']};
  const expected=serial.search(input);
  assert.equal(expected.matches.length,30);
  assert.deepEqual(await parallel.search(input),expected);
  assert.ok(pool.channels.some(c=>c.connected));
  const drop=['s1','s4','s23'];
  serial.update({drop});parallel.update({drop});
  parallel.pool=broken;
  assert.deepEqual(await parallel.search(input),serial.search(input));
});
