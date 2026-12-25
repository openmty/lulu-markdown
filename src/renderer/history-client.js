import React,{useState,useRef,useEffect,useCallback} from 'react';
import {t} from '../shared/i18n.js';
import {fileTab,pathKey} from './temporary-files.js';

export const HistoryContext=React.createContext(null);
export const historyId='history';
export const basename=p=>p.split(/[\\/]/).pop();
export const bytes=tab=>tab.bom+tab.content.replace(/\n/g,tab.eol);
export const changed=()=>window.dispatchEvent(new Event('history-refresh'));
const fields={docs:[],excluded:[],config:{quota:5120,roots:[]},total:0};
const snapshot=tab=>({path:tab.path,text:bytes(tab),dirty:tab.dirty,revision:tab.revision});
export async function call(action,p) {
  const r=await window.lulu.history(action,p);
  if(!r.ok) throw Error(r.error||t('历史记录不可用'));
  return r.canceled?null:r.value;
}
export async function protect(tab,kind,operation) {
  if(!tab) return false;
  try {await call('record',{...snapshot(tab),kind,operation});changed();return true;}
  catch(error) {
    if(window.confirm(error.message+'\n'+t('保护版本保存失败，重试？'))) return protect(tab,kind,operation);
    return window.confirm(t('继续写入并跳过本次保护？'));
  }
}
export async function saved(tab,to,root,show) {
  try {
    if(to&&pathKey(to)!==pathKey(tab.path)) {
      const data=await call('list');
      if(data.docs.some(d=>!d.deleted&&!d.blocked&&pathKey(d.path)===pathKey(tab.path))&&
        !data.excluded.some(file=>pathKey(file)===pathKey(to))&&
        !data.docs.some(d=>!d.deleted&&pathKey(d.path)===pathKey(to))&&window.confirm(t('将历史复制到新文件？'))) {
        await call('clone',{path:tab.path,to,root});return true;
      }
    }
    await call('record',{path:to||tab.path,text:bytes(tab),kind:tab.restoredFrom?'restore':'save',from:tab.restoredFrom,root});
    return true;
  } catch(e) {show(t('文件已保存，历史记录失败')+' · '+e.message,'error');return false;}
  finally {changed();}
}
export function useHistory({documents,activeTab,activeTabId,setActiveTabId,setDocuments,show,latest,editorRef,workspaces,openFile,saveOne,requestId,setOpening}) {
  const [data,setData]=useState(fields),[target,setTarget]=useState(null),[form,setForm]=useState(null);
  const previous=useRef(),ranges=useRef(new Map()),prompted=useRef(new Set()),timer=useRef(new Map());
  const visible=activeTabId===historyId;
  const root=path=>workspaces.map(w=>w.rootPath).filter(r=>pathKey(path).startsWith(pathKey(r).replace(/\/$/,'')+'/')).sort((a,b)=>b.length-a.length)[0];
  const find=path=>path&&data.docs.find(d=>!d.deleted&&pathKey(path)===pathKey(d.path));
  const excluded=path=>data.excluded.some(file=>pathKey(file)===pathKey(path));
  const off=data.config.scope==='off';
  const tabFor=path=>latest.current.documents.find(tab=>!tab.closed&&pathKey(tab.path)===pathKey(path));
  const report=useCallback(e=>show(e.message,'error'),[show]);
  const knownPaths=useRef(new Map());
  const refresh=useCallback(async(poll=false)=>{
    const result=await call(poll?'poll':'list');
    const moves=new Map();
    for(const d of result.docs) {
      const last=d.paths?.at(-1);
      if(last?.external&&!d.missing&&!d.deleted&&knownPaths.current.get(d.id)===last.path)
        moves.set(pathKey(last.path),d.path);
    }
    knownPaths.current=new Map(result.docs.map(d=>[d.id,d.path]));
    if(moves.size)setDocuments(tabs=>tabs.map(tab=>{
      const path=moves.get(pathKey(tab.path));
      if(!path||tabs.some(t=>pathKey(t.path)===pathKey(path)))return tab;
      return {...tab,path,name:basename(path)};
    }));
    setData(old=>JSON.stringify(old)===JSON.stringify(result)?old:result);
    return result;
  },[setDocuments]);
  useEffect(()=>{
    const update=()=>refresh().catch(report);
    update();window.addEventListener('history-refresh',update);
    return ()=>window.removeEventListener('history-refresh',update);
  },[refresh,report]);
  useEffect(()=>{
    if(!data.docs.length) return;
    let checking=false;
    const poll=async()=>{
      if(checking) return;
      checking=true;
      try {await refresh(true);} catch(error){report(error);} finally {checking=false;}
    };
    poll();
    const handle=setInterval(poll,10000);
    window.addEventListener('focus',poll);
    return ()=>{clearInterval(handle);window.removeEventListener('focus',poll);};
  },[data.docs.length,refresh,report]);
  const dismiss=tab=>call('dismiss',{path:tab.path}).then(changed).catch(report);
  const starting=useRef(new Set());
  function onEdit(tab,value) {
    if(!tab||tab.content===value||!/\.(md|markdown|mdx)$/i.test(tab.path))return;
    const {scope,roots}=data.config;
    if(scope==='manual'||scope==='off')return;
    const key=pathKey(tab.path);
    if(scope==='workspaces'&&!roots.some(r=>key.startsWith(pathKey(r).replace(/\/$/,'')+'/')))return;
    if(starting.current.has(key)||find(tab.path)||excluded(tab.path))return;
    starting.current.add(key);
    call('firstEdit',{...snapshot(tab),root:root(tab.path)}).then(id=>id&&refresh())
      .catch(report).finally(()=>starting.current.delete(key));
  }
  useEffect(()=>{
    if(!data.docs.length) return;
    const tick=async()=>{
      for(const tab of latest.current.documents) {
        const d=find(tab.path);
        const minutes=d?.options.draft??data.config.draft;
        if(!tab.dirty||!minutes||d?.state!=='active'||d.blocked||d.missing) {timer.current.delete(tab.id);continue;}
        const last=timer.current.get(tab.id)??Date.now();
        timer.current.set(tab.id,last);
        if(Date.now()-last<minutes*60000) continue;
        timer.current.set(tab.id,Date.now());
        try {
          const v=await call('record',{path:tab.path,text:bytes(tab),kind:'draft'});
          if(v) prompted.current.add(v.id);
          changed();
        } catch(error) {report(error);}
      }
    };
    const handle=setInterval(tick,5000);
    return ()=>clearInterval(handle);
  },[data,report]);
  const remember=()=>{
    if(!activeTab) return;
    previous.current=activeTab.id;
    ranges.current.set(activeTab.id,{range:editorRef.current?.selection(),content:activeTab.content});
  };
  function go(id='',version,mode) {
    remember();
    requestId.current++;setOpening('');
    setTarget({id,version,mode,request:requestId.current});
    setActiveTabId(historyId);
  }
  function close() {
    setTarget(null);
    if(visible) setActiveTabId(documents.find(t=>!t.closed&&t.id===previous.current)?.id??documents.findLast(t=>!t.closed)?.id??null);
  }
  function open(path,manual=false) {
    if(path&&!/\.(md|markdown|mdx)$/i.test(path))return go();
    if(!path&&manual&&target?.id)path=data.docs.find(d=>d.id===target.id&&!d.missing&&!d.deleted&&d.state!=='off')?.path;
    if(!path) return go();
    const doc=find(path);
    if(doc&&manual==='settings')return go(doc.id,null,'settings');
    if(doc&&(doc.blocked||doc.missing))return go(doc.id);
    if(!doc&&(off||excluded(path)))return setForm({policy:true,path,off});
    if(!doc||manual) setForm({path,doc,manual,tab:tabFor(path),root:root(path)});
    else go(doc.id);
  }
  useEffect(()=>{
    if(!activeTab||form) return;
    const d=find(activeTab.path);
    if(!d||d.blocked||!d.pending||prompted.current.has(d.pending)||activeTab.dirty) return;
    prompted.current.add(d.pending);
    setForm({recovery:true,doc:d,path:d.path,tab:activeTab});
  },[activeTab?.id,data,form]);
  async function create(form,values,write) {
    const {path,tab,doc,root}=form;
    if(tab&&tabFor(path)!==tab) throw Error(t('文件内容已变化，请重试'));
    const written=!!(tab?.dirty&&write);
    if(written&&!await saveOne(tab,false,false,true)) return false;
    const payload={...values,path,root,text:tab&&bytes(tab),written};
    let id,version;
    if(doc) {
      const row=await call('record',{...payload,kind:'manual'});
      if(!row)throw Error(t('历史记录不可用'));
      id=doc.id;version=row.id;
    } else id=await call('enable',payload);
    await refresh();
    setForm(null);
    if(!doc||visible) go(id,version);
    else show(t('版本已保存'),'success');
  }
  async function current(d) {
    const tab=tabFor(d.path);
    if(tab) return tab;
    const result=await window.lulu.fsReadFile(d.path);
    if(!result.ok) throw Error(result.error);
    return {...fileTab(d.path,basename(d.path),result,!root(d.path)),fromDisk:true};
  }
  async function restore(d,v,tab,opts) {
    const prior=tabFor(d.path);
    if(prior?prior!==tab:!tab.fromDisk) throw Error(t('文件内容已变化，请重试'));
    const text=await call('restore',{id:d.id,path:d.path,version:v.id,current:bytes(tab),revision:tab.revision,...opts});
    if(text==null) return;
    if(prior!==tabFor(d.path)) throw Error(t('文件内容已变化，请重试'));
    const old=latest.current.documents.find(x=>pathKey(x.path)===pathKey(d.path));
    const next=fileTab(tab.path,tab.name,{text,revision:tab.revision},old?.temporary??tab.temporary,old?.id??tab.id);
    Object.assign(next,{dirty:true,savedContent:tab.savedContent,restoredFrom:v.seq});
    setDocuments(list=>old?list.map(x=>x.id===old.id?next:x):[...list,next]);
    setActiveTabId(next.id);setForm(null);
    await call('dismiss',{id:d.id});changed();
    show(t('已恢复到编辑区，保存后写入文件'),'success');
  }
  const selection=tab=>{
    const prior=ranges.current.get(tab.id);
    return prior?.content===tab.content?prior.range:null;
  };
  const files=target?[...documents.filter(x=>!x.closed),{id:historyId,path:t('历史版本'),name:t('历史版本')}]:documents.filter(x=>!x.closed);
  return {target,data,show,visible,files,open,go,close,refresh,form,setForm,create,restore,find,report,current,selection,dismiss,
    off,excluded,onEdit,exclude:(path,on)=>call('exclude',{path,on}).then(()=>refresh()).catch(report),
    toggle:d=>call('state',{id:d.id,state:d.state==='active'&&!d.blocked?'paused':'active'}).then(changed).catch(report),
    root,active:find(activeTab?.path),openDoc:path=>openFile(path,basename(path),null,!root(path)),
    select:()=>{remember();setActiveTabId(historyId);}};
}
