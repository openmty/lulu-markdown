import electron from 'electron';
import {Worker} from 'node:worker_threads';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {t} from '../shared/i18n.js';

const {app,dialog,ipcMain}=electron;
const markdown={name:'Markdown',extensions:['md','mdx','markdown']};
const zip={name:'ZIP',extensions:['zip']};
const image={name:'Image',extensions:['png','jpg','jpeg','svg','bmp','webp','gif']};

export function registerHistory({getWindow,renderer}) {
  let worker,seq=0,archive;
  const pending=new Map();
  function call(action,input) {
    if(!worker) {
      const thread=new Worker(new URL('./history-worker.js',import.meta.url),{workerData:path.join(app.getPath('userData'),'history')});
      worker=thread;
      function disconnected() {
        if(worker!==thread) return;
        worker=null;
        for(const resolve of pending.values()) resolve({error:'历史记录不可用'});
        pending.clear();
      }
      thread.on('error',disconnected);
      thread.on('exit',disconnected);
      thread.on('message',msg=>{pending.get(msg.seq)?.(msg);pending.delete(msg.seq);});
    }
    return new Promise(resolve=>{
      pending.set(++seq,resolve);
      worker.postMessage({seq,action,input});
    });
  }
  const open=async filter=>(await dialog.showOpenDialog(getWindow(),{filters:[filter],properties:['openFile']})).filePaths[0];
  const save=async(filter,name)=>(await dialog.showSaveDialog(getWindow(),{filters:[filter],defaultPath:path.basename(name)})).filePath;
  ipcMain.handle('lulu:history',async(event,action,input={})=>{
    if(event.sender!==getWindow()?.webContents||event.senderFrame!==event.sender.mainFrame||
      event.senderFrame.url!==pathToFileURL(renderer).href||typeof action!=='string'||action.startsWith('backup:')) return {ok:false};
    try {
      const p={...input};
      delete p.target;delete p.source;
      const canceled={ok:true,canceled:true};
      if(action==='importPreview') {
        archive=await open(zip);
        if(!archive) return canceled;
        p.source=archive;
      }
      if(action==='import') {
        if(!archive) return canceled;
        p.source=archive;
        if(!p.id) {
          p.target=p.attach?await open(markdown):await save(markdown,'import.md');
          if(!p.target) return canceled;
        }
      }
      if(action==='link'||(action==='restore'&&p.relink)) {
        p.target=await open(action==='link'?markdown:image);
        if(!p.target) return canceled;
      }
      if(['export','backup','image'].includes(action)||(action==='revive'&&!p.original)) {
        const filter=action==='backup'?zip:action==='image'?image:markdown;
        p.target=await save(filter,p.filename);
        if(!p.target) return canceled;
      }
      const result=await call(action,p);
      if(result.error) return {ok:false,error:t(result.error)};
      return {ok:true,value:result.value};
    } catch(error) {return {ok:false,error:error.message};}
  });
  return async(action,input)=>{
    const {value,error}=await call('backup:'+action,input);
    if(error)throw Error(error);
    return value;
  };
}
