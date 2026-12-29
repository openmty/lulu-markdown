import React,{useEffect,useRef,useState} from 'react';
import {ArrowUpRight,BookOpen,Check,ChevronDown,LibraryBig,MessageCircle,Plus,Search,
  SlidersHorizontal,TriangleAlert,X} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {Caption} from './setting-help.js';
import {useLibraries} from './knowledge.js';
import {knowledge} from './knowledge-rag.js';
import {modes,Popup,Settings,summarize,summaryLabel} from './retrieval-controls.js';

// A per-question edit can temporarily override an existing conversation preference.
export function chatDefaults(session){
  const saved=!session.imported&&session.retrieval;
  if(!saved)return {once:true};
  return {once:false,mode:Object.hasOwn(modes,saved.mode)?saved.mode:undefined,
    localRank:typeof saved.localRank==='boolean'?saved.localRank:undefined,
    rerank:saved.rerank===true,expand:saved.expand===true};
}

function Libraries({items,value,change,openLibrary,close,onCreate}){
  const [query,search]=useState('');
  const visible=items.filter(i=>i.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <>
    <header>{t('选择知识库')}<button className="kb-round" aria-label={t('关闭')} onClick={()=>close()}><X size={15}/></button></header>
    <label className="kb-filter"><Search size={15}/><input type="search" data-kb="filter-library"
      aria-label={t('搜索知识库')} placeholder={t('搜索知识库')} value={query} onChange={e=>search(e.target.value)}/></label>
    <div className="kb-list">
      {visible.map(item=><label key={item.id}>
        <input type="checkbox" data-kb="select" value={item.id} checked={value.ids.includes(item.id)}
          onChange={e=>change({...value,ids:e.target.checked?[...value.ids,item.id]:value.ids.filter(id=>id!==item.id)})}/>
        <span>{item.name}</span><small>{t('{count} 篇文档',{count:item.files})}</small>
      </label>)}
      {!visible.length&&<p>{t(items.length?'未找到匹配的知识库':'创建你的第一个知识库')}</p>}
    </div>
    <footer>
      <button data-kb="new-library" onClick={()=>{close(false);openLibrary({create:true,onCreate});}}>
        <Plus size={15}/>{t('新建知识库')}</button>
      <button data-kb="manage" onClick={()=>{close(false);openLibrary({id:value.ids[0]});}}>
        {t('管理知识库')}<ArrowUpRight size={14}/></button>
    </footer>
  </>;
}

function Modes({value,change,close,endpoint}){
  return <>
    <header><Caption name="问答模式"/></header>
    {[false,true].map(deep=><button key={String(deep)} data-kb={deep?'deep':'normal'} className="kb-choice-row"
      aria-pressed={!!value.deep===deep} onClick={()=>{change({...value,deep});close();}}>
      {deep?<BookOpen size={16}/>:<MessageCircle size={16}/>}
      <span>{t(deep?'深度分析':'知识问答')}
        <small>{t(deep?'分批发送全部已索引文档，适合综合分析，耗时和用量更高。':'检索相关片段并回答，适合日常提问。')}</small>
      </span>{!!value.deep===deep&&<Check size={16}/>}
    </button>)}
    <small className="kb-endpoint">{t('聊天服务')} · {endpoint}</small>
  </>;
}

export function KnowledgeOptions({value,change,disabled,openLibrary,configure,profile,saveChat}){
  const {items,error,ready,refresh}=useLibraries(true);
  const selected=items.filter(item=>value.ids.includes(item.id));
  const [page,show]=useState(''),anchor=useRef();
  const [count,setCount]=useState(null);
  const [created,setCreated]=useState(null);
  const version=JSON.stringify(selected.map(i=>[i.id,i.updated,i.files]));
  useEffect(()=>{
    if(!ready||disabled)return;
    // Indexing can supersede the refresh triggered by Save. Only select a new
    // library after it appears in the same inventory used to prune deleted IDs.
    const append=created&&items.some(item=>item.id===created);
    if(append)setCreated(null);
    if(!append&&selected.length===value.ids.length)return;
    const ids=value.ids.filter(id=>items.some(item=>item.id===id));
    if(append&&!ids.includes(created))ids.push(created);
    change({...value,ids});
  },[items,ready,disabled,value,created]);
  useEffect(()=>{
    if(selected.length<2)return;
    let live=true;
    setCount(null);
    knowledge('fileCount',{ids:selected.map(x=>x.id)}).then(total=>{
      if(live)setCount(total);
    }).catch(()=>{});
    return ()=>{live=false;};
  },[version]);
  useEffect(()=>{if(disabled)show('');},[disabled]);
  const files=selected.length===1?selected[0].files:count;
  const title=selected.length===1?selected[0].name:selected.length?t('已选择 {count} 个知识库',{count:selected.length}):t('请先选择知识库');
  const close=(focus=true)=>{show('');if(focus)anchor.current?.focus({preventScroll:true});};
  const toggle=key=>({
    disabled,'aria-haspopup':'dialog','aria-expanded':page===key,
    onClick:e=>{anchor.current=e.currentTarget;show(key===page?'':key);}
  });
  function apply({mode,localRank,rerank,expand,once}){
    const options={mode,localRank,rerank,expand};
    if(!once)saveChat(mode||localRank!=null||rerank||expand?options:null);
    change({ids:value.ids,deep:false,...options,once});
  }
  const state=summarize(selected,value);
  const label=summaryLabel(state,value);
  const warning=state.degraded?(state.available?t('部分模型不可用，已保留可用结果'):t('已回退至关键词检索')):
    state.rank==='dedicated'&&!state.ranker?t('专用重排模型不可用'):'';
  const context={value,change,close};
  return <div className="kb-options">
    <button className="kb-source" data-kb="libraries" {...toggle('libraries')} title={selected.map(i=>i.name).join(' · ')}>
      <LibraryBig size={15}/><span>{title}</span>
      {!!selected.length&&files!=null&&<small>· {t('{count} 篇文档',{count:files})}</small>}
      <ChevronDown size={14}/>
    </button>
    {!!selected.length&&<div className="kb-options-row">
      <button data-kb="mode" {...toggle('mode')}>{value.deep?<BookOpen size={14}/>:<MessageCircle size={14}/>}
        {t(value.deep?'深度分析':'知识问答')}<ChevronDown size={13}/></button>
      {value.deep?<small>{files!=null&&t('预计分析 {count} 篇文档',{count:files})}</small>:
        <button data-kb="settings" {...toggle('settings')} title={label+' · '+t(value.once?'仅本次提问':'当前会话')}>
          <SlidersHorizontal size={14}/><span>{label}</span>
        </button>}
    </div>}
    {error&&<small role="alert">{error}</small>}
    {selected.length>0&&(value.deep?
      <small className="kb-alert"><TriangleAlert size={13}/>{t('将分批发送文档内容，可能产生多次模型调用')}</small>:
      <>
        {state.percent!=null&&state.wanted!=='keyword'&&<small role="status" className="kb-status">
          <progress value={state.percent} max={100}/>{t('索引构建中')} {state.percent}%</small>}
        {warning&&<small role="status" className="kb-alert"><TriangleAlert size={13}/>{warning}</small>}
      </>)}
    {page&&!disabled&&<Popup page={page} anchor={anchor} close={close}>
      {page==='libraries'?<Libraries {...context} onCreate={id=>{setCreated(id);refresh();}} items={items} openLibrary={openLibrary}/>:
        page==='mode'?<Modes {...context} endpoint={profile.endpoint}/>:
          <Settings {...context} selected={selected} profile={profile} configure={configure} apply={apply}/>}
    </Popup>}
  </div>;
}
