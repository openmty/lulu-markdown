import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {chatDefaults as p,options,makeSession,branch,persisted,planContext,modelKey,
  rootFor,shouldRemove,stats,costOf,chatAssociation,outsideAssociation} from '../src/shared/conversations.js';
import {visible,canRead,detect,propose} from '../src/shared/memory.js';
import {ConversationStore,legacySessions} from '../src/main/conversation-store.js';
import {readChats,writeChats} from '../src/main/migration.js';

const profile={id:'m1',model:'demo',kind:'ollama',endpoint:'http://localhost:11434'};
const session={...makeSession('document','C:/docs/note.md',profile),title:'Draft',
  turns:Array.from({length:12},(_,i)=>({id:'q'+i,question:'问题'+i,answer:'答案'+i}))};
const config={remember:true,options:p};
const memory={id:'m',updated:Date.now(),scope:'session',link:session.id,source:session.id,text:'写短句',on:true};

test('chat options distinguish zero from an invalid setting and leave room for output',()=>{
  assert.equal(options({rounds:'0'}).rounds,0);
  for(const rounds of [-1,null,101,1.2,''])assert.equal(options({rounds}).rounds,6);
  assert.equal(options({window:4096,reserve:5000}).reserve,3584);
  assert.equal(p.mode,'auto');assert.equal(p.follow,'hint');
});
test('automatic links use real document paths and the closest workspace without changing stored chats',()=>{
  const workspaces=[{rootPath:'C:/docs'},{rootPath:'C:/docs/spec'}];
  const file='C:/docs/spec/brief.md';
  const none={type:'free',link:''};
  assert.equal(p.start,'document');
  assert.equal(options({start:'free'}).start,'document');
  assert.equal(options({start:'none'}).start,'none');
  assert.deepEqual(chatAssociation(p.start,file,workspaces),{type:'document',link:file});
  assert.deepEqual(chatAssociation('workspace',file,workspaces),{type:'workspace',link:'C:/docs/spec'});
  assert.deepEqual(chatAssociation('workspace','D:/temp.md',workspaces),none);
  assert.deepEqual(chatAssociation('none',file,workspaces),none);
  assert.deepEqual(chatAssociation(p.start,undefined,workspaces),none);
  assert.equal(outsideAssociation(session,'c:\\DOCS\\note.md'),false);
  assert.equal(outsideAssociation(session,file),true);
  assert.equal(outsideAssociation({type:'workspace',link:'C:/docs'},file),false);
  assert.equal(outsideAssociation({type:'workspace',link:'C:/docs'},'C:/docs2/brief.md'),true);
  assert.equal(outsideAssociation(none,file),false);
});
test('context excludes opted-out turns, hidden history, old attachments and over-budget selections',()=>{
  const plan=fields=>planContext({session,p,...fields});
  assert.equal(plan({}).chosen.length,6);
  assert.ok(plan({}).summary);
  for(const fields of [{p:{...p,rounds:0}},{session:{...session,imported:true}},{knowledge:true}]) {
    const result=plan(fields);
    assert.equal(result.chosen.length,0);assert.equal(result.summary,'');
  }
  const once=plan({skip:['q9']});
  assert.deepEqual(once.chosen.map(m=>m.id),['q6','q7','q8','q10','q11']);
  assert.equal(once.summary,'');
  const selection='甲'.repeat(60000);
  assert.ok(plan({content:selection}).overflow);
  const summary=plan({session:{...session,summary:{text:'决定',last:'q10',manual:true}}});
  assert.equal(summary.summary,'决定');
  assert.deepEqual(summary.chosen.map(m=>m.id),['q11']);
  assert.equal(plan({p:{...p,compression:'off'}}).summary,'');
});
test('a branch cannot carry later turns, draft sources, reasoning or a stale summary',()=>{
  const a={...session,summary:{text:'future'},turns:session.turns.map(t=>({...t,spec:{source:'private'},activity:{text:'thinking'}}))};
  const b=branch(a,3,'short');
  assert.notEqual(b.id,a.id);assert.equal(b.parent,a.id);assert.equal(b.turns.length,3);
  assert.ok(!b.summary&&!b.turns[0].spec);
  assert.ok(!JSON.stringify(persisted(b)).includes('thinking'));
  assert.ok(JSON.stringify(persisted(b,true)).includes('thinking'));
  assert.equal(a.turns.length,12);
});
test('memory uses matching scopes, models, consent and expiry, with private isolation',()=>{
  const root='C:\\docs';
  const doc=session.link;
  const scopes=[memory,{...memory,scope:'global',id:'g',text:'全局'},
    {...memory,scope:'document',link:doc,id:'d',text:'文档'},
    {...memory,scope:'workspace',link:root,id:'w',text:'工作区',models:[modelKey(profile)]}];
  const items=[...scopes,...[{on:false},{locked:true},{until:1},{models:['different']},{link:'other'}].map((v,i)=>({...memory,...v,id:'skip'+i,text:'跳过'+i}))];
  const select=(s=session,settings=p)=>canRead(s,settings)?items.filter(item=>visible(item,
    {session:s.id,model:modelKey(profile),project:root,doc,action:'ask'},settings)).map(m=>m.id):[];
  assert.deepEqual(select(),['m','g','d','w']);
  assert.deepEqual(select({...session,imported:true}),[]);
  assert.deepEqual(select(makeSession('private')),[]);
  assert.deepEqual(select(session,{...p,memory:false}),[]);
  assert.equal(rootFor([{rootPath:'C:/'},{rootPath:root}],doc),root);
  assert.equal(propose([],detect('我喜欢简短的回答'),{},{...p,mode:'manual'}),undefined);
  assert.ok(propose([],detect('我偏好短句'),{},p).auto);
  assert.equal(detect('记住我的密码 123456'),undefined);
});
test('retention, archived records, usage and missing rates',()=>{
  const now=100*86400000,opts={...p,retention:7};
  assert.ok(shouldRemove({updated:1},opts,now));
  for(const key of ['pin','fav','archive'])assert.ok(!shouldRemove({[key]:true,updated:1},opts,now));
  assert.ok(shouldRemove({fav:true,deleted:1},opts,now));
  const usage={input:100,output:200};
  assert.equal(costOf(profile,usage),null);
  assert.equal(costOf({inputPrice:2,outputPrice:3},usage),0.0008);
  const report=stats({turns:[{usage}],events:[{failed:true},{usage,cost:1}]});
  assert.ok(report.unknown);assert.equal(report.failed,1);assert.equal(report.input,200);
});
test('chat wire format reads old groups and chunked snapshots, detects missing chunks',()=>{
  const group={...profile,turns:session.turns.slice(0,3)};
  const rows=[{...session,turns:[{...session.turns[0],files:[{name:'a',content:'x'.repeat(4194305)}]}]},memory];
  const header={models:1,turns:4,libraryCount:2};
  const parts=[];
  writeChats(x=>parts.push(x),[group],rows);
  const reader=()=>{const data=parts.slice();return {json:()=>data.shift(),bytes:()=>data.shift()};};
  const result=readChats(reader(),header);
  assert.equal(result.records[0].turns[0].files[0].content.length,4194305);
  const old=readChats(reader(),{models:1,turns:3});
  assert.deepEqual(old[0].turns,group.turns);
  assert.equal(legacySessions(old)[0].id,legacySessions(old)[0].id);
  parts.pop();
  assert.throws(()=>readChats(reader(),header));
});
test('transaction rolls back on cancellation or full storage, merges conflicts only once',async t=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'lulu-chat-'));
  const db=new ConversationStore(dir,{encrypt:s=>Buffer.from(s),decrypt:b=>b.toString()});
  t.after(async()=>{db.db?.close();await rm(dir,{recursive:true,force:true});});
  await db.update({rows:[session,memory,{...session,type:'private',id:'private'}]},config);
  assert.equal((await db.list(p)).all.length,2);
  const imported=[{...session,updated:session.updated+1,title:'imported'},{...memory,updated:memory.updated+1,text:'keep'}];
  await assert.rejects(db.merge(imported,0),/空间不足/);
  await assert.rejects(db.merge(imported,p.quota,()=>{throw Error('cancel');}),/cancel/);
  assert.equal((await db.list(p)).all.length,2);
  assert.equal(await db.merge(imported,p.quota),2);
  assert.equal(await db.merge(imported,p.quota),0);
  const {all}=await db.list(p);
  const copy=all.find(r=>r.imported);
  assert.equal(all.find(r=>r.locked).link,copy.id);
  assert.equal(copy.title,'imported');
  await db.update({rows:[{...session,id:'off'}]},{...config,remember:false});
  assert.equal((await db.list(p)).all.length,4);
});

