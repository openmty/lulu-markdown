import electron from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {replaceFile} from './document-io.js';
import {allowed,currentNetwork,setNetwork,networkSettings} from './network-policy.js';

export async function registerNetwork({getWindow,renderer}) {
  const {app,session,ipcMain}=electron;
  const file=path.join(app.getPath('userData'),'network.json');
  try {setNetwork(JSON.parse(await fs.readFile(file,'utf8')));}
  catch(e) {if (e.code!=='ENOENT') setNetwork({mode:'offline',origins:[]});}
  session.defaultSession.webRequest.onBeforeRequest((details,respond)=>respond({cancel:!allowed(details.url)}));
  ipcMain.handle('lulu:network',async (event,data)=>{
    if (event.sender!==getWindow()?.webContents||event.senderFrame!==event.sender.mainFrame||
        event.senderFrame.url!==pathToFileURL(renderer).href) return {ok:false};
    try {
      if (data) {
        const next=networkSettings(data);
        await replaceFile(file,Buffer.from(JSON.stringify(next)));
        setNetwork(next);
      }
      return {ok:true,value:currentNetwork()};
    } catch { return {ok:false}; }
  });
}
