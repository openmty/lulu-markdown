// Run with npm run test:search. All files and app preferences are isolated.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import electron from 'electron';
import {RendererIpc} from '../src/main/renderer-ipc.js';
import { registerWorkspaceHandlers } from '../src/main/workspaces.js';
import { registerFileTreeHandlers } from '../src/main/file-tree.js';
import { registerSearchHandlers } from '../src/main/search.js';
import { registerAI } from '../src/main/ai.js';
import { registerHistory } from '../src/main/history.js';

const {app, BrowserWindow, dialog} = electron;
const root = fileURLToPath(new URL('../',import.meta.url));
const dir = await fs.mkdtemp(path.join(root,'build-output/search-test-'));
app.setPath('userData',dir);
app.disableHardwareAcceleration();

async function test() {
  const first = path.join(dir,'文档');
  const sub = path.join(first,'设计');
  const other = path.join(dir,'Notes');
  const article = path.join(sub,'缓存.md');
  const text = ['# 服务', '', '😀 **Redis** 和 redis', '', '更多 REDIS', '', '[链接](https://example.com/hidden-url)'].join('\r\n');
  await fs.mkdir(sub,{recursive:true});
  await fs.mkdir(other);
  await fs.writeFile(article,text);
  await fs.writeFile(path.join(first,'引言.MDX'),'Redis');
  await fs.writeFile(path.join(other,'示例.markdown'),'Redis');
  await fs.writeFile(path.join(first,'redis.md'),'文件名命中，正文不含关键字。');
  await fs.writeFile(path.join(dir,'workspaces.json'),JSON.stringify([
    {rootPath:first,name:'工程手册'}, {rootPath:other,name:'Notes'}, {rootPath:sub,name:'设计手册'},
  ]));
  const win = new BrowserWindow({show:false,width:1000,height:640,webPreferences:{
    preload:path.join(root,'src/preload/preload.cjs'),backgroundThrottling:false,
  }});
  const getWindow = () => win.isDestroyed()?null:win;
  const context = {getWindow,ipc:new RendererIpc(electron.ipcMain,getWindow,path.join(root,'build-output/renderer/index.html'))};
  registerAI(context);
  registerHistory(context);
  const getWorkspaces = await registerWorkspaceHandlers(context);
  await registerFileTreeHandlers(context);
  registerSearchHandlers({...context,getWorkspaces});
  const run = js => win.webContents.executeJavaScript(js).catch(err => {
    console.error('Renderer test expression:',js);
    throw err;
  });
  async function until(expr) {
    for (let i=0;i<150;i++) {
      if (await run(expr)) return;
      await wait(40);
    }
    throw Error(expr+'\n'+await run('document.body.innerText.slice(0,700)'));
  }
  await win.loadFile(path.join(root,'build-output/renderer/index.html'));
  const search = params => run('lulu.search('+JSON.stringify({mode:'content',query:'redis',roots:[first,other],...params})+')');
  const initial = await search({});
  assert.equal(initial.ok,true,initial.error);
  assert.equal(initial.total,5);
  assert.equal(initial.files,3);
  console.log('Content-only matches and repeated hits passed');
  const names = await search({mode:'filename'});
  assert.equal(names.total,1);
  assert.equal(names.results[0].name,'redis.md');
  assert.equal((await search({roots:[first,sub,other]})).total,5);
  assert.equal((await search({roots:[dir]})).ok,false,'unselected root');
  assert.equal((await search({fileMask:'设计/**/*.md'})).total,3);
  assert.equal((await search({fileMask:'*.MDX， *.markdown'})).total,2);
  assert.equal((await search({fileMask:'.md'})).total,3);
  assert.equal((await search({query:'  '})).total,0);
  assert.equal((await search({query:'**'})).total,2);
  assert.equal((await search({query:'Redis',buffers:[{path:article,content:''}]})).total,2);
  const many = {buffers:[{path:article,content:'$[X]\n'.repeat(205)}],tabsOnly:true,query:'$[x]'};
  const page = await search(many);
  assert.equal(page.total,205);
  assert.equal(page.results[0].hits.length,page.pageSize);
  assert.equal((await search({...many,offset:200})).results[0].hits[0].line,201);
  assert.equal((await search({tabsOnly:true,fileMask:'设计/*.md',buffers:[{path:article,content:text}]})).total,3);
  const cancelled = await run(`
    (async () => {
      const p=lulu.search({tabsOnly:true,mode:'content',query:'a',buffers:[{path:'large.md',content:'a'.repeat(500000)}]});
      lulu.cancelSearch();
      return (await p).canceled;
    })()
  `);
  assert.equal(cancelled,true);
  console.log('Masks, pagination, scope validation, cancellation and open buffers passed');

  await run(`
    window.q = s => document.querySelector(s);
    window.all = s => Array.from(document.querySelectorAll(s));
    window.fill = (selector,value) => {
      const el=q(selector);
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,value);
      el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
    };
    window.press = (key,options={}) => document.activeElement.dispatchEvent(
      new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options}));
    window.selection = () => {
      const view=q('.cm-content')?.cmTile.root.view;
      return view ? view.state.sliceDoc(view.state.selection.main.from,view.state.selection.main.to) : getSelection().toString();
    };
    true;
  `);
  await until('all(".workspace-root").length===3');
  await run('q(".tour-skip")?.click()');
  const open = async () => {
    await run('press("f",{ctrlKey:true})');
    await until('!!q(".search-overlay:modal") && q(".search-query")===document.activeElement');
  };
  const fill = (s,value) => run('fill('+JSON.stringify(s)+','+JSON.stringify(value)+')');
  const query = value => fill('.search-query',value);
  const scope = value => fill('.search-filters select',value);
  const check = count => until('all(".search-hit").length==='+count+' && !q(".search-summary").textContent.includes("搜索中")');
  const click = selector => run('q('+JSON.stringify(selector)+').click()');
  const shot = async name => {
    await win.webContents.capturePage(undefined,{stayHidden:true});
    await wait(210);
    const img=await win.webContents.capturePage(undefined,{stayHidden:true});
    await fs.writeFile(path.join(dir,name+'.png'),img.toPNG());
  };
  console.log('Test profile:',dir);
  await open();
  await query('redis');
  await until('q(".search-result-item mark")?.textContent==="redis"');
  await click('[data-mode=content]');
  await check(5);
  assert.equal(await run('all(".search-file").length'),3);
  assert.equal(await run('all(".search-hit mark").length'),5);
  assert.ok(await run('all(".search-file .path").some(el=>el.textContent.includes("工程手册 / 设计"))'));
  await shot('all');
  await scope(other);
  await check(1);
  assert.equal(await run('q(".search-file strong").textContent'),'示例.markdown');
  await scope(first);
  await check(4);
  await fill('.file-mask-label input','*.md');
  await check(3);
  assert.deepEqual(await run('all(".search-position").map(n=>n.textContent)'),['3:6','3:16','5:4']);
  await fill('.file-mask-label input','');
  await check(4);
  dialog.showOpenDialog = async () => ({canceled:true,filePaths:[]});
  await scope('browse');
  await wait(100);
  assert.equal(await run('q(".search-filters select").value'),first);
  dialog.showOpenDialog = async () => ({canceled:false,filePaths:[sub]});
  await scope('browse');
  await check(3);
  await run('all(".search-hit")[1].click()');
  await until('q(".md-editable-host[aria-busy=false]") && selection()==="redis"');
  assert.equal(await run('q(".editor-tab.active").textContent.includes("缓存.md")'),true);
  await open();
  await scope('current');
  await check(3);
  await run('press("ArrowDown");true');
  await until('document.activeElement.matches(".search-hit")');
  await run('document.activeElement.click()');
  await until('selection()==="Redis" && !q(".search-overlay")');
  assert.equal(await run('all(".editor-tab").length'),1);
  await open();
  await query('hidden-url');
  await check(1);
  await click('.search-hit');
  await until('q(".cm-content") && selection()==="hidden-url"');
  console.log('Selection passed in new and existing tabs, including source-only text');

  await run(String.raw`
    const view=q('.cm-content').cmTile.root.view;
    view.dispatch({changes:{from:view.state.doc.length,insert:'\n\n未保存的草稿'}});
    true;
  `);
  await open();
  await scope('all');
  await query('草稿');
  await check(1);
  await click('.search-hit');
  await until('selection()==="草稿"');
  assert.equal(await fs.readFile(article,'utf8'),text);
  await open();
  await query('Redis');
  await check(5);
  await scope(other);
  await check(1);
  await click('.search-hit');
  await until('q(".editor-tab.active").textContent.includes("示例.markdown") && selection()==="Redis"');
  await open();
  await scope('tabs');
  await check(4);
  await scope('current');
  await check(1);
  await scope('all');
  await check(5);
  await query('nothing-unique');
  await until('q(".search-summary")?.textContent.includes("没有找到")');
  await query('');
  await until('!q(".search-hit") && q(".search-summary")?.textContent.includes("Enter")');
  await run('q(".search-query").dispatchEvent(new CompositionEvent("compositionstart",{bubbles:true}));true');
  await query('REDis');
  await run('press("Enter",{isComposing:true})');
  await wait(350);
  assert.equal(await run('all(".search-hit").length'),0);
  await run('q(".search-query").dispatchEvent(new CompositionEvent("compositionend",{bubbles:true}));true');
  await check(5);
  await run('press("Escape")');
  await until('!q(".search-overlay")');
  console.log('Current tab, open tabs, unsaved text, source selection, IME and Escape passed');
  const pageFile = path.join(first,'多页.md');
  await fs.writeFile(pageFile,'page-value\n'.repeat(205));
  await click('[data-action=search]');
  await until('!!q(".search-overlay:modal")');
  await query('page-value');
  await click('.search-main-row .primary');
  await check(100);
  await click('.search-pagination button:last-child');
  await until('q(".search-position")?.textContent==="101:1"');
  await click('.search-pagination button:last-child');
  await check(5);
  assert.equal(await run('q(".search-position").textContent'),'201:1');
  await click('.search-pagination button:first-child');
  await until('q(".search-position")?.textContent==="101:1"');
  await fs.writeFile(pageFile,'外部更新');
  await query('外部更新');
  await run('q(".search-query").focus();press("Enter")');
  await check(1);
  await fs.writeFile(pageFile,'变化后的文件');
  await click('.search-hit');
  await until('q(".toast")?.textContent.includes("请重新搜索")');
  await open();
  await query('变化后的文件');
  await check(1);
  await click('[data-mode=filename]');
  await query('多页');
  await until('q(".search-result-item mark")?.textContent==="多页"');
  await click('.search-result-item');
  await until('!q(".search-overlay") && q(".editor-tab.active").textContent.includes("多页.md")');
  await open();
  await click('[data-mode=content]');
  dialog.showOpenDialog = async () => ({canceled:false,filePaths:[path.join(dir,'not-found')]});
  await scope('browse');
  await until('q(".search-warning")?.textContent.includes("跳过 1")');
  await scope('all');
  await query('redis');
  await check(5);
  await query('zzzz');
  await query('变化后的文件');
  await check(1);
  await wait(320);
  assert.equal(await run('q(".search-hit mark").textContent'),'变化后的文件');
  await click('.search-main-row .icon-btn');
  await until('!q(".search-overlay")');
  console.log('Pagination, file name navigation, refresh, stale results, unreadable items and rapid input passed');
}

app.whenReady().then(test).then(()=>app.exit(0)).catch(err=>{console.error(err);app.exit(1);});
