// Run with electron scripts/test-workspace.mjs [--packaged] after building.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import electron from 'electron';
import {RendererIpc} from '../src/main/renderer-ipc.js';

const {app, BrowserWindow, dialog} = electron;
const project = fileURLToPath(new URL('../', import.meta.url));
const packed = process.argv.includes('--packaged');
const resources = path.join(project, 'release/win-unpacked/resources');
const root = packed ? path.join(resources,'app.asar') : project;
const renderer = packed ? path.join(resources,'app') : path.join(root,'build-output/renderer');
const dir = await fs.mkdtemp(path.join(project,'build-output/workspace-test-'));
const workspace = path.join(dir,'开发笔记');
const load = file => import(pathToFileURL(path.join(root,'src/main',file)).href);
app.setPath('userData',dir);
app.disableHardwareAcceleration();

async function test() {
  console.log('Fixture:',dir);
  const nested = path.join(workspace,'学习资料','第一章');
  await fs.mkdir(nested,{recursive:true});
  await fs.writeFile(path.join(nested,'导读.md'),'# 导读');
  await fs.writeFile(path.join(workspace,'学习资料','索引.md'),'内容');
  await fs.writeFile(path.join(workspace,'已有.md'),'不能覆盖');
  await fs.mkdir(path.join(workspace,'归档'));
  const extraTabs = Array.from({length:7}, (_,i) => '测试文件-' + (i+1) + '.md');
  for (const name of extraTabs) await fs.writeFile(path.join(workspace,name),'# '+name);
  const win = new BrowserWindow({show:false,width:1100,height:760,
    webPreferences:{preload:path.join(root,'src/preload/preload.cjs'),backgroundThrottling:false}});
  const getWindow = () => win.isDestroyed()?null:win;
  const context = {getWindow,ipc:new RendererIpc(electron.ipcMain,getWindow,path.join(renderer,'index.html'))};
  (await load('ai.js')).registerAI(context);
  (await load('history.js')).registerHistory(context);
  await (await load('workspaces.js')).registerWorkspaceHandlers(context);
  await (await load('file-tree.js')).registerFileTreeHandlers(context);
  dialog.showOpenDialog = async () => ({canceled:false,filePaths:[workspace]});
  win.webContents.on('console-message', info => {if (info.level === 'error') console.error(info.message);});
  const run = js => win.webContents.executeJavaScript(js);
  async function until(expr) {
    for (let i=0;i<120;i++) {
      if (await run(expr)) return;
      await wait(40);
    }
    throw Error(expr + '\n' + await run('document.body.innerText.slice(0,500)'));
  }
  async function start() {
    await win.loadFile(path.join(renderer,'index.html'));
    await run(`
      window.q = selector => document.querySelector(selector);
      window.all = selector => Array.from(document.querySelectorAll(selector));
      window.node = name => all('.tree-name').find(x=>x.textContent===name)?.parentElement;
      true;
    `);
    await until('!!q(".workspace-tree")');
    await run('q(".tour-skip")?.click()');
  }
  async function menu(selector='q(".workspace-root")') {
    await run(selector+'.querySelector(".tree-dots").click()');
    await until('!!q(".node-menu")');
  }
  async function submit(label,value,fail=false) {
    await run('all(".workspace-tree .node-menu-item").find(el=>el.textContent.trim()==='+JSON.stringify(label)+').click()');
    await until('!!q(".tree-name-dialog:modal input")');
    await run('var field=q(".tree-name-dialog input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,'+JSON.stringify(value)+');field.dispatchEvent(new Event("input",{bubbles:true}));true');
    await run('q(".tree-name-dialog .primary").click()');
    await until(fail?'!!q(".tree-name-dialog [role=alert]")':'!q(".tree-name-dialog")');
    if (fail) await run('q(".tree-name-dialog [type=button]").click()');
  }

  await start();
  const savePath=path.join(dir,'冲突.md');
  dialog.showSaveDialog=async()=>({canceled:false,filePath:savePath});
  await fs.writeFile(savePath,'external edit');
  const saveAs=async(open,source)=>run('lulu.fsSaveAs("editor",'+JSON.stringify(open)+','+JSON.stringify(source)+')');
  const conflict=await saveAs([],{path:savePath,revision:'stale'});
  assert.ok(conflict.conflict&&conflict.sameDocument);
  assert.equal((await saveAs([savePath],{})).ok,false);
  assert.equal(await fs.readFile(savePath,'utf8'),'external edit');
  const saved=await saveAs([],{path:savePath,revision:conflict.revision});
  assert.ok(saved.sameDocument&&saved.ok);
  assert.equal(await fs.readFile(savePath,'utf8'),'editor');
  await run('q("[data-action=workspace]").click()');
  await until('!!node("学习资料")');
  assert.equal(await run('node("学习资料").querySelector(".chevron").textContent'),'▸');
  await run('node("学习资料").querySelector(".chevron").click()');
  await until('node("索引.md") && !!node("第一章")');
  await run('node("第一章").click()');
  await until('!!node("导读.md")');
  assert.equal(await run('node("第一章").getAttribute("aria-expanded")'),'true');
  await run('node("学习资料").click()');
  await until('!node("导读.md")');
  await run('node("学习资料").click()');
  await until('!!node("导读.md")');
  await menu();
  assert.deepEqual(await run('all(".workspace-tree .node-menu-item").map(el=>el.textContent.trim())'),['新建文件','新建目录','重命名','打开所在位置','添加到知识库','为此工作区新建对话','查看此工作区的对话','删除工作区']);
  await submit('新建文件','已有.md',true);
  assert.equal(await fs.readFile(path.join(workspace,'已有.md'),'utf8'),'不能覆盖');
  await menu();
  await submit('新建目录','../错误目录',true);
  await menu();
  await submit('新建目录','草稿');
  await until('!!node("草稿")');
  await run('q(".workspace-root").click()');
  await until('!node("草稿")');
  await menu();
  await submit('新建文件','项目计划');
  await until('node("项目计划.md") && !!q(".md-editable-host")');
  assert.equal(await fs.readFile(path.join(workspace,'项目计划.md'),'utf8'),'');
  await menu('node("草稿")');
  await submit('新建文件','日程.mdx');
  await until('!!node("日程.mdx")');
  await menu('node("日程.mdx")');
  await submit('重命名','安排.mdx');
  await until('!!node("安排.mdx")');
  await fs.access(path.join(workspace,'草稿','安排.mdx'));
  await menu();
  await submit('重命名','知识库');
  await until('!!node("知识库")');
  await start();
  await until('node("知识库") && !!node("草稿")');
  assert.deepEqual(await run('window.lulu.workspaceList()'),[{name:'知识库',rootPath:workspace}]);
  await run('node("学习资料").click()');
  await until('!!node("索引.md")');
  await run('node("第一章").click()');
  await until('!!node("导读.md")');
  await menu();
  await capture('workspace');
  await run('document.body.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true})); true');
  await until('!q(".node-menu")');
  // Constrain the viewport so even the shorter folder and workspace menus overflow.
  const size=win.getContentSize();
  win.setContentSize(1100,240);
  await until('innerHeight<=250 && q(".workspace-tree").scrollHeight>q(".workspace-tree").clientHeight');
  for(const selector of ['q(".workspace-root")','node("学习资料")','node("导读.md")']) {
    await menu(selector);
    assert.ok(await run('q(".node-menu").scrollHeight>q(".node-menu").clientHeight'),selector);
    assert.equal(await run('getComputedStyle(q(".node-menu")).overscrollBehaviorY'),'contain');
    await run('q(".node-menu").scrollTop=q(".node-menu").scrollHeight');
    await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    assert.ok(await run('q(".node-menu")?.scrollTop>0 && q(".node-menu").getBoundingClientRect().bottom<=innerHeight'),selector);
    await run('q(".workspace-tree").scrollTop=20');
    await until('!q(".node-menu")');
    await run('q(".workspace-tree").scrollTop=0');
    await run('new Promise(resolve=>requestAnimationFrame(()=>resolve(true)))');
  }
  win.setContentSize(...size);
  await until('innerHeight>500');
  console.log('Independent menu scrolling and dismissal on tree scroll passed');
  await run(`
    window.listing = name => node(name)?.parentElement.nextElementSibling;
    window.hasChild = (dir, name) => Array.from(listing(dir)?.querySelectorAll('.tree-name') || []).some(n=>n.textContent===name);
    window.key = (name,key) => node(name).dispatchEvent(new KeyboardEvent('keydown',{key,ctrlKey:true,bubbles:true,cancelable:true}));
    window.fireDrag = (name,type) => {
      if (type === 'dragstart') window.data = new DataTransfer();
      return node(name).dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:data}));
    };
    window.moves = [];
    window.accept = true;
    window.confirm = message => { moves.push(message); return accept; };
    window.tabSize = () => {
      const strip=q('.tab-strip');
      return [strip.clientHeight,strip.scrollHeight,strip.clientWidth,strip.scrollWidth,getComputedStyle(strip).overflowY];
    };
    true;
  `);
  async function action(item,label) {
    await menu('node('+JSON.stringify(item)+')');
    await run('all(".workspace-tree .node-menu-item").find(el=>el.textContent.trim()==='+JSON.stringify(label)+').click()');
  }
  async function open(name) {
    await run('node('+JSON.stringify(name)+').click()');
    await until('q(".editor-tab.active")?.textContent.includes('+JSON.stringify(name)+') && !q(".document-loading")');
  }
  async function capture(name) {
    await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    await wait(200);
    await fs.writeFile(path.join(dir,name+'.png'),(await win.webContents.capturePage(undefined,{stayHidden:true})).toPNG());
  }

  await open('已有.md');
  await open('项目计划.md');
  await open('导读.md');
  const normal = await run('tabSize()');
  console.log('Tabs (client vs scroll height, client vs scroll width, overflowY)', normal);
  await action('已有.md','复制');
  await action('草稿','粘贴');
  await until('hasChild("草稿","已有.md")');
  assert.equal(await fs.readFile(path.join(workspace,'草稿','已有.md'),'utf8'),'不能覆盖');
  assert.equal(normal[0],normal[1]);
  assert.equal(normal[2],normal[3]);
  assert.equal(normal[4],'hidden');

  await run('key("索引.md","c");key("草稿","v")');
  await until('hasChild("草稿","索引.md")');
  assert.equal(await fs.readFile(path.join(workspace,'草稿','索引.md'),'utf8'),'内容');
  await assert.rejects(fs.stat(path.join(workspace,'索引.md')), {code:'ENOENT'});
  await fs.writeFile(path.join(workspace,'草稿','索引.md'),'保留已有内容');
  await action('草稿','粘贴');
  await until('q(".toast")?.textContent.includes("同名")');
  assert.equal(await fs.readFile(path.join(workspace,'草稿','索引.md'),'utf8'),'保留已有内容');
  await action('第一章','复制');
  await action('归档','粘贴');
  await until('hasChild("归档","第一章")');
  await fs.access(path.join(workspace,'归档','第一章','导读.md'));
  await run('node("归档").click()');
  await until('!hasChild("归档","第一章")');

  await run('fireDrag("学习资料","dragstart");fireDrag("第一章","dragover")');
  await until('node("第一章").dataset.drop==="blocked"');
  await run('fireDrag("第一章","drop");fireDrag("学习资料","dragend")');
  assert.equal(await run('moves.length'),0);
  await run('fireDrag("索引.md","dragstart");fireDrag("草稿","dragover")');
  await until('node("草稿").dataset.drop==="conflict"');
  await run('fireDrag("草稿","dragleave");fireDrag("索引.md","dragend")');
  await until('!q("[data-drop], [data-dragging]")');
  await run('accept=false; fireDrag("项目计划.md","dragstart"); fireDrag("草稿","dragover")');
  await until('node("草稿").dataset.drop==="move"');
  await run('fireDrag("草稿","drop");fireDrag("项目计划.md","dragend")');
  await until('!q("[data-drop], [data-dragging]")');
  await fs.access(path.join(workspace,'项目计划.md'));
  assert.equal(await run('moves.length'),1);
  await until('!q(".toast")');
  await run('accept=true; fireDrag("项目计划.md","dragstart"); fireDrag("草稿","dragover")');
  await until('node("草稿").dataset.drop==="move"');
  await capture('drag');
  await run('fireDrag("草稿","drop");true');
  await until('hasChild("草稿","项目计划.md") && all(".tree-name").filter(el=>el.textContent==="项目计划.md").length===1');
  await fs.access(path.join(workspace,'草稿','项目计划.md'));
  await assert.rejects(fs.stat(path.join(workspace,'项目计划.md')), {code:'ENOENT'});
  await run('var title=q(".md-editable-host h1"); title.textContent="导读（未保存）"; title.dispatchEvent(new Event("input",{bubbles:true})); true');
  await until('!!q(".editor-tab.active .dirty")');
  await run('fireDrag("第一章","dragstart"); fireDrag("草稿","dragover");fireDrag("草稿","drop");true');
  await until('hasChild("草稿","第一章") && !hasChild("学习资料","第一章")');

  assert.equal(await run('moves.length'),3);
  await run('q("[data-action=save]").click()');
  await until('q(".toast")?.textContent === "已保存"');
  await assert.rejects(fs.stat(path.join(nested,'导读.md')), {code:'ENOENT'});
  assert.equal(await fs.readFile(path.join(workspace,'草稿','第一章','导读.md'),'utf8'),'# 导读（未保存）');
  await until('hasChild("第一章","导读.md")');
  await open('导读.md');
  assert.equal(await run('all(".editor-tab").length'),3);

  for (const name of extraTabs) await open(name);
  const full = await run('tabSize()');
  console.log('Overflow tabs', full);
  assert.ok(full[3]>full[2] && full[0]===full[1] && full[4]==='hidden');
  await until('q(".tab-strip").scrollLeft>0 && q(".editor-tab.active").getBoundingClientRect().right<=q(".tab-strip").getBoundingClientRect().right+1');
  await capture('tabs');
  await run('q(".tab-strip").dispatchEvent(new WheelEvent("wheel",{deltaY:-100,bubbles:true,cancelable:true}))');
  await until('q(".tab-strip").scrollLeft < tabSize()[3]-tabSize()[2]-50');
  await run('q(".workspace-files.root > div > .file-node").click()');
  await until('q(".editor-tab:first-child").classList.contains("active")');
  await until('q(".tab-strip").scrollLeft===0');
  await action('安排.mdx','复制');
  await action('知识库','粘贴');
  await until('all(".workspace-files.root > div > .file-node").some(row => row.textContent.includes("安排.mdx"))');
  await fs.access(path.join(workspace,'安排.mdx'));
  await menu();
  await run('window.confirm=()=>true; q(".node-menu-item.danger").click()');
  await until('!q(".workspace-root")');
  assert.deepEqual(await run('window.lulu.workspaceList()'),[]);
  await fs.access(path.join(workspace,'草稿','第一章','导读.md'));
  console.log('Workspace menu, folder expansion, clipboard, drag & drop and tabs passed');

  const state = path.join(dir,'workspaces.json');
  const damaged = JSON.stringify([null,{rootPath:workspace,name:'笔记'},42,{rootPath:workspace},{}]);
  await fs.writeFile(state,damaged);
  assert.deepEqual(await run('lulu.workspaceList()'),[{rootPath:workspace,name:'笔记'}]);
  assert.equal((await run('lulu.workspaceRename('+JSON.stringify(workspace)+',"更新")')).ok,true);
  await fs.writeFile(state,'[{"truncated"');
  assert.equal((await run('lulu.workspaceAdd([])')).ok,true);
  assert.equal((await run('lulu.workspaceList()')).length,1);
  const backups = (await fs.readdir(dir)).filter(file=>file.startsWith('workspaces.json.bak-'));
  const recovery = await Promise.all(backups.map(name=>fs.readFile(path.join(dir,name),'utf8')));
  assert.ok(recovery.includes(damaged) && recovery.includes('[{"truncated"'));
  console.log('Partial and truncated workspace settings recovered with originals retained');
}

app.whenReady().then(test).then(()=>app.exit(0)).catch(err=>{console.error(err);app.exit(1);});
