// Run with electron scripts/test-toolbar.mjs [--packaged] after building.
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import electron from 'electron';
import {RendererIpc} from '../src/main/renderer-ipc.js';
import {registerAI} from '../src/main/ai.js';
import {registerHistory} from '../src/main/history.js';

const { app, BrowserWindow, ipcMain } = electron;
const project = fileURLToPath(new URL('../', import.meta.url));
const packed = process.argv.includes('--packaged');
const resources = path.join(project, 'release/win-unpacked/resources');
const root = packed ? path.join(resources, 'app.asar') : project;
const renderer = packed ? path.join(resources, 'app') : path.join(root, 'build-output/renderer');
const dir = await mkdtemp(path.join(project, 'build-output/toolbar-test-'));
app.setPath('userData', dir);
app.disableHardwareAcceleration();
const sample = 'alpha\n\nmiddle\n\nomega';
let saved;
app.whenReady().then(async () => {
  console.log('Fixture:', dir);
  const win = new BrowserWindow({
    show: false, height: 740, width: 1100,
    webPreferences: { preload: path.join(root, 'src/preload/preload.cjs'), backgroundThrottling: false },
  });
  const getWindow = () => win.isDestroyed()?null:win;
  const context = {getWindow,ipc:new RendererIpc(electron.ipcMain,getWindow,path.join(renderer,'index.html'))};
  ipcMain.handle('lulu:workspace-list', () => [{ rootPath: dir, name: '测试' }]);
  registerAI(context);
  registerHistory(context);
  ipcMain.handle('lulu:fs-list-dir', () => ({ok:true, files: ['test.md','empty.md','blocks.md'], directories: []}));
  const blocks = ['# 开发笔记', '', '```javascript', 'const message = "Hello";', 'console.log(message);', '```',
    '', '| 语言 | 版本 |', '| :--- | ---: |', '| Rust | 1 |', '| Java | 21 |'].join('\n');
  ipcMain.handle('lulu:fs-read-file', (_, file) => ({ok:true, text: file.endsWith('empty.md') ? '' : file.endsWith('blocks.md') ? blocks : sample}));
  ipcMain.handle('lulu:fs-write-file', (_, file, text) => { saved = text; return {ok:true}; });
  win.webContents.on('console-message', info => { if (info.level === 'error') console.log(info.message); });
  const run = s => win.webContents.executeJavaScript(s);
  const until = async expr => {
    for (let i=0; i<150; i++) {
      if (await run(expr)) return;
      await wait(30);
    }
    throw Error('Timeout ' + expr);
  };
  async function save() {
    saved = undefined;
    await run('q("[data-action=save]").click()');
    for (let i=0; i<50 && saved === undefined; i++) await wait(10);
    await until('!!q("[data-action=save]:enabled")');
    return saved;
  }
  await win.loadFile(path.join(renderer, 'index.html'));
  await until('!!document.querySelector(".file-node")');
  await run('document.querySelector(".tour-skip")?.click()');
  await until('document.querySelector(".app-header .logo img")?.naturalWidth > 0');
  await run(`
    window.q = s => document.querySelector(s);
    window.clickTool = id => q('[data-command="'+id+'"]').click();
    window.choose = (el, start, end) => {
      q('.md-editable-host').focus();
      const r = document.createRange(); r.setStart(el, start); r.setEnd(el, end);
      getSelection().removeAllRanges(); getSelection().addRange(r);
    };
    q('.file-node').click();
  `);
  await until('!!q(".md-editable-host p")');
  await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
  await wait(180);
  console.log('Toolbar size', await run('q(".toolbar-row").getBoundingClientRect().toJSON()'));
  await writeFile(path.join(dir, 'toolbar.png'), (await win.webContents.capturePage(undefined, {stayHidden:true})).toPNG());
  for (const mode of ['preview','code']) {
    if (mode === 'code') {
      await run('q("[data-action=mode]").click()');
      await until('!!q(".cm-content")');
    }
    const pick = async () => run(mode === 'preview'
      ? 'choose(q(".md-editable-host p:nth-child(2)").firstChild,0,6)'
      : 'var view = q(".cm-content").cmTile.root.view; view.focus(); view.dispatch({selection:{anchor:7,head:13}})');
    const act = async action => {
      if (action === 'h2') await run('var menu=q(".format-tools select"); menu.value="h2";menu.dispatchEvent(new Event("change",{bubbles:true}))');
      else await run('clickTool("' + action + '")');
      await wait(20);
    };
    for (const [action, expected] of Object.entries({
      bold: '**middle**', italic: '*middle*', underline: '<u>middle</u>', strike: '~~middle~~',
      inline: '\x60middle\x60', quote: '> middle', ul: '- middle', ol: '1. middle', task: '- [ ] middle',
      h2: '## middle', code: '\x60\x60\x60\nmiddle\n\x60\x60\x60', formula: '$middle$',
      table: '| --- |', rule: '---', mermaid: '\x60\x60\x60mermaid', link: '[middle](https://example.org)', image: '![middle](pic.png)',
    })) {
      await pick();
      await act(action);
      if (action === 'link' || action === 'image') {
        await until('!!q("dialog[open] input[required]")');
        const url = action === 'link' ? 'https://example.org' : 'pic.png';
        await run('var field=q("dialog input[required]"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,"'+url+'");field.dispatchEvent(new Event("input",{bubbles:true}));');
        await run('q("dialog .primary").click()');
        await wait(100);
      }
      const text = await save();
      if (!text?.includes(expected)) console.log(await run('document.body.innerText.slice(-500)'), text);
      console.log(mode, action);
      assert.ok(text?.includes(expected) && text.startsWith('alpha') && text.endsWith('omega'), action);
      await act('undo');
      assert.equal(await save(), sample, 'undo '+action);
      await act('redo');
      assert.equal(await save(), text, 'redo '+action);
      if (['bold','italic','strike','underline','quote','ul','ol','task','code','inline','h2','formula','link'].includes(action)) {
        await act(action === 'link' ? 'unlink' : action);
        assert.equal(await save(), sample, 'toggle '+action);
      } else await act('undo');
    }
    await pick(); await act('bold'); await act('clear');
    assert.equal(await save(), sample, 'clear '+mode);
    if (mode === 'preview') {
      await run('window.key = key => q(".md-editable-host").dispatchEvent(new KeyboardEvent("keydown",{key,bubbles:true,cancelable:true})); true');
      for (const [kind, selector] of Object.entries({quote:'blockquote p', ul:'li', ol:'li', task:'li', h2:'h2', code:'pre code'})) {
        await pick(); await act(kind);
        await run('choose(q("'+selector+'").lastChild,0,0); key("Backspace")');
        assert.equal(await save(), sample, 'backspace '+kind);
      }
      await pick();
      await run('document.execCommand("insertText",false,">"); key(" "); document.execCommand("insertText",false,"引用"); key("Enter"); document.execCommand("insertText",false,"普通正文")');
      assert.equal(await save(), 'alpha\n\n> 引用\n\n普通正文\n\nomega');
      for (let i = 0; i < 5; i++) await act('undo');
      assert.equal(await save(), sample);
      await run('var paragraphs=document.querySelectorAll(".md-editable-host p");getSelection().setBaseAndExtent(paragraphs[0].firstChild,0,paragraphs[1].firstChild,6)');
      await act('ul');
      assert.equal(await save(), '- alpha\n- middle\n\nomega');
      await act('ul');
      assert.equal(await save(), sample);
      await pick(); await act('task');
      await run('q(".task-item input").click()');
      assert.equal(await save(), 'alpha\n\n- [x] middle\n\nomega');
      await act('undo'); await act('undo');
      assert.equal(await save(), sample);
    }
  }
  await run('view.dispatch({selection:{anchor:0,head:13}});clickTool("bold")');
  assert.equal(await save(), '**alpha**\n\n**middle**\n\nomega');
  await run('clickTool("bold")');
  assert.equal(await save(), sample);
  await run('document.querySelectorAll(".file-node")[1].click()');
  await until('q(".editor-tab.active")?.innerText.includes("empty.md") && q(".cm-content")?.textContent===""');
  await run('clickTool("quote")');
  assert.equal(await save(), '> ');
  await run('clickTool("quote")');
  assert.equal(await save(), '');
  await run('q("[data-action=mode]").click()');
  await until('!!q(".md-editable-host p")');
  await run('clickTool("quote"); document.execCommand("insertText", false, "开始"); key("Enter"); document.execCommand("insertText", false, "下一段")');
  assert.equal(await save(), '> 开始\n\n下一段');
  await run('q("[data-action=mode]").click()');
  await until('q(".cm-content")?.textContent.includes("下一段")');
  assert.equal(await save(), '> 开始\n\n下一段');
  await run('document.querySelectorAll(".file-node")[2].click()');
  await until('q(".cm-content")?.textContent.includes("Rust")');
  async function shot(name) {
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
    await wait(140);
    await writeFile(path.join(dir,name+'.png'), (await win.webContents.capturePage(undefined,{stayHidden:true})).toPNG());
  }
  for (const preview of [false,true]) {
    if (preview) {
      await run('q("[data-action=mode]").click()');
      await until('!!q("pre code") && !q(".document-loading")');
      await run('choose(q("pre code").firstChild,2,2)');
    } else {
      await run('view=q(".cm-content").cmTile.root.view;view.focus();view.dispatch({selection:{anchor:view.state.doc.line(4).from+2}})');
    }
    const lang = 'q(".context-tools select")';
    await until(lang + '?.value==="javascript"');
    assert.ok(await run(lang + '.options.length') > 190);
    assert.ok(await run(preview ? 'CSS.highlights.get("syntax-keyword").size' : 'document.querySelectorAll(".cm-content .syntax-keyword").length'));
    assert.equal(await run(preview ? 'q("pre").dataset.count' : 'String(document.querySelectorAll(".code-row").length)'), '2');
    await shot(preview ? 'code-preview' : 'code-source');
    await run('var language='+lang+'; language.value="rust";language.dispatchEvent(new Event("change",{bubbles:true}));');
    assert.equal(await save(), blocks.replace('javascript','rust'));
    await run('clickTool("undo")');
    assert.equal(await save(), blocks);
    if (preview) await run('choose(q("tbody td").firstChild,1,1)');
    else await run('view.dispatch({selection:{anchor:view.state.doc.line(10).from+3}})');
    await until('!!q("[data-table=rowAbove]")');
    await shot(preview ? 'table-preview' : 'table-source');
    for (const action of ['rowBelow','rowAbove','colLeft','colRight','deleteRow','deleteCol']) {
      const button = 'q("[data-table='+action+']")';
      await until(button+'?.disabled===false');
      await run(button+'.click()');
      const next = await save();
      console.log(preview ? 'preview' : 'source', action, next.slice(next.indexOf('|')));
      assert.notEqual(next, blocks);
      if (action === 'deleteRow') assert.ok(!next.includes('Rust') && next.includes('Java'));
      if (action === 'deleteCol') assert.ok(!next.includes('语言') && next.includes('版本'));
      await run('clickTool("undo")');
      assert.equal(await save(), blocks);
      if (preview) await run('choose(q("tbody td").firstChild,1,1)');
      else await run('view.dispatch({selection:{anchor:view.state.doc.line(10).from+3}})');
    }
  }
  await run('q("[data-action=mode]").click()');
  await until('!!q(".cm-content")');
  const article = Array.from({length:150},(_,n) => '第' + n + '段 **相同内容** 还有[链接](https://example.org)').join('\r\n\r\n');
  await run('view=q(".cm-content").cmTile.root.view;view.dispatch({changes:{from:0,to:view.state.doc.length,insert:'+JSON.stringify(article)+'}})');
  await run('var start=view.state.doc.line(241).from+8; view.dispatch({selection:{anchor:start,head:start+4}});q("[data-action=mode]").click()');
  await until('!!q(".md-editable-host strong") && !q(".document-loading")');
  assert.equal(await run('getSelection().toString()'),'相同内容');
  assert.equal(await run('getSelection().anchorNode.parentElement.closest("p").textContent.slice(0,5)'),'第120段');
  assert.ok(await run('q(".md-editable-host").scrollTop > 1200'));
  await run('choose(q(".md-editable-host p:nth-child(116) a").firstChild,0,2);q("[data-action=mode]").click()');
  await until('!!q(".cm-content")');
  await until('q(".cm-content").cmTile.root.view.scrollDOM.scrollTop > 1000 && !!q(".selected-source")');
  await shot('selection');
  assert.deepEqual(await run('view=q(".cm-content").cmTile.root.view;var sel=view.state.selection.main;[view.state.doc.lineAt(sel.from).number,view.state.sliceDoc(sel.from,sel.to),view.scrollDOM.scrollTop > 1000]'),[231,'链接',true]);
  const math = ['# 数学公式', '质量与能量的关系为 $E=mc^2$，其中 $c$ 表示光速。',
    '$$\nx=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}\n$$', '行内代码 `$E=mc^2$`，价格 $5 和 $10。', '输入测试'].join('\n\n');
  await run('view.dispatch({changes:{from:0,to:view.state.doc.length,insert:'+JSON.stringify(math)+'},selection:{anchor:0}})');
  await run('q("[data-action=mode]").click()');
  await until('!!q(".md-editable-host h1") && !q(".document-loading")');
  assert.equal(await run('document.querySelectorAll(".md-formula").length'),3);
  assert.ok(await run('!!q(".md-formula msup") && !!q(".display-math mfrac") && document.fonts.check("16px KaTeX_Main")'));
  await shot('math');
  await run('var last=q(".md-editable-host > p:last-child");choose(last.firstChild,4,4);clickTool("formula")');
  assert.ok(await run('!!last.querySelector(".katex msup")'));
  assert.equal(await save(),math + '$E=mc^2$');
  await run('last.querySelector(".md-formula").dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
  await until('!!q(".formula-dialog textarea")');
  await run('var input=q(".formula-dialog textarea");Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(input,"x^3");input.dispatchEvent(new Event("input",{bubbles:true}))');
  await run('q(".formula-dialog .primary").click()');
  assert.equal(await save(),math + '$x^3$');
  await run('clickTool("undo")');
  assert.equal(await save(),math + '$E=mc^2$');
  await run('clickTool("undo")');
  assert.equal(await save(),math);
  await run('last=q(".md-editable-host > p:last-child");choose(last.firstChild,4,4);for(const c of "$x^2$。") document.execCommand("insertText",false,c);true');
  assert.ok(await run('!!last.querySelector(".md-formula msup")'));
  assert.equal(await save(),math+'$x^2$。');
  await run('q("[data-action=mode]").click()');
  await until('!!q(".cm-content")');
  assert.equal(await run('q(".cm-content").cmTile.root.view.state.doc.toString()'),math+'$x^2$。');
  await copyFile(path.join(renderer,'icons/icon.png'),path.join(dir,'image.png'));
  const pictures = ['# 图片缩放', '![应用图标](image.png "Lulu MD")',
    '图标预览 · 保持原始比例', '<img src="image.png" alt="缩略图" width="64">'].join('\n\n');
  const preview = async () => {
    await run('q("[data-action=mode]").click()');
    await until('q(".md-editable-host img")?.naturalWidth === 256 && !q(".document-loading")');
  };
  const sourceMode = async () => {
    await run('q("[data-action=mode]").click()');
    await until('!!q(".cm-content")');
    return run('q(".cm-content").cmTile.root.view.state.doc.toString()');
  };
  await run('view=q(".cm-content").cmTile.root.view;view.dispatch({changes:{from:0,to:view.state.doc.length,insert:'+JSON.stringify(pictures)+'},selection:{anchor:0}})');
  await preview();
  assert.equal(await run('q("img[alt=缩略图]").width'),64);
  const mouse = (type,x,y) => win.webContents.sendInputEvent({
    type, button:'left', x:Math.round(x), y:Math.round(y), clickCount:1,
    modifiers:type==='mouseMove' ? ['leftButtonDown'] : [],
  });
  async function drag(delta, cancel=false) {
    const img = await run('q(".md-editable-host img").getBoundingClientRect().toJSON()');
    mouse('mouseDown',img.x+20,img.y+20);
    mouse('mouseUp',img.x+20,img.y+20);
    await until('!!q(".image-frame [data-corner=se]")');
    const h = await run('q(".image-frame [data-corner=se]").getBoundingClientRect().toJSON()');
    const x=h.x+h.width/2, y=h.y+h.height/2;
    mouse('mouseDown',x,y);
    mouse('mouseMove',x+delta,y+delta);
    await until('q(".md-editable-host img").width==='+Math.round(img.width+delta));
    if (cancel) {
      win.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});
      win.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});
      await until('q(".image-size span")?.textContent.includes("256 × 256") && q(".md-editable-host img").width===256');
    }
    mouse('mouseUp',x+delta,y+delta);
    await wait(100);
  }
  await drag(-48,true);
  assert.equal(await save(),pictures);
  await drag(-64);
  await until('q(".image-size span")?.textContent.includes("192 × 192")');
  await shot('image-resize');
  const resized = pictures.replace('![应用图标](image.png "Lulu MD")','<img src="image.png" alt="应用图标" title="Lulu MD" width="192">');
  assert.equal(await save(),resized);
  await run('clickTool("undo")');
  assert.equal(await save(),pictures);
  await run('clickTool("redo")');
  assert.equal(await save(),resized);
  await run('q(".md-editable-host img").click()');
  await until('!!q(".image-frame")');
  assert.equal(await sourceMode(),resized);
  assert.equal(await run('view=q(".cm-content").cmTile.root.view;view.state.sliceDoc(view.state.selection.main.from,view.state.selection.main.to)'),resized.split('\n\n')[1]);
  await preview();
  assert.equal(await run('q(".md-editable-host img").width'),192);
  assert.equal(await run('getSelection().getRangeAt(0).cloneContents().querySelector("img")?.alt'), '应用图标');
  await run('q(".md-editable-host img").click()');
  await until('!!q(".image-size button")');
  await run('q(".image-size button").click()');
  assert.equal(await save(),pictures);
  assert.equal(await run('q(".md-editable-host img").width'),256);
  console.log('Image resize, formula and toolbar tests passed');
  app.exit(0);
}).catch(err => { console.error(err); app.exit(1); });
