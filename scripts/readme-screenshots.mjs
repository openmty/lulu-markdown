// Run via npm run screenshots. Render the real application with isolated sample files.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {gzipSync} from 'node:zlib';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import electron from 'electron';

const {app, dialog} = electron;
const locale = process.argv[2];
assert.ok(['zh-CN', 'en'].includes(locale));
const root = fileURLToPath(new URL('../', import.meta.url));
const profile = await fs.mkdtemp(path.join(root, 'build-output/readme-session-'));
app.setPath('userData', profile);
app.commandLine.appendSwitch('force-device-scale-factor', '1.5');
app.disableHardwareAcceleration();

const en = locale === 'en';
const sample = await fs.readFile(path.join(root, '.github/examples', en ? 'short-links.en.md' : 'short-links.md'), 'utf8');
const files = en ? {
  '01 Design/Short links.md': sample,
  '01 Design/Rate limits.md': '# Rate limits\n\nStore request counts in Redis for 60 seconds.\n\nUse a local limit if Redis is offline.',
  '01 Design/Data model.md': '', '01 Design/Message queues.md': '',
  '02 API reference/Create a link.md': '', '02 API reference/Error codes.md': '', '02 API reference/Bulk import.md': '',
  '03 Operations/Configuration.md': '# Service configuration\n\n## Redis connection pool\n\nStart with 16 connections to Redis per instance.',
  '04 Decisions/Storage.md': '',
} : {
  '01 设计文档/短链接缓存策略.md': sample,
  '01 设计文档/请求限流.md': '# 请求限流\n\n使用 Redis 统计最近 60 秒的请求次数。\n\n当 Redis 不可用时，切换到本地限流。',
  '01 设计文档/数据模型.md': '', '01 设计文档/消息队列.md': '',
  '02 接口参考/创建短链接.md': '', '02 接口参考/错误码.md': '', '02 接口参考/批量导入.md': '',
  '03 部署与运维/服务配置.md': '# 服务配置\n\n## Redis 连接池\n\n每个服务实例预留 16 个 Redis 连接。',
  '04 设计决策/存储选型.md': '',
};
const note = en ? 'Review notes.md' : '评审记录.md';
const checklist = en ? 'Launch checklist.md' : '上线清单.md';
const atlas = path.join(profile,'Workspaces','Atlas');
const notebook = path.join(profile,'Workspaces','Notebook');
async function seed() {
  const write = async (base, name, text) => {
    const file = path.join(base,name);
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file, text || '# ' + path.parse(name).name);
  };
  for (const [file, text] of Object.entries(files)) await write(atlas,file,text);
  for (const file of ['README.md','CHANGELOG.md']) await write(atlas,file);
  for (const folder of en ? ['Reading','Talks','Weekly notes'] : ['读书笔记','技术分享','每周记录']) {
    await write(notebook,folder+'/README.md');
  }
  await write(notebook, en ? 'Research.md' : '调研笔记.md',
    en ? '# Research\n\nCompare Redis eviction policies under load.' : '# 调研笔记\n\n对比高负载下 Redis 的内存淘汰策略。');
  for (const name of [note,checklist]) await write(profile, name);
  await fs.writeFile(path.join(profile,'workspaces.json'), JSON.stringify([
    {rootPath:atlas,name:en ? 'Atlas · Engineering' : 'Atlas · 工程文档'},
    {rootPath:notebook,name:en ? 'Notebook' : '个人笔记'},
  ]));
}

