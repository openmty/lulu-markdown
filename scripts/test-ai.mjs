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
let reviewResponse;
const thought = '审阅进度样例 · 正在核对文档中的版本号和发布清单。';
const sendPart = (res,delta) => res.write('data: '+JSON.stringify({choices:[{delta}]})+'\n\n');
let reply = '整理本次新增功能，并为每项功能补充使用示例。';
const server = createServer(async (req,res) => {
  req.setEncoding('utf8');
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const call = {path:req.url, auth:req.headers.authorization, body:raw && JSON.parse(raw)};
  calls.push(call);
  if (req.url === '/api/tags') return res.end(JSON.stringify({models:[{name:'local-demo'}]}));
  if (req.url === '/v1/models') return res.end(JSON.stringify({data:[{id:'compat-demo'}]}));
  if (req.url === '/api/chat') {
    res.write(JSON.stringify({message:{thinking:thought,content:''},done:false})+'\n');
    res.write(JSON.stringify({message:{content:reply},done:false})+'\n');
    return res.end('{"done":true,"prompt_eval_count":220,"eval_count":11}\n');
  }
  if (req.url !== '/v1/chat/completions') { res.writeHead(404); return res.end(); }
  const message = call.body.messages.at(-1).content;
  if (message === 'reject') { res.writeHead(401); return res.end('secret-provider-info'); }
  res.writeHead(200,{'Content-Type':'text/event-stream'});
  if (typeof message === 'string' && message.includes('演示审阅进度')) {
    res.write(': ping\n\n');
    reviewResponse = res;
    return;
  }
  if (message === 'stop-thinking') {
    sendPart(res,{reasoning_content:thought});
    return;
  }
  if (call.body.max_tokens || String(message).includes('草稿# 发布计划')) {
    for (const content of ['<thi','nk>'+thought+'</th','ink>']) sendPart(res,{content});
  }
  const event = Buffer.from('data: '+JSON.stringify({choices:[{delta:{content:reply}}]})+'\r\n\r\n');
  const split = event.indexOf(Buffer.from(reply)) + 1;
  res.write(event.subarray(0,split));
  await wait(25);
  res.write(event.subarray(split));
  if (message === 'pause') return;
  if (message !== 'truncated') res.write('data: {"choices":[{"finish_reason":"stop"}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":100,"completion_tokens":20}}\n\n');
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
  await fill('inputPrice','1');
  await fill('outputPrice','2');
  assert.equal(await run('field("firstSeconds").value'),'600');
  await fill('firstSeconds','900');
  await fill('idleSeconds','240');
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
  assert.equal(data.profiles[1].autoComplete,false);
  assert.equal(data.profiles[1].outputPrice,2);
  assert.equal(data.profiles[1].firstSeconds,900);
  assert.equal(data.profiles[1].idleSeconds,240);
  assert.equal(data.profiles[0].idleSeconds,180);
  assert.ok(!JSON.stringify(data).includes(secret));
  assert.ok(!(await fs.readFile(path.join(dir,'ai.json'),'utf8')).includes(secret));
  const changed = {...data.profiles[1],endpoint:url+'/other'};
  const probe = profile => run('lulu.ai("models",{id:"probe",profile:'+JSON.stringify(profile)+'})');
  assert.equal((await probe(changed)).ok,false);
  assert.equal(calls.at(-1).auth,undefined);
  const count = calls.length;
  assert.equal((await probe({...changed,endpoint:'http://invalid.example'})).ok,false);
  assert.equal(calls.length,count);

  await fill('action','review');
  await fill('input','演示审阅进度');
  await ai('send');
  await until('!!q("[data-chat=decline]")');
  await click('[data-chat=decline]');
  await until('!!q(".ai-activity[data-phase=waiting]")');
  for (let i=0;!reviewResponse && i<100;i++) await wait(20);
  assert.ok(reviewResponse);
  await until('!!q(".ai-phase time") && q(".ai-phase time").textContent!=="00:00"');
  sendPart(reviewResponse,{reasoning_content:thought});
  await until('q(".ai-thought-body")?.textContent.includes("审阅进度样例")');
  await shot('thinking');
  await ai('thinking');
  sendPart(reviewResponse,{reasoning:'\n第二段测试 <img src="invalid"> '});
  await until('field("thinking").getAttribute("aria-expanded")==="false" && !q(".ai-thought-body")');
  await ai('thinking');
  await until('q(".ai-thought-body")?.textContent.includes("第二段测试") && !q(".ai-thought-body img")');
  const review = JSON.stringify({issues:[{line:3,original:'整理本次新功能',replacement:'整理本次新增功能',reason:'用词调整'}]});
  sendPart(reviewResponse,{content:review.slice(0,30)});
  await until('q(".ai-phase")?.textContent.includes("正在生成审阅建议") && !q(".ai-thought-body")');
  assert.ok(!await run('q(".ai-log").innerText.includes("issues")'));
  sendPart(reviewResponse,{content:review.slice(30)});
  reviewResponse.end('data: [DONE]\n\n');
  await until('!!field("apply") && !!q(".ai-turn [data-ai=thinking]")');
  await ai('thinking');
  await until('q(".ai-thought-body")?.textContent.includes("审阅进度样例")');
  await shot('thought-done');
  await fill('input','显示审阅结论');
  await ai('send');
  await until('document.querySelectorAll(".ai-turn").length===2 && !field("export").disabled');
  assert.ok(!JSON.stringify(calls.at(-1)).includes(thought));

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
    assert.match(await run('q(".ai-turn .ai-usage").textContent'),/\$0\.000140/);
    assert.equal(await run('!!q(".dirty")'),false);
    await ai('diff');
    await until('!!q(".ai-diff ins")');
    if (mode === 'preview') await shot('review');
    await ai('replace');
    await until('q("'+editor+'").textContent.includes("使用示例") && !!q(".dirty")');
    await click('[data-command=undo]');
    await until('q("'+editor+'").textContent.includes("整理本次新功能") && !q(".dirty")');
    await ai('new');
    const oldReply = reply;
    reply = '，并整理截图。';
    const complete = () => run('q("'+editor+'").dispatchEvent(new KeyboardEvent("keydown",{key:"\\\\",code:"Backslash",altKey:true,bubbles:true}))');
    const key = value => run('q("'+editor+'").dispatchEvent(new KeyboardEvent("keydown",{key:"'+value+'",bubbles:true}))');
    if (mode === 'code') await run('view.focus();view.dispatch({selection:{anchor:15}})');
    else await run('q(".md-editable-host").focus();getSelection().collapse(q(".md-editable-host p").firstChild,7)');
    await complete();
    await until('!!q(".ai-completion")');
    assert.equal(calls.at(-1).body.reasoning_budget_tokens,32);
    assert.ok(calls.at(-1).body.max_tokens >= 256);
    assert.equal(calls.at(-1).body.messages.length,2);
    await key('Escape');
    assert.ok(await run('!q(".ai-completion") && !q(".dirty")'));
    await complete();
    await until('!!q(".ai-completion")');
    if (mode === 'preview') await shot('completion');
    await key('Tab');
    await until('q("'+editor+'").textContent.includes("并整理截图") && !!q(".dirty")');
    assert.ok(!await run('q("'+editor+'").textContent.includes("审阅进度样例")'));
    await click('[data-command=undo]');
    await until('!q(".dirty")');
    reply = JSON.stringify({issues:[
      {line:3,original:'整理本次新功能',replacement:'整理本次新增功能的示例',reason:'明确交付内容'},
      {line:7,original:'核对版本号',replacement:'核对应用版本号',reason:'明确核对对象'},
      {line:2,original:'没有这句话',replacement:'错误',reason:'无法定位'},
    ]});
    await fill('action','review');
    await until('field("scope").value==="document"');
    await ai('send');
    await until('!!field("apply")');
    assert.ok(!await run('!!field("insert") || !!field("replace")'));
    assert.equal(await run('document.querySelectorAll("[data-ai=apply]").length'),2);
    await ai('locate');
    if (mode === 'preview') await shot('issues');
    await ai('apply');
    await until('q("'+editor+'").textContent.includes("新增功能的示例") && !field("apply").disabled');
    await ai('apply');
    await until('q("'+editor+'").textContent.includes("核对应用版本号") && !field("apply")');
    await ai('dismiss');
    await until('!field("dismiss") && !field("retry")');
    await click('[data-command=undo]');
    await click('[data-command=undo]');
    await until('!q(".dirty")');
    reply = oldReply;
  }
  await ai('new');
  await run('view.dispatch({changes:{from:0,insert:"草稿"}})');
  await fill('scope','document');
  await fill('action','summary');
  await ai('send');
  await until('!!field("replace")');
  assert.ok(calls.at(-1).body.messages.at(-1).content.includes('草稿'+sample));
  assert.equal(await run('q(".ai-reply").textContent.trim()'),reply);
  assert.ok(await run('!!field("thinking")'));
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
  await click('.chat-sheet .primary');
  await wait(250);
  assert.ok((await fs.readFile(transcript,'utf8')).includes('再解释一下'));
  assert.ok(!(await fs.readFile(transcript,'utf8')).includes(thought));

  const picture = () => run(`(async () => {
    const canvas=document.createElement('canvas');
    canvas.width=70; canvas.height=30;
    canvas.getContext('2d').fillText('E=mc2',5,15);
    const blob=await new Promise(r=>canvas.toBlob(r));
    const clipboardData=new DataTransfer();
    clipboardData.items.add(new File([blob],'test.png',{type:'image/png'}));
    field('input').dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData}));
  })()`);
  await ai('new');
  const other = path.join(dir,'other.md');
  await fs.writeFile(other,'仅供本轮引用');
  dialog.showOpenDialog = async () => ({canceled:false,filePaths:[other,path.join(notes,'发布计划.md')]});
  await ai('reference');
  await ai('browse');
  await until('document.querySelectorAll(".ai-attachments details").length===2');
  await fill('input','对比两篇文档');
  await ai('send');
  await until('!!field("insert")');
  const attached = calls.at(-1).body.messages.at(-1).content;
  assert.ok(attached.includes('仅供本轮引用') && attached.includes('再次修改草稿') && !attached.includes('ai-test-'));
  await fill('input','还有呢');
  await ai('send');
  await until('document.querySelectorAll(".ai-turn").length===2 && !field("export").disabled');
  assert.ok(!JSON.stringify(calls.at(-1)).includes('仅供本轮引用'));
  assert.equal((await run('lulu.ai("chat",{id:"image-test",profileId:field("switch").value,messages:[{role:"user",content:"test",images:["https://invalid.example/file.jpg"]}]})')).ok,false);
  assert.equal((await run('lulu.ai("complete",{id:"auto-test",profileId:field("switch").value,messages:[{role:"system",content:"a"},{role:"user",content:"b"}]})')).ok,false);
  await ai('new');
  await fill('action','template');
  await fill('template','meeting');
  await ai('send');
  await until('!!field("insert")');
  assert.ok(calls.at(-1).body.messages.at(-1).content.includes('Meeting notes'));
  await ai('new');
  await fill('action','review');
  await fill('action','format');
  assert.equal(await run('field("scope").value'),'document');
  await ai('send');
  await until('!!field("replace")');
  assert.ok(calls.at(-1).body.messages.at(-1).content.includes('再次修改草稿'));
  const originalReply = reply;
  for (const [action,answer] of [['ocr','文字识别'],['math','E=mc^2'],['table','| A | B |\n| --- | --- |\n| 1 | 2 |'],['chart','flowchart LR\n A --> B']]) {
    await ai('new');
    reply = answer;
    await picture();
    await until('!!q(".ai-images img") && field("action").value==="ocr"');
    await fill('action',action);
    await ai('send');
    await until('!!field("insert")');
    const image = calls.at(-1).body.messages.at(-1).content[1];
    assert.equal(image.type,'image_url');
    assert.match(image.image_url.url,/^data:image\/jpeg;base64,/);
    assert.ok(!await run('!!field("retry") || !!q(".ai-images img")'));
    if (action === 'math') {
      assert.match(await run('q(".ai-reply").innerText'),/\$\$/);
      assert.ok(await run('!!q(".ai-math .katex")'));
      await ai('insert');
      await until('view.state.doc.toString().includes("$$\\nE=mc^2\\n$$")');
      await click('[data-command=undo]');
      await until('!view.state.doc.toString().includes("E=mc^2")');
    }
    if (action === 'table') assert.ok(await run('!!q(".ai-reply table")'));
    if (action === 'chart') assert.ok(await run('!!q(".ai-chart svg")'));
  }
  reply = originalReply;

  // Simulate browser text input, including IME composition and a caret move.
  await ai('new');
  await click('.ai-header button:nth-last-child(2)');
  await until('!!field("auto")');
  await ai('auto');
  await ai('save');
  await until('!!field("auto-status") && !q(".settings-dialog")');
  const typed = 'view.contentDOM.dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"insertText",data:"a"}))';
  const beforeAuto = calls.length;
  await run('view.focus();view.dispatch({selection:{anchor:15}});view.contentDOM.dispatchEvent(new CompositionEvent("compositionstart",{bubbles:true}));'+typed);
  await wait(1100);
  assert.equal(calls.length,beforeAuto);
  await run('view.contentDOM.dispatchEvent(new CompositionEvent("compositionend",{bubbles:true}));'+typed);
  await until('!!q(".ai-completion")');
  assert.equal(calls.length,beforeAuto+1);
  await run('view.dispatch({selection:{anchor:14}})');
  await until('!q(".ai-completion")');
  await ai('auto-status');
  await until('!!field("auto")');
  await ai('auto');
  await ai('save');
  await until('!field("auto-status") && !q(".settings-dialog")');
  await run('view.focus();'+typed);
  await wait(1100);
  assert.equal(calls.length,beforeAuto+1);

  for (const msg of ['truncated','reject','pause','stop-thinking']) {
    await ai('new');
    await fill('input',msg);
    await ai('send');
    if (msg === 'pause') {
      await until('q(".ai-stream")?.textContent.includes("使用示例")');
      await ai('stop');
    }
    if (msg === 'stop-thinking') {
      await until('!!q(".ai-thought-body")');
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
  assert.ok(await run('!!field("thinking") && !q(".ai-reply").textContent.includes("审阅进度样例")'));
  assert.equal(calls.at(-1).auth,undefined);
  assert.match(await run('q(".ai-turn .ai-usage").textContent'),/220/);
  await ai('new');
  await picture();
  await until('!!q(".ai-images img") && field("action").value==="ocr"');
  await ai('send');
  await until('!!field("insert")');
  assert.match(calls.at(-1).body.messages.at(-1).images[0],/^\/9j\//);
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
  assert.ok(await run('!!q(".diagram-editor .ai-thought") && !q(".diagram-editor textarea").value.includes("审阅进度样例")'));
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
  const history = await run('lulu.ai("library")');
  assert.ok(history.ok&&history.all.some(s=>s.turns?.some(m=>m.answer.includes('私有回答')))&&!JSON.stringify(history).includes(thought));
  await fill('switch',data.profiles[1].id);
  await until('!!q("[data-chat=continue]")');
  await click('[data-chat=continue]');
  await until('!!q(".ai-reply strong") && !field("switch").disabled');
  await fill('switch',data.profiles[0].id);
  await click('[data-chat=continue]');
  await ai('new');
  await until('!field("switch").disabled && !q(".ai-reply")');
  assert.ok((await run('lulu.ai("library")')).all.some(s=>s.turns?.some(m=>m.answer.includes('私有回答'))));
  const chatClick=key=>click('[data-chat='+key+']');
  const setChat=(key,value)=>run('fill(q("[data-chat='+key+']"),'+JSON.stringify(value)+')');
  const ask=async(n,question)=>{
    reply='第'+n+'轮验证';
    await fill('input',question);
    await until('!field("send").disabled');
    await ai('send');
    await until('document.querySelectorAll(".ai-turn").length==='+n+'&&!field("switch").disabled');
    return calls.at(-1).body.messages;
  };
  for(let i=1;i<=12;i++) {
    const msg=await ask(i,'验证上下文 '+i);
    assert.equal(msg.length,2+2*Math.min(i-1,6));
  }
  const changeRounds=async n=>{
    await chatClick('menu');
    await setChat('local-rounds',String(n));
    await click('.chat-sheet .chat-subhead button');
  };
  await changeRounds(0);
  const empty=await ask(13,'不要带入历史');
  assert.equal(empty.length,2);
  assert.ok(!JSON.stringify(empty).includes('验证上下文'));
  await changeRounds(10);
  assert.equal((await ask(14,'带入历史')).length,22);
  await chatClick('remember');
  await until('!!q("[data-chat=memory-text]")');
  await setChat('memory-text','偏好标记-876');
  await setChat('memory-scope','global');
  await chatClick('save-memory');
  await until('!!q(".memory-card")');
  await click('.settings-dialog header button');
  assert.ok((await ask(15,'测试偏好'))[0].content.includes('偏好标记-876'));
  for(const [ext,magic] of [['pdf','%PDF'],['docx','PK']]) {
    const file=path.join(dir,'history.'+ext);
    dialog.showSaveDialog=async()=>({filePath:file,canceled:false});
    await ai('export');
    await run('fill(q(".chat-sheet select"),"'+ext+'")');
    await click('.chat-sheet .primary');
    await until('!q(".chat-sheet")');
    assert.equal((await fs.readFile(file)).subarray(0,magic.length).toString(),magic);
  }
  await chatClick('branch');
  await until('document.querySelectorAll(".ai-turn").length===1');
  await chatClick('types');
  await chatClick('new-private');
  assert.ok(!JSON.stringify(await ask(1,'这是一条临时消息')).includes('偏好标记-876'));
  const vault=(await run('lulu.ai("library")')).all;
  assert.ok(!JSON.stringify(vault).includes('这是一条临时消息'));
  assert.ok(vault.some(s=>s.turns?.length===15));
  await chatClick('history');
  await chatClick('center');
  await until('!!q(".chat-center")');
  await setChat('search','验证上下文 11');
  await until('!!q(".chat-center mark")');
  await shot('chat-manager');
  await click('.chat-center .chat-select');
  await until('!!q(".ai-panel.expanded")&&document.querySelectorAll(".ai-turn").length===15');
  await chatClick('expand');
  await until('!!q(".ai-panel:not(.expanded)")');
  await ai('new');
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
  await chatClick('config-context');
  await setChat('rounds','17');
  await chatClick('config-chat');
  await setChat('follow','stay');
  await chatClick('config-model');
  await ai('remember');
  await ai('save');
  await until('!q(".settings-dialog")');
  assert.equal((await config()).options.rounds,17);
  assert.equal((await config()).options.follow,'stay');
  await shot('nord');
  assert.equal(await run('document.documentElement.scrollWidth>innerWidth || q(".ai-panel").scrollWidth>q(".ai-panel").clientWidth+1'),false);
  assert.equal(await fs.readFile(path.join(notes,'发布计划.md'),'utf8'),sample);
  console.log('AI settings, credentials, protocols, completion, review, attachments, vision, templates, usage, undo, privacy, stop and Mermaid passed.');
}
const timeout = setTimeout(() => {console.error('AI test timed out');app.exit(1);},140000);
test().finally(() => {
  clearTimeout(timeout);
  server.closeAllConnections();
  server.close();
}).then(() => app.exit(0),error => {console.error(error);app.exit(1);});
