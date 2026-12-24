// No external provider, real keys or user documents. This exercises the actual
// Electron bridge, settings store, protocol parsers and both editing surfaces.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import electron from 'electron';

const {app,dialog} = electron;
const out = fileURLToPath(new URL('../build-output/',import.meta.url));
const dir = await fs.mkdtemp(path.join(out,'ai-test-'));
app.setPath('userData',dir);
app.disableHardwareAcceleration();
const notes = path.join(dir,'Notes');
await fs.mkdir(notes);
const sample = '# 发布计划\n\n整理本次新功能\n\n## 发布前检查\n\n- 核对版本号和更新记录\n- 检查文档中的保密信息\n- 验证各平台安装包';
await fs.writeFile(path.join(notes,'发布计划.md'),sample);
await fs.writeFile(path.join(dir,'workspaces.json'), JSON.stringify([{rootPath:notes,name:'Notes'}]));
const calls = [];
let reply = '整理本次新增功能，并为每项功能补充使用示例。';
const server = createServer(async (req,res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const call = {path:req.url, auth:req.headers.authorization, body:raw && JSON.parse(raw)};
  calls.push(call);
  if (req.url === '/api/tags') return res.end(JSON.stringify({models:[{name:'local-demo'}]}));
  if (req.url === '/v1/models') return res.end(JSON.stringify({data:[{id:'compat-demo'}]}));
  if (req.url === '/api/chat') {
    res.write(JSON.stringify({message:{content:reply},done:false})+'\n');
    return res.end('{"done":true}\n');
  }
  if (req.url !== '/v1/chat/completions') { res.writeHead(404); return res.end(); }
  const message = call.body.messages.at(-1).content;
  if (message === 'reject') { res.writeHead(401); return res.end('secret-provider-info'); }
  res.writeHead(200,{'Content-Type':'text/event-stream'});
  const event = Buffer.from('data: '+JSON.stringify({choices:[{delta:{content:reply}}]})+'\r\n\r\n');
  const split = event.indexOf(Buffer.from(reply)) + 1;
  res.write(event.subarray(0,split));
  await wait(25);
  res.write(event.subarray(split));
  if (message === 'pause') return;
  res.end(message === 'truncated' ? '' : 'data: [DONE]\n\n');
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const url = 'http://127.0.0.1:'+server.address().port;
let win;
async function test() {
  await app.whenReady();
  const ready = new Promise(resolve => app.once('browser-window-created',(_,window) => {
    win = window;
    win.show = () => {};
    win.webContents.setBackgroundThrottling(false);
    win.webContents.on('console-message',e => { if (e.level === 'error') console.log(e.message); });
    win.webContents.once('did-finish-load',resolve);
  }));
  await import('../src/main/index.js');
  await ready;
  win.setContentSize(1280,790);
  const run = code => win.webContents.executeJavaScript(code).catch(error => {
    console.error('AI test step:',code);
    throw error;
  });
  const until = async expr => {
    for (let i=0;i<200;i++) {
      if (await run(expr)) return;
      await wait(30);
    }
    throw Error(expr+'\n'+await run('document.body.innerText.slice(-900)'));
  };
  const shot = async name => {
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
    await win.webContents.capturePage(undefined,{stayHidden:true});
    await wait(350);
    const img = await win.webContents.capturePage(undefined,{stayHidden:true});
    await fs.writeFile(path.join(out,'ai-'+name+'.png'),img.toPNG());
  };
  const click = selector => run('q('+JSON.stringify(selector)+').click()');
  const ai = name => click('[data-ai='+name+']');
  const fill = (name,value) => run('fill('+JSON.stringify(name)+','+JSON.stringify(value)+')');
  const config = () => run('lulu.ai("read").then(r=>r.config)');
  const secret = 'mock-credential';
  await run(`
    window.q = s => document.querySelector(s);
    window.field = id => q('[data-ai='+id+']');
    window.fill = (id,val) => {
      const e = typeof id === 'string' ? field(id) : id;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,val);
      e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));
    }; true`);
  await until('!!q(".tour") && !!q(".file-node")');
  await click('.tour-skip');
  await click('.file-node');
  await until('!!q(".md-editable-host[aria-busy=false] p")');
  assert.equal((await config()).enabled,false);
  assert.equal((await run('lulu.ai("chat",{id:"disabled",profileId:"unknown"})')).ok,false);
  await click('[data-action=ai]');
  await until('!!field("configure")');
  await ai('configure');
  await until('!!field("enable")');
  await ai('enable');
  await fill('endpoint',url);
  assert.equal(calls.length,0);
  await ai('models');
  await until('field("model").value==="local-demo"');
  await click('.ai-settings .ai-row button.btn');
  await fill('kind','compatible');
  await fill('endpoint',url+'/v1');
  await fill('key',secret);
  await ai('models');
  await until('field("model").value==="compat-demo"');
  await ai('test');
  await until('q(".ai-settings [role=status]")?.textContent.includes("连接成功")');
  await ai('add-prompt');
  await run('fill(q(".ai-template input"),"校对");fill(q(".ai-template textarea"),"改写为{{input}}")');
  await shot('settings');
  await ai('save');
  await until('!!field("send")');
  const data = await config();
  assert.equal(data.profiles.length,2);
  assert.equal(data.profiles[1].hasKey,true);
  assert.ok(!JSON.stringify(data).includes(secret));
  assert.ok(!(await fs.readFile(path.join(dir,'ai.json'),'utf8')).includes(secret));
  const changed = {...data.profiles[1],endpoint:url+'/other'};
  const probe = profile => run('lulu.ai("models",{id:"probe",profile:'+JSON.stringify(profile)+'})');
  assert.equal((await probe(changed)).ok,false);
  assert.equal(calls.at(-1).auth,undefined);
  const count = calls.length;
  assert.equal((await probe({...changed,endpoint:'http://invalid.example'})).ok,false);
  assert.equal(calls.length,count);

  for (const mode of ['preview','code']) {
    await ai('new');
    if (mode === 'code') {
      await click('[data-action=mode]');
      await until('!!q(".cm-content")');
      await run('window.view=q(".cm-content").cmTile.root.view;view.focus();view.dispatch({selection:{anchor:8,head:15}})');
    } else {
      await run('q(".md-editable-host").focus();getSelection().setBaseAndExtent(q(".md-editable-host p").firstChild,0,q(".md-editable-host p").firstChild,7)');
    }
    const editor = mode === 'code' ? '.cm-content' : '.md-editable-host';
    await run('q("'+editor+'").dispatchEvent(new PointerEvent("pointerup",{bubbles:true}))');
    await until('!!q("[data-ai-action=polish]")');
    await click('[data-ai-action=polish]');
    await until('!!q(".ai-context")');
    assert.equal(await run('q(".ai-context pre").textContent'),'整理本次新功能');
    await ai('send');
    await until('!!field("replace")');
    assert.equal(calls.at(-1).auth,'Bearer '+secret);
    assert.ok(!JSON.stringify(calls.at(-1)).includes('保密'));
    assert.equal(await run('q(".ai-reply").textContent.trim()'),reply);
    assert.equal(await run('!!q(".dirty")'),false);
    await ai('diff');
    await until('!!q(".ai-diff ins")');
    if (mode === 'preview') await shot('review');
    await ai('replace');
    await until('q("'+editor+'").textContent.includes("使用示例") && !!q(".dirty")');
    await click('[data-command=undo]');
    await until('q("'+editor+'").textContent.includes("整理本次新功能") && !q(".dirty")');
  }
  await ai('new');
  await run('view.dispatch({changes:{from:0,insert:"草稿"}})');
  await fill('scope','document');
  await fill('action','summary');
  await ai('send');
  await until('!!field("replace")');
  assert.ok(calls.at(-1).body.messages.at(-1).content.includes('草稿'+sample));
  await run('view.dispatch({changes:{from:0,insert:"再次修改"}})');
  await until('!field("replace") && !field("insert")');
  assert.equal(await run('!!field("retry")'),false);
  await fill('input','再解释一下');
  await ai('send');
  await until('document.querySelectorAll(".ai-turn").length===2 && !field("export").disabled');
  assert.equal(calls.at(-1).body.messages.length,4);
  assert.ok(!JSON.stringify(calls.at(-1)).includes('保密'));
  const transcript = path.join(dir,'chat.md');
  dialog.showSaveDialog = async () => ({filePath:transcript,canceled:false});
  await ai('export');
  await wait(250);
  assert.ok((await fs.readFile(transcript,'utf8')).includes('再解释一下'));

  for (const msg of ['truncated','reject','pause']) {
    await ai('new');
    await fill('input',msg);
    await ai('send');
    if (msg === 'pause') {
      await until('q(".ai-stream")?.textContent.includes("使用示例")');
      await ai('stop');
    }
    await until('!!q(".ai-error") && !field("stop")');
    assert.equal(await run('!!field("insert") || q(".ai-error").textContent.includes("secret-provider")'),false);
  }
  await ai('new');
  await fill('switch',data.profiles[0].id);
  await fill('action','0');
  await fill('input','简体中文');
  await ai('send');
  await until('!!field("insert")');
  assert.equal(calls.at(-1).path,'/api/chat');
  assert.equal(calls.at(-1).body.messages.at(-1).content,'改写为简体中文');
  assert.equal(calls.at(-1).auth,undefined);
  await ai('new');
  await run('view.dispatch({changes:{from:0,to:view.state.doc.length,insert:'+JSON.stringify(sample)+'},selection:{anchor:'+sample.length+'}})');
  await click('[data-action=mode]');
  await until('!!q(".md-editable-host[aria-busy=false]")');
  reply = 'flowchart LR\n A[开始] --> B[完成]';
  await fill('action','diagram');
  await fill('input','画一个流程图');
  await ai('send');
  await until('!!q(".ai-chart svg") && !!field("insert")');
  await shot('diagram');
  await ai('insert');
  await until('!!q(".md-editable-host .mermaid-diagram svg")');
  await run('q(".mermaid-diagram").dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
  await until('!!q(".ai-revise input")');
  reply = 'this is not a diagram';
  await run('fill(q(".ai-revise input"),"测试语法错误")');
  await click('.ai-revise button');
  await until('!!q(".diagram-editor [role=alert]")');
  assert.ok(await run('q(".diagram-editor textarea").value.includes("开始")'));
  reply = 'flowchart LR\n A[开始] --> C[检查] --> B[完成]';
  await run('fill(q(".ai-revise input"),"增加检查")');
  await click('.ai-revise button');
  await until('q(".diagram-editor textarea").value.includes("检查")');
  assert.equal(calls.at(-1).path,'/api/chat');
  assert.equal(calls.at(-1).auth,undefined);
  const chart = 'decodeURIComponent(q(".md-editable-host .mermaid-diagram").dataset.src)';
  assert.equal(await run(chart),'flowchart LR\n A[开始] --> B[完成]');
  await click('.diagram-editor footer .primary');
  await until('q(".md-editable-host .mermaid-diagram svg")?.textContent.includes("检查")');
  assert.equal(await run(chart),reply);
  await click('.ai-header button:nth-last-child(2)');
  await until('!!field("remember")');
  await ai('remember');
  await ai('save');
  await until('!q(".settings-dialog")');
  reply = '**私有回答**\n\n![private]('+url+'/do-not-load)\n\n<script>alert(1)</script>';
  await fill('input','单独的历史消息');
  await ai('send');
  await until('!!q(".ai-reply strong") && !field("switch").disabled');
  assert.equal(await run('!!q(".ai-reply img, .ai-reply script")'),false);
  assert.ok(!calls.some(c => c.path === '/do-not-load'));
  const local = await fs.readFile(path.join(dir,'ai.json'),'utf8');
  assert.ok(!local.includes('私有回答') && !local.includes('单独的历史消息'));
  assert.ok(JSON.parse(local).profiles[0].history);
  await fill('switch',data.profiles[1].id);
  await until('!field("switch").disabled && !q(".ai-reply")');
  await fill('switch',data.profiles[0].id);
  await until('!!q(".ai-reply strong") && !field("switch").disabled');
  assert.equal(await run('!!field("insert") || !!field("replace")'),false);
  await ai('new');
  await until('!field("switch").disabled && !q(".ai-reply")');
  assert.ok(!JSON.parse(await fs.readFile(path.join(dir,'ai.json'),'utf8')).profiles[0].history);
  await click('[data-action=settings]');
  await until('!!q(".locale-picker select")');
  await click('[data-theme-id=nord]');
  await run('fill(q(".locale-picker select"),"en")');
  await click('[data-page=ai]');
  await until('!!field("enable")');
  win.setContentSize(1000,660);
  await shot('settings-en');
  assert.equal(await run('q(".settings-content").scrollWidth>q(".settings-content").clientWidth+1'),false);
  assert.equal(await run('/\\p{Script=Han}/u.test(q(".ai-settings").innerText.replace("校对",""))'),false);
  await ai('remember');
  await ai('save');
  await until('!q(".settings-dialog")');
  await shot('nord');
  assert.equal(await run('document.documentElement.scrollWidth>innerWidth || q(".ai-panel").scrollWidth>q(".ai-panel").clientWidth+1'),false);
  assert.equal(await fs.readFile(path.join(notes,'发布计划.md'),'utf8'),sample);
  console.log('AI settings, encrypted credentials, two protocols, editing, undo, privacy, stop and Mermaid passed.');
}
const timeout = setTimeout(() => {console.error('AI test timed out');app.exit(1);},60000);
test().finally(() => {
  clearTimeout(timeout);
  server.closeAllConnections();
  server.close();
}).then(() => app.exit(0),error => {console.error(error);app.exit(1);});
