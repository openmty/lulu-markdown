import electron from 'electron';
import {createModelHost} from './model-host.js';
import path from 'node:path';
import fs from 'node:fs/promises';
import {Worker} from 'node:worker_threads';
import {pathToFileURL} from 'node:url';
import {t} from '../shared/i18n.js';

const {app,dialog,ipcMain}=electron;
const failed='知识库操作失败，请检查文件和索引';
function inside(root,file) {
  const rel=path.relative(root,file);
  return !path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);
}

export function registerKnowledge({getWindow,getWorkspaces,renderer}) {
  const file=path.join(app.getPath('userData'),'knowledge.sqlite');
  const approved=new Set(), pending=new Map(), progress=new Map();
  const trusted=event=>event.sender===getWindow()?.webContents &&
    event.senderFrame===event.sender.mainFrame && event.senderFrame.url===pathToFileURL(renderer).href;
  let worker,seq=0;
  const reconfigure=async()=>{
    await call('configure',host.config());
    getWindow()?.webContents.send('lulu:knowledge-state',{id:'',progress:null});
  };
  const host=createModelHost(getWindow,reconfigure);
  ipcMain.handle('lulu:models',async(event,action,input)=>{
    if(!trusted(event))return {ok:false};
    try{return {ok:true,value:await host.handle(action,input)};}
    catch{return {ok:false,error:t(action==='download'?'下载未完成，请检查网络策略和发布地址':'模型操作失败，请检查文件、架构或服务配置')};}
  });
  function open() {
    if (worker) return worker;
    const thread=new Worker(new URL('./knowledge-worker.js',import.meta.url),{workerData:{file}});
    worker=thread;
    const disconnected=()=>{
      if (thread!==worker) return;
      for (const resolve of pending.values()) resolve({error:failed});
      pending.clear();
      progress.clear();
      worker=null;
    };
    thread.on('error',error=>{console.error('Knowledge worker:',error.code||error.name);disconnected();});
    thread.on('exit',disconnected);
    thread.on('message',message=>{
      if(message.inference){
        const send=output=>thread===worker&&thread.postMessage({reply:message.inference,output});
        host.run(message.data).then(send,()=>send(null));return;
      }
      if (message.event) {
        const {id,progress:state}=message.event;
        if (state) progress.set(id,state); else progress.delete(id);
        const target=getWindow()?.webContents;
        if (target&&!target.isDestroyed()&&target.getURL()===pathToFileURL(renderer).href)
          target.send('lulu:knowledge-state',message.event);
      } else {
        pending.get(message.seq)?.(message);
        pending.delete(message.seq);
      }
    });
    return thread;
  }
  async function call(action,input={}) {
    const reply=await new Promise(resolve=>{
      const thread=open();
      pending.set(++seq,resolve);
      thread.postMessage({seq,action,input});
    });
    if (reply.error) throw Error(reply.error);
    return reply.value;
  }
  async function authorize(sources,prior=[]) {
    if (!Array.isArray(sources)||sources.length>100) throw Error('请检查名称与来源');
    const spaces=await getWorkspaces();
    const result=[];
    for (const source of sources) {
      if (prior.includes(source)) {result.push(source);continue;}
      const real=await fs.realpath(source);
      if (!approved.has(real)&&!spaces.some(ws=>inside(ws.rootPath,real))) throw Error('请先授权知识来源');
      result.push(real);
    }
    return result;
  }
  ipcMain.handle('lulu:knowledge',async(event,action,input={})=>{
    if (!trusted(event)||['restored','configure'].includes(action)) return {ok:false};
    try {
      if (action==='pick') {
        const directory=input.kind==='folder';
        const result=await dialog.showOpenDialog(getWindow(),{
          properties:[directory?'openDirectory':'openFile','multiSelections'],
          ...(!directory && {filters:[{name:'Markdown / TXT',extensions:['md','markdown','mdx','txt']}]})
        });
        const paths=await Promise.all(result.filePaths.map(p=>fs.realpath(p)));
        for (const p of paths) approved.add(p);
        return {ok:true,value:paths};
      }
      if (action==='authorize') {
        const real=await fs.realpath(input.path);
        if (!(await fs.stat(real)).isFile()) throw Error(failed);
        const {response}=await dialog.showMessageBox(getWindow(),{type:'question',
          message:t('允许将此文件加入知识库？'),detail:real,buttons:[t('取消'),t('添加')],cancelId:0,defaultId:0});
        if (response===1) approved.add(real);
        return {ok:true,value:response===1?real:''};
      }
      if (action==='save') {
        const prior=input.id && (await call('list')).find(item=>item.id===input.id);
        input.sources=await authorize(input.sources,prior?.detached?[]:prior?.sources);
      }
      if(['list','search','retrieve','stats','clean','save'].includes(action))await init();
      const value=await call(action,input);
      if (action==='list') for (const item of value) item.progress=progress.get(item.id);
      return {ok:true,value};
    } catch(e) {
      return {ok:false,error:t(['请检查名称与来源','请先授权知识来源','知识库不存在','请先选择知识库',
        '文件内容已变化，请重新搜索。'].includes(e.message)?e.message:failed)};
    }
  });
  // No database or worker on first launch until a user opens the library.
  let initial;
  async function init(){
    if(initial&&worker)return initial;
    open();
    return initial=host.ready().then(()=>call('configure',host.config())).catch(()=>{});
  }
  fs.access(file).then(init).catch(()=>{});
  app.on('will-quit',()=>{void worker?.terminate();});
  const ready=async ids=>{
    await init();
    if(ids)return call('restored',{ids});
    await call('list');
    if(progress.size&&[...progress.values()].some(p=>!p.error))throw Error('知识库正在索引，请稍后重试');
  };
  async function networkChanged(){
    if(worker){await host.ready();await reconfigure();}
  }
  return Object.assign(ready,{host,libraries:()=>call('list'),networkChanged});
}
