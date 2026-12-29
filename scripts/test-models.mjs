// Run after build:app. Pass a directory containing the locked release ZIPs.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import path from 'node:path';
import fs from 'node:fs/promises';
import electron from 'electron';
import {packs} from '../src/main/model-pack.js';
const {app,dialog}=electron;
const dir=await fs.mkdtemp(path.resolve('build-output/models-test-'));
const docs=path.join(dir,'docs');
await fs.mkdir(docs);
await fs.writeFile(path.join(docs,'history.md'),'# 版本管理\n\n从历史版本中可以恢复编辑前的文档。\n\n# 天气\n\n外出多带一件外套。');
await fs.writeFile(path.join(dir,'workspaces.json'),JSON.stringify([{name:'Test',rootPath:docs}]));
app.setPath('userData',dir);
app.disableHardwareAcceleration();
const timeout=setTimeout(()=>app.exit(2),process.env.LULU_MEMORY_SCALE==='1'?300000:90000);
async function test(){
  await app.whenReady();
  let win;
  const ready=new Promise(resolve=>app.once('browser-window-created',(_,w)=>{
    win=w;win.show=()=>{};
    w.webContents.setBackgroundThrottling(false);
    w.webContents.on('console-message',i=>{if(i.level==='error')console.error(i.message.slice(0,200));});
    w.webContents.once('did-finish-load',resolve);
  }));
  if(process.argv[3]){
    const resources=path.resolve(process.argv[3]);
    Object.defineProperty(app,'isPackaged',{value:true});
    Object.defineProperty(process,'resourcesPath',{value:resources});
    process.env.LOCALAPPDATA=dir;
    const {pathToFileURL}=await import('node:url');
    await import(pathToFileURL(path.join(resources,'app.asar','src/main/index.js')));
  }else await import('../src/main/index.js');
  await ready;
  win.setContentSize(1200,820);
  const run=x=>win.webContents.executeJavaScript(x);
  const invoke=async(api,a,b={})=>{
    const r=await run('lulu.'+api+'('+JSON.stringify(a)+','+JSON.stringify(b)+')');
    assert.ok(r.ok,a+' '+r.error);
    return r.value;
  };
  const model=(a,b)=>invoke('models',a,b),kb=(a,b)=>invoke('knowledge',a,b);
  const shot=async name=>{
    await wait(480);
    await win.webContents.capturePage(undefined,{stayHidden:true});await wait(180);
    await fs.writeFile('build-output/'+name+'.png',(await win.webContents.capturePage(undefined,{stayHidden:true})).toPNG());
  };
  await run("window.q=x=>document.querySelector(x);true");
  for(let i=0;i<80&&!await run('!!q(".tour-skip")');i++)await wait(75);
  await run('q(".tour-skip").click()');await wait(180);
  await run('q("[data-action=settings]").click()');await wait(180);
  await run('q("[data-page=models]").click()');
  const init=await model('state');
  console.log(init.hw);
  await shot('model-center');
  assert.equal(await run('q(".lm").scrollWidth<=q(".lm").clientWidth+1'),true);
  const keys=[];
  for(const pack of packs.filter(p=>init.catalog.find(x=>x.id===p.id).compatible)){
    const filename=path.resolve(process.argv[2],pack.url.split('/').at(-1));
    dialog.showOpenDialog=async()=>({filePaths:[filename]});
    const key=await model('zip');
    const result=await model('test',{key});
    console.log(key,result.scores);
    assert.ok(result.scores[0]>result.scores[1]);keys.push(key);
  }
  assert.ok(keys.length>=2);
  if(process.env.LULU_MEMORY_BENCH==='1'){
    const mem=async(op,params={})=>{
      const result=await run('lulu.ai("memory",'+JSON.stringify({op,...params})+')');
      assert.ok(result.ok,result.error);
      return result.value;
    };
    const {packVector}=await import('../src/shared/memory.js');
    const texts=['我习惯用简体中文写报告','数据库确认采用 PostgreSQL','每周五安排一场项目会议','导出文档为 PDF 后检查插图','用户希望用 CPU 在内网部署模型','外出需要带雨具','评审采用评分表','客户培训重视上机操作'];
    const queries=['中文报告','数据库方案','每周项目会议','导出文档','内网部署','雨具','评审评分','客户培训'];
    for(const embedding of keys.slice(0,2)){
      await model('save',{embedding,rerank:keys[2],rank:true});
      const conf=await mem('config');
      const key=conf.embedding.fingerprint;
      const vectors=await mem('index',{key,texts});
      const rows=texts.map((text,i)=>({id:'m'+i,updated:Date.now(),scope:'global',category:9,on:true,text,vec:packVector(vectors[i][0],key)}));
      await mem('update',{drop:rows.map(m=>m.id),rows});
      const timings=[],rerankTimes=[],queryVectors=[];
      let correct=0,ranked=0;
      for(const [i,query] of queries.entries()){
        const start=performance.now(),vector=(await mem('query',{key,texts:[query]}))[0][0];
        queryVectors.push(vector);
        const scope={query,action:'ask',boundary:'',session:'bench'};
        const result=await mem('search',{scope,key,vector,threshold:embedding.includes('e5')?.84:.62});
        timings.push(performance.now()-start);
        if(result.matches[0]?.id==='m'+i)correct++;
        const order=await mem('rank',{key:conf.rerank.fingerprint,query,texts});
        if(order[i]===Math.max(...order))ranked++;
        rerankTimes.push(performance.now()-start);
      }
      const median=a=>Math.round(a.slice(1).sort((a,b)=>a-b)[3]*100)/100;
      assert.equal(correct,queries.length);
      assert.equal(ranked,queries.length);
      if(process.env.LULU_MEMORY_SCALE==='1'){
        const {measureVectors}=await import('./bench-memory-vectors.mjs');
        await measureVectors({embedding,key,rows,queries,queryVectors,rank:(query,texts)=>
          mem('rank',{key:conf.rerank.fingerprint,query,texts})});
      }
      console.log('MemoryCPU',JSON.stringify({embedding,total:queries.length,correct,ranked,hybridMs:median(timings),withRankMs:median(rerankTimes)}));
    }
    await mem('reset');
  }

  const id=await kb('save',{sources:[docs],name:'Atlas',auto:false});
  await model('save',{embedding:keys[0],rerank:keys[2]||'',rank:!!keys[2]});
  for(let i=0;i<80;i++){if((await kb('stats')).count>=2)break;await wait(100);}
  const result=await kb('retrieve',{ids:[id],query:'如何恢复文档？'});
  console.log(result.mode,result.ranked,result.rows[0]?.heading,result.warnings);
  assert.equal(result.mode,'hybrid');assert.equal(result.ranked,!!keys[2]);
  assert.equal(result.rows[0].heading,'版本管理');
  await wait(1400);
  await shot('model-enabled');
  await run('q("[data-page=retrieval]").click()');await shot('model-retrieval');
  await model('save',{embedding:keys[1]});
  for(let i=0;i<80;i++){if((await kb('stats')).count>=4)break;await wait(100);}
  assert.equal((await kb('retrieve',{ids:[id],query:'恢复文档',mode:'semantic'})).mode,'semantic');
  await model('save',{embedding:'',rank:false});
  assert.equal((await kb('retrieve',{ids:[id],query:'恢复文档'})).mode,'keyword');
  await model('save',{embedding:keys[0],rank:false,overrides:{[id]:keys[0]}});
  for(let i=0;i<100;i++){if(!(await kb('stats')).running)break;await wait(60);}
  await model('release');
  await run('q("[data-page=backup]").click()');
  await wait(220);
  await run('q("[data-backup=all-export]").click()');
  for(let i=0;i<100&&!await run('!!q("[name=includeModels]")');i++)await wait(60);
  assert.ok(await run('q("[name=includeVectors]")?.checked&&!q("[name=includeModels]")?.checked'));
  assert.ok(await run('q("[name=includeModels]").getBoundingClientRect().width<25'));
  await shot('model-backup');
  const backup=path.join(dir,'model-test.lulu-all');
  const auth={password:'test-fixture-only',includeModels:true,includeVectors:true,prefs:{locale:'zh-CN',theme:'light',toured:true}};
  const snapshot=path.join(dir,'model-test.lulu-knowledge');
  dialog.showSaveDialog=async()=>({filePath:snapshot});
  const snapshotExport=await run('lulu.backup("knowledge","export",'+JSON.stringify({...auth,includeModels:false})+')');
  assert.ok(snapshotExport.ok,snapshotExport.error);
  dialog.showSaveDialog=async()=>({filePath:backup});
  const exported=await run('lulu.backup("all","export",'+JSON.stringify(auth)+')');
  assert.ok(exported.ok,exported.error);
  assert.ok((await fs.stat(backup)).size>150000000);
  const destination=path.join(dir,'new-machine');
  await fs.mkdir(destination);
  dialog.showOpenDialog=async(_,opts)=>({filePaths:opts.filters?[backup]:[destination]});
  dialog.showMessageBox=async()=>({response:1});
  await model('root',{copy:false});
  await model('index');
  await model('save',{embedding:'',rank:false,overrides:{}});
  const restored=await run('lulu.backup("all","import",'+JSON.stringify(auth)+')');
  assert.ok(restored.ok,restored.error);
  assert.equal((await model('state')).cfg.embedding,keys[0]);
  assert.equal((await model('state')).installed.length,keys.length);
  assert.ok((await kb('stats')).count>=2);
  const imported=restored.knowledge.ids[0];
  assert.notEqual(imported,id);
  assert.equal((await model('state')).cfg.overrides[imported],keys[0]);
  for(let i=0;i<100;i++){if(!(await kb('stats')).running)break;await wait(60);}
  dialog.showOpenDialog=async()=>({filePaths:[snapshot]});
  const loaded=await run('lulu.backup("knowledge","import",'+JSON.stringify(auth)+')');
  assert.ok(loaded.ok,loaded.error);
  const frozen=loaded.knowledge.ids[0];
  const fromSnapshot=(await kb('list')).find(l=>l.id===frozen);
  assert.ok(fromSnapshot.detached&&fromSnapshot.retrieval.ready);
  assert.equal((await kb('retrieve',{ids:[frozen],query:'恢复文档',mode:'semantic'})).mode,'semantic');
  console.log('Conflicting library IDs remapped and detached snapshot search passed');
  console.log('Full migration with actual weights and vectors passed');
  console.log('Model manager, import, CPU utility process, hybrid retrieval, switching and fallback OK');
}
test().then(()=>app.exit(0),err=>{console.error(err);app.exit(1);}).finally(()=>clearTimeout(timeout));
