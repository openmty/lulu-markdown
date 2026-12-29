import {ConversationCatalog} from '../shared/conversation-catalog.js';
import {useEffect,useRef,useState} from 'react';
import {basename,branch,chatAssociation,chatDefaults,isPrivate,makeSession,pathId,persisted,relocateRecord,rootFor,within} from '../shared/conversations.js';
import {detachSources,suppressSources,zoneFor} from '../shared/memory.js';
import {t} from '../shared/i18n.js';

export const memoryId='ai:memory';
export const centerId='ai:center';
export const paneId=id=>'ai:chat:'+id;
export const chatTab=id=>id?.startsWith?.('ai:');
const api=window.lulu;
export function useConversations({config,setAI,show,workspaces,documents,activeTabId,setActiveTabId,setAIOpen,setPage,revision}) {
  const p=config?.options||chatDefaults;
  const onRootMove=useRef(null);
  const [catalog,setCatalog]=useState(()=>new ConversationCatalog([])),cache=useRef(catalog);
  const {rows,sessions,memories}=catalog;
  const [sizes,setSizes]=useState({});
  const [ready,loaded]=useState(false);
  const [active,activate]=useState('');
  const [opened,tabs]=useState([]);
  const [panel,setPanel]=useState('');
  const [linked,setLinked]=useState('');
  const [focus,locate]=useState(null);
  const [hint,suggest]=useState('');
  const [viewMemory,setViewMemory]=useState({});
  const [memoryTarget,setMemoryTarget]=useState(null);
  const drafts=useRef(new Map()),busy=useRef(false),lastDoc=useRef(null),dirty=useRef(new Set());
  // Only the untouched, automatically created chat can move with the editor.
  const blank=useRef(null),hasAttachments=useRef(false);
  const doc=documents.find(d=>d.id===activeTabId);
  const profile=config?.profiles.find(m=>m.id===config.active);
  const session=catalog.byId.get(active);
  const space=rootFor(workspaces,doc?.path);
  const full=activeTabId===paneId(active);
  const current=()=>cache.current.byId.get(active);
  const error=e=>show(e.message||t('请检查 AI 设置'),'error');
  function sync(next) {cache.current=new ConversationCatalog(next);setCatalog(cache.current);}
  function mutate(add=[],remove=[],save=true) {
    const previous=cache.current.rows;
    const removed=new Set(remove);
    if(removed.size)for(const row of cache.current.memories)if(row.scope==='session'&&removed.has(row.link))removed.add(row.id);
    const changes=new Map(add.map(r=>[r.id,r]));
    let detached=false;
    const checkSources=removed.size||add.some(r=>r.turns&&(r.deleted||cache.current.byId.get(r.id)?.turns!==r.turns));
    if(checkSources)for(const m of cache.current.memories){
      if(removed.has(m.id)||changes.has(m.id))continue;
      const lost=ref=>{
        const src=changes.get(ref.source);
        return removed.has(ref.source)||src&&(src.deleted||ref.turnId&&!src.turns?.some(t=>t.id===ref.turnId));
      };
      const retained=detachSources(m,lost);
      if(!retained)removed.add(m.id);
      else if(retained!==m){
        changes.set(m.id,retained);
        detached=true;
      }
    }
    if(detached)show(t('已保留确认的记忆并移除失效来源'),'success');
    for(const id of removed)changes.delete(id);
    const next=cache.current.rows.filter(r=>!removed.has(r.id)&&!changes.has(r.id));
    sync([...changes.values(),...next]);
    if(removed.size)setSizes(old=>Object.fromEntries(Object.entries(old).filter(([id])=>!removed.has(id))));
    for(const id of removed){drafts.current.delete(id);dirty.current.delete(id);}
    if(!save)return;
    const records=[...changes.values()].filter(r=>!isPrivate(r)&&(!r.turns||r.turns.length&&(config?.remember||sizes[r.id]&&!dirty.current.has(r.id))))
      .map(r=>r.turns?persisted(r,p.keepThinking):r);
    if(!records.length&&!removed.size)return;
    return api.ai('updateLibrary',{rows:records,removed:[...removed]}).then(r=>{
      if(!r.ok)throw Error(r.error);
      setSizes(old=>({...old,...r.sizes}));
      return true;
    }).catch(e=>{
      // Roll back only our own optimistic revisions, never a later edit.
      const keep=cache.current.rows.filter(r=>changes.get(r.id)!==r);
      const ids=new Set(keep.map(r=>r.id));
      sync([...keep,...previous.filter(r=>!ids.has(r.id)&&(changes.has(r.id)||removed.has(r.id)))]);
      error(e);return false;
    });
  }
  function patch(id,fields) {
    const old=cache.current.byId.get(id);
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
    if(expand||full||activeTabId===centerId||activeTabId===memoryId)moveTab(paneId(s.id));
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
  function manageMemory(options={}) {
    setPage(null);setViewMemory({...options,stamp:Date.now()});moveTab(memoryId);
  }
  function editMemory(item) {setMemoryTarget(item||null);setPage('memory');}
  function remove(list,permanent=false) {
    if(busy.current&&list.some(s=>s.id===active))return;
    if(permanent&&!confirm(t('永久删除所选对话？')))return;
    const ids=list.map(s=>s.id);
    const derived=memories.filter(m=>m.auto&&!m.star&&!m.always&&ids.includes(m.source));
    const keep=derived.length&&list.length>1&&!confirm(t('清除关联的自动记忆？取消将保留为手动记忆。'))?
      derived.map(m=>({...m,auto:false,confirmed:true,origin:'manual',source:undefined,turnId:undefined,updated:Date.now()})):[];
    if(permanent)mutate(keep,ids);
    else mutate([...keep,...list.map(s=>({...s,deleted:Date.now(),memoryTask:null,updated:Date.now()}))]);
    tabs(old=>old.filter(tab=>!ids.some(id=>tab===paneId(id))));
    if(ids.includes(active)) {
      if(full)setActiveTabId(lastDoc.current?.id||null);
      activate('');
    }
  }
  function forget(ids,exclude=true,deleteChats=false,clearIndex=false) {
    const all=cache.current.rows;
    const deleting=new Set(ids);
    const items=all.filter(m=>deleting.has(m.id)&&!m.turns);
    const {revised,removed}=suppressSources(all,items,{exclude,clearIndex,deleteChats});
    if(deleteChats){
      tabs(old=>old.filter(tab=>!removed.some(id=>tab===paneId(id))));
      if(removed.includes(active))activate('');
    }
    return mutate(revised,removed);
  }
  function relocate(from,to) {
    const map=link=>within(from,link)?to+link.slice(from.length):link;
    const changes=[];
    for(const r of cache.current.rows) {
      const next=relocateRecord(r,map);
      if(next!==r){
        const previous=zoneFor(p,r);
        const boundary=previous?map(previous)||previous:zoneFor(p,next);
        changes.push({...next,boundary,updated:Date.now()});
      }
    }
    if(changes.length)mutate(changes);
    const isolatedRoots=p.isolatedRoots.map(map);
    if(isolatedRoots.some((root,i)=>root!==p.isolatedRoots[i]))void onRootMove.current?.({isolatedRoots});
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
      const positions=revision&&new Map(all.map((r,i)=>[r.id,i]));
      if(revision)for(const row of cache.current.sessions) {
        if(!row.turns||!row.turns.length)continue;
        const i=positions.get(row.id)??-1;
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
    if(id===memoryId)moveTab(memoryId);
    else if(id===centerId)manage();
    else open(sessions.find(s=>paneId(s.id)===id),true);
  }
  const files=opened.flatMap(id=>{
    const s=sessions.find(s=>paneId(s.id)===id);
    const name=id===memoryId?t('记忆管理中心'):id===centerId?t('对话管理中心'):s?(isPrivate(s)?t('临时对话'):s.title||t('新建对话')):'';
    return name?[{id,name,path:name}]:[];
  });
  return {rows,catalog,readCatalog:()=>cache.current,onRootMove,readRows:()=>cache.current.rows,manageMemory,viewMemory,setPage,sessions,session,memories,ready,panel,setPanel,active,mutate,patch,create,fork,open,close,files,selectTab,
    busy,hasAttachments,linked,linkedHistory,focus,locate,full,manage,remove,forget,relocate,editMemory,memoryTarget,setMemoryTarget,drafts,sizes,workspaces,
    documents,doc,space,config,p,profile,setAI,show,hint,suggest,current,dirty,expand:()=>moveTab(paneId(active)),
    collapse:()=>{setActiveTabId(lastDoc.current?.id||null);setAIOpen(true);}};
}
