// Run after build:app with electron scripts/test-export.mjs [--packaged].
// Exercise the actual buttons and IPC bridge. Stub only the workspace
// list and native save dialog, keeping all writes in an isolated fixture.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { createRequire } from 'node:module';
import electron from 'electron';
import {RendererIpc} from '../src/main/renderer-ipc.js';
const { app, BrowserWindow, dialog, ipcMain } = electron;
const project = fileURLToPath(new URL('../', import.meta.url));
const packed = process.argv.includes('--packaged');
const resources = path.join(project, 'release/win-unpacked/resources');
const root = packed ? path.join(resources, 'app.asar') : project;
const renderer = packed ? path.join(resources, 'app') : path.join(root, 'build-output/renderer');
const dir = await fs.mkdtemp(path.join(project, 'build-output/export-test-'));
app.setPath('userData', dir);
app.disableHardwareAcceleration();
const fixture = path.join(dir, '示例');
const source = path.join(fixture, '导出测试.md');
const load = file => import(pathToFileURL(path.join(root, 'src/main', file)).href);

async function test() {
  // Resolve extraResources next to the ASAR, as the packaged executable does.
  if (packed) Object.defineProperty(process, 'resourcesPath', { value: resources });
  await fs.mkdir(fixture);
  const diagram = [
    'flowchart TD',
    '  id1(this is an example flow diagram) --> id2(modify me to see changes!)',
    '  id2 --> id3(Click the top button to preview the changes)',
    '  id3 --> id4(Learn about mermaid diagrams - mermaid.js.org)',
  ].join('\n');
  const branch = 'flowchart TD\nA(开始) --> B{是否导出？}\nB -->|是| C(保存)\nB -->|否| D(继续编辑)';
  const sequence = 'sequenceDiagram\n Alice->>Bob: 发送请求\n Note over Bob: 等待回复\n Bob-->>Alice: 已完成';
  const original = [diagram, sequence, branch].map(code => ['```mermaid', code, '```'].join('\n')).join('\n\n');
  await fs.writeFile(source, original);
  const pixels = Buffer.alloc(180 * 64 * 4);
  for (let i=0; i<180*64; i++) pixels.writeUInt32LE(i % 180 < 90 ? 0xff2563eb : 0xff09b392, i*4);
  const sample = electron.nativeImage.createFromBitmap(pixels,{width:180,height:64}).toPNG();
  await fs.writeFile(path.join(dir, '彩色 示例.png'), sample);
  const win = new BrowserWindow({
    show: false, height: 800, width: 1200,
    webPreferences: {
      preload: path.join(root, 'src/preload/preload.cjs'),
      backgroundThrottling: false, sandbox: true, contextIsolation: true,
    },
  });
  const run = code => win.webContents.executeJavaScript(code);
  const until = async (expr) => {
    for (let i = 0; i < 200; i++) {
      if (await run(expr)) return;
      await wait(50);
    }
    throw new Error('Timeout: ' + expr + '\n' + await run('document.body.innerText.slice(-500)'));
  };
  const getWindow = () => win.isDestroyed()?null:win;
  const context = {getWindow,ipc:new RendererIpc(electron.ipcMain,getWindow,path.join(renderer,'index.html'))};
  ipcMain.handle('lulu:workspace-list', () => [{ rootPath: fixture, name: '示例' }]);
  (await load('file-tree.js')).registerFileTreeHandlers(context);
  (await load('ai.js')).registerAI(context);
  (await load('history.js')).registerHistory(context);
  (await load('export.js')).registerExportHandlers(context);
  await win.loadFile(path.join(renderer, 'index.html'));
  await until('!!document.querySelector(".file-node")');
  await run('document.querySelector(".tour-skip")?.click()');
  await run(`
    window.progressStates = [];
    new MutationObserver(() => {
      const host = document.querySelector(".md-editable-host");
      const bar = document.querySelector(".document-loading progress");
      if (host) progressStates.push([bar?.value || 100, getComputedStyle(host).visibility,
        host.querySelectorAll(".mermaid-diagram svg").length]);
    }).observe(document.body, {childList:true, attributes:true, subtree:true});
    true
  `);
  await run('Array.from(document.querySelectorAll(".file-node")).find(el => el.textContent.includes("导出测试.md")).click()');
  await until('!!document.querySelector(".md-editable-host")');
  await until('document.querySelectorAll(".mermaid-diagram svg").length === 3');
  await until('!document.querySelector(".document-loading")');
  const progress = await run('progressStates');
  assert.ok(progress.some(([n,visibility]) => n < 100 && visibility === 'hidden'));
  assert.ok(progress.every(([,visibility,count]) => visibility === 'hidden' || count === 3));
  assert.equal(progress.at(-1)[1], 'visible');
  await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
  await wait(220);
  const bounds = await run('document.querySelector(".mermaid-diagram").getBoundingClientRect().toJSON()');
  const preview = await win.webContents.capturePage({
    x: Math.floor(bounds.x), y: Math.floor(bounds.y),
    width: Math.ceil(bounds.width), height: Math.ceil(bounds.height),
  }, { stayHidden: true });
  await fs.writeFile(path.join(dir, 'preview.png'), preview.toPNG());
  const labels = await run(`Array.from(document.querySelector('.mermaid-diagram').querySelectorAll('svg .node'), node => {
    const shape = node.querySelector('.label-container');
    const box = shape.getBoundingClientRect();
    const text = node.querySelector('.label text').getBoundingClientRect();
    return {
      fill: getComputedStyle(shape).fill,
      gap: Math.min(text.top - box.top, text.left - box.left, box.bottom - text.bottom, box.right - text.right),
    };
  })`);
  assert.equal(labels.length, 4);
  assert.ok(labels.every(label => label.gap >= 8), JSON.stringify(labels));
  assert.equal(new Set(labels.map(label => label.fill)).size, 3);
  const edgeLabels = await run(`Array.from(document.querySelectorAll('.mermaid-diagram .edgeLabel'))
    .filter(label => label.textContent.trim())
    .map(label => getComputedStyle(label.querySelector('rect')).opacity)`);
  assert.deepEqual(edgeLabels, ['1', '1']);
  // Already rendered nodes must change in place without marking the file dirty.
  const sources = 'Array.from(document.querySelectorAll(".mermaid-diagram"), el => el.dataset.src)';
  const unchanged = await run(sources);
  const themeReady = id => until('document.querySelectorAll(".mermaid-diagram[data-rendered=\'1\'][data-render-theme=' + id + '] svg").length === 3');
  await run('document.querySelector("[data-action=settings]").click()');
  await until('!!document.querySelector(".settings-dialog:modal")');
  const themes = await run('Array.from(document.querySelectorAll("[data-theme-id]"), el=>el.dataset.themeId)');
  function contrast(a,b) {
    const lum = rgb => rgb.match(/\d+/g).slice(0,3).reduce((sum,channel,index) => {
      const v = channel/255;
      return sum + [0.2126,0.7152,0.0722][index]*(v <= 0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4);
    }, 0);
    const x = lum(a), y = lum(b);
    return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);
  }
  const fills = new Set();
  const actorFills = new Set();
  for (const id of themes) {
    await run('document.querySelector("[data-theme-id=' + id + ']").click()');
    await themeReady(id);
    const colors = await run(`(() => {
      const style = selector => getComputedStyle(document.querySelector('.mermaid-diagram ' + selector));
      return {
        panel: getComputedStyle(document.querySelector('.mermaid-diagram')).backgroundColor,
        label: style('.edgeLabel rect').fill,
        node: style('.lulu-start .label-container').fill,
        actor: style('rect.actor').fill,
        pairs: [
          ...Array.from(document.querySelectorAll('.mermaid-diagram .node'), n =>
            [getComputedStyle(n.querySelector('.label-container')).fill,getComputedStyle(n.querySelector('.label text tspan') || n.querySelector('.label text')).fill]),
          [style('rect.actor').fill,style('text.actor > tspan').fill],
          [style('.edgeLabel rect').fill,style('.edgeLabel text').fill],
        ],
      };
    })()`);
    assert.equal(colors.label, colors.panel, id + ' ' + JSON.stringify(colors));
    for (const [bg,fg] of colors.pairs) assert.ok(contrast(bg,fg) >= 4.5, id+' '+bg+' '+fg);
    fills.add(colors.node);
    actorFills.add(colors.actor);
  }
  assert.equal(fills.size, themes.length);
  assert.equal(actorFills.size, themes.length);
  await run(`for (const id of ['dark','eye','cyberpunk','dark']) document.querySelector('[data-theme-id='+id+']').click()`);
  await themeReady('dark');
  await run('document.querySelector(".settings-dialog header button").click()');
  await until('!document.querySelector(".settings-dialog")');
  assert.deepEqual(await run(sources), unchanged);
  assert.ok(await run('!document.querySelector(".editor-tab .dirty")'));
  await win.webContents.capturePage(undefined,{stayHidden:true});
  await wait(450);
  await fs.writeFile(path.join(dir, 'preview-dark.png'), (await win.webContents.capturePage(undefined,{stayHidden:true})).toPNG());
  console.log('Mermaid themes passed',themes.length);
  await run('document.querySelector(".mermaid-diagram .node").dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
  await until('!!document.querySelector(".diagram-editor .mw-svg-host .node")');
  await wait(320);
  assert.ok(await run(`getComputedStyle(document.querySelector('.diagram-editor main > div')).backgroundColor ===
    getComputedStyle(document.querySelector('.mermaid-diagram')).backgroundColor`));
  await fs.writeFile(path.join(dir, 'visual.png'), (await win.webContents.capturePage(undefined,{stayHidden:true})).toPNG());
  await run('document.querySelector(".diagram-editor .node").dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
  await until('!!document.querySelector(".mw-inplace-editor")');
  await run('var box=document.querySelector(".mw-inplace-editor");box.textContent="新节点";box.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}))');
  await until('document.querySelector(".diagram-editor textarea").value.includes("新节点")');
  await run('document.querySelector(".diagram-editor .primary").click()');
  await until('!document.querySelector(".diagram-editor") && document.querySelector(".mermaid-diagram svg")?.textContent.includes("新节点")');
  await run('document.querySelector("[data-action=mode]").click()');
  await until('!!document.querySelector(".cm-content")');
  const actual = await run('document.querySelector(".cm-content").cmTile.root.view.state.doc.toString()');
  assert.ok(actual.includes('新节点') && actual.endsWith(branch+'\n\x60\x60\x60'),actual);
  await run('document.querySelector("[data-action=mode]").click()');
  await until('document.querySelectorAll(".mermaid-diagram svg").length === 3 && !document.querySelector(".document-loading")');
  await themeReady('dark');
  console.log('Visimer passed');
  const edited = '<h1>未保存的导出测试</h1><p>正文和图片</p><p><img src="../彩色 示例.png" alt="本地图"></p>' +
    '<p>质量与能量 $E=mc^2$</p><p>$$\\frac{a}{b}$$</p>' +
    '<pre><code class="language-javascript">const test = 12;<br>  console.log(test);<br><br>// 代码换行测试<br>const long = "' + 'abc'.repeat(56) + '";</code></pre>' +
    '<table><tr><th>格式</th><th style="text-align:center">状态</th></tr><tr><td>Word</td><td><strong>完成</strong></td></tr>' +
    '<tr><td>表格内公式</td><td>$x^2$</td></tr><tr><td>换行</td><td>第一行<br>第二行</td></tr></table>' +
    '<div class="mermaid-diagram" data-src="' + encodeURIComponent(diagram) + '"></div>';
  await run('const host = document.querySelector(".md-editable-host"); host.innerHTML = ' +
    JSON.stringify(edited) + '; host.dispatchEvent(new Event("input", { bubbles: true }));' +
    'window.steps = []; window.lulu.onExportProgress(p => window.steps.push(p.percent)); true');
  for (const [format, mode] of [['pdf', 'save'], ['docx', 'cancel'], ['docx', 'error'], ['docx', 'save']]) {
    let calls = 0;
    const target = path.join(fixture, '导出测试.' + format);
    dialog.showSaveDialog = async (_parent, options) => {
      calls++;
      assert.equal(options.defaultPath, target);
      await until('document.querySelector("dialog:modal progress")?.value === 90');
      if (format === 'pdf') {
        await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
        await wait(150);
        const screen = await win.webContents.capturePage(undefined, { stayHidden: true });
        await fs.writeFile(path.join(dir, 'progress.png'), screen.toPNG());
      }
      assert.equal(await run('document.querySelectorAll("button[data-export]:disabled").length'), 2);
      if (mode === 'cancel') return { canceled: true };
      return { filePath: mode === 'error' ? path.join(dir, 'missing', 'test.docx') : target };
    };
    const button = 'document.querySelector("button[data-export=\\"' + format.toUpperCase() + '\\"]")';
    await run('window.steps = []; ' + button + '.click()');
    await until('window.steps.length > 0 && !document.querySelector("dialog") && !' + button + '.disabled');
    const info = await run('({steps, toast: document.querySelector(".toast")?.innerText})');
    console.log(format, mode, info);
    assert.equal(calls, 1);
    assert.deepEqual(info.steps, [5, 15, 25, 60, ...(format === 'pdf' ? [75] : [61,69,77]), 90,
      ...(mode === 'cancel' ? [] : [95]), ...(mode === 'save' ? [100] : [])]);
    if (mode === 'error') assert.match(info.toast, /导出失败/);
    if (mode === 'cancel') assert.equal(info.toast, undefined);
    if (mode !== 'save') {
      assert.equal(await fs.stat(target).catch(() => null), null);
      continue;
    }
    const bytes = await fs.readFile(target);
    if (format === 'pdf') {
      assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
      assert.ok(bytes.includes(Buffer.from('%%EOF')));
    } else {
      const JSZip = createRequire(import.meta.url)('jszip');
      const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
      const body = await zip.file('word/document.xml').async('string');
      assert.match(body, /未保存的导出测试/);
      assert.match(body, /<w:tbl>/);
      const cells = Array.from(body.matchAll(/<w:tc>([\s\S]+?)<\/w:tc>/g), match => match[1]);
      assert.equal(cells.length,8);
      for (const [index, text] of ['格式','状态','Word','完成','表格内公式','','换行','第一行'].entries()) {
        assert.ok(cells[index].includes(text));
        assert.match(cells[index], /<w:tcW w:type="dxa" w:w="\d{4}"/);
      }
      assert.match(cells[5], /<w:drawing>/);
      assert.match(cells[7], /<w:br\/>[\s\S]*第二行/);
      assert.match(body, /<w:tblCellMar>[\s\S]*?<w:bottom w:type="dxa" w:w="120"/);
      assert.match(body, /<w:trHeight w:val="540" w:hRule="atLeast"/);
      assert.match(body, /<w:tblHeader\/>/);
      assert.match(body, /descr="E=mc\^2"/);
      assert.doesNotMatch(body, /<undefined>|\$E=mc/);
      const rows = body.split('</w:p>').filter(p => p.includes('w:wordWrap'));
      assert.equal(rows.length,5);
      assert.ok(rows[0].includes('const') && rows[1].includes('console') && rows[3].includes('换行测试'));
      assert.ok(rows[0].includes('A20B62'));
      assert.equal((body.match(/<a:blip /g) || []).length, 5);
      const drawingIds = [...body.matchAll(/<wp:docPr id="(\d+)"/g)].map(match => match[1]);
      assert.equal(new Set(drawingIds).size,5,'Drawing IDs must be unique within the document');
      const media = zip.file(/^word\/media\/.*\.png$/);
      assert.equal(media.length, 5);
      for (const file of media) {
        const png = electron.nativeImage.createFromBuffer(await file.async('nodebuffer'));
        assert.ok(!png.isEmpty() && png.toBitmap().some((v,i) => i%4 !== 3 && v < 130), file.name + ' is blank');
      }
      const widths = await Promise.all(media.map(async file =>
        electron.nativeImage.createFromBuffer(await file.async('nodebuffer')).getSize().width));
      assert.ok(widths.includes(180));
      assert.ok(widths.some(width => width > 300));
    }
  }
  async function checkEquations(xml, expected) {
    const result = await run(`(() => {
      const doc = new DOMParser().parseFromString(${JSON.stringify(xml)},'application/xml');
      const all = (tag, el=doc) => Array.from(el.getElementsByTagName(tag));
      const math = all('m:oMath');
      return {
        equations:math.length,
        display:all('m:oMathPara').length,
        table:all('w:tc').filter(cell => all('m:oMath', cell).length).length,
        valid:!doc.querySelector('parsererror') && !all('mc:AlternateContent').length &&
          math.every(eq => ['w:p','m:oMathPara'].includes(eq.parentNode.nodeName) && eq.textContent.trim()) &&
          all('m:r').every(run => all('w:rFonts',run)[0]?.getAttribute('w:ascii') === 'Cambria Math' &&
            !all('m:rPr',run)[0]?.previousElementSibling) &&
          all('m:nary').every(op => all('m:e',op)[0]?.childElementCount > 0),
      };
    })()`);
    assert.deepEqual(result, {...expected, valid:true});
  }
  // The split button retains an editable Word math export for capable readers.
  const editable = path.join(fixture, '原生公式.docx');
  dialog.showSaveDialog = async () => ({filePath:editable});
  await run('document.querySelector("[popovertarget=docx-options]").click()');
  await until('!!document.querySelector("#docx-options:popover-open")');
  assert.ok(await run('document.querySelector("#docx-options").getBoundingClientRect().top < 100'));
  await run('document.querySelector("#docx-options button:last-child").click()');
  await until('!document.querySelector("dialog") && !document.querySelector("[data-export=\\"DOCX\\"]").disabled');
  const native = await createRequire(import.meta.url)('jszip').loadAsync(await fs.readFile(editable));
  const xml = await native.file('word/document.xml').async('string');
  assert.match(xml, /<m:sSup>/);
  assert.match(xml, /<m:f>/);
  await checkEquations(xml, {equations:3,display:1,table:1});
  assert.match(xml,/<\/w:tbl><w:p><w:pPr><w:spacing [^>]*w:before="160"[^>]*\/><\/w:pPr><w:r><w:drawing>/);
  assert.doesNotMatch(xml,/undefined/);
  // Exercise the Markdown parser as well as the editable HTML above.
  const notes = ['# 学习笔记','质量与能量的关系为 $E=mc^2$，光速为 $c$。',
    ['| 名称 | 公式 | 备注 |','| :--- | :---: | ---: |','| **动能** | $E_k = \\frac{1}{2}mv^2$ | 单位 J |',
      '| 累加 | $\\sum_{i=1}^{n}i$ | 结果 |','| 体积 | 长 × 宽 × 高 | 120 |','| 说明 | 第一行<br>第二行 | |'].join('\n'),
    '$$\nx=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}\n$$', '$$\\int_{-\\infty}^{\\infty}e^{-x^2}\\,dx=\\sqrt{\\pi}$$'
  ].join('\n\n');
  for (const editableMath of [true,false]) {
    const filePath = path.join(fixture, editableMath ? '公式表格-编辑.docx' : '公式表格-兼容.docx');
    dialog.showSaveDialog = async () => ({filePath});
    const response = await run('window.lulu.exportDocument(' + JSON.stringify({
      sourcePath:source, workspacePath:fixture, format:'docx', content:notes, editableMath
    }) + ')');
    assert.ok(response.ok, response.error);
    const doc = await createRequire(import.meta.url)('jszip').loadAsync(await fs.readFile(filePath));
    const contents = await doc.file('word/document.xml').async('string');
    assert.doesNotMatch(contents, /undefined|\$\$/);
    assert.equal((contents.match(/<w:tc>/g) || []).length,15);
    if (editableMath) {
      await checkEquations(contents, {equations:6,display:2,table:2});
      assert.match(await doc.file('word/settings.xml').async('string'), /<m:mathFont m:val="Cambria Math"/);
      assert.doesNotMatch(contents, /<w:drawing>/);
    } else {
      assert.doesNotMatch(contents, /<m:oMath\b/);
      assert.equal(doc.file(/^word\/media\/.*\.png$/).length,6);
      assert.match(contents, /<w:position w:val="-\d+"/);
    }
  }
  const {toWord} = await load('word-export.js');
  const {formulaAt} = await import('../src/shared/formulas.js');
  const comparison = '$a<b>c$';
  const inline = {type:'math',content:comparison,meta:formulaAt(comparison)};
  const compared = await createRequire(import.meta.url)('jszip').loadAsync(
    await toWord([{type:'inline',children:[inline,inline]}], {editableMath:true}));
  const comparedXml = await compared.file('word/document.xml').async('string');
  await checkEquations(comparedXml, {equations:2,display:0,table:0});
  assert.equal((comparedXml.match(/a&lt;b&gt;c/g) || []).length,2);
  // Exercise Windows paths, spaces, HTML, data URLs, and explicit failure
  // feedback without relying on any particular file on the user's machine.
  const local = path.join(dir, '彩色 示例.png');
  const more = [
    '![路径](' + local + ')',
    '![文件](' + pathToFileURL(local).href + ')',
    '<img alt="HTML" src="../彩色 示例.png" width="90">',
    '<img src="../彩色 示例.png" width="360" alt="放大图片">',
    '![内嵌](data:image/png;base64,' + sample.toString('base64') + ')',
  ].join('\n\n');
  for (const format of ['pdf','docx']) {
    const filePath = path.join(dir, 'images.' + format);
    dialog.showSaveDialog = async (_,opts) => {
      assert.equal(opts.defaultPath, path.join(format === 'pdf' ? fixture : dir, '导出测试.'+format));
      return {filePath};
    };
    const out = await run('window.lulu.exportDocument(' + JSON.stringify({
      sourcePath: source, workspacePath:fixture, format, content:more
    }) + ')');
    assert.equal(out.ok, true, out.error);
    assert.deepEqual(out.missing, []);
    if (format === 'docx') {
      const zip = await createRequire(import.meta.url)('jszip').loadAsync(await fs.readFile(filePath));
      const xml = await zip.file('word/document.xml').async('string');
      assert.equal((xml.match(/<a:blip /g) || []).length, 5);
      const sizes = Array.from(xml.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"/g), ([,cx,cy]) => [cx/9525,cy/9525]);
      assert.deepEqual(sizes, [[180,64],[180,64],[90,32],[360,128],[180,64]]);
    }
  }
  // A document opening with thematic breaks is not necessarily YAML metadata.
  const withRules = '---\n首段正文不能丢失\n---\n\n后续段落';
  const rulesFile = path.join(dir,'rules.docx');
  dialog.showSaveDialog = async () => ({filePath:rulesFile});
  const rulesResult = await run('lulu.exportDocument('+JSON.stringify({
    sourcePath:source,format:'docx',content:withRules
  })+')');
  assert.equal(rulesResult.ok,true,rulesResult.error);
  const rulesZip = await createRequire(import.meta.url)('jszip').loadAsync(await fs.readFile(rulesFile));
  assert.match(await rulesZip.file('word/document.xml').async('string'),/首段正文不能丢失/);
  // Simulate a failed resource locally. There must be one request per URL,
  // while each occurrence still has an independent diagnostic.
  const originalFetch = globalThis.fetch;
  let requests = 0;
  try {
    globalThis.fetch = async () => {requests++;return {ok:false};};
    const duplicate = '![a](https://example.invalid/x.png)\n\n![b](https://example.invalid/x.png)';
    const out = await run('lulu.exportDocument('+JSON.stringify({
      sourcePath:source,format:'pdf',content:duplicate
    })+')');
    assert.equal(out.ok,false);
    assert.deepEqual(out.missing.map(item=>item.line),[1,3]);
    assert.equal(requests,1);
  } finally { globalThis.fetch=originalFetch; }
  let asked = 0;
  dialog.showSaveDialog = async () => {asked++;return {canceled:true};};
  const invalid = '---\ntitle: test\n---\n\n第一行\n![1](missing.png)\n\n|图|\n|---|\n|![2](lost.jpg)|';
  await run('document.querySelector("[data-action=mode]").click()');
  await until('!!document.querySelector(".cm-content")');
  await run('var cm=document.querySelector(".cm-content").cmTile.root.view;cm.dispatch({changes:{from:0,to:cm.state.doc.length,insert:'+JSON.stringify(invalid)+'}})');
  for (const type of ['PDF','DOCX']) {
    if (type === 'PDF') {
      await run('document.querySelector("[data-action=mode]").click()');
      await until('!!document.querySelector(".md-editable-host") && !document.querySelector(".document-loading")');
    }
    await run('document.querySelector("button[data-export=\\"'+type+'\\"]").click()');
    await until('document.querySelectorAll(".missing-image").length===2 && !!document.querySelector(".image-warning")');
    assert.equal(await run('document.querySelector(".cm-content").cmTile.root.view.state.selection.main.from'),invalid.indexOf('![1]'));
    if (type === 'PDF') {
      await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
      await wait(300);
      await fs.writeFile(path.join(dir, 'warning.png'), (await win.webContents.capturePage(undefined,{stayHidden:true})).toPNG());
    }
    await run('document.querySelector(".image-warning button").click()');
    await until('document.querySelector(".image-warning").textContent.includes("lost.jpg")');
    assert.equal(await run('document.querySelector(".cm-content").cmTile.root.view.state.selection.main.from'),invalid.indexOf('![2]'));
    assert.equal(await run('var v=document.querySelector(".cm-content").cmTile.root.view; v.state.sliceDoc(v.state.selection.main.from,v.state.selection.main.to)'), '![2](lost.jpg)');
    await run('document.querySelector(".image-warning button:last-child").click()');
    await until('!document.querySelector(".image-warning")');
    assert.equal(asked, 0);
  }
  assert.equal(await fs.readFile(source, 'utf8'), original);
  assert.equal(BrowserWindow.getAllWindows().length, 1);
}

app.whenReady().then(async () => {
  console.log('Fixture:', dir);
  await test();
  console.log('Export tests passed');
  app.exit(0);
}).catch(error => {
  console.error(error);
  app.exit(1);
});
