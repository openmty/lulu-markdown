import {WorkerChannel} from './worker-channel.js';
import electron from 'electron';
import {createModelHost} from './model-host.js';
import path from 'node:path';
import fs from 'node:fs/promises';
import {Worker} from 'node:worker_threads';
import {t} from '../shared/i18n.js';

const {app,dialog}=electron;
const failed='知识库操作失败，请检查文件和索引';
function inside(root,file) {
  const rel=path.relative(root,file);
  return !path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);
}

export function registerKnowledge({getWindow,getWorkspaces,ipc}) {
  const file=path.join(app.getPath('userData'),'knowledge.sqlite');
  const approved=new Set(), progress=new Map();
  const reconfigure=async()=>{
    await call('configure',host.config());
    getWindow()?.webContents.send('lulu:knowledge-state',{id:'',progress:null});
  };
  const host=createModelHost(getWindow,reconfigure);
  ipc.handle('lulu:models',async(_event,action,input)=>{
    try{return {ok:true,value:await host.handle(action,input)};}
    catch{return {ok:false,error:t(action==='download'?'下载未完成，请检查网络策略和发布地址':'模型操作失败，请检查文件、架构或服务配置')};}
  });
  const channel=new WorkerChannel(
    ()=>new Worker(new URL('./knowledge-worker.js',import.meta.url),{workerData:{file}}),{
      failure:failed,
      onDisconnect(){
        initial=undefined;
        const target=getWindow()?.webContents;
        if(target&&!target.isDestroyed()&&target.getURL()===ipc.url){
          for(const id of progress.keys())target.send('lulu:knowledge-state',{id,progress:{error:true}});
        }
        progress.clear();
      },
      onEvent(message,reply){
        if(message.inference){
          const send=output=>reply({reply:message.inference,output});
          host.run(message.data).then(send,()=>send(null));
        }else if(message.event){
          const {id,progress:state}=message.event;
          if(state)progress.set(id,state);else progress.delete(id);
          const target=getWindow()?.webContents;
          if(target&&!target.isDestroyed()&&target.getURL()===ipc.url)
            target.send('lulu:knowledge-state',message.event);
        }
      },
    });
  const call=(action,input={})=>channel.request({action,input});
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
  ipc.handle('lulu:knowledge',async(_event,action,input={})=>{
    if (['restored','configure'].includes(action)) return {ok:false};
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
    if(!initial)initial=host.ready().then(()=>call('configure',host.config())).catch(error=>{
      initial=undefined;
      throw error;
    });
    return initial;
  }
  fs.access(file).then(init).catch(()=>{});
  app.on('will-quit',()=>{void channel.close();});
  const ready=async ids=>{
    await init();
    if(ids)return call('restored',{ids});
    await call('list');
    if(progress.size&&[...progress.values()].some(p=>!p.error))throw Error('知识库正在索引，请稍后重试');
  };
  async function networkChanged(){
    if(channel.connected){await host.ready();await reconfigure();}
  }
  return Object.assign(ready,{host,libraries:()=>call('list'),networkChanged});
}
