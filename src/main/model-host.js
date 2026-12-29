import electron from 'electron';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import {replaceFile} from './document-io.js';
import {inspect,install,need,packs,sha,mb} from './model-pack.js';
import {remote,download,serviceURL} from './model-services.js';
import {t} from '../shared/i18n.js';
const {app,utilityProcess,dialog,shell,safeStorage}=electron;
const levels={light:[2,4,15,5,3,3],balanced:[4,8,30,10,5,10],high:[8,16,50,20,8,30]};
const defaults={embedding:'',rerank:'',mode:'hybrid',rank:false,profile:'auto',guard:'ask',hidden:[],overrides:{}};
const choose=(v,list,fallback)=>list.includes(v)?v:fallback;
const id=x=>typeof x==='string'&&/^[a-z0-9.@-]{1,120}$/.test(x)?x:'';
function settings(input={}){
  const cfg={...defaults};
  for(const k of ['embedding','rerank'])cfg[k]=id(input[k]);
  cfg.rank=!!cfg.rerank&&input.rank===true;
  if(Array.isArray(input.hidden))cfg.hidden=input.hidden.map(id).filter(Boolean).slice(0,256);
  cfg.mode=choose(input.mode,['keyword','semantic','hybrid'],'hybrid');
  cfg.guard=choose(input.guard,['strict','ask','loose'],'ask');
  cfg.profile=choose(input.profile,['auto',...Object.keys(levels)],'auto');
  cfg.overrides=Object.fromEntries(Object.entries(input.overrides||{}).filter(([k,v])=>id(k)&&id(v)));
  return cfg;
}
async function hardware(){
  const arch=process.arch,threads=os.availableParallelism(),ram=Math.round(os.totalmem()/mb);
  let avx2=false;
  if(arch==='x64')try{
    const run=promisify(execFile);
    if(process.platform==='win32'){
      const cmd="Add-Type -Namespace Lulu -Name Cpu -MemberDefinition '[System.Runtime.InteropServices.DllImport(\"kernel32.dll\")] public static extern bool IsProcessorFeaturePresent(uint f);'; [Lulu.Cpu]::IsProcessorFeaturePresent(40)";
      avx2=(await run(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),
        ['-NoProfile','-NonInteractive','-Command',cmd],{windowsHide:true,timeout:6000})).stdout.trim()==='True';
    }else if(process.platform==='darwin')avx2=(await run('/usr/sbin/sysctl',['-n','hw.optional.avx2_0'])).stdout.trim()==='1';
    else avx2=/\bavx2\b/.test(await fs.readFile('/proc/cpuinfo','utf8'));
  }catch{}
  return {arch,threads,ram,avx2,cpu:os.cpus()[0]?.model||arch};
}
export function createModelHost(getWindow,changed) {
  const profile=app.getPath('userData'),file=path.join(profile,'retrieval.json');
  const base=process.platform==='win32'&&process.env.LOCALAPPDATA&&app.isPackaged?
    path.join(process.env.LOCALAPPDATA,'Lulu MD'):profile;
  let root=path.join(base,'models'),index=path.join(profile,'semantic'),cfg=settings(),servers={},inventory=[],invalid=[],hw;
  let child,request,timer,active=false,busy=false,rss=0,progress=null,controller,loading,mirrorURL;
  const pending=[];
  function kill(){
    clearTimeout(timer);
    const proc=child;child=null;rss=0;
    proc?.kill();request?.reject(Error('runtime'));request=null;
  }
  app.on('before-quit',kill);
  function call(data){
    if(!child){
      const args=app.isPackaged?['--lulu-ort='+path.join(process.resourcesPath,'lulu-ort')]:[];
      const p=child=utilityProcess.fork(fileURLToPath(new URL('./model-runtime.js',import.meta.url)),args,{serviceName:'Lulu MD · ONNX CPU'});
      p.on('message',m=>{
        if(child!==p||!request)return;
        if(m.error)request.reject(Error('runtime'));
        else{rss=m.result.rss;request.resolve(m.result);}
        request=null;
      });
      p.once('exit',()=>{if(child===p){child=null;rss=0;request?.reject(Error('runtime'));request=null;}});
    }
    return new Promise((resolve,reject)=>{
      request={resolve,reject};child.postMessage(data);
    });
  }
  function tuning(){
    const level=cfg.profile==='auto'?(hw.threads<6||hw.ram<8000||os.freemem()<1500*mb?'light':'balanced'):cfg.profile;
    const [cap,batch,top,rerank,final,idle]=levels[level];
    return {level,threads:Math.min(cap,Math.max(1,hw.threads-1)),batch,top,rerank,final,idle};
  }
  async function drain(){
    if(active)return;
    active=true;
    while(pending.length){
      const {data,resolve,reject}=pending.shift();
      clearTimeout(timer);
      const options=tuning(),spec=data.spec;
      const deadline=setTimeout(kill,90000);
      try{
        if(spec.provider){
          const record=servers[spec.kind];
          need(record?.spec.fingerprint===spec.fingerprint&&record.approved);
          const secret=record.key?safeStorage.decryptString(Buffer.from(record.key,'base64')):'';
          resolve(await remote(spec,secret,data,AbortSignal.timeout(30000)));
        }else resolve(await call({...data,...options}));
      }catch(e){reject(e);}
      finally{clearTimeout(deadline);}
    }
    active=false;
    timer=setTimeout(kill,tuning().idle*60000);
  }
  const infer=(data,background=false)=>new Promise((resolve,reject)=>{
    pending[background?'push':'unshift']({data,resolve,reject});void drain();
  });
  const compatible=m=>(m.arch==='any'||m.arch===hw.arch)&&(m.cpu!=='avx2'||hw.avx2);
  function allowedService(record){
    if(!record.approved)return false;
    try{serviceURL(record.spec.endpoint);return true;}catch{return false;}
  }
  function available(){
    return [...inventory.filter(m=>compatible(m)&&!cfg.hidden.includes(m.key)),
      ...Object.values(servers).filter(allowedService).map(s=>s.spec)];
  }
  const get=key=>available().find(m=>m.key===key);
  async function scan(){
    const found=[],failures=[];
    for(const dir of await fs.readdir(root,{withFileTypes:true}).catch(()=>[])){
      if(!dir.isDirectory()||dir.name.startsWith('.'))continue;
      try{
        const m=await inspect(path.join(root,dir.name),false);
        if(!m.official&&!trusted.includes(m.fingerprint))throw Error();
        if(found.some(x=>x.key===m.key))throw Error();
        found.push(m);
      }catch{failures.push(dir.name);}
    }
    inventory=found;invalid=failures;
  }
  let trusted=[];
  async function init(){
    const text=await fs.readFile(file,'utf8').catch(()=>null);
    if(text){
      const local=JSON.parse(text);
      root=local.root||root;index=local.index||index;cfg=settings(local.cfg);
      servers=local.servers||{};trusted=local.trusted||[];
    }
    hw=await hardware();await scan();
  }
  const ready=()=>loading??=init().catch(error=>{loading=undefined;throw error;});
  async function persist(next,services){
    await replaceFile(file,Buffer.from(JSON.stringify({root,index,cfg:next,servers:services,trusted})));
    cfg=next;
    servers=services;
    clearQuery();
    await changed();
  }
  function config(){
    const models=available().map(({key,kind,fingerprint,dimensions,provider,name,endpoint})=>({key,kind,fingerprint,dimensions,provider,name,endpoint}));
    const {rerank:rerankCount,...perf}=tuning();
    return {...cfg,index,models,...perf,rerankCount};
  }
  const state=()=>({cfg,root,index,hw,limits:tuning(),rss,progress,invalid,busy,
    catalog:packs.map(p=>({...p,compatible:compatible(p)})),
    installed:inventory.map(m=>({...m,compatible:compatible(m)})),
    services:Object.values(servers).map(s=>({...s.spec,approved:s.approved,blocked:s.approved&&!allowedService(s)}))});
  async function test(spec,texts=['从历史版本中恢复文档。','天气晴朗。'],query='如何恢复文档？'){
    need(spec&&compatible(spec)&&Array.isArray(texts)&&texts.length>0&&texts.length<=20);
    const start=performance.now(),usage=process.cpuUsage();
    const result=await infer({spec,texts,query});
    const rank=spec.kind==='rerank';
    const q=rank?null:(await infer({spec,texts:[query],queryOnly:true})).output[0][0];
    const scores=rank?result.output:result.output.map(v=>v[0].reduce((s,x,i)=>s+x*q[i],0));
    need(scores.every(Number.isFinite));
    const cpu=process.cpuUsage(usage);
    return {...result,output:undefined,scores,elapsed:performance.now()-start,hostCpuMs:(cpu.user+cpu.system)/1000};
  }
  function detach(key,target=cfg){
    if(target.embedding===key)target.embedding='';
    if(target.rerank===key){target.rerank='';target.rank=false;}
    for(const [id,v] of Object.entries(target.overrides))if(v===key)target.overrides[id]='off';
  }
  async function add(source){
    const model=await install(root,source,async m=>{
      need(compatible(m));
      if(!m.official){
        const answer=await dialog.showMessageBox(getWindow(),{message:t('仅导入可信来源的模型'),detail:m.name+'\n'+m.fingerprint,
          buttons:[t('取消'),t('导入')],cancelId:0,defaultId:0});
        need(answer.response===1);
      }
      await test(m);
    });
    if(!model.official)trusted.push(model.fingerprint);
    cfg.hidden=cfg.hidden.filter(k=>k!==model.key);
    await scan();
    return model;
  }
  async function service(input){
    const {provider,model,endpoint,key,dimensions}=input;
    const kind=provider==='rerank'?'rerank':'embedding';
    need(['rerank','openai','ollama'].includes(provider)&&model?.length<=128&&model.trim()&&key.length<=4096);
    need(kind==='rerank'||Number.isInteger(dimensions)&&dimensions>=32&&dimensions<=4096);
    serviceURL(endpoint);
    const spec={arch:'any',provider,kind,model,endpoint,dimensions,queryPrefix:'',passagePrefix:'',key:'server-'+kind,name:model};
    spec.fingerprint=sha(JSON.stringify(spec));
    const prior=servers[kind];
    const encrypted=key?safeStorage.encryptString(key).toString('base64'):prior?.spec.endpoint===endpoint?prior.key:'';
    servers[kind]={spec,key:encrypted,approved:true};
    try{await test(spec);}
    catch(e){if(prior)servers[kind]=prior;else delete servers[kind];throw e;}
    return spec;
  }
  async function handle(action,input={}){
    await ready();
    if(action==='state')return state();
    if(action==='stop'){controller?.abort();return;}
    if(action==='cancel'){
      controller?.abort();
      if(!controller&&progress){await fs.unlink(path.join(root,'.'+progress.id+'.part')).catch(()=>{});progress=null;}
      return;
    }
    if(action==='open'){
      const dir=input.index?index:inventory.find(m=>m.key===input.key)?.folder||root;
      await fs.mkdir(dir,{recursive:true});await shell.openPath(dir);return;
    }
    if(action==='test'){
      need((input.query===undefined||typeof input.query==='string'&&input.query.length<=512)&&
        (!input.texts||input.texts.every(x=>typeof x==='string'&&x.length<=10000)));
      return test(get(input.key),input.texts,input.query);
    }
    if(action==='diagnose'){
      const {filePath}=await dialog.showSaveDialog(getWindow(),{defaultPath:'Lulu-retrieval.json'});
      if(filePath)await replaceFile(filePath,Buffer.from(JSON.stringify({hw,limits:tuning(),rss,models:inventory.map(m=>[m.kind,m.arch,m.bytes,m.official]),invalid:invalid.length},null,2)));
      return;
    }
    if(busy)throw Error('busy');
    busy=true;
    try{
      let added;
      if(action==='save'){
        const next=settings({...cfg,...input});
        for(const key of next.hidden)detach(key,next);
        await persist(next,servers);
        return;
      }
      else if(action==='scan')await scan();
      else if(action==='release'){need(!active);kill();return;}
      else if(action==='remove'){
        const model=inventory.find(m=>m.key===input.key);
        need(model&&model.folder===path.join(root,model.key));
        const checked=await inspect(model.folder);
        need(checked.fingerprint===model.fingerprint);
        const {response}=await dialog.showMessageBox(getWindow(),{type:'warning',message:t('移到回收站'),detail:model.folder,
          buttons:[t('取消'),t('移到回收站')],defaultId:0,cancelId:0});
        if(response!==1)return;
        await shell.trashItem(model.folder);
        detach(model.key);
        await scan();
      }
      else if(action==='verify'){
        const m=inventory.find(m=>m.key===input.key);need(m);
        await inspect(m.folder);await test(m);return;
      }else if(action==='service')added=await service(input);
      else if(action==='disconnect'){
        need(['rerank','embedding'].includes(input.kind));
        delete servers[input.kind];detach('server-'+input.kind);
      }else if(action==='download'){
        const m=packs.find(p=>p.id===input.id);need(m&&compatible(m));
        await fs.mkdir(root,{recursive:true});
        const target=path.join(root,'.'+m.id+'.part');
        if(input.mirror!==undefined||progress?.id!==m.id)mirrorURL=input.mirror||'';
        progress={id:m.id,total:m.bytes,done:0};
        controller=new AbortController();
        try{
          const prior=await fs.lstat(target).catch(()=>null);
          need(!prior||prior.isFile()&&prior.nlink===1);
          try{await download(m,target,controller.signal,n=>{progress.done=n;},mirrorURL);}
          catch(e){if(controller.signal.aborted)return {paused:true};throw e;}
          if(controller.signal.aborted)return {paused:true};
          added=await add(target);
          await fs.unlink(target);progress=null;
        }finally{controller=null;}
      }else if(action==='drop'){
        need(path.extname(input.path).toLowerCase()==='.zip');
        added=await add(input.path);
      }else if(['zip','folder','root','index'].includes(action)){
        const zip=action==='zip';
        const {filePaths}=await dialog.showOpenDialog(getWindow(),{properties:zip?['openFile']:['openDirectory','createDirectory'],
          ...(zip?{filters:[{name:'ZIP',extensions:['zip']}]}:{})});
        if(!filePaths.length)return;
        const dir=await fs.realpath(filePaths[0]);
        if(action==='root'){
          if(input.copy)for(const m of inventory)await install(dir,m.folder,async()=>{});
          if(root!==dir){progress=null;mirrorURL='';}
          root=dir;await scan();
        }else if(action==='index'){
          const next=path.join(dir,'Lulu-MD-vectors');
          await fs.mkdir(next,{recursive:true});await fs.access(next,2);index=next;
        }else added=await add(dir);
      }else throw Error();
      await persist(cfg,servers);
      return added?.key;
    }finally{busy=false;}
  }
  // Only identical, local, unscoped queries can share a CPU inference.
  // Keep a digest and one short-lived result, never the question text.
  let recent;
  function clearQuery(){recent=undefined;}
  return {ready,config,handle,clearQuery,async run(data){
    await ready();
    const spec=get(data.key);need(spec&&spec.fingerprint===data.fingerprint);
    if(!spec.provider)await fs.access(path.join(spec.folder,'model.onnx'));
    const shared=data.queryOnly&&data.texts?.length===1&&!spec.provider&&!data.isolated&&spec.kind==='embedding';
    if(!shared)return (await infer({...data,spec},data.background)).output;
    const key=sha(JSON.stringify([spec.key,spec.fingerprint,spec.queryPrefix,spec.maxTokens,data.texts[0]]));
    if(recent?.key===key&&performance.now()<recent.until)return recent.promise;
    const promise=infer({...data,spec}).then(result=>result.output);
    recent={key,until:performance.now()+3000,promise};
    try{return await promise;}catch(error){
      if(recent?.promise===promise)clearQuery();
      throw error;
    }
  },async snapshot(include){
    await ready();
    return {config:{...cfg,services:Object.values(servers).map(s=>s.spec)},packs:include?inventory.filter(m=>m.official):[]};
  },async restore(data,folder,libraryIds){
    await ready();
    if(folder){
      const src=path.join(folder,'.lulu-models');
      for(const d of await fs.readdir(src)){
        const model=await inspect(path.join(src,d));
        if(model.official&&compatible(model))await install(root,model.folder,async()=>{});
      }
    }
    if(!data)return;
    const existing=cfg.overrides;
    const nextConfig=settings(data),nextServers={};
    if(libraryIds){
      const overrides={...existing};
      for(const [prior,next] of Object.entries(libraryIds)){
        if(Object.hasOwn(nextConfig.overrides,prior))overrides[next]=nextConfig.overrides[prior];
      }
      nextConfig.overrides=overrides;
    }
    // A backup must never silently activate an external service.
    for(const k of ['embedding','rerank'])if(nextConfig[k].startsWith('server-'))nextConfig[k]='';
    if(!nextConfig.rerank)nextConfig.rank=false;
    for(const [id,v] of Object.entries(nextConfig.overrides))if(v.startsWith('server-'))nextConfig.overrides[id]='off';
    for(const spec of data.services||[])if(['embedding','rerank'].includes(spec?.kind)&&typeof spec.endpoint==='string'&&typeof spec.model==='string')
      nextServers[spec.kind]={spec:{kind:spec.kind,model:spec.model,provider:spec.provider,endpoint:spec.endpoint,dimensions:spec.dimensions},approved:false};
    await scan();await persist(nextConfig,nextServers);
  },async folder(){await ready();return root;}};
}
