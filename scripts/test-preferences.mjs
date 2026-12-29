// Isolated Electron profile. Run after build:app, optionally with --packaged.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import electron from 'electron';
import {messages} from '../src/shared/messages.js';
import {settingTips} from '../src/renderer/setting-tips.js';
import {locales} from '../src/shared/i18n.js';

const {app, Menu} = electron;
const project = fileURLToPath(new URL('../', import.meta.url));
const {version} = JSON.parse(await fs.readFile(path.join(project,'package.json'),'utf8'));
const output = path.join(project,'build-output');
const profile = await fs.mkdtemp(path.join(output,'preferences-'));
app.setPath('userData',profile);
app.disableHardwareAcceleration();

async function runTest() {
  for(const [topic,labels] of Object.entries(settingTips)) {
    assert.equal(labels.length,Object.keys(locales).length,topic);
    assert.ok(labels.every(label=>label.trim()),topic);
    assert.doesNotMatch(labels[2],/\p{Script=Han}/u,topic);
  }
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
  const ready = new Promise(resolve => app.once('browser-window-created', (_,window) => {
    win = window;
    win.show = () => {};
    win.webContents.setBackgroundThrottling(false);
    win.webContents.once('did-finish-load',resolve);
  }));
  if (packed) {
    const resources=path.resolve(process.env.LULU_TEST_RELEASE||path.join(project,'release'),'win-unpacked/resources');
    process.env.LOCALAPPDATA=profile;
    Object.defineProperty(app,'isPackaged',{value:true});
    Object.defineProperty(process,'resourcesPath',{value:resources});
    file=path.join(resources,'app/index.html');
    await import(pathToFileURL(path.join(resources,'app.asar','src/main/index.js')));
  } else {
    await import('../src/main/index.js');
    file=path.join(output,'renderer/index.html');
  }
  await ready;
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
  const helpTopics=async (...expected)=>{
    const topics=await run('all(".settings-dialog [data-help]").map(s=>s.dataset.help)');
    for(const topic of topics)assert.ok(Object.hasOwn(settingTips,topic),topic);
    for(const topic of expected)assert.ok(topics.includes(topic),topic+' missing from '+topics.join(', '));
  };
  const checkTip=async (topic,locale='zh-CN')=>{
    await until('!!q(".settings-dialog [role=tooltip]")');
    const tip=await run(`(()=>{
      const t=q(".setting-tip"),r=t.getBoundingClientRect();
      return {body:t.lastChild.textContent,anchor:q(".setting-help[aria-describedby]")?.getAttribute("aria-describedby"),
        id:t.id,visible:r.top>=0 && r.left>=0 && r.bottom<=innerHeight && r.right<=innerWidth &&
        t.contains(document.elementFromPoint(r.right-12,r.bottom-12))};
    })()`);
    assert.equal(tip.body,settingTips[topic][Object.keys(locales).indexOf(locale)],topic);
    assert.equal(tip.anchor,tip.id);
    assert.ok(tip.visible,topic+' visible inside viewport');
  };
  const dismissTip=async ()=>{
    await run('window.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",cancelable:true}))');
    await until('!q(".setting-tip") && !!q(".settings-dialog:modal")');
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
  // Every destination must keep the same frame, including the close button.
  const checkFrame = async label => {
    const frame=await run(`(() => {
      const dialog=q('.settings-dialog'),nav=q('.settings-layout > nav'),content=q('.settings-content');
      const rect=el=>{const {x,y,width,height}=el.getBoundingClientRect();return [x,y,width,height];};
      const overflow=el=>[el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight];
      return {bounds:rect(dialog),close:rect(q('.settings-layout > section > header > button')),
        dialog:overflow(dialog),nav:overflow(nav),content:overflow(content)};
    })()`);
    assert.deepEqual(frame.dialog,[0,0],label+' dialog');
    assert.deepEqual(frame.nav,[0,0],label+' sidebar');
    assert.equal(frame.content[0],0,label+' horizontal overflow');
    if(await run('!!q(".theme-list,.about-app")'))assert.equal(frame.content[1],0,label+' unnecessary vertical scrollbar');
    return [frame.bounds,frame.close];
  };
  const pages=await run('all(".settings-layout > nav [data-page]:not([data-page=tour])").map(b=>b.dataset.page)');
  const compact=win.getContentSize();
  for(const [width,height] of [[1280,820],compact]){
    win.setContentSize(width,height);
    const [w,h]=win.getContentSize();
    await until('Math.abs(innerWidth-'+w+')<=1 && Math.abs(innerHeight-'+h+')<=1');
    const ref=await checkFrame('appearance '+width);
    for(const page of [...pages.slice(1),'appearance']){
      await click('[data-page='+page+']');
      await until('!!q("[data-page='+page+'][aria-current]")');
      assert.deepEqual(await checkFrame(page+' '+width),ref,page+' moved the settings frame');
    }
    console.log('Settings frame stable across '+pages.length+' pages',ref[0]);
  }
  await shot('settings-en');
  const titles = {'zh-CN':'保存','zh-TW':'儲存',en:'Save',ja:'保存',ko:'저장'};
  for (const [id,title] of Object.entries(titles)) {
    await language(id);
    await checkFrame('appearance '+id);
    await until('q("[data-action=save]").title==="'+title+'"');
    await helpTopics('语言与外观','界面语言','皮肤');
    await run('q(".locale-picker .setting-help").dispatchEvent(new MouseEvent("mouseover",{bubbles:true}))');
    await checkTip('界面语言',id);
    await run('q(".locale-picker .setting-help").dispatchEvent(new MouseEvent("mouseout",{bubbles:true}))');
    await until('!q(".setting-tip")');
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
      if(page==='memory') {
        await helpTopics('启用 AI 记忆','参考历史对话','自动记住有价值的信息');
        await click('[data-chat=add-memory]');
        await until('!!q(".memory-edit")');
        await helpTopics('记忆内容','有效期','设为重要记忆');
      }
      if(page==='ai') {
        for(const panel of ['chat','context','prompts','model']) {
          await click('[data-chat=config-'+panel+']');
          await helpTopics(...{chat:['新对话自动关联','自动清理','空间上限（MB）'],context:['上下文轮数','输出预留','压缩阈值 (%)'],
            prompts:['自定义指令'],model:['启用 AI 助手','在本机加密保存完整对话']}[panel]);
          if(panel==='chat') {
            assert.equal(await run('q("[data-chat=start]").value'),'document');
            await click('[data-help="新对话自动关联"]');
            await checkTip('新对话自动关联',id);
            await dismissTip();
          }
          const tabs=await run('all(".chat-tabs button").map(b=>({y:b.getBoundingClientRect().top,selected:b.ariaPressed==="true"?b.dataset.chat:null,fits:b.scrollWidth<=b.clientWidth+1}))');
          assert.equal(tabs.length,4);
          assert.equal(new Set(tabs.map(b=>b.y)).size,1,id+' AI settings tabs must share one row');
          assert.deepEqual(tabs.map(b=>b.selected).filter(Boolean),['config-'+panel]);
          assert.ok(tabs.every(b=>b.fits),id+' AI settings tab labels must fit');
          assert.ok(await run('q(".chat-tabs").offsetHeight<=52 && q(".ai-settings fieldset").scrollWidth<=q(".ai-settings fieldset").clientWidth+1'),id+panel);
          assert.ok(await run('q(".settings-content").scrollWidth<=q(".settings-content").clientWidth+1'),id+panel);
          if(id==='en')assert.doesNotMatch(await run('q(".ai-settings").innerText'),/\p{Script=Han}/u);
        }
      }
      if(id==='en')assert.doesNotMatch(await run('q(".ai-settings").innerText'),/\p{Script=Han}/u);
    }
    for(const [page,count] of [['models',3],['retrieval',2]]) {
      await click('[data-page='+page+']');
      await until('!!q(".lm-content")');
      for(let tab=0;tab<count;tab++){
        await click('[data-model-tab="'+tab+'"]');
        await until('q("[data-model-tab]")!==null&&all("[data-model-tab]")['+tab+'].ariaPressed==="true"');
        assert.ok(await run('q(".settings-content").scrollWidth<=q(".settings-content").clientWidth+1'),id+' '+page+' '+tab);
        if(id==='en')assert.doesNotMatch(await run('q(".lm").innerText'),/\p{Script=Han}/u);
      }
    }
    await click('[data-page=backup]');
    await until('all(".backup-list button[data-backup]").length===12');
    await helpTopics('全部迁移','全局配置','原文件与工作区','全部历史版本','AI 对话与记忆','知识库索引');
    assert.ok(await run('q(".settings-content").scrollWidth <= q(".settings-content").clientWidth + 1'),id);
    await click('[data-backup=settings-export]');
    await until('!!q(".backup-form")');
    await helpTopics('备份密码','再次输入密码');
    assert.ok(await run('q(".settings-content").scrollWidth <= q(".settings-content").clientWidth + 1'),id);
    await click('[data-page=appearance]');
    await until('!!q(".theme-list")');
  }
  await language('zh-CN');
  await click('[data-page=network]');
  await until('!!q(".network-form")');
  await helpTopics('标准','内网','离线');
  await click('[data-help="内网"]');
  await checkTip('内网');
  assert.ok(await run('q(".network-form input[value=standard]").checked'));
  await dismissTip();
  await click('.network-form input[value=intranet]');
  await helpTopics('允许的服务地址');
  await click('[data-page=history]');
  await until('!!q(".hst-settings .hopts")');
  assert.ok(await run('!q(".hst-exclusions")'));
  assert.ok(await run('!q(".hst-modes,.hst-roots,[data-scope]")&&!q(".hst-settings").innerText.includes("记录范围")'));
  await helpTopics('已用空间','history.check.save','history.merge','history.draft','history.check.draft',
    'history.check.ai','history.check.external','history.check.watchImages','history.days','history.trashDays','history.quota','history.check.cleanup');
  await run('q(\'[data-help="history.quota"]\').scrollIntoView({block:"end"})');
  await delay(120);
  await run('q(\'[data-help="history.quota"]\').dispatchEvent(new FocusEvent("focusin",{bubbles:true}))');
  await checkTip('history.quota');
  assert.equal(await run('q(".setting-tip").dataset.side'),'above');
  await dismissTip();
  await click('.hst-settings .hrow button');
  await helpTopics('管理存储空间','清理此前记录','清理孤立资源','包含命名、备注和星标版本');
  await click('[data-page=appearance]');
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
    if (id==='eye') {
      const appearance=await checkFrame('eye appearance');
      await click('[data-page=retrieval]');
      await until('!!q(".lm-content")');
      assert.deepEqual(await checkFrame('eye retrieval'),appearance);
      await shot('settings-retrieval-eye');
      await click('[data-page=ai]');
      await click('[data-chat=config-prompts]');
      await shot('ai-prompts-eye');
      await click('[data-chat=config-model]');
      await click('[data-help="启用 AI 助手"]');
      await checkTip('启用 AI 助手');
      assert.equal(await run('q("[data-ai=enable]").checked'),false);
      await dismissTip();
      await click('[data-ai=enable]');
      await until('!!q("[data-ai=endpoint]")');
      await helpTopics('默认模型','接口类型','服务地址','API Key','模型名称','首次响应超时（秒）','输出中断超时（秒）','为此模型开启自动补全','输入单价','输出单价');
      await run('q(\'[data-help="首次响应超时（秒）"]\').scrollIntoView({block:"center"})');
      await delay(120);
      await click('[data-help="首次响应超时（秒）"]');
      await checkTip('首次响应超时（秒）');
      await shot('settings-help-eye');
      const positions=()=>run('[q(".chat-tabs").getBoundingClientRect().top,q("[data-ai=save]").getBoundingClientRect().bottom]');
      const before=await positions();
      assert.ok(await run('q(".ai-settings fieldset").scrollTop=9999;q(".ai-settings fieldset").scrollTop>0'));
      await until('!q(".setting-tip")');
      await click('[data-ai=add-prompt]');
      await helpTopics('指令名称','输入指令');
      assert.deepEqual(await positions(),before);
      await click('[data-chat=config-context]');
      assert.equal(await run('q(".ai-settings fieldset").scrollTop'),0);
      await click('[data-page=appearance]');
    }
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