test('a full import only relinks matching revisions, preserving local edits and message content',async t=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'lulu-links-'));
  const db=new ConversationStore(dir,{encrypt:s=>Buffer.from(s),decrypt:b=>b.toString()});
  t.after(async()=>{db.db?.close();await rm(dir,{recursive:true,force:true});});
  const row={...session,turns:[{id:'q',question:'C:/docs/note.md',answer:'a',
    refs:[{name:'n',file:'C:/docs/note.md'},{name:'offline',file:'lulu-index://offline'}],
    alternatives:[{id:'other',question:'q',answer:'a',files:[{name:'note',path:'C:/docs/note.md'}]}]}]};
  const pref={...memory,link:row.link,scope:'document'};
  await db.merge([row,pref],p.quota);
  const local={...pref,updated:pref.updated+1,text:'Edited',link:'D:/mine.md'};
  await db.update({rows:[local]},config);
  const remap=file=>file.replace('C:/docs','D:/new');
  await assert.rejects(db.merge([row],p.quota,()=>{throw Error('abort');},false,remap));
  assert.equal((await db.list(p)).all.find(r=>r.turns).link,row.link);
  await db.merge([row,pref],p.quota,null,false,remap);
  const {all}=await db.list(p);
  const updated=all.find(r=>r.id===row.id);
  assert.equal(updated.link,'D:/new/note.md');
  assert.equal(updated.turns[0].question,row.link);
  assert.equal(updated.turns[0].alternatives[0].files[0].path,updated.link);
  assert.equal(updated.turns[0].refs[0].file,updated.link);
  assert.equal(updated.turns[0].refs[1].file,'lulu-index://offline');
  assert.equal(all.find(r=>r.id===pref.id).link,local.link);
  assert.equal(all.find(r=>r.locked).link,updated.link);
});

