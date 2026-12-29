// Each phase starts the real desktop app with a private profile.
import electron from 'electron';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

const out=fileURLToPath(new URL('../build-output/',import.meta.url));
if(!process.versions.electron) {
  const dir=await fs.mkdtemp(path.join(out,'migration-'));
  console.log('Migration test',dir);
  for(const phase of ['export','import','restart','all','reopen','chats','upgrade']) {
    const r=spawnSync(electron,[fileURLToPath(import.meta.url),dir,phase],{stdio:'inherit',windowsHide:true,timeout:55000});
    if(r.status!==0)process.exit(1);
  }
  process.exit(0);
}
const {app,dialog,safeStorage}=electron;
const [dir,phase]=process.argv.slice(-2);
const all=phase==='all'||phase==='reopen';
const profile=path.join(dir,phase==='upgrade'?'old-config':phase==='legacy'?'old-backup':phase==='export'?'original':all?'complete':phase==='chats'?'chat-only':'destination');
await fs.mkdir(profile,{recursive:true});
app.setPath('userData',profile);
app.disableHardwareAcceleration();
const docs=path.join(dir,'项目'),file=path.join(docs,'notes.md');
const loose=path.join(dir,'临时文档.mdx');
const password='migration-test-密码';
const apiKey='portable-secret-test-only';
const network={mode:'intranet',origins:['http://ai.example.test']};
const policy={scope:'all',roots:[],draft:17,cleanup:false,merge:15,quota:10240};
const settings={enabled:true,active:'a',remember:true,options:{rounds:10,mode:'suggest',recallDays:90,display:'quiet',memorySearch:'hybrid',memoryBudget:1024,organizer:'a',start:'none',quota:1100,attachments:'snapshot',compression:'ai'},profiles:[
  {id:'a',kind:'compatible',endpoint:'http://ai.example.test/v1',model:'local-model',key:apiKey,firstSeconds:88,
    context:{rounds:19},autoComplete:true,inputPrice:1.25,outputPrice:3.5},
  {id:'b',kind:'ollama',endpoint:'http://localhost:11434',model:'second'}],prompts:[{name:'翻译',text:'保留格式'}]};
const archive=kind=>path.join(dir,'sample.lulu-'+kind);

