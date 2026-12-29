import {WorkerChannel} from './worker-channel.js';
import electron from 'electron';
import {Worker} from 'node:worker_threads';
import path from 'node:path';
import {t} from '../shared/i18n.js';

const {app,dialog}=electron;
const markdown={name:'Markdown',extensions:['md','mdx','markdown']};
const zip={name:'ZIP',extensions:['zip']};
const image={name:'Image',extensions:['png','jpg','jpeg','svg','bmp','webp','gif']};

export function registerHistory({getWindow,ipc}) {
  let archive;
  const channel=new WorkerChannel(()=>new Worker(new URL('./history-worker.js',import.meta.url),{
    workerData:path.join(app.getPath('userData'),'history'),
  }),{failure:'历史记录不可用'});
  app.on('will-quit',()=>void channel.close());
  const call=(action,input)=>channel.request({action,input});
  const open=async filter=>(await dialog.showOpenDialog(getWindow(),{filters:[filter],properties:['openFile']})).filePaths[0];
  const save=async(filter,name)=>(await dialog.showSaveDialog(getWindow(),{filters:[filter],defaultPath:path.basename(name)})).filePath;
  ipc.handle('lulu:history',async(_event,action,input={})=>{
    if(typeof action!=='string'||action.startsWith('backup:')) return {ok:false};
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
      return {ok:true,value:await call(action,p)};
    } catch(error) {return {ok:false,error:t(error.message)};}
  });
  return (action,input)=>call('backup:'+action,input);
}
