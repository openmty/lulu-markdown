// Start the actual app with a fresh profile. Require a working preload bridge,
// first-run UI and editor bundle. A hung or blank window is a failure.
import electron from 'electron';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';

const {app} = electron;
const root = fileURLToPath(new URL('../',import.meta.url));
const profile = await fs.mkdtemp(path.join(root,'build-output/smoke-'));
app.setPath('userData',profile);
app.disableHardwareAcceleration();

async function smoke() {
  const errors = [];
  const loaded = new Promise((resolve,reject) => app.once('browser-window-created',(_,win) => {
    win.show=()=>{};
    const wc=win.webContents;
    wc.setBackgroundThrottling(false);
    wc.on('preload-error',(_,file,err)=>reject(err));
    wc.on('console-message',info=>{ if(info.level==='error') errors.push(info.message); });
    wc.once('did-fail-load',(_,code,description)=>reject(Error(code+' '+description)));
    wc.once('did-finish-load',()=>resolve(wc));
  }));
  await import('../src/main/index.js');
  const wc=await loaded;
  const run=js=>wc.executeJavaScript(js);
  assert.deepEqual(await run('window.lulu.workspaceList()'),[]);
  assert.equal(await run('typeof window.LULU_EDITOR.createMarkdownCodeEditor'),'function');
  for(let i=0;i<100;i++) {
    if(await run('!!document.querySelector(".tour-skip")'))break;
    await wait(40);
  }
  await run('document.querySelector(".tour-skip").click()');
  assert.ok(await run('!!document.querySelector(".open-empty button") && !!document.querySelector(".workspace-tree")'));
  assert.deepEqual(errors,[]);
  console.log('[smoke] Application, preload, window, workspace, editor and first launch passed');
}
const timer=setTimeout(()=>{console.error('Startup timed out');app.exit(1);},30000);
app.whenReady().then(smoke).then(()=>{clearTimeout(timer);app.exit(0);}).catch(err=>{console.error(err);app.exit(1);});
