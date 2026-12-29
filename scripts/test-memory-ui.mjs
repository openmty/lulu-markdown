// Isolated UI integration. No network other than the loopback chat stub.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import electron from 'electron';

const {app}=electron;
const out=fileURLToPath(new URL('../build-output/',import.meta.url));
const dir=await fs.mkdtemp(path.join(out,'memory-test-'));
app.setPath('userData',dir);
app.disableHardwareAcceleration();
const docs=path.join(dir,'课程资料');
await fs.mkdir(docs);
const file=path.join(docs,'课程大纲.md');
const sample='# FDE 培训\n\n## 课程安排\n\n每周一次实践课。\n\n## 考核标准\n\n实战项目占总分的 70%，考核包括需求分析与交付。';
await fs.writeFile(file,sample);
await fs.writeFile(path.join(docs,'考核说明.mdx'),'# 项目实战\n\n评分请参考课程大纲的考核标准。');
await fs.writeFile(path.join(docs,'课堂笔记.txt'),'课程笔记与考勤记录\n'.repeat(1120)+'分批核对末段');
await fs.writeFile(path.join(dir,'workspaces.json'),JSON.stringify([{name:'课程资料',rootPath:docs}]));
const calls=[];
const server=createServer(async(req,res)=>{
  let data='';
  for await(const chunk of req)data+=chunk;
  const {messages}=JSON.parse(data);
  calls.push(messages);
  const prompt=messages[0].content;
  const content=prompt.includes('durable user')?'[]':prompt.includes('reusable writing')?'["使用编号清单"]':'收到。';
  res.writeHead(200,{'Content-Type':'application/json'});
  res.end(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}]}));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const endpoint='http://127.0.0.1:'+server.address().port;
const organizer='extract|'+JSON.stringify(['compatible',endpoint,'local-demo']);
await fs.writeFile(path.join(dir,'ai.json'),JSON.stringify({enabled:true,remember:true,consent:true,active:'local',prompts:[],
  options:{memoryRank:'on',intro:true,legacyPrompt:true,grants:{[organizer]:'allow'}},
  profiles:[{id:'local',kind:'compatible',model:'local-demo',endpoint}]}));