async function test() {
  if(phase==='export') {
    await fs.mkdir(path.join(docs,'空目录'),{recursive:true});
    await fs.writeFile(file,'跨设备正文');
    await fs.writeFile(path.join(docs,'data.bin'),Buffer.from([0,2,3,255]));
    await fs.writeFile(path.join(docs,'.hidden'),Buffer.alloc(4*1024**2+17,29));
    await fs.writeFile(path.join(docs,'old.lulu-all'),'do not include');
    await fs.writeFile(loose,'![demo](sample.svg)');
    await fs.writeFile(path.join(dir,'sample.svg'),'<svg/>');
    await fs.writeFile(path.join(profile,'workspaces.json'),JSON.stringify([{name:'别名',rootPath:docs}]));
  }
  if(phase==='upgrade') {
    await app.whenReady();
    const p=settings.profiles[0];
    const identity=JSON.stringify([p.id,p.endpoint,p.kind,p.model]);
    const turns=[{question:'旧版内容',answer:'原始问答'}];
    const history=(await safeStorage.encryptStringAsync(JSON.stringify({identity,turns}))).toString('base64');
    await fs.writeFile(path.join(profile,'ai.json'),JSON.stringify({remember:true,enabled:true,active:'a',prompts:[],
      profiles:[{id:p.id,kind:p.kind,endpoint:p.endpoint,model:p.model,history}]}));
  }
  let win,selected,accept=true;
  const ready=new Promise(resolve=>app.once('browser-window-created',(_,w)=>{
    win=w;w.show=()=>{};w.webContents.setBackgroundThrottling(false);
    w.webContents.once('did-finish-load',resolve);
    w.webContents.on('console-message',i=>{if(i.level==='error')console.error(i.message.slice(0,200));});
  }));
  await import('../src/main/index.js');
  await ready;
  const run=code=>win.webContents.executeJavaScript(code);
  const click=selector=>run('q('+JSON.stringify(selector)+').click()');
  async function until(code) {
    for(let i=0;i<180;i++){if(await run(code))return;await wait(40);}
    throw Error(code+'\n'+await run('document.body.innerText.slice(-700)'));
  }
  await run('window.q=s=>document.querySelector(s); true');
  dialog.showSaveDialog=async(_,opts)=>{
    assert.ok(opts.defaultPath.endsWith('.lulu-'+selected));
    return {filePath:archive(selected),canceled:false};
  };
  dialog.showOpenDialog=async(_,opts)=>({filePaths:[opts.properties.includes('openDirectory')?dir:archive(selected)],canceled:false});
  dialog.showMessageBox=async(_,opts)=>{
    assert.equal(opts.defaultId,0);assert.ok(!opts.detail.includes(apiKey));
    return {response:accept?1:0};
  };
  const history=async(action,input={})=>{
    const r=await run('lulu.history('+JSON.stringify(action)+','+JSON.stringify(input)+')');
    assert.ok(r.ok,r.error);return r.value;
  };
  if(phase==='upgrade') {
    const rows=(await run('lulu.ai("library")')).all;
    assert.equal(rows.length,1);
    assert.equal(rows[0].turns[0].answer,'原始问答');
    const conf=await fs.readFile(path.join(profile,'ai.json'),'utf8');
    assert.ok(!conf.includes('"history"')&&!conf.includes('原始问答'));
    console.log('Upgrading encrypted 0.4.1 profile passed');return;
  }
  if(phase==='legacy') {
    for(const kind of ['chats','all']) {
      selected=kind;
      const outcome=await run('lulu.backup("'+kind+'","import",'+JSON.stringify({password})+')');
      assert.ok(outcome.ok,outcome.error);
      const rows=(await run('lulu.ai("library")')).all;
      assert.equal(rows.length,2);
      assert.ok(rows.every(r=>r.imported&&r.id.startsWith('legacy-')));
      assert.deepEqual(rows.map(s=>s.turns[0].answer).sort(),['另一条回答','私密回答'].sort());
      assert.equal(outcome.ai.options.rounds,6);
      assert.equal(outcome.ai.options.mode,'auto');
      if(kind==='all')assert.ok(outcome.files.mounted[0].rootPath);
    }
    console.log('0.4.1 legacy chat and full migration passed');return;
  }
  if(phase==='chats') {
    selected='chats';
    const restore=visible=>run('lulu.backup("chats","import",'+JSON.stringify({password,visible})+')');
    const initial=await restore();
    assert.ok(initial.ok,initial.error);
    assert.equal(initial.ai.enabled,false);
    assert.ok(initial.ai.profiles.length===2&&initial.ai.profiles.every(p=>!p.hasKey));
    const again=await restore();
    assert.ok(again.ok,again.error);
    const merged=(await run('lulu.ai("library")')).all;
    assert.equal(merged.length,3);
    assert.equal(merged.find(s=>s.id==='sessionA').turns.length,12);
    assert.ok(merged.every(t=>t.turns?t.imported:t.locked));
    // Migrating chats first is common when a user starts with a new computer
    // and only later decides to bring the original workspace across.
    selected='all';
    const complete=await run('lulu.backup("all","import",'+JSON.stringify({password})+')');
    assert.ok(complete.ok,complete.error);
    const linked=(await run('lulu.ai("library")')).all;
    const restored=path.join(complete.files.mounted[0].rootPath,'notes.md');
    assert.equal(linked.length,3);
    assert.equal(linked.find(s=>s.id==='sessionA').link,restored);
    assert.equal(linked.find(s=>s.id==='memory').link,restored);
    assert.equal(linked.find(s=>s.id==='sessionA').turns[0].files[0].path,restored);
    console.log('Migration chats passed');return;
  }
  if(!['restart','reopen'].includes(phase)) {
    await until('!!q(".tour-skip")');await click('.tour-skip');
    if(phase==='export') {
      assert.ok((await run('lulu.network('+JSON.stringify(network)+')')).ok);
      const res=await run('lulu.ai("save",'+JSON.stringify({...settings,options:{...settings.options,grants:{'chat|demo':'allow'}}})+')');
      assert.ok(res.ok,res.error);
      const updated=Date.now();
      const rows=settings.profiles.map(({id,kind,endpoint,model},i)=>({
        id:i?'sessionB':'sessionA',profileId:id,model,kind,endpoint,updated,created:updated,
        title:'测试',type:'document',link:file,summary:{text:'保留摘要',count:1,last:'m0'},
        turns:Array.from({length:i?1:12},(_,j)=>({id:'m'+j,question:'迁移问题',answer:i?'另一条回答':'私密回答',
          vec:{key:'mock',data:'gIAA'},files:[{name:'正文',path:file,content:'附件快照'}],alternatives:[{id:'other',question:'问题',answer:'候选'}]}))
      }));
      rows.push({id:'memory',updated,scope:'document',link:file,text:'项目格式规范',on:true,source:'sessionA',style:'工程写作',revisions:[{text:'原始规范',updated}],vec:{key:'mock',data:'gIAA'}},
        {...rows[0],id:'temp',type:'private'});
      const chat=await run('lulu.ai("updateLibrary",'+JSON.stringify({rows})+')');
      assert.ok(chat.ok,chat.error);
      const kb=await run('lulu.knowledge("save",'+JSON.stringify({name:'迁移知识库',sources:[docs],auto:true})+')');
      assert.ok(kb.ok,kb.error);
      await until('lulu.knowledge("list").then(r=>r.value[0]?.files===1&&!r.value[0]?.progress)');
      const doc=(await run('lulu.knowledge("documents",{ids:["'+kb.value+'"]})')).value[0];
      assert.ok((await run('lulu.knowledge("summarize",'+JSON.stringify({ids:[kb.value],file,rev:doc.rev,summary:'不会丢失的摘要'})+')')).ok);
      await run('localStorage.setItem("lulu.temporaryFiles",'+JSON.stringify(JSON.stringify({paths:[loose],closed:[loose]}))+')');
      await new Promise(resolve=>{win.webContents.once('did-finish-load',resolve);win.webContents.reload();});
      await run('window.q=s=>document.querySelector(s);true');
      await until('!!q(".temporary-files .file-node")');
      await history('settings',{options:policy});
      await history('enable',{path:file,name:'首次'});
      await history('record',{path:file,kind:'manual',text:'版本二',name:'发布',star:true});
      await history('exclude',{path:path.join(docs,'private.md'),on:true});
      await run('window.dispatchEvent(new Event("history-refresh"))');
    }
    await click('[data-action=settings]');await until('!!q("[data-page=backup]")');
    if(phase==='export') {
      await click('[data-theme-id=nord]');
      await run('const select=q(".locale-picker select");select.value="en";select.dispatchEvent(new Event("change",{bubbles:true}));true');
      await until('document.documentElement.lang==="en"');
    }
    await click('[data-page=backup]');
    await until('!!q(".backup-list")');
    if(phase==='import') {
      selected='settings';
      await win.webContents.capturePage(undefined,{stayHidden:true});
      await wait(350);
      await fs.writeFile(path.join(dir,'backup.png'),(await win.webContents.capturePage(undefined,{stayHidden:true})).toPNG());
      const invalid=await run('lulu.history("backup:settings")');assert.equal(invalid.ok,false);
      const wrong=await run('lulu.backup("settings","import",{password:"incorrect"})');
      assert.equal(wrong.ok,false);
      accept=false;
      const canceled=await run('lulu.backup("settings","import",{password:'+JSON.stringify(password)+'})');
      assert.ok(canceled.canceled);accept=true;
      assert.equal((await run('lulu.ai("read")')).config.enabled,false);
      assert.equal((await history('list')).docs.length,0);
    }
    if(phase==='all') {
      selected='all';
      const original=await fs.readFile(archive('all'));
      await fs.writeFile(archive('all'),original.subarray(0,-11));
      const children=await fs.readdir(dir);
      const failed=await run('lulu.backup("all","import",{password:'+JSON.stringify(password)+'})');
      assert.equal(failed.ok,false);
      assert.deepEqual(await fs.readdir(dir),children);
      assert.equal((await history('list')).docs.length,0);
      assert.equal((await run('lulu.ai("read")')).config.enabled,false);
      assert.equal((await run('lulu.network()')).value.mode,'standard');
      assert.equal((await run('lulu.knowledge("list")')).value.length,0);
      assert.deepEqual(await run('lulu.workspaceList()'),[]);
      await fs.writeFile(archive('all'),original);
    }
    const kinds=['settings','history','files','chats','knowledge'];
    if(phase==='export')kinds.push('all');
    for(const kind of all?['all']:kinds) {
      selected=kind;
      await click('[data-backup='+kind+'-'+(phase==='export'?'export':'import')+']');
      // Index and model availability is checked asynchronously before export.
      await until('!!q(".backup-form [data-backup=submit]:enabled")');
      const vectors=phase==='export'&&['chats','all'].includes(kind);
      assert.equal(await run('!!q(".backup-form input[type=checkbox]")'),vectors);
      if(vectors){
        assert.ok(await run('q(".backup-form input[name=memoryVectors]").checked'));
        assert.ok(await run('!q(".backup-form input[name=chatVectors]").checked'));
        if(kind==='all')await click('.backup-form input[name=chatVectors]');
      }
      await run('for (const el of document.querySelectorAll(".backup-form input[type=password]"))el.value='+JSON.stringify(password)+';true');
      await click('[data-backup=submit]');
      await until('!!q(".backup-list [role=status],.backup-form [role=alert]")');
      assert.ok(await run('!!q(".backup-list")'),await run('q(".settings-content").innerText'));
      if(phase==='import'&&kind==='settings')assert.equal((await run('lulu.ai("library")')).all.length,0);
      const bytes=await fs.readFile(archive(kind));
      for(const s of [apiKey,'local-model','版本二','私密回答','不会丢失的摘要',password])assert.ok(!bytes.includes(Buffer.from(s)));
    }
    await click('.settings-dialog header button');
  }
  await until('document.documentElement.lang==="en" && document.documentElement.dataset.theme==="nord"');
  const ai=(await run('lulu.ai("read")')).config;
  assert.ok(ai.profiles[0].hasKey&&ai.profiles[0].autoComplete);
  assert.equal(ai.profiles[0].firstSeconds,88);
  assert.equal(ai.profiles[0].inputPrice,1.25);
  assert.equal(ai.profiles.length,2);
  for(const [k,v] of Object.entries(settings.options))assert.equal(ai.options[k],v);
  assert.equal(ai.profiles[0].context.rounds,19);
  assert.deepEqual(ai.prompts,settings.prompts);
  assert.ok(!JSON.stringify(ai).includes(apiKey));
  const saved=JSON.parse(await fs.readFile(path.join(profile,'ai.json'),'utf8'));
  const {result}=await safeStorage.decryptStringAsync(Buffer.from(saved.profiles[0].secret,'base64'));
  assert.equal(JSON.parse(result).key,apiKey);
  assert.deepEqual((await run('lulu.network()')).value,network);
  const list=await history('list');
  const spaces=await run('lulu.workspaceList()');
  assert.equal(spaces.length,1);assert.equal(spaces[0].name,'别名');
  const root=spaces[0].rootPath;
  if(phase!=='export')assert.notEqual(root,docs);
  assert.ok((await fs.stat(path.join(root,'空目录'))).isDirectory());
  assert.deepEqual(await fs.readFile(path.join(root,'data.bin')),Buffer.from([0,2,3,255]));
  assert.ok((await fs.readFile(path.join(root,'.hidden'))).equals(Buffer.alloc(4*1024**2+17,29)));
  if(phase!=='export')assert.ok(!(await fs.readdir(root)).includes('old.lulu-all'));
  await until('!!q(".temporary-files .file-node")');
  const temp=await run('JSON.parse(localStorage.getItem("lulu.temporaryFiles"))');
  assert.equal(temp.closed.length,1);
  assert.equal(await fs.readFile(path.join(path.dirname(temp.closed[0]),'sample.svg'),'utf8'),'<svg/>');
  const {all:rows}=await run('lulu.ai("library")');
  assert.equal(rows.length,3);
  const chat=rows.find(s=>s.id==='sessionA');
  assert.equal(chat.turns.length,12);
  assert.equal(chat.turns[0].answer,'私密回答');
  assert.equal(chat.turns[0].files[0].content,'附件快照');
  assert.equal(chat.turns[0].alternatives[0].answer,'候选');
  assert.equal(chat.summary.text,'保留摘要');
  assert.equal(rows.find(s=>s.id==='sessionB').turns[0].answer,'另一条回答');
  const location=all?path.join(root,'notes.md'):file;
  assert.equal(chat.link,location);
  assert.equal(chat.turns[0].files[0].path,location);
  const memory=rows.find(s=>s.id==='memory');
  assert.equal(memory.link,location);
  assert.equal(memory.text,'项目格式规范');
  assert.equal(memory.style,'工程写作');
  assert.equal(memory.revisions[0].text,'原始规范');
  assert.equal(memory.vec.data,'gIAA');
  assert.equal(!!chat.turns[0].vec,phase==='export'||all);
  if(phase!=='export')assert.deepEqual(ai.options.grants,{});
  if(phase!=='export')assert.ok(memory.locked&&chat.imported);
  assert.ok(!JSON.stringify(saved).includes('私密回答'));
  const libraries=(await run('lulu.knowledge("list")')).value;
  assert.equal(libraries.length,1);
  const ids=[libraries[0].id];
  const hits=await run('lulu.knowledge("search",'+JSON.stringify({ids,query:'跨设备正文'})+')');
  assert.ok(hits.ok&&hits.value.length,hits.error);
  const hit=hits.value[0];
  assert.equal((await run('lulu.knowledge("detail",'+JSON.stringify({ids,file:hit.file})+')')).value.summary,'不会丢失的摘要');
  assert.ok((await run('lulu.knowledge("evidence",'+JSON.stringify({ids,rows:[hit.id],query:'正文'})+')')).ok);
  if(all) {
    assert.equal(list.docs[0].path,path.join(root,'notes.md'));
    assert.ok(!list.docs[0].missing);
    assert.equal(hit.file,list.docs[0].path);
    assert.deepEqual(libraries[0].sources,[root]);
  } else if(phase!=='export') {
    assert.ok(libraries[0].detached&&libraries[0].paused);
    assert.ok(hit.file.startsWith('lulu-index://'));
  }
  for(const [k,v] of Object.entries(policy))assert.deepEqual(list.config[k],v);
  assert.deepEqual(list.excluded,[path.join(all?root:docs,'private.md')]);
  assert.equal(list.docs[0].count,2);
  assert.equal(list.docs[0].latest.name,'发布');
  assert.ok(list.docs[0].latest.star);
  assert.equal(await fs.readFile(file,'utf8'),'跨设备正文');
  await win.webContents.session.flushStorageData();
  console.log('Migration',phase,'passed');
}
app.whenReady().then(test).then(()=>app.exit(0)).catch(e=>{console.error(e);app.exit(1);});
