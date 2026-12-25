// Run with npm run test:open-files. No changes to real workspaces or file associations.
import electron from 'electron';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';

const {app, dialog, Menu} = electron;
const root = fileURLToPath(new URL('../', import.meta.url));
const forward = process.argv.indexOf('--test-forward');
const profile = forward > 0 ? process.argv[forward+1] : await fs.mkdtemp(path.join(root,'build-output/open-files-'));
app.setPath('userData',profile);
app.disableHardwareAcceleration();

async function test() {
  console.log('Test profile:',profile);
  const dir = path.join(profile,'文档 资料');
  const workspace = path.join(profile,'项目');
  const first = path.join(dir,'阅读 笔记.md');
  const second = path.join(dir,'消息队列.MDX');
  const third = path.join(dir,'设计.markdown');
  const moved = path.join(dir,'修改名字.md');
  const saved = path.join(dir,'另存为.md');
  const dropped = path.join(dir,'拖入 中文.md');
  const another = path.join(dir,'另一个.MD');
  const other = path.join(workspace,'阅读 笔记.md');
  const plain = path.join(dir,'ignore.txt');
  await fs.mkdir(dir);
  await fs.mkdir(workspace);
  for (const file of [first,second,third,dropped,another,other,plain]) {
    await fs.writeFile(file,'# '+path.basename(file)+'\n\n'+(file===other?'工作区正文':'临时正文'));
  }
  // Use the actual application entry point, including its early file queue.
  let win;
  const loaded = new Promise(resolve => app.once('browser-window-created', (_,window) => {
    win = window;
    win.show = () => {};
    win.focus = () => {};
    win.webContents.setBackgroundThrottling(false);
    win.webContents.once('did-finish-load',resolve);
    win.webContents.on('console-message',info => { if (info.level==='error') console.error(info.message); });
  }));
  process.argv.push('--',first);
  await import('../src/main/index.js');
  await loaded;
  const wc = win.webContents;
  const run = code => wc.executeJavaScript(code).catch(err => { console.error(code); throw err; });
  const click = s => run('q('+JSON.stringify(s)+').click()');
  const until = async code => {
    for (let i=0;i<140;i++) {
      if (await run(code)) return;
      await wait(40);
    }
    throw Error(code+'\n'+await run('document.body.innerText.slice(0,600)'));
  };
  const setup = () => run(`
    window.q=s=>document.querySelector(s);
    window.all=s=>Array.from(document.querySelectorAll(s));
    window.temp=()=>all('.temporary-files .tree-name').map(el=>el.textContent);
    window.row=name=>all('.temporary-files .tree-item').find(el=>el.querySelector('.tree-name').textContent===name);
    window.active=()=>q('.editor-tab.active .tab-name')?.textContent;
    window.ctrlO=()=>window.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,key:'o',bubbles:true,cancelable:true}));
    true;
  `);
  await setup();
  await until('active()==="阅读 笔记.md" && q(".md-editable-host[aria-busy=false]")?.textContent.includes("临时正文")');
  assert.equal(await run('!!q(".tour")'),false);
  assert.deepEqual(await run('temp()'),[path.basename(first)]);
  assert.deepEqual(await run('lulu.workspaceList()'),[]);
  const launch = (...files) => app.emit('second-instance',{},[process.execPath,process.argv[1],'--',...files],dir);
  // Start a separate Electron process with this isolated single-instance lock.
  await new Promise((resolve,reject) => {
    const child = spawn(process.execPath,[process.argv[1],'--test-forward',profile,'--',second],{
      windowsHide:true,stdio:'ignore',cwd:root,
    });
    child.once('error',reject);
    child.once('exit',code=>code===0 ? resolve() : reject(Error('Second launch failed: '+code)));
  });
  await until('active()==="消息队列.MDX"');
  launch(first);
  await until('temp().length===2 && active()==="阅读 笔记.md"');
  assert.equal(await run('all(".editor-tab").length'),2);
  console.log('Cold startup, second launch and deduplication passed');

  await click('.editor-tab.active .tab-close');
  await until('active()==="消息队列.MDX" && all(".editor-tab").length===1');
  assert.deepEqual(await run('temp()'),[path.basename(first),path.basename(second)]);
  launch(first);
  await until('active()==="阅读 笔记.md" && all(".editor-tab").length===2');
  assert.deepEqual(await run('temp()'),[path.basename(first),path.basename(second)]);
  console.log('Closing an active tab and reopening externally without a workspace passed');

  let selected = [];
  let called = 0;
  dialog.showOpenDialog = async (_win,opts) => {
    called++;
    if (opts.properties.includes('openDirectory')) return {canceled:false,filePaths:[workspace]};
    assert.ok(opts.properties.includes('multiSelections'));
    return {canceled:!selected.length,filePaths:selected};
  };
  await click('[data-action=open-file]');
  await wait(100);
  assert.equal(called,1);
  assert.equal(await run('temp().length'),2);
  selected=[third,second];
  await run('ctrlO()');
  await until('temp().length===3 && active()==="消息队列.MDX"');
  selected=[first];
  const menu=Menu.getApplicationMenu().items.flatMap(item=>item.submenu?.items || []);
  menu.find(item=>item.label==='打开文件').click();
  await until('active()==="阅读 笔记.md"');
  await click('[data-action=workspace]');
  await until('!!q(".workspace-files .file-node")');
  assert.equal(await run('q(".workspace-tree").firstElementChild.matches(".temporary-files")'),true);
  await click('.workspace-files .file-node');
  await until('q(".md-editable-host[aria-busy=false]")?.textContent.includes("工作区正文")');
  assert.equal(await run('all(".editor-tab").length'),4);
  assert.equal(await run('temp().length'),3);
  console.log('Picker, keyboard, menu, ordering and same-name tabs passed');

  // Supply actual disk files through Chromium drag events, including a non-Markdown file.
  const drag = async files => {
    wc.debugger.attach();
    try {
      const send = type => wc.debugger.sendCommand('Input.dispatchDragEvent',{
        type,x:610,y:355,data:{items:[],files,dragOperationsMask:1},
      });
      await send('dragEnter');
      await send('dragOver');
      await until('!!q(".open-drop-overlay")');
      await send('drop');
      await until('!q(".open-drop-overlay")');
    } finally {
      wc.debugger.detach();
    }
  };
  await drag([dropped,another,plain]);
  await until('temp().length===5 && active()==="另一个.MD"');
  assert.equal(await run('all(".editor-tab").length'),6);
  assert.equal(await run('temp().includes("ignore.txt")'),false);
  await until('!!q(".md-editable-host[aria-busy=false]")');
  await until('!q(".toast")');
  await wc.capturePage(undefined,{stayHidden:true});
  await wait(250);
  await fs.writeFile(path.join(profile,'files.png'),(await wc.capturePage(undefined,{stayHidden:true})).toPNG());
  console.log('External multi-file drop passed');

  await click('[data-action=search]');
  await until('!!q(".search-query")');
  await click('[data-mode=content]');
  await run(`
    var input=q(".search-query");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,"临时正文");
    input.dispatchEvent(new Event("input",{bubbles:true}));true;
  `);
  await until('all(".search-hit").length===5');
  await run('var filter=q(".search-filters select");filter.value='+JSON.stringify(workspace)+';filter.dispatchEvent(new Event("change",{bubbles:true}));true');
  await until('q(".search-summary").textContent.includes("没有找到")');
  await click('.search-main-row .icon-btn');
  await until('!q(".search-overlay")');
  console.log('All-workspace and scoped search passed');

  async function action(file,label) {
    await run('row('+JSON.stringify(path.basename(file))+').querySelector(".tree-dots").click()');
    await run('q(".tab-strip")?.dispatchEvent(new Event("scroll"));true');
    await until('all(".temporary-files .node-menu-item").length===12');
    await run('var menu=q(".temporary-files .node-menu");menu.style.maxHeight="200px";menu.scrollTop=menu.scrollHeight');
    await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    assert.ok(await run('q(".temporary-files .node-menu")?.scrollTop>0'),'Scrolling a temporary file menu must keep it open');
    for(const item of ['新建关联对话','查看关联对话','AI 记忆'])assert.ok(await run('all(".temporary-files .node-menu-item").some(el=>el.innerText.trim()==='+JSON.stringify(item)+')'));
    assert.ok(await run('all(".temporary-files .node-menu-item").some(el=>el.innerText.trim()==="排除此文件的版本记录")'));
    assert.ok(await run('all(".temporary-files .node-menu-item").some(el=>el.innerText.trim()==="启用版本管理")'));
    await run('all(".temporary-files .node-menu-item").find(el=>el.innerText.trim()==='+JSON.stringify(label)+').click()');
  }
  await action(first,'重命名');
  await until('!!q(".tree-name-dialog input")');
  await run(`
    var field=q(".tree-name-dialog input");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,"修改名字.md");
    field.dispatchEvent(new Event("input",{bubbles:true}));true;
  `);
  await click('.tree-name-dialog .primary');
  await until('!!row("修改名字.md") && !q(".tree-name-dialog")');
  await fs.access(moved);
  await action(moved,'复制');
  await click('.workspace-root .tree-dots');
  await until('!!q(".workspace-root .node-menu")');
  await run('all(".workspace-root .node-menu-item").find(el=>el.innerText.trim()==="粘贴").click()');
  await until('all(".workspace-files .tree-name").some(el=>el.textContent==="修改名字.md")');
  await fs.access(path.join(workspace,'修改名字.md'));
  await action(third,'从临时列表移除');
  await until('!row("设计.markdown")');
  await fs.access(third);
  await run('window.confirm=()=>true;true');
  await action(another,'删除文件');
  await until('!row("另一个.MD") && active()!=="另一个.MD"');
  await assert.rejects(fs.access(another),{code:'ENOENT'});

  await run('row("修改名字.md").click()');
  await until('active()==="修改名字.md"');
  await click('[data-action=mode]');
  await until('!!q(".cm-content")');
  await run('const v=q(".cm-content").cmTile.root.view;v.dispatch({changes:{from:0,insert:"未保存"}});true');
  await until('!!q(".editor-tab.active .dirty")');
  launch(moved);
  await wait(180);
  assert.equal(await run('q(".cm-content").innerText.includes("未保存")'),true);
  await run('window.confirm=()=>false;true');
  await click('.editor-tab.active .tab-close');
  assert.equal(await run('active()'),'修改名字.md');
  await click('[data-action=save]');
  await until('!q(".editor-tab.active .dirty")');
  assert.match(await fs.readFile(moved,'utf8'),/^未保存/);
  dialog.showSaveDialog = async () => ({canceled:false,filePath:saved});
  await run('document.querySelector(".document-actions .btn[title*=另存为]").click()');
  await until('active()==="另存为.md" && !!row("另存为.md") && !row("修改名字.md")');
  await fs.access(saved);
  assert.deepEqual((await run('lulu.workspaceList()')).map(ws=>ws.rootPath),[workspace]);
  console.log('Rename, copy/paste, delete, close, dirty buffer, save and save-as passed');
  const reload = async () => {
    await win.loadFile(path.join(root,'build-output/renderer/index.html'));
    await setup();
    await until('!!q(".workspace-root")');
  };
  await fs.writeFile(second,'# 重新读取磁盘\n\n临时正文');
  await reload();
  await until('temp().length===3 && active()==="另存为.md"');
  assert.deepEqual(await run('temp()'),[saved,second,dropped].map(file=>path.basename(file)));
  await run('row("消息队列.MDX").click()');
  await until('q(".md-editable-host[aria-busy=false]")?.textContent.includes("重新读取磁盘")');
  await click('[data-action=open-file]');
  await until('!!q(".toast.error")');
  assert.equal(await run('temp().length'),3);
  launch(saved);
  await until('active()==="另存为.md"');
  console.log('Restored paths, latest disk content, active file and closed rows passed');

  // The child folder has never been expanded and didn't exist on first load.
  const sub = path.join(workspace,'开发资料','接口规范');
  const extra = path.join(profile,'项目补充');
  await fs.mkdir(sub,{recursive:true});
  const detail = path.join(sub,'列表.md');
  await fs.writeFile(detail,'# 列表');
  await fs.mkdir(extra);
  await click('.workspace-root');
  await until('q(".workspace-root").ariaExpanded==="false"');
  await drag([sub]);
  await until('document.activeElement.querySelector(".tree-name")?.textContent==="接口规范" && document.activeElement.matches(".dir-node[aria-expanded=true]")');
  await until('all(".file-node .tree-name").some(node=>node.textContent==="列表.md")');
  assert.equal(await run('all(".workspace-root").length'),1);
  await click('.workspace-root');
  await drag([workspace]);
  await until('document.activeElement.matches(".workspace-root[aria-expanded=true]")');
  await drag([extra]);
  await until('all(".workspace-root").length===2 && document.activeElement.title==='+JSON.stringify(extra));
  await drag([extra]);
  await until('!q(".open-drop-overlay")');
  assert.deepEqual((await run('lulu.workspaceList()')).map(ws=>ws.rootPath),[workspace,extra]);
  console.log('New, duplicate, prefix-sharing and deeply nested directory drops passed');

  // Intercept the native boundary: verify the selected item without opening Explorer.
  const shown = [];
  electron.shell.showItemInFolder = file => {shown.push(file);};
  async function location(selector,expected) {
    await run(selector+'.querySelector(".tree-dots").click()');
    await until('!!q(".node-menu")');
    await run('all(".node-menu-item").find(el=>el.textContent.trim()==="打开所在位置").click()');
    for (let i=0;i<60 && !shown.length;i++) await wait(20);
    assert.equal(shown.shift(),expected);
  }
  await location('q(".workspace-root")',workspace);
  await location('all(".dir-node").find(el=>el.querySelector(".tree-name").textContent==="接口规范")',sub);
  await location('all(".workspace-files .file-node").find(el=>el.querySelector(".tree-name").textContent==="列表.md")',detail);
  await location('row("消息队列.MDX")',second);
  console.log('All four Show in Folder menus passed');

  await run('row("拖入 中文.md").click()');
  await until('active()==="拖入 中文.md"');
  await click('[data-action=mode]');
  await until('!!q(".cm-content")');
  await run(`
    const view=q('.cm-content').cmTile.root.view;
    view.dispatch({changes:{from:0,insert:'移动前编辑'}});
    window.dropTemporary = accept => {
      window.confirm=()=>accept;
      const transfer=new DataTransfer();
      const from=row('拖入 中文.md'), target=all('.workspace-root')[1];
      for(const [el,type] of [[from,'dragstart'],[target,'dragover'],[target,'drop'],[from,'dragend']]) {
        el.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:transfer}));
      }
    };
    dropTemporary(false);true;
  `);
  await fs.access(dropped);
  assert.equal(await run('temp().length'),3);
  await run('dropTemporary(true);true');
  await until('temp().length===2 && !row("拖入 中文.md") && all(".workspace-files .tree-name").some(el=>el.textContent==="拖入 中文.md")');
  assert.equal(await run('active()'),'拖入 中文.md');
  assert.equal(await run('!!q(".editor-tab.active .dirty")'),true);
  await click('[data-action=save]');
  await until('!q(".editor-tab.active .dirty")');
  const destination=path.join(extra,path.basename(dropped));
  await assert.rejects(fs.access(dropped),{code:'ENOENT'});
  assert.match(await fs.readFile(destination,'utf8'),/^移动前编辑/);
  await run('row("另存为.md").click()');
  await reload();
  await until('temp().length===2 && active()==="另存为.md"');
  assert.deepEqual(await run('temp()'),[path.basename(saved),path.basename(second)]);
  await click('.editor-tab:not(.active) .tab-close');
  await until('all(".editor-tab").length===1 && active()==="另存为.md"');
  assert.deepEqual(await run('temp()'),[path.basename(saved),path.basename(second)]);
  await reload();
  await until('temp().length===2 && active()==="另存为.md"');
  assert.equal(await run('all(".editor-tab").length'),1);
  await click('[data-action=search]');
  await until('!!q(".search-query")');
  await click('[data-mode=content]');
  await run(`
    var field=q(".search-query");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,"临时正文");
    field.dispatchEvent(new Event("input",{bubbles:true}));
    var select=q(".search-filters select");
    select.value="temporary";
    select.dispatchEvent(new Event("change",{bubbles:true}));true;
  `);
  await until('all(".search-hit").length===2');
  await run('select.value="tabs";select.dispatchEvent(new Event("change",{bubbles:true}));true');
  await until('all(".search-hit").length===1');
  await run('select.value="all";select.dispatchEvent(new Event("change",{bubbles:true}));true');
  await until('all(".search-hit").length===4');
  await click('.search-main-row .icon-btn');
  console.log('Cancelled and completed moves, saved path, persistence and scoped search passed');
  await action(second,'从临时列表移除');
  await until('temp().length===1');
  await fs.access(second);
  await reload();
  await until('active()==="另存为.md"');
  assert.deepEqual(await run('temp()'),['另存为.md']);
  console.log('Removing a closed entry persists without deleting its file');

  await click('.editor-tab.active .tab-close');
  await until('!!q(".open-empty") && !q(".editor-tab")');
  assert.deepEqual(await run('temp()'),['另存为.md']);
  await fs.writeFile(saved,'# 磁盘最新内容\n\n关闭后搜索验证');
  await reload();
  await until('!!row("另存为.md") && !!q(".open-empty")');
  assert.equal(await run('all(".editor-tab").length'),0);
  await click('[data-action=search]');
  await until('!!q(".search-query")');
  assert.equal(await run('q(".search-filters option[value=tabs]").disabled'),true);
  await click('[data-mode=content]');
  await run(`
    var field=q(".search-query");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,"关闭后搜索验证");
    field.dispatchEvent(new Event("input",{bubbles:true}));true;
  `);
  await until('all(".search-hit").length===1');
  await click('.search-hit');
  await until('active()==="另存为.md" && q(".md-editable-host[aria-busy=false]")?.textContent.includes("磁盘最新内容")');
  assert.deepEqual(await run('temp()'),['另存为.md']);
  await click('.editor-tab.active .tab-close');
  await until('!!q(".open-empty")');
  await run('row("另存为.md").click()');
  await until('active()==="另存为.md" && all(".editor-tab").length===1');
  assert.deepEqual(await run('temp()'),['另存为.md']);
  await click('.editor-tab.active .tab-close');
  await until('!!q(".open-empty") && !q(".editor-tab") && temp().length===1');
  wc.session.flushStorageData();
  console.log('Closing the last tab, restoring the list and reopening from search or sidebar passed');
}
if (forward > 0) {
  // Only the original process should own the lock.
  app.exit(app.requestSingleInstanceLock() ? 1 : 0);
} else {
  const timer=setTimeout(()=>{console.error('Timed out');app.exit(1);},50000);
  app.whenReady().then(test).then(()=>{clearTimeout(timer);app.exit(0);}).catch(err=>{console.error(err);app.exit(1);});
}
