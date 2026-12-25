// Isolated Electron profile. Run after build:app, optionally with --packaged.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import electron from 'electron';
import {messages} from '../src/shared/messages.js';

const {app, BrowserWindow, Menu} = electron;
const project = fileURLToPath(new URL('../', import.meta.url));
const {version} = JSON.parse(await fs.readFile(path.join(project,'package.json'),'utf8'));
const output = path.join(project,'build-output');
const profile = await fs.mkdtemp(path.join(output,'preferences-'));
app.setPath('userData',profile);
app.disableHardwareAcceleration();

async function runTest() {
  for (const [key, values] of Object.entries(messages)) {
    const slots = text => (text.match(/\{\w+\}/g) || []).sort();
    assert.equal(values.length,4,key);
    for (const value of values) {
      assert.ok(value.trim(),key);
      assert.deepEqual(slots(value),slots(key),key);
    }
  }
  const dir = path.join(profile,'Notes');
  await fs.mkdir(dir);
  await fs.writeFile(path.join(profile,'workspaces.json'),JSON.stringify([{name:'Notes',rootPath:dir}]));
  await fs.writeFile(path.join(dir,'Markdown.md'),'# Lulu MD\n\n保留原文 · Keep my text\n\n$E=mc^2$\n\n```js\nconst text = "Hello";\n```');
  await app.whenReady();
  const packed = process.argv.includes('--packaged');
  let win, file;
  if (packed) {
    const resources = path.join(project,'release/win-unpacked/resources');
    const src = path.join(resources,'app.asar/src');
    win = new BrowserWindow({show:false,webPreferences:{preload:path.join(src,'preload/preload.cjs'),backgroundThrottling:false}});
    const load = name => import(pathToFileURL(path.join(src,'main',name)).href);
    const getWindow = () => win;
    await (await load('workspaces.js')).registerWorkspaceHandlers({getWindow});
    (await load('file-tree.js')).registerFileTreeHandlers({getWindow});
    file = path.join(resources,'app/index.html');
    (await load('ai.js')).registerAI({getWindow, renderer:file});
    (await load('history.js')).registerHistory({getWindow, renderer:file});
    await win.loadFile(file);
  } else {
    const ready = new Promise(resolve => app.once('browser-window-created', (_,window) => {
      win = window;
      win.show = () => {};
      win.webContents.setBackgroundThrottling(false);
      win.webContents.once('did-finish-load',resolve);
    }));
    await import('../src/main/index.js');
    await ready;
    file = path.join(output,'renderer/index.html');
  }
  win.setContentSize(1000,600);
  const run = code => win.webContents.executeJavaScript(code);
  const setup = () => run('window.q=s=>document.querySelector(s); window.all=s=>[...document.querySelectorAll(s)]; true');
  const click = selector => run('q('+JSON.stringify(selector)+').click()');
  const until = async condition => {
    for (let i=0;i<100;i++) {
      if (await run(condition)) return;
      await delay(40);
    }
    throw Error(condition + '\n' + await run('document.body.innerText.slice(0,600)'));
  };
  const shot = async name => {
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
    await win.webContents.capturePage(undefined,{stayHidden:true});
    await delay(350);
    const image = await win.webContents.capturePage(undefined,{stayHidden:true});
    await fs.writeFile(path.join(output,name+'.png'),image.toPNG());
  };
  const language = async id => {
    await run('var select=q(".locale-picker select"); select.value="'+id+'";select.dispatchEvent(new Event("change",{bubbles:true}));true');
    await until('document.documentElement.lang==="'+id+'"');
  };
  await setup();
  await until('!!q(".tour:modal") && !!q(".file-node")');
  assert.deepEqual(await run('[document.documentElement.lang,document.documentElement.dataset.theme]'),['zh-CN','light']);
  assert.ok(await run('q("[data-action=search]").nextElementSibling.matches("[data-action=settings]")'));
  await shot('first-tour');
  await language('en');
  assert.match(await run('q(".tour h2").textContent'),/Welcome/);
  for (let i=0;i<10;i++) {
    await until('q(".tour header")?.innerText.includes("'+(i+1)+' / 10")');
    if (i === 6) assert.match(await run('q(".tour-card p").textContent'),/AI/);
    if (i === 2) assert.match(await run('q(".tour-card p").textContent'),/name or content/);
    assert.ok(await run('q(".tour-card").getBoundingClientRect().bottom <= innerHeight && q(".tour-ring").offsetWidth>0'));
    await click('.tour .primary');
  }
  await until('!q("dialog")');
  await click('.file-node');
  await until('!!q(".md-editable-host[aria-busy=false] .md-formula")');
  await run('window.original=q(".md-editable-host"); var p=original.querySelector("p");p.textContent+="!";p.dispatchEvent(new Event("input",{bubbles:true}));true');
  await until('!!q(".dirty")');
  await click('[data-action=settings]');
  await until('!!q(".settings-dialog:modal")');
  await shot('settings-en');
  const titles = {'zh-CN':'保存','zh-TW':'儲存',en:'Save',ja:'保存',ko:'저장'};
  for (const [id,title] of Object.entries(titles)) {
    await language(id);
    await until('q("[data-action=save]").title==="'+title+'"');
    assert.equal(await run('q(".app-header").scrollWidth > innerWidth'),false);
    assert.equal(await run('q(".settings-content").scrollHeight > q(".settings-content").clientHeight+1'),false);
    if (!packed) {
      await delay(50);
      assert.ok(Menu.getApplicationMenu().items.some(item=>item.submenu?.items.some(i=>i.label===title)),id);
    }
    await click('[data-page=guide]');
    await until('!!q(".manual")');
    assert.equal(await run('q(".manual-version").textContent'),'v'+version);
    const guide = await run(`all(".manual details").map(section => ({
      title:section.querySelector("summary").textContent,
      body:section.textContent,
    }))`);
    const column=Object.keys(titles).indexOf(id)-1;
    for (const key of ['临时文件','工作区','搜索','保存与冲突处理','保存与导出','AI 助手','对话历史','知识库','历史版本','备份','快捷键']) {
      const label=column<0 ? key : messages[key][column];
      assert.ok(guide.some(section=>section.title===label),id+' '+label);
    }
    assert.match(guide[0].body,/UTF-8/);
    if (id==='en') assert.doesNotMatch(guide.map(s=>s.body).join(''),/\p{Script=Han}/u);
    await run('all(".manual details").forEach(el=>el.open=true)');
    assert.ok(await run('q(".settings-content").scrollWidth <= q(".settings-content").clientWidth + 1'),id);
    for(const page of ['memory','ai']) {
      await click('[data-page='+page+']');
      await until('!!q(".ai-settings")');
      if(page==='ai') {
        for(const panel of ['chat','context','model']) {
          await click('[data-chat=config-'+panel+']');
          assert.ok(await run('q(".settings-content").scrollWidth<=q(".settings-content").clientWidth+1'),id+panel);
          if(id==='en')assert.doesNotMatch(await run('q(".ai-settings").innerText'),/\p{Script=Han}/u);
        }
      }
      if(id==='en')assert.doesNotMatch(await run('q(".ai-settings").innerText'),/\p{Script=Han}/u);
    }
    await click('[data-page=backup]');
    await until('all(".backup-list button[data-backup]").length===12');
    assert.ok(await run('q(".settings-content").scrollWidth <= q(".settings-content").clientWidth + 1'),id);
    await click('[data-backup=settings-export]');
    await until('!!q(".backup-form")');
    assert.ok(await run('q(".settings-content").scrollWidth <= q(".settings-content").clientWidth + 1'),id);
    await click('[data-page=appearance]');
    await until('!!q(".theme-list")');
  }
  await language('zh-CN');
  const themes = await run('all("[data-theme-id]").map(el=>el.dataset.themeId)');
  const tintedThemes = ['eye','sepia','solarized','rose'];
  assert.ok(themes.length<=10 && ['light','dark','cyberpunk',...tintedThemes].every(id=>themes.includes(id)));
  const backgrounds = new Set();
  for (const id of themes) {
    await click('[data-theme-id='+id+']');
    await until('q("[data-theme-id='+id+']").ariaPressed==="true"');
    backgrounds.add(await run('getComputedStyle(original).backgroundColor'));
    const scrollbar = await run('getComputedStyle(original).scrollbarColor');
    if (tintedThemes.includes(id)) {
      assert.match(scrollbar, /rgba\(0, 0, 0, 0\)$/, id);
    } else {
      assert.equal(scrollbar, 'auto', id);
    }
    assert.equal(await run('getComputedStyle(q(".tab-strip")).scrollbarColor'), 'auto', id);
    if (['dark','eye','light'].includes(id)) await shot('settings-'+id);
  }
  assert.equal(backgrounds.size,themes.length);
  assert.ok(await run('original===q(".md-editable-host") && original.innerText.includes("Keep my text!") && !!q(".dirty")'));
  await click('[data-page=about]');
  await until('q(".about-app")?.innerText.includes("Lulu MD")');
  await click('.settings-dialog header button');
  await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"F1"}))');
  await until('!!q(".manual")');
  await shot('user-guide');
  await click('[data-page=tour]');
  await until('!!q(".tour:modal")');
  await click('.tour-skip');
  await click('[data-action=mode]');
  await until('!!q(".cm-content")');
  await run('window.cm=q(".cm-content");window.dispatchEvent(new KeyboardEvent("keydown",{key:",",ctrlKey:true}))');
  await until('!!q(".settings-dialog:modal")');
  await language('ja');
  await click('[data-theme-id=cyberpunk]');
  await click('.settings-dialog header button');
  assert.ok(await run('cm===q(".cm-content") && cm.innerText.includes("Keep my text!")'));
  await shot('theme-source');
  const ink = await run(`[...q('.cm-line.code-row').querySelectorAll('span')].filter(el=>!el.children.length).map(el=>[el.textContent, getComputedStyle(el).color])`);
  assert.ok(new Set(ink.map(([,color])=>color)).size>=2, JSON.stringify(ink));
  await win.loadFile(file);
  await setup();
  await until('!!q(".file-node")');
  assert.deepEqual(await run('[document.documentElement.lang,document.documentElement.dataset.theme,!!q(".tour")]'),['ja','cyberpunk',false]);
  await click('.file-node');
  await until('!!q(".md-editable-host[aria-busy=false] .md-formula")');
  await shot('theme-preview');
  await click('[data-action=mode]');
  await until('!!q(".cm-content")');
  await click('[data-action=settings]');
  await language('ko');
  await click('.settings-dialog header button');
  assert.equal(await run('q(".cm-content").cmTile.root.view.state.phrase("Fold line")'),'줄 접기');
  await run('localStorage.setItem("lulu.preferences", JSON.stringify({locale:"bad",theme:"bad",toured:true}))');
  await win.loadFile(file);
  await setup();
  await until('!!q(".file-node")');
  assert.deepEqual(await run('[document.documentElement.lang,document.documentElement.dataset.theme,!!q(".tour")]'),['zh-CN','light',false]);
  console.log('Preferences, menu, tour, manual, persistence and editor state passed', {packed});
}

const timeout = setTimeout(()=>{console.error('Preferences test timed out');app.exit(1);},45000);
runTest().then(()=>{clearTimeout(timeout);app.exit(0);}).catch(err=>{console.error(err);app.exit(1);});