async function capture() {
  await seed();
  const ready = new Promise(resolve => app.once('browser-window-created',(_,win) => {
    win.show = win.focus = () => {};
    win.webContents.setBackgroundThrottling(false);
    win.webContents.once('did-finish-load',()=>resolve(win));
  }));
  await import('../src/main/index.js');
  const win = await ready;
  const wc = win.webContents;
  const run = js => wc.executeJavaScript(js);
  const click = selector => run('q('+JSON.stringify(selector)+').click()');
  const fill = (selector, value) => run('fill('+JSON.stringify(selector)+','+JSON.stringify(value)+')');
  async function until(condition) {
    for (let n=0;n<200;n++) {
      if (await run(condition)) return;
      await wait(50);
    }
    throw Error('Timed out waiting for '+condition+'\n'+await run('document.body.innerText.slice(0,500)'));
  }
  async function theme(id) {
    await click('[data-action=settings]');
    await until('!!q(".theme-list")');
    await click('[data-theme-id='+id+']');
    await until('document.documentElement.dataset.theme==="'+id+'" && !q(".mermaid-diagram[data-rendered=pending]")');
    await click('.settings-dialog header button');
    await until('!q("dialog")');
  }

  // Keep all captures in memory until every view has rendered and passed its checks.
  const shots = new Map();
  async function shot(name, region) {
    await run('document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))');
    await wc.capturePage(undefined,{stayHidden:true});
    await wait(350);
    assert.equal(await run('document.documentElement.lang'),locale);
    assert.ok(!await run('!!q(".document-loading, .toast.error, .mermaid-diagram[data-rendered=pending]")'));
    const rect = region && await run('q('+JSON.stringify(region)+').getBoundingClientRect().toJSON()');
    const image = await wc.capturePage(rect && {
      x:Math.floor(rect.x), y:Math.floor(rect.y), width:Math.ceil(rect.width), height:Math.ceil(rect.height),
    },{stayHidden:true});
    assert.ok(!image.isEmpty(),name);
    shots.set(name,image.toPNG());
    console.log(locale,name,image.getSize());
  }

  win.setContentSize(1200,890);
  await run(`
    window.q=s=>document.querySelector(s);
    window.all=s=>[...document.querySelectorAll(s)];
    window.fill=(s,value)=>{
      const el=q(s);
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,value);
      el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
    };
    window.item=name=>all(".tree-item").find(n=>n.querySelector(".tree-name").textContent===name);
    true;
  `);
  await until('!!q(".tour-skip") && !!q(".dir-node")');
  if (en) await fill('.locale-picker select', locale);
  await click('.tour-skip');
  dialog.showOpenDialog = async () => ({canceled:false,filePaths:[note,checklist].map(name=>path.join(profile,name))});
  await click('[data-action=open-file]');
  await until('all(".editor-tab").length===2 && !!q(".md-editable-host[aria-busy=false]")');
  await click('.editor-tab.active .tab-close');
  await until('all(".editor-tab").length===1 && all(".temporary-files .file-node").length===2');
  const [design,article] = Object.keys(files)[0].split('/');
  const [api,endpoint] = Object.keys(files)[4].split('/');
  for (const name of [design,api,endpoint,article]) {
    const row = 'item('+JSON.stringify(name)+')';
    await until('!!'+row);
    await run(row+'.click()');
    if (name.endsWith('.md')) await until('q(".editor-tab.active .tab-name")?.textContent==='+JSON.stringify(name));
  }
  await until('!!q(".md-editable-host[aria-busy=false] .mermaid-diagram svg") && !!q(".md-formula")');
  const height = await run('Math.round(q(".md-editable-host pre").getBoundingClientRect().bottom)+48');
  win.setContentSize(1200,height);
  await shot('editor-light');
  await theme('nord');
  await shot('editor-nord');

  await theme('light');
  // Populate the real history store in the isolated demo profile.
  const source=path.join(atlas,design,article);
  const checkpoint=async(action,p)=>{
    const reply=await run('lulu.history('+JSON.stringify(action)+','+JSON.stringify({path:source,...p})+')');
    assert.ok(reply.ok,reply.error);
    return reply.value;
  };
  const earlier=sample.replace(/^# .*$/m,en?'# Short link lookup':'# 短链接服务查询流程')
    .replace(/^.*\*\*Redis\*\*.*$/m,en?'Each request queries the database for the destination URL.':'每次收到短链接请求时，直接查数据库获取目标地址。')
    .replace(/  const cached = [^\n]+\n  if \(cached\) return cached\n/,'');
  await checkpoint('enable',{name:'V1.0',note:en?'First design':'初版设计'});
  await checkpoint('record',{kind:'save',text:earlier,name:'V1.1',note:en?'Database lookup':'数据库查询流程',star:true});
  await checkpoint('record',{kind:'save',text:sample,name:'V1.2',note:en?'Add Redis caching':'加入 Redis 缓存'});
  await run('window.dispatchEvent(new Event("history-refresh"))');
  await until('q("[data-action=history-status]")?.innerText.includes("V1.2")');
  await click('[data-action=history]');
  await until('all(".hversion").length===3');
  await run('all(".hversion")[1].click()');
  await until('q(".hmeta strong")?.textContent.includes("V1.1")');
  await click('[data-view=diff]');
  await until('!!q(".hdiff .hminus mark")');
  assert.doesNotMatch(await run('q(".hist-tab").innerText'),/undefined/);
  win.setContentSize(1340,825);
  await shot('history');
  await click('.editor-tab.active .tab-close');
  win.setContentSize(1200,height);
  await until('!!q(".md-editable-host[aria-busy=false] .mermaid-diagram svg")');
  await click('[data-action=search]');
  await until('!!q(".search-query")');
  await click('[data-mode=content]');
  await fill('.file-mask-label input','*.md');
  await fill('.search-query','Redis');
  await until('all(".search-file").length===4 && all(".search-hit").length===8');
  const visibleResults = await run('q(".search-filters select").selectedOptions[0].textContent + q(".search-results").innerText');
  assert.ok(!visibleResults.includes(profile) && !visibleResults.includes('readme-session-'));
  await shot('search','.search-overlay');
  await click('[data-mode=knowledge]');
  await until('!!q("[data-kb=start]")');
  await click('[data-kb=start]');
  await fill('[data-kb=name]',en?'Atlas engineering':'Atlas 工程知识库');
  await fill('[data-kb=workspace]',atlas);
  await click('[data-kb=save]');
  await until('all(".kb-file").length===11');
  if(process.argv.includes('--models')){
    const {enableTestModels}=await import('./enable-test-models.mjs');
    await enableTestModels(run,process.argv[process.argv.indexOf('--models')+1]);
    await until('q("[data-kb=search-options]").innerText.includes('+JSON.stringify(en?'Hybrid search':'混合检索')+')');
  }
  await fill('[data-kb=query]','Redis');
  await until('all("[data-kb=hit]").length>=3 && !!q(".kb-state [data-state=ready]")');
  assert.ok(!await run('q(".kb-dialog").innerText.includes("readme-session-")'));
  await shot('knowledge','.kb-dialog');
  await click('[data-kb=close]');
  // Exercise the real review flow with a deterministic, offline sample response.
  const issues = en ? [
    {line:3,original:'We only query the database on a cache miss.',replacement:'The service queries the database only on a cache miss.',reason:'Identify what queries the database.'},
    {line:14,original:'Resolve the destination',replacement:'Resolve the destination URL',reason:'Specify the return value.'},
  ] : [
    {line:3,original:'只有缓存未命中时，才需要查询数据库。',replacement:'缓存未命中时，服务再查询数据库。',reason:'明确执行查询的主体，精简句式'},
    {line:3,original:'服务先查 **Redis**',replacement:'服务先查询 **Redis** 缓存',reason:'点明 Redis 在请求中的作用'},
  ];
  const provider = createServer((req,res) => {
    req.resume();
    res.end(JSON.stringify({message:{content:JSON.stringify({issues})},done:true})+'\n');
  });
  await new Promise(resolve => provider.listen(0,'127.0.0.1',resolve));
  try {
    await click('[data-action=ai]');
    await until('!!q("[data-ai=configure]")');
    await click('[data-ai=configure]');
    await until('!!q("[data-ai=enable]")');
    await click('[data-ai=enable]');
    await fill('[data-ai=endpoint]','http://127.0.0.1:'+provider.address().port);
    await fill('[data-ai=model]',en ? 'Review demo' : '审阅示例');
    await click('[data-ai=save]');
    await until('!!q("[data-ai=action]")');
    await fill('[data-ai=action]','review');
    await click('[data-ai=send]');
    await until('!!q("[data-chat=decline]")');
    await click('[data-chat=decline]');
    await until('all("[data-ai=apply]").length===2 && !q(".toast")');
    await click('[data-ai=locate]');
    await shot('ai-review');
    await click('[data-chat=history]');
    await until('!!q(".chat-card")');
    await shot('chat-history');
    await click('.chat-subhead button');
    await until('!!q("[data-ai=new]")');
    await click('[data-ai=new]');
    await click('[data-action=knowledge]');
    await until('q("[data-kb=ask]")?.disabled===false');
    await fill('[data-kb=query]',en?'How do we handle a cache miss?':'缓存未命中时如何处理？');
    await click('[data-kb=ask]');
    await until('!!q("[data-kb=settings]")');
    await click('[data-kb=settings]');
    await until('!!q(".kb-pop-settings")');
    assert.ok(await run('q(".kb-pop-settings").scrollWidth<=q(".kb-pop-settings").clientWidth+1'));
    await shot('retrieval');
    await click('[data-kb=apply-search]');
    await click('[data-action=ai]');
    await until('!q(".ai-panel")');
  } finally { provider.close(); }
  await theme('rose');
  await click('[data-action=settings]');
  await click('[data-page=memory]');
  for(const text of en?['Use short sentences and active voice.','Project Atlas uses PostgreSQL for transactional data.','Write API examples in Markdown tables.','I prefer a brief summary before the details.']:
    ['撰写技术方案时，先写结论，再说明理由。','星图项目使用 PostgreSQL 存储交易数据。','接口参数用 Markdown 表格展示，注明类型和示例。','我喜欢用简体中文回答，专业术语保留英文。']){
    await until('!!q("[data-chat=add-memory]")');
    await click('[data-chat=add-memory]');
    await until('!!q("[data-chat=memory-text]")');
    await fill('[data-chat=memory-text]',text);
    if(text.startsWith('I prefer')||text.startsWith('我喜欢'))await click('[data-chat=memory-star]');
    await click('[data-chat=save-memory]');
    await until('!q(".memory-edit")');
  }
  await click('[data-memory=manage]');
  await until('all(".mem-entry").length===4');
  await shot('memory');
  await click('.editor-tab.active .tab-close');
  await until('!q(".mem-center")');
  await click('[data-action=settings]');
  await until('all(".theme-choice").length===9');
  await shot('themes','.settings-dialog');
  await click('[data-page=models]');
  await until('!!q("[data-model=zip]")');
  await shot('models','.settings-dialog');
  await click('[data-page=retrieval]');
  await until('!!q("[data-model=default-rank]")&&!!q(".lm-entry")');
  await shot('retrieval-settings','.settings-dialog');
  await click('[data-page=guide]');
  await until('!!q(".manual-version")');
  const pkg = JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
  assert.equal(await run('q(".manual-version").textContent'),'v'+pkg.version);
  await click('.manual details:first-child summary');
  await click('.manual details:nth-child(2) summary');
  await shot('guide','.settings-dialog');
  // Exercise the real quota meter in an isolated profile at 128 KB / 1 MB.
  await checkpoint('settings',{options:{quota:1}});
  const docs=path.join(profile,'examples');
  await fs.mkdir(docs,{recursive:true});
  const plans=[en?'Architecture':'系统架构',en?'Test plan':'测试方案',en?'Early notes':'早期草稿'];
  for(const [index,name] of plans.entries()){
    const file=path.join(docs,name+'.md'),pic='figure-'+index+'.svg';
    const body='# '+name+'\n\n![]('+pic+')';
    const target=index===2?128*1024-(await checkpoint('list')).total-gzipSync(body).length:[70,22][index]*1024;
    const svg='<svg xmlns="http://www.w3.org/2000/svg"><text x="4" y="18">'+name+'</text></svg>';
    await fs.writeFile(path.join(docs,pic),svg.padEnd(target-Buffer.byteLength(svg)+svg.length));
    const initial=index===1?'# '+name:body;
    await fs.writeFile(file,initial);
    await checkpoint('enable',{path:file,text:initial});
    if(index===1)await checkpoint('record',{path:file,kind:'draft',text:body});
    if(index===2)await checkpoint('trash',{path:file});
  }
  await click('[data-page=history]');
  await until('q(".hst-meter b")?.innerText==="12.5%"');
  await until('!!q(".hst-settings [data-policy=save]")');
  assert.equal(await run('!!q(".hst-settings [data-scope]")'),false);
  await shot('history-scope','.settings-dialog');
  await click('.hst-settings .hrow button');
  await until('all("button.hst-entry").length===4');
  await shot('history-storage','.settings-dialog');
  await click('[data-page=backup]');
  await until('all(".backup-list [data-backup]").length===12');
  await shot('backup','.settings-dialog');
  await click('.settings-dialog header button');

  await theme('dracula');
  await click('.app-header > button');
  await until('!q(".sidebar")');
  win.setContentSize(1000,800);
  await click('[data-action=mode]');
  await until('!!q(".cm-content")');
  await run(`
    const view=q(".cm-content").cmTile.root.view;
    const pos=view.state.doc.toString().indexOf("redis.get(code)");
    view.focus();
    view.dispatch({selection:{anchor:pos,head:pos+15}});
    true;
  `);
  await until('!!q(".context-tools select")');
  await shot('source');
  await click('[data-action=mode]');
  await until('!!q(".md-editable-host[aria-busy=false] .md-formula")');
  await theme('eye');
  win.setContentSize(1000,768);
  await run(`
    const host=q(".md-editable-host"), cell=q("tbody td:nth-child(2)");
    host.focus();
    getSelection().setBaseAndExtent(cell.firstChild,0,cell.firstChild,5);
    true;
  `);
  await until('!!q("[data-table=rowAbove]")');
  await run('host.scrollTop=host.scrollHeight; getSelection().removeAllRanges(); true');
  await click('[popovertarget=docx-options]');
  await until('!!q("#docx-options:popover-open") && !!q("[data-table=rowAbove]")');
  await shot('tables-export');
  await click('[popovertarget=docx-options]');

  await theme('dark');
  win.setContentSize(1050,840);
  await until('!!q(".mermaid-diagram svg .node")');
  await run('host.scrollTop=0; q(".mermaid-diagram .node").dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
  await until('!!q(".diagram-editor .mw-svg-host .node")');
  const original = await run('q(".diagram-editor textarea").value');
  const changed = original.replace('flowchart LR','flowchart TD')
    .replace('D --> E(回填缓存)','D -->|找到| E(回填缓存)\n    D -->|未找到| F(返回 404)')
    .replace('D --> E(Fill cache)','D -->|Found| E(Fill cache)\n    D -->|Missing| F(Return 404)');
  await fill('.diagram-editor textarea',changed);
  await until('q(".diagram-editor .mw-svg-host")?.textContent.includes("404")');
  await shot('mermaid','.diagram-editor');
  const folder = path.join(root,'.github/screenshots',locale);
  await fs.mkdir(folder,{recursive:true});
  for (const [name,data] of shots) {
    if(process.argv.includes('--retrieval-only')&&!['knowledge','retrieval','models','retrieval-settings'].includes(name))continue;
    if(process.argv.includes('--settings-only')&&!['themes','models','retrieval-settings','guide','history-scope','history-storage','backup'].includes(name))continue;
    await fs.writeFile(path.join(folder,name+'.png'),data);
  }
}

const timer = setTimeout(()=>app.exit(3),75000);
app.whenReady().then(capture).then(()=>{
  clearTimeout(timer);
  app.exit(0);
}).catch(err=>{console.error(err);app.exit(1);});