async function test() {
  await app.whenReady();
  let win;
  const errors=[];
  const ready=new Promise(resolve=>app.once('browser-window-created',(_,w)=>{
    win=w;win.show=()=>{};
    win.webContents.setBackgroundThrottling(false);
    win.webContents.on('console-message',info=>{if(info.level==='error')errors.push(info.message.slice(0,300));});
    win.webContents.once('did-finish-load',resolve);
  }));
  if (process.argv.includes('--packaged')) {
    process.env.LOCALAPPDATA=dir;
    Object.defineProperty(app,'isPackaged',{value:true});
    const {version}=JSON.parse(await fs.readFile(new URL('../package.json',import.meta.url),'utf8'));
    const resources=path.resolve(process.env.LULU_TEST_RELEASE||path.resolve(out,'../release/v'+version),'win-unpacked/resources');
    Object.defineProperty(process,'resourcesPath',{value:resources});
    await import(pathToFileURL(path.join(resources,'app.asar','src/main/index.js')));
  } else await import('../src/main/index.js');
  await ready;
  win.setContentSize(1240,806);
  const run=expr=>win.webContents.executeJavaScript(expr);
  const until=async (expr,attempts=200)=>{
    for(let i=0;i<attempts;i++){if(await run(expr)) return;await wait(35);}
    throw Error(expr+'\n'+await run('document.body.innerText.slice(-1000)'));
  };
  const click=s=>run('q('+JSON.stringify(s)+').click()');
  const fill=(s,v)=>run('fill('+JSON.stringify(s)+','+JSON.stringify(v)+')');
  await run(`window.q=s=>document.querySelector(s);window.confirm=()=>true;
    window.fill=(s,v)=>{const el=q(s);Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,v);
    el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));return true;};true`);
  await until('!!q(".tour-skip") && !!q(".file-node")');
  await click('.tour-skip');

  await click('.file-node');
  await until('!!q(".editor-tab")');
  await click('[data-action=ai]');
  const send=async v=>{
    await until('!!q("[data-ai=input]")&&!q("[data-ai=input]").disabled');
    await fill('[data-ai=input]',v);
    await until('!q("[data-ai=send]")?.disabled');
    await click('[data-ai=send]');
  };
  const done=()=>until('!!q(".ai-turn")&&!!q("[data-ai=send]")&&!q("[data-memory=auth]")');
  const fresh=async()=>{await click('[data-ai=new]');await until('!q(".ai-turn")');};
  const lib=()=>run('lulu.ai("library").then(x=>x.all)');
  await send('我喜欢先给结论再列步骤');
  await done();
  await until('lulu.ai("library").then(x=>x.all.some(m=>m.auto&&m.text.includes("先给结论")))');
  assert.equal(calls.length,1);
  await fresh();
  await send('星图项目采用海棠方案');
  await until('!!q("[data-memory=allow]")');
  assert.equal(calls.length,1);
  await click('.mem-auth input');await click('[data-memory=allow]');
  await done();
  assert.match(calls.at(-1)[0].content,/先给结论/);
  await fresh();
  await send('上次讨论星图项目采用的海棠方案是什么？');
  await done();
  assert.match(calls.at(-1)[0].content,/星图项目采用海棠方案/);
  await until('!!q(".mem-trace")');
  await send('记住我的写作风格要简洁');
  await until('lulu.ai("library").then(x=>x.all.some(m=>m.text?.includes("写作风格")))');
  assert.equal(calls.length,3);
  await fill('[data-ai=input]','/memory');
  await until('!!q(".mem-menu")');
  await run('q(".mem-menu").children[2].click()');
  await until('!!q(".mem-entry")');
  if(process.argv.includes('--appearance')){
    await click('[data-action=settings]');
    await until('!!q(".locale-picker select")');
    const themes=await run('Array.from(document.querySelectorAll("[data-theme-id]"),n=>n.dataset.themeId)');
    assert.equal(themes.length,9);
    for(const locale of ['en','ja','ko','zh-TW','zh-CN']){
      await fill('.locale-picker select',locale);
      await until('document.documentElement.lang==="'+locale+'"');
      for(const id of themes){
        await click('[data-theme-id='+id+']');
        await until('document.documentElement.dataset.theme==="'+id+'"');
        assert.equal(await run('!!q(".mem-center .mem-entry")&&q(".mem-center").scrollWidth<=q(".mem-center").clientWidth+1'),true,locale+' · '+id);
      }
      await click('[data-page=memory]');
      await until('!!q("[data-memory=advanced]")');
      await click('[data-memory=advanced] summary');
      await until('!!q("[data-chat=memory-mode]")');
      assert.equal(await run('q("[data-chat=memory-mode]").value'),'auto');
      assert.ok(await run('q(".mem-settings").scrollWidth<=q(".mem-settings").clientWidth+1'),locale);
      await click('[data-page=appearance]');
    }
    await click('.settings-dialog header button');
    await until('!q(".settings-dialog")&&!!q(".mem-center")');
    console.log('5 languages × 9 themes and advanced settings passed.');
  }
  await click('[data-memory=test]');
  await until('!!q(".mem-modal textarea")');
  await fill('.mem-modal textarea','上次星图项目的方案');
  await click('.mem-modal .primary');
  await until('q(".mem-modal")?.textContent.includes("海棠")');
  assert.equal(calls.length,3);
  await click('.mem-modal header button');
  await click('[data-memory-filter=profile]');
  await until('q("[data-memory=profile-summary]")?.innerText.includes("先给结论")');
  await click('[data-memory=regroup]');
  await until('q("[data-memory=profile-summary]").innerText.includes("已完成")');
  await click('[data-memory-filter=all]');
  await click('.mem-more summary');
  await click('.mem-more button');
  await until('!!q(".mem-modal [data-chat=memory-category]")');
  await click('.mem-modal header button');
  await click('[data-memory=organize]');
  await until('!!q("[data-chat=build-index]")');
  await click('[data-chat=build-index]');
  assert.ok(await run('q("[data-memory=begin]").disabled'));
  await click('[data-chat=build-index]');
  await click('[data-memory=begin]');
  await until('lulu.ai("library").then(x=>x.all.filter(m=>m.turns).every(s=>!s.memoryTask&&s.turns.every(t=>t.indexOnly&&!t.reviewed)))');
  assert.equal(calls.length,3);
  await click('[data-memory=organize]');
  await until('!!q("[data-chat=extract]")');
  await click('[data-chat=extract]');
  await until('!q("[data-memory=begin]").disabled');
  await click('[data-memory=begin]');
  await until('lulu.ai("library").then(x=>x.all.filter(m=>m.turns).every(s=>!s.memoryTask&&s.turns.every(t=>t.reviewed)))');
  assert.ok(calls.some(ms=>ms[0].content.includes('durable user')));
  await click('[data-memory-filter=styles]');
  await click('[data-memory=style]');
  await until('!!q(".mem-modal .btn")&&!q(".mem-modal .btn").disabled');
  await click('.mem-modal .btn');
  await until('!!q(".mem-check")');
  await click('.mem-modal .primary');
  await until('!q(".mem-modal")&&!!q(".mem-title")');
  assert.ok((await lib()).some(m=>m.style&&m.text.includes('编号清单')));
  await click('[data-memory-filter=all]');
  if(process.argv.includes('--models')){
    const {enableTestModels}=await import('./enable-test-models.mjs');
    await enableTestModels(run,process.argv[process.argv.indexOf('--models')+1]);
    await until('lulu.ai("library").then(x=>x.all.some(m=>m.vec)&&x.all.some(s=>s.turns?.some(t=>t.vec)))',800);
    const before=calls.length;
    await click('[data-memory=test]');
    await fill('.mem-modal textarea','星图项目海棠方案');
    await click('.mem-modal .primary');
    await until('q(".mem-modal")?.innerText.includes("专用重排")',500);
    console.log(await run('q(".mem-modal b").innerText'));
    assert.equal(calls.length,before);
    await click('.mem-modal header button');
  }
  await run('Array.from(document.querySelectorAll(".mem-title")).find(e=>e.textContent.includes("先给结论")).click()');
  await click('.mem-modal .mem-actions button');
  await until('!!q("[data-memory=forget]")');
  await click('[data-memory=forget]');
  await until('!q(".mem-modal")');
  const rows=await lib();
  assert.ok(!rows.some(m=>m.text?.includes('先给结论')));
  assert.ok(rows.some(s=>s.turns?.some(t=>t.question.includes('先给结论')&&t.noRecall&&!t.vec)));
  await click('.editor-tab.active .tab-close');
  await until('!q(".mem-center")');
  if(!await run('!!q("[data-ai=input]")'))await click('[data-action=ai]');
  await fresh();
  await send('请简单说明软件开发流程');
  await done();
  assert.ok(!JSON.stringify(calls.at(-1)).includes('先给结论'));
  await click('[data-chat=menu]');
  await click('[data-memory=session] summary');
  const style=(await lib()).find(m=>m.style);
  await until('!!q("[data-memory=select-style]")');
  await fill('[data-memory=select-style]',style.id);
  await click('.chat-sheet .chat-subhead button');
  await send('介绍数据处理');
  await until('document.querySelectorAll(".ai-turn").length===2&&!!q("[data-ai=send]")');
  assert.match(calls.at(-1)[0].content,/编号清单/);
  const count=calls.length;
  await run('Array.from(document.querySelectorAll(".mem-trace .mem-line")).findLast(el=>el.innerText.includes("编号清单")||el.textContent.includes("编号清单")).querySelector("button[title*=忽略]").click()');
  await until('!q("[data-ai=stop]")&&!!q("[data-ai=send]")');
  assert.equal(calls.length,count+1);
  assert.ok(!JSON.stringify(calls.at(-1)).includes('编号清单'));
  console.log('Profile regroup, card actions, index-only, forget, manual style and ignore-once passed.');
  assert.deepEqual(errors,[]);
  console.log('Memory extraction, authorization, new chat, references, test recall, batch review, style and forget passed.');
}
const timeout=setTimeout(()=>app.exit(2),90000);
test().finally(()=>{clearTimeout(timeout);server.closeAllConnections();server.close();}).then(()=>app.exit(0),e=>{console.error(e);app.exit(1);});
