// Exercise the real application window, menus and IPC with an isolated profile.
import electron from 'electron';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';

const {app, dialog, Menu} = electron;
const root = fileURLToPath(new URL('../',import.meta.url));
const profile = await fs.mkdtemp(path.join(root,'build-output/document-safety-'));
app.setPath('userData',profile);
app.disableHardwareAcceleration();

async function test() {
  const dir = path.join(profile,'notes #100%');
  const first = path.join(dir,'first.md');
  const other = path.join(dir,'other.md');
  await fs.mkdir(dir);
  const original = '\uFEFFFirst\r\nNext\r\n';
  await fs.writeFile(first,original);
  await fs.writeFile(other,'Other');
  const diagram = path.join(dir,'diagram.md');
  const diagramText = ['# 登录流程','','## 二级等保','','~~~mermaid','flowchart LR','A[登录] --> B[验证]','~~~'].join('\n');
  await fs.writeFile(diagram,diagramText);
  const image=path.join(dir,'chart#1%20.png');
  await fs.copyFile(path.join(root,'build-output/renderer/icons/icon.png'),image);
  const picture = path.join(dir,'picture.md');
  const pictureText = '![demo](chart%231%2520.png)\n\n![lost](missing.png "保留说明")\n\n[文档](file.md "提示") ``a`b`` test';
  await fs.writeFile(picture,pictureText);
  await fs.writeFile(path.join(profile,'workspaces.json'),JSON.stringify([{rootPath:dir,name:'Test'}]));
  let win;
  const loaded = new Promise(resolve => app.once('browser-window-created',(_,window) => {
    win=window;
    win.show=()=>{};
    win.webContents.setBackgroundThrottling(false);
    win.webContents.once('did-finish-load',resolve);
    win.webContents.on('console-message',info=>{if(info.level==='error')console.error(info.message);});
  }));
  await import('../src/main/index.js');
  await loaded;
  const run = code => win.webContents.executeJavaScript(code);
  const click = sel => run('q('+JSON.stringify(sel)+').click()');
  async function until(code, attempts = 165) {
    for (let i=0;i<attempts;i++) {
      if (await run(code)) return;
      await wait(30);
    }
    throw Error(code+'\n'+await run('document.body.innerText.slice(0,500)'));
  }
  await run(`
    window.q=s=>document.querySelector(s);
    window.rows=s=>Array.from(document.querySelectorAll(s));
    window.item=name=>rows('.file-node').find(n=>n.querySelector('.tree-name').textContent===name);
    window.answer=false;
    window.confirmations=[];
    window.confirm=message=>{confirmations.push(message);return answer;};
    window.edit=text=>q(".cm-content").cmTile.root.view.dispatch({changes:{from:0,insert:text}});
    true
  `);
  await until('!!item("first.md") && !!q(".tour-skip")');
  await click('.tour-skip');
  await run('item("diagram.md").click()');
  const ready = '!!q(".md-editable-host[aria-busy=false] .mermaid-diagram svg")';
  const afterDiagram = '!!q(".md-editable-host .mermaid-diagram + p")?.contains(getSelection().anchorNode)';
  await until(ready, 600);
  const bounds = await run(`(() => {
    const host = q('.md-editable-host').getBoundingClientRect();
    const chart = q('.mermaid-diagram').getBoundingClientRect();
    return {x:Math.round(host.left + host.width / 2), near:Math.ceil(chart.bottom + 2), far:Math.floor(host.bottom - 45)};
  })()`);
  assert.ok(bounds.far > bounds.near);
  async function clickBelow(y) {
    for (const type of ['mouseDown','mouseUp']) {
      win.webContents.sendInputEvent({type,button:'left',clickCount:1,x:bounds.x,y});
    }
    await until(afterDiagram);
    assert.equal(await run('!!q(".editor-tab.active .dirty")'),false);
  }
  async function closeDiagram() {
    await click('.editor-tab.active .tab-close');
    await until('!!q(".open-empty")');
  }
  for (const y of [bounds.far, bounds.near]) {
    await run('getSelection().collapse(q(".md-editable-host h2"),0)');
    await clickBelow(y);
  }
  await click('[data-action=mode]');
  await until('!!q(".cm-content")');
  assert.equal(await run('q(".cm-content").cmTile.root.view.state.doc.toString()'),diagramText);
  assert.equal(await run('q(".cm-content").cmTile.root.view.state.selection.main.head'),diagramText.length);
  await click('[data-action=mode]');
  await until(ready);
  await until(afterDiagram);
  await win.webContents.insertText('图后新增正文');
  await until('q(".mermaid-diagram + p")?.textContent === "图后新增正文" && !!q(".editor-tab.active .dirty")');
  await click('[data-command=undo]');
  await until(ready);
  await until(afterDiagram);
  assert.equal(await run('!!q(".editor-tab.active .dirty")'),false);
  await click('[data-command=redo]');
  await until('q(".mermaid-diagram + p")?.textContent === "图后新增正文"');
  await click('[data-action=save]');
  await until('!q(".editor-tab.active .dirty")');
  assert.equal(await fs.readFile(diagram,'utf8'),diagramText+'\n\n图后新增正文');
  await closeDiagram();
  // Markdown accepts an unclosed fence at EOF. New prose must survive a reload.
  const unclosed = '````mermaid\nflowchart LR\nA --> B\n';
  await fs.writeFile(diagram,unclosed);
  await run('item("diagram.md").click()');
  await until(ready);
  await clickBelow(bounds.far);
  await win.webContents.insertText('正文');
  await until('!!q(".editor-tab.active .dirty")');
  await click('[data-action=save]');
  await until('!q(".editor-tab.active .dirty")');
  assert.equal(await fs.readFile(diagram,'utf8'),unclosed+'````\n\n正文');
  await closeDiagram();
  await run('item("diagram.md").click()');
  await until(ready);
  assert.equal(await run('q(".mermaid-diagram + p")?.textContent'),'正文');
  await closeDiagram();
  console.log('Clicking below a final Mermaid diagram, mode switch, undo/redo and save passed');
  await run('item("picture.md").click()');
  await until('!!q(".md-editable-host[aria-busy=false] img")');
  assert.ok(await run('q(".md-editable-host img").naturalWidth>0'),'special characters in the document path');
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[image]});
  const picked=await run('lulu.chooseImage('+JSON.stringify(first)+')');
  assert.equal(picked.url,'chart%231%2520.png');
  await run(`
    const p=q(".md-editable-host p:last-child");
    q(".md-editable-host").focus();
    getSelection().collapse(p.lastChild,p.lastChild.length);
    document.execCommand("insertText",false,"!");
    true;
  `);
  await until('!!q(".editor-tab.active .dirty")');
  await click('[data-action=save]');
  await until('!q(".editor-tab.active .dirty")');
  assert.equal(await fs.readFile(picture,'utf8'),pictureText+'!');
  console.log('Broken image warnings, link titles and inline code did not change the saved text');
  await run(`
    window.confirm=()=>true;
    item("picture.md").querySelector(".tree-dots").click();
  `);
  await until('!!q(".node-menu-item.danger")');
  await click('.node-menu-item.danger');
  await until('!!q(".hist-modal .primary")');
  assert.ok(await run('q(".hist-modal input[type=radio]").checked'));
  await click('.hist-modal .primary');
  await until('!!q(".open-empty")');
  await assert.rejects(fs.access(picture),{code:'ENOENT'});
  assert.ok(await run('lulu.history("list").then(r=>r.value.docs.some(d=>d.path.endsWith("picture.md") && d.deleted && d.count>=2))'));
  // Simulate a failed preview dependency; the editor must retain the source.
  await run(`
    window.confirm=message=>{confirmations.push(message);return answer;};
    window.realHighlight=window.Highlight;
    window.Highlight=class {constructor(){throw Error("fixture: preview unavailable");}};
    true
  `);
  await run('item("first.md").click()');
  await until('!!q(".cm-content") && !!q(".toast.error") && !q(".document-loading")');
  assert.equal(await run('q(".cm-content").cmTile.root.view.state.doc.toString()'),'First\nNext\n');
  await run('window.Highlight=realHighlight;true');
  await click('[data-action=mode]');
  await until('!!q(".md-editable-host[aria-busy=false]")');
  await click('[data-action=mode]');
  await until('!!q(".cm-content")');
  console.log('Deleting an open workspace file and recovery from preview failure passed');
  assert.equal(await run('q(".cm-content").cmTile.root.view.state.doc.toString()'),'First\nNext\n');
  await run('edit("Edited ");true');
  await until('!!q(".editor-tab.active .dirty")');
  // Prevent a broken guard from actually destroying our test window.
  let unguarded=0;
  win.on('close',e=>{if(!e.defaultPrevented){unguarded++;e.preventDefault();}});
  const failures=[];
  for(let i=0;i<2;i++){
    win.close();
    await wait(120);
    if(unguarded || !await run('!!q(".close-guard-actions")')) {
      failures.push('Unguarded close after '+i+' cancellations');
      break;
    }
    await click('.close-guard-actions button');
    await until('!q(".close-guard-actions")');
  }
  await click('.editor-tab .tab-close');
  await wait(100);
  if(!await run('!!q(".editor-tab.active .dirty") && confirmations.length===1')) {
    failures.push('Closing a workspace tab discarded an edit');
  }
  assert.deepEqual(failures,[]);
  const reload = Menu.getApplicationMenu().items.flatMap(item=>item.submenu?.items || []).find(item=>item.label==='重新加载');
  reload.click();
  await until('!!q(".close-guard-actions")');
  await click('.close-guard-actions button');
  await until('!!q(".editor-tab.active .dirty") && !q(".close-guard-actions")');
  console.log('Repeated close, reload cancellation and dirty workspace tabs passed');
  await run('item("other.md").click()');
  await until('q(".editor-tab.active .tab-name")?.textContent==="other.md" && !!q(".cm-content")');
  await run('edit("Second ");true');
  await until('rows(".editor-tab .dirty").length===2');
  dialog.showSaveDialog=async()=>({filePath:first,canceled:false});
  await until('!q(".toast")');
  await click('.document-actions .btn[title*=另存为]');
  await until('!!q(".toast.error")');
  assert.equal(await fs.readFile(first,'utf8'),original);
  assert.equal(await run('rows(".editor-tab .dirty").length'),2);
  console.log('Save As cannot overwrite another open document');
  await fs.writeFile(other,'Externally modified');
  await click('[data-action=save]');
  await until('confirmations.length===2');
  assert.equal(await fs.readFile(other,'utf8'),'Externally modified');
  assert.equal(await run('rows(".editor-tab .dirty").length'),2);
  win.close();
  await until('!!q(".close-guard-actions")');
  await click('.close-guard-actions .primary');
  await until('!q(".close-guard-actions") && rows(".editor-tab .dirty").length===1');
  assert.equal(await fs.readFile(first,'utf8'),'\uFEFFEdited First\r\nNext\r\n');
  assert.equal(await fs.readFile(other,'utf8'),'Externally modified');
  assert.equal(unguarded,0);
  win.close();
  await until('!!q(".close-guard-actions")');
  await run('window.answer=true;true');
  await click('.close-guard-actions .primary');
  for(let i=0;i<120 && !unguarded;i++) await wait(40);
  assert.equal(unguarded,1);
  assert.equal(await fs.readFile(other,'utf8'),'Second Other');
  console.log('External conflicts, failed Save All, retry and explicit overwrite passed');
}
const timer=setTimeout(()=>{console.error('Document safety timed out');app.exit(1);},45000);
app.whenReady().then(test).then(()=>{clearTimeout(timer);app.exit(0);}).catch(err=>{console.error(err);app.exit(1);});