test('same-timestamp import conflicts stay separate, identical content and repeated backups are idempotent',async t=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'lulu-collision-'));
  const db=new ConversationStore(dir,{encrypt:s=>Buffer.from(s),decrypt:b=>b.toString()});
  t.after(async()=>{db.db?.close();await rm(dir,{recursive:true,force:true});});
  const base={...memory,scope:'global',link:''};
  await db.update({rows:[base,session]},config);
  for(const text of ['写长句','分段写']){
    const data=[{...base,text},{...session,title:text}];
    assert.equal(await db.merge(data,p.quota),2);
    assert.equal(await db.merge(data,p.quota),0);
  }
  assert.equal(await db.merge([{...base,id:'same'}],p.quota),0);
  const {all}=await db.list(p);
  assert.equal(all.length,6);
  assert.equal(all.filter(m=>m.locked&&m.conflict===base.id).length,2);
  assert.equal(all.find(r=>r.id===base.id).text,base.text);
});

test('retention keeps other sources of a shared memory and detaches pinned records',async t=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'lulu-retention-'));
  const db=new ConversationStore(dir,{encrypt:s=>Buffer.from(s),decrypt:b=>b.toString()});
  t.after(async()=>{db.db?.close();await rm(dir,{recursive:true,force:true});});
  const base={...memory,scope:'global',link:'',auto:true,turnId:'q0'};
  const rows=[{...session,updated:1},{...session,id:'recent'},base,{...base,id:'pinned',star:true},
    {...base,id:'merged',sources:[{source:'recent',turnId:'q2'}]}];
  await db.update({rows},config);
  const policy={...p,retention:30,clean:true};
  for(let i=0;i<2;i++){
    const {all,sizes}=await db.list(policy);
    assert.equal(all.length,3);
    assert.equal(all.find(m=>m.id==='pinned').source,undefined);
    assert.equal(all.find(m=>m.id==='merged').source,'recent');
    assert.equal(all.find(m=>m.id==='merged').turnId,'q2');
    assert.ok(sizes.merged);
  }
});

test('large snapshots round-trip and importing a formerly forgotten alternate cannot restore its context',async t=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'lulu-alternate-'));
  const db=new ConversationStore(dir,{encrypt:s=>Buffer.from(s),decrypt:b=>b.toString()});
  t.after(async()=>{db.db?.close();await rm(dir,{recursive:true,force:true});});
  const original={...session.turns[0],answer:'记忆'.repeat(40000)};
  const old={...session.turns[1],noRecall:true};
  await db.update({rows:[{...session,turns:[{...original,alternatives:[old]}]}]},config);
  assert.equal((await db.list(p)).all[0].turns[0].answer,original.answer);
  const alt={...old,noRecall:false,indexed:true,vec:{key:'test',data:'AAAA'}};
  await db.merge([{...session,id:'copy',summary:{text:'before'},turns:[{...original,alternatives:[alt]}]}],p.quota);
  const copy=(await db.list(p)).all.find(s=>s.id==='copy');
  assert.ok(copy.imported&&!copy.summary);
  for(const turn of [copy.turns[0],...copy.turns[0].alternatives]){
    assert.ok(turn.noRecall&&turn.omitContext&&!turn.vec&&!turn.indexed);
  }
});
