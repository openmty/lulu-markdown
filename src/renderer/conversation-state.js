import {useEffect,useRef,useState} from 'react';
import {basename,branch,chatAssociation,chatDefaults,isPrivate,makeSession,pathId,persisted,relocateRecord,rootFor,within} from '../shared/conversations.js';
import {t} from '../shared/i18n.js';

export const centerId='ai:center';
export const paneId=id=>'ai:chat:'+id;
export const chatTab=id=>id?.startsWith?.('ai:');
const api=window.lulu;
export function useConversations({config,setAI,show,workspaces,documents,activeTabId,setActiveTabId,setAIOpen,setPage,revision}) {
  const p=config?.options||chatDefaults;
  const [rows,setRows]=useState([]),cache=useRef([]);
  const [sizes,setSizes]=useState({});
  const [ready,loaded]=useState(false);
  const [active,activate]=useState('');
  const [opened,tabs]=useState([]);
  const [panel,setPanel]=useState('');
  const [linked,setLinked]=useState('');
  const [focus,locate]=useState(null);
  const [hint,suggest]=useState('');
  const [memoryTarget,setMemoryTarget]=useState(null);
  const drafts=useRef(new Map()),busy=useRef(false),lastDoc=useRef(null),dirty=useRef(new Set());
  // Only the untouched, automatically created chat can move with the editor.
  const blank=useRef(null),hasAttachments=useRef(false);
  const doc=documents.find(d=>d.id===activeTabId);
  const profile=config?.profiles.find(m=>m.id===config.active);
  const sessions=rows.filter(r=>r.turns),memories=rows.filter(r=>!r.turns);
  const session=sessions.find(r=>r.id===active);
  const space=rootFor(workspaces,doc?.path);
  const full=activeTabId===paneId(active);
  const current=()=>cache.current.find(r=>r.id===active);
  const error=e=>show(e.message||t('请检查 AI 设置'),'error');
  function sync(next) {cache.current=next;setRows(next);}
  function mutate(add=[],remove=[],save=true) {
    const removed=new Set(remove);
    for(const row of cache.current)if(row.scope==='session'&&removed.has(row.link))removed.add(row.id);
    const changes=new Map(add.map(r=>[r.id,r]));
    const next=cache.current.filter(r=>!removed.has(r.id)&&!changes.has(r.id));
    sync([...changes.values(),...next]);
    if(removed.size)setSizes(old=>Object.fromEntries(Object.entries(old).filter(([id])=>!removed.has(id))));
    for(const id of removed){drafts.current.delete(id);dirty.current.delete(id);}
    if(!save)return;
    const records=add.filter(r=>!isPrivate(r)&&(!r.turns||r.turns.length&&(config?.remember||sizes[r.id]&&!dirty.current.has(r.id))))
      .map(r=>r.turns?persisted(r,p.keepThinking):r);
    if(!records.length&&!removed.size)return;
    return api.ai('updateLibrary',{rows:records,removed:[...removed]}).then(r=>{
      if(!r.ok)throw Error(r.error);
      setSizes(old=>({...old,...r.sizes}));
    }).catch(error);
  }
  function patch(id,fields) {
    const old=cache.current.find(r=>r.id===id);
    if(!old)return;
    if(blank.current===id&&('link' in fields||fields.turns?.length||fields.custom))blank.current=null;
    const changed={...old,...fields,updated:Date.now()};
    if(fields.turns&&!config.remember)dirty.current.add(id);
    return mutate([changed]);
  }
  function moveTab(id) {
    tabs(old=>old.includes(id)?old:[...old,id]);
    setActiveTabId(id);setAIOpen(false);setPanel('');
  }
  function linkedHistory(path='') {
    setLinked(path);setPanel('history');setAIOpen(true);
  }
  function open(s,expand=false,turn=null) {
    if(!s||s.deleted)return;
    if(busy.current&&s.id!==active)return show(t('请先停止当前请求'),'error');
    if(isPrivate(session)&&session.id!==s.id) {
      mutate([],[session.id],false);
      tabs(ids=>ids.filter(id=>id!==paneId(session.id)));
    }
    if(config.profiles.some(m=>m.id===s.profileId&&m.endpoint===s.endpoint))
      setAI(old=>({...old,active:s.profileId}));
    activate(s.id);setPanel('');suggest('');locate(turn?{turn}:null);
    if(expand||full||activeTabId===centerId)moveTab(paneId(s.id));
    else setAIOpen(true);
    if(config.remember&&!isPrivate(s)&&s.turns.length)localStorage.setItem('lulu.activeChat',s.id);
  }
  function newChat(model=profile) {
    const {type,link}=chatAssociation(p.start,doc?.path,workspaces);
    const chat=makeSession(type,link,model);
    blank.current=chat.id;
    return chat;
  }
  function create({type,link,model=profile,initial}={}) {
    if(busy.current)return show(t('请先停止当前请求'),'error');
    const s=initial||(type?makeSession(type,link||'',model):newChat(model));
    const extras=[];
    if(initial?.parent)for(const m of memories) {
      if(m.scope==='session'&&m.link===s.parent&&m.turnId&&s.turns.some(turn=>turn.id===m.turnId))
        extras.push({...m,id:crypto.randomUUID(),link:s.id,source:s.id});
    }
    if(session&&!session.turns.length&&!isPrivate(session)&&!opened.includes(paneId(active)))mutate([],[active],false);
    mutate([s,...extras]);open(s);
    return s;
  }
  function fork(index,edit=false,version) {
    if(isPrivate(session))return;
    const s=branch(session,edit?index:index+1,(session.title||t('新建对话'))+' · '+t('分支'));
    if(edit)drafts.current.set(s.id,session.turns[index].question);
    if(version)s.turns[index]=version;
    create({initial:s});
  }
  function close(id) {
    if(id===paneId(active)&&isPrivate(session)) {
      if(busy.current)return;
      mutate([],[active],false);activate('');
    }
    tabs(ids=>ids.filter(k=>k!==id));
    if(activeTabId===id)setActiveTabId(lastDoc.current?.id||documents.find(d=>!d.closed)?.id||null);
  }
  function manage() {moveTab(centerId);}
  function editMemory(item) {setMemoryTarget(item||null);setPage('memory');}
  function remove(list,permanent=false) {
    if(busy.current&&list.some(s=>s.id===active))return;
    if(permanent&&!confirm(t('永久删除所选对话？')))return;
    const ids=list.map(s=>s.id);
    if(permanent)mutate([],ids);
    else mutate(list.map(s=>({...s,deleted:Date.now(),updated:Date.now()})));
    tabs(old=>old.filter(tab=>!ids.some(id=>tab===paneId(id))));
    if(ids.includes(active)) {
      if(full)setActiveTabId(lastDoc.current?.id||null);
      activate('');
    }
  }
  function forget(ids) {
    // A summary may paraphrase a removed preference. Invalidate it before reuse.
    const revised=cache.current.filter(r=>r.turns&&r.summary).map(s=>({...s,summary:null,updated:Date.now()}));
    mutate(revised,ids);
  }
  function relocate(from,to) {
    const map=link=>within(from,link)?to+link.slice(from.length):link;
    const changes=[];
    for(const r of cache.current) {
      const next=relocateRecord(r,map);
      if(next!==r)changes.push({...next,updated:Date.now()});
    }
    if(changes.length)mutate(changes);
  }
  useEffect(()=>{
    if(!config)return;
    let live=true;
    loaded(false);
    api.ai('library').then(r=>{
      if(!live)return;
      if(!r.ok)throw Error(r.error);
      const all=r.all;
      // A merge must not discard unsaved or temporary conversations on this computer.
      if(revision)for(const row of cache.current) {
        if(!row.turns||!row.turns.length)continue;
        const i=all.findIndex(item=>item.id===row.id);
        if(i<0)all.push(row);
        else if(dirty.current.has(row.id))all[i]=row;
      }
      sync(all);setSizes(r.sizes);tabs([]);setPanel('');
      const saved=localStorage.getItem('lulu.activeChat');
      const recent=all.filter(s=>s.turns&&!s.deleted&&!s.archive).sort((a,b)=>b.updated-a.updated);
      const initial=p.resume&&config.remember?(recent.find(s=>s.id===saved)||recent[0]):null;
      if(revision&&all.some(r=>r.id===active&&!r.deleted))activate(active);
      else if(initial) {
        activate(initial.id);
        if(config.profiles.some(m=>m.id===initial.profileId&&m.endpoint===initial.endpoint))
          setAI(old=>({...old,active:initial.profileId}));
      } else activate('');
      if(chatTab(activeTabId))setActiveTabId(null);
      loaded(true);
    }).catch(error);
    return ()=>{live=false;};
  },[!!config,revision]);
  useEffect(()=>{
    if(ready&&profile&&!session) {
      const row=newChat();
      mutate([row],[],false);activate(row.id);
    }
  },[ready,profile?.id,active,!!session]);
  useEffect(()=>{
    if(!ready||chatTab(activeTabId))return;
    if(doc)lastDoc.current=doc;
    suggest('');
    if(!doc||!session||isPrivate(session)||busy.current||p.follow==='stay')return;
    const untouched=!drafts.current.has(active)&&!hasAttachments.current;
    const existing=sessions.filter(s=>s.type==='document'&&pathId(s.link)===pathId(doc.path)&&!s.deleted&&!s.archive&&s.turns.length)
      .sort((a,b)=>b.updated-a.updated);
    if(session.type==='document'&&pathId(session.link)===pathId(doc.path))return;
    if(p.follow==='follow'&&untouched&&config.enabled){
      if(existing.length) {
        const associated=existing[0];
        activate(associated.id);
        if(config.profiles.some(m=>m.id===associated.profileId&&m.endpoint===associated.endpoint))
          setAI(old=>({...old,active:associated.profileId}));
      }
      else if(blank.current!==active||p.start!=='document') {
        const row=makeSession('document',doc.path,profile);
        blank.current=row.id;
        mutate([row],[],false);activate(row.id);
      }
    }else if(existing.length)suggest(existing[0].id);
  },[activeTabId,ready]);
  useEffect(()=>{
    if(!ready||!session||blank.current!==active||session.turns.length||busy.current||
      chatTab(activeTabId)||drafts.current.has(active)||hasAttachments.current)return;
    const link=chatAssociation(p.start,doc?.path,workspaces);
    if(session.type!==link.type||session.link!==link.link)mutate([{...session,...link}],[],false);
  },[activeTabId,p.start,doc?.path,space]);
  function selectTab(id) {
    if(id===centerId)manage();
    else open(sessions.find(s=>paneId(s.id)===id),true);
  }
  const files=opened.flatMap(id=>{
    const s=sessions.find(s=>paneId(s.id)===id);
    const name=id===centerId?t('对话管理中心'):s?(isPrivate(s)?t('临时对话'):s.title||t('新建对话')):'';
    return name?[{id,name,path:name}]:[];
  });
  return {sessions,session,memories,ready,panel,setPanel,active,mutate,patch,create,fork,open,close,files,selectTab,
    busy,hasAttachments,linked,linkedHistory,focus,locate,full,manage,remove,forget,relocate,editMemory,memoryTarget,setMemoryTarget,drafts,sizes,workspaces,
    documents,doc,space,config,p,profile,setAI,show,hint,suggest,current,dirty,expand:()=>moveTab(paneId(active)),
    collapse:()=>{setActiveTabId(lastDoc.current?.id||null);setAIOpen(true);}};
}
