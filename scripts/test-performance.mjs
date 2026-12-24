// Real DOM benchmark. Keep the saved contents under test as well as input latency.
import electron from 'electron';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {performance} from 'node:perf_hooks';

const {app} = electron;
const root = fileURLToPath(new URL('../',import.meta.url));
const profile = await fs.mkdtemp(path.join(root,'build-output/large-document-'));
app.setPath('userData',profile);
app.disableHardwareAcceleration();

async function test(){
  const dir = path.join(profile,'workspace');
  const file = path.join(dir,'large.md');
  await fs.mkdir(dir);
  for(let i=0;i<6;i++) {
    await Promise.all(Array.from({length:80},(_,n)=>fs.writeFile(path.join(dir,'note-'+(i*80+n)+'.md'),'Some text')));
  }
  const text = Array.from({length:2400},(_,i)=> i && i%80===0 ?
    '```javascript\nconst rows = [1,2,3];\nconsole.log(rows.map(x=>x*2));\n```' :
    'Paragraph '+i+' **正文** [link](https://example.org/abc) *text* and `inline code`.').join('\n\n');
  await fs.writeFile(file,text);
  await fs.writeFile(path.join(profile,'workspaces.json'),JSON.stringify([{rootPath:dir,name:'Test'}]));
  let win;
  const loaded=new Promise(resolve=>app.once('browser-window-created',(_,w)=>{
    win=w;w.show=()=>{};
    w.webContents.setBackgroundThrottling(false);
    w.webContents.once('did-finish-load',resolve);
  }));
  process.argv.push('--',file);
  await import('../src/main/index.js');
  await loaded;
  const run=js=>win.webContents.executeJavaScript(js);
  const until=async js=>{
    for(let i=0;i<250;i++){
      if(await run(js))return;
      await wait(40);
    }
    throw Error(js);
  };
  const started=performance.now();
  await run('window.q=s=>document.querySelector(s);true');
  // Keep Chromium painting in a hidden test window without stealing focus.
  win.webContents.beginFrameSubscription(true,()=>{});
  await until('!!q(".md-editable-host[aria-busy=false]") && document.querySelectorAll(".workspace-files .file-node").length===481');
  const ready=Math.round(performance.now()-started);
  const metrics={paragraphs:2400,workspaceFiles:481,bytes:Buffer.byteLength(text),ready};
  const count=16;
  for (const mode of ['preview','code']) {
    if (mode==='preview') {
      await run('q(".md-editable-host").focus();getSelection().collapse(q(".md-editable-host p").firstChild,0);true');
    } else {
      await run('q("[data-action=mode]").click()');
      await until('!!q(".cm-content")');
    }
    const result=await run(`(async()=>{
      const delays=[],sync=[];
      const edit=`+(mode==='preview'?'()=>document.execCommand("insertText",false,"a")':
        '()=>q(".cm-content").cmTile.root.view.dispatch({changes:{from:0,insert:"b"}})')+`;
      for(let i=0;i<`+count+`;i++){
        await new Promise(r=>setTimeout(r,25));
        const start=performance.now();
        edit();
        sync.push(performance.now()-start);
        await new Promise(r=>setTimeout(r,0));
        delays.push(performance.now()-start);
      }
      function summary(samples){
        const sorted=samples.slice(2).sort((a,b)=>a-b);
        return {median:Math.round(sorted[7]*10)/10,p90:Math.round(sorted[12]*10)/10};
      }
      return {handlerMs:summary(sync),nextTaskMs:summary(delays)};
    })()`);
    metrics[mode]=result;
    console.log(mode,result);
  }
  await run('q("[data-action=save]").click()');
  await until('!q(".editor-tab.active .dirty")');
  assert.equal((await fs.readFile(file,'utf8'))==='b'.repeat(count)+'a'.repeat(count)+text,true,'The two editors must preserve every other byte');
  console.log(JSON.stringify(metrics));
  win.webContents.endFrameSubscription();
}
const timer=setTimeout(()=>{console.error('Benchmark timeout');app.exit(1);},90000);
app.whenReady().then(test).then(()=>{clearTimeout(timer);app.exit(0);}).catch(err=>{console.error(err);app.exit(1);});
