import electron from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {replaceFile} from './document-io.js';
import {allowed,currentNetwork,setNetwork,networkSettings} from './network-policy.js';

export async function registerNetwork({getWindow,renderer},onChange) {
  const {app,session,ipcMain}=electron;
  const file=path.join(app.getPath('userData'),'network.json');
  let saving=false;
  async function save(next,commit) {
    if(saving)throw Error('正在处理备份');
    saving=true;
    try {
      await replaceFile(file,Buffer.from(JSON.stringify(next)));
      try {await commit?.();}
      catch(e) {await replaceFile(file,Buffer.from(JSON.stringify(currentNetwork())));throw e;}
      setNetwork(next);
    } finally {saving=false;}
  }
  try {setNetwork(JSON.parse(await fs.readFile(file,'utf8')));}
  catch(e) {if (e.code!=='ENOENT') setNetwork({mode:'offline',origins:[]});}
  session.defaultSession.webRequest.onBeforeRequest((details,respond)=>respond({cancel:!allowed(details.url)}));
  ipcMain.handle('lulu:network',async (event,data)=>{
    if (event.sender!==getWindow()?.webContents||event.senderFrame!==event.sender.mainFrame||
        event.senderFrame.url!==pathToFileURL(renderer).href) return {ok:false};
    try {
      if (data) {await save(networkSettings(data));await onChange?.();}
      return {ok:true,value:currentNetwork()};
    } catch { return {ok:false}; }
  });
  return save;
}
