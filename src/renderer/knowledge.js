import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {BookOpen,Check,ChevronRight,FileText,FolderPlus,LibraryBig,Pause,Pencil,Play,Plus,RefreshCw,Search,Settings2,Sparkles,Trash2,X} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {Caption} from './setting-help.js';
import {knowledge,retrieve,helper,checkStop} from './knowledge-rag.js';
import './knowledge.css';
import {Details} from './model-settings.js';
import {SearchControls,summarize} from './retrieval-controls.js';

const basename=path=>path.split(/[\\/]/).pop()||path;
function relativeName(file,items) {
  const sources=items.flatMap(item=>item.sources).sort((a,b)=>b.length-a.length);
  const root=sources.find(p=>file===p||file.startsWith(p+'/')||file.startsWith(p+'\\'));
  return root ? [basename(root),...file.slice(root.length).split(/[\\/]/).filter(Boolean)].join(' / '):basename(file);
}
function Excerpt({hit}) {
  const offset=hit.from-hit.start;
  const before=hit.body.slice(Math.max(0,offset-48),offset);
  const after=hit.body.slice(offset+hit.text.length,offset+hit.text.length+140);
  return <span>{offset>48?'…':''}{before}<mark>{hit.text}</mark>{after}
    {offset+hit.text.length+140<hit.body.length?'…':''}</span>;
}
const empty=()=>({name:'',description:'',sources:[],auto:true,exclude:''});
export function useLibraries(enabled) {
  const [items,setItems]=useState(null);
  const [error,setError]=useState('');
  const seq=useRef(0);
  async function refresh() {
    const n=++seq.current;
    try {
      const value=await knowledge('list');
      if (n===seq.current) {setItems(value);setError('');}
    } catch (e) {if(n===seq.current)setError(e.message);}
  }
  useEffect(()=>{
    if (!enabled) return;
    refresh();
    const off=window.lulu.onKnowledgeState(({id,progress})=>{
      if (!progress) refresh();
      else setItems(items=>items?.map(item=>item.id===id?{...item,progress}:item)??null);
    });
    return ()=>{seq.current++;off();};
  },[enabled]);
  return {items:items??[],ready:items!==null,refresh,error};
}

export function NetworkSettings() {
  const [value,set]=useState(null),[status,setStatus]=useState('');
  useEffect(()=>{window.lulu.network().then(r=>{if(r.ok)set({...r.value,origins:r.value.origins.join('\n')});});},[]);
  if (!value) return null;
  const update=change=>{set({...value,...change});setStatus('');};
  async function save() {
    const origins=value.origins.split('\n').map(s=>s.trim()).filter(Boolean);
    const result=await window.lulu.network({mode:value.mode,origins});
    if (result.ok) set({...result.value,origins:result.value.origins.join('\n')});
    setStatus(t(result.ok?'已保存':'请填写完整的服务来源地址，每行一个，不含路径'));
  }
  return <div className="kb-form network-form">
    {Object.entries({standard:['标准','允许 HTTPS 模型服务和远程资源。本机模型可使用 HTTP。'],
      intranet:['内网','仅允许本机和下列服务。HTTP 不加密文档和密钥，建议使用 HTTPS。'],
      offline:['离线','只允许本机服务，阻止外部模型、网络图片和外部链接。']}).map(([id,[label,help]])=>
      <label key={id} className="kb-choice"><input type="radio" name="network" value={id} checked={value.mode===id}
        onChange={()=>update({mode:id})}/><span><Caption name={label}/><small>{t(help)}</small></span></label>)}
    {value.mode==='intranet'&&<label><Caption name="允许的服务地址"/><textarea rows={4} value={value.origins}
      placeholder={'https://ai.example.local\nhttp://192.168.1.10:8080'} onChange={e=>update({origins:e.target.value})}/></label>}
    <small>{t('索引保存在本机。使用兼容服务时，问题或文档片段会发送给所选检索服务。知识问答还会发送所选片段给聊天模型。')}</small>
    <div className="kb-row"><button className="btn primary" data-kb="network-save" onClick={save}>{t('保存')}</button>
      <span role="status">{status}</span></div>
  </div>;
}

function LibraryForm({draft,change,items,workspaces,save,close,report,source}) {
  const add=paths=>change({...draft,sources:[...new Set([...draft.sources,...paths])]});
  const pick=kind=>knowledge('pick',{kind}).then(add).catch(e=>report(e.message));
  return <form className="kb-form" onSubmit={e=>{e.preventDefault();save();}}>
    <h3>{t(source?'添加到知识库':draft.id?'编辑知识库':'新建知识库')}</h3>
    {source&&<select data-kb="target" value={draft.id||''} onChange={e=>{
      const target=items.find(item=>item.id===e.target.value)||{...empty(),name:basename(source)};
      change({...target,sources:[...new Set([...target.sources,source])]});
    }}>
      <option value="">{t('新建知识库')}</option>
      {items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
    </select>}
    <label>{t('知识库名称')}<input autoFocus required value={draft.name} data-kb="name" maxLength={80}
      onChange={e=>change({...draft,name:e.target.value})}/></label>
    <label>{t('描述')}<input value={draft.description} maxLength={500} onChange={e=>change({...draft,description:e.target.value})}/></label>
    <strong>{t('知识来源')}</strong>
    <div className="kb-row">
      <select data-kb="workspace" aria-label={t('添加工作区')} value="" onChange={e=>{if(e.target.value)add([e.target.value]);}}>
        <option value="">{t('添加工作区')}</option>
        {workspaces.map(w=><option key={w.rootPath} value={w.rootPath}>{w.name}</option>)}
      </select>
      <button type="button" className="btn" data-kb="folder" onClick={()=>pick('folder')}><FolderPlus size={15}/>{t('添加目录')}</button>
      <button type="button" className="btn" data-kb="file" onClick={()=>pick('file')}><FileText size={15}/>{t('添加文件')}</button>
    </div>
    <small>{t('索引已保存的 Markdown、MDX 和 TXT 文件，包含子目录，跳过链接与构建目录。')}</small>
    {draft.sources.map(p=><div key={p} className="kb-row kb-source"><span title={p}>{p}</span>
      <button className="icon-btn" type="button" title={t('移除')} onClick={()=>change({...draft,sources:draft.sources.filter(path=>path!==p)})}><X size={14}/></button></div>)}
    <label>{t('排除规则')}<input value={draft.exclude} placeholder="archive, **/drafts/**, *.private.md" maxLength={500}
      onChange={e=>change({...draft,exclude:e.target.value})}/></label>
    <label className="kb-choice"><input type="checkbox" checked={draft.auto}
      onChange={e=>change({...draft,auto:e.target.checked})}/>{t('自动同步文件变化')}</label>
    <div className="kb-row kb-foot"><button type="button" className="btn" onClick={close}>{t('取消')}</button>
      <button type="submit" className="btn primary" data-kb="save" disabled={!draft.name.trim()||!draft.sources.length}>{t('保存并索引')}</button></div>
  </form>;
}

function State({item}) {
  const p=item.progress;
  const failed=item.vector?.failed&&!p;
  const text=item.paused?t('已暂停'):p?.error||failed?t('索引异常'):p?.queued?t('等待索引'):p?.scanning?t('正在扫描'):
    p?(p.semantic?t('语义'):t('正在索引'))+' '+p.done+'/'+p.total:item.failures.length?t('部分文件索引失败'):t(item.retrieval?.ready?'语义索引就绪':'关键词检索');
  return <small className="kb-state"><i data-state={item.paused?'paused':p?.error||failed||item.failures.length?'warn':p?'busy':'ready'}/>{text}
    {p?.total>0&&!p.scanning&&<progress max={p.total} value={p.done}/>}</small>;
}

export function KnowledgeDialog({initial,workspaces,close,openSource,ask,profile,configure}) {
  const [options,change]=useState({}),[result,setResult]=useState(null);
  const [ime,composing]=useState(false),[enter,submit]=useState(0),immediate=useRef(false);
  const dialog=useRef(),job=useRef(),request=useRef(0);
  const {items,refresh,error}=useLibraries(true);
  const [active,setActive]=useState(initial.id);
  const item=items.find(x=>x.id===active)||items[0];
  const [draft,setDraft]=useState(initial.source?{...empty(),name:basename(initial.source),sources:[initial.source]}:initial.create?empty():null);
  const [source,setSource]=useState(initial.source);
  const [query,setQuery]=useState(initial.query||'');
  const [all,setAll]=useState(!!initial.query);
  const [docs,setDocs]=useState([]),[hits,setHits]=useState([]),[detail,setDetail]=useState(null);
  const [problem,report]=useState(''),[pending,setPending]=useState(false),[status,setStatus]=useState('');
  const [summaryVersion,setSummaryVersion]=useState(0);
  const [shown,setShown]=useState(100);
  const [scores,showScores]=useState(false);
  const multiple=all&&items.length>1;
  const selected=all?items:item?[item]:[];
  const ids=selected.map(i=>i.id);
  const state=summarize(selected,options);
  const version=JSON.stringify(selected.map(i=>[i.id,i.updated,i.files,i.chunks]));
  const config=JSON.stringify(selected.map(i=>[i.retrieval,i.vector?.ready,i.vector?.failed]));
  useLayoutEffect(()=>{
    const el=dialog.current;
    el.showModal();
    return ()=>{job.current?.abort();el.close();};
  },[]);
  // The document inventory can be large. Only refresh it when the scope or
  // index changes, not on each keystroke in the query input.
  useEffect(()=>{
    let active=true;
    setDocs([]);setShown(100);
    if (!draft) setSource(null);
    if (ids.length&&!draft) knowledge('documents',{ids,compact:true}).then(value=>{
      if (active) setDocs(value);
    }).catch(e=>{if (active) report(e.message);});
    return ()=>{active=false;};
  },[version,!!draft]);
  useEffect(()=>{
    const n=++request.current;
    setDetail(null);
    showScores(false);setResult(null);
    if (ime||!ids.length||draft||!query.trim()) {setHits([]);setPending(false);return;}
    setPending(true);
    report('');
    setHits([]);
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try {
        const results=await retrieve({ids,query,limit:80,...options},controller.signal);
        if (request.current===n) {setHits(results.rows);setResult(results);}
      } catch(e){if(request.current===n)report(e.message);}
      finally{if(request.current===n)setPending(false);}
    },immediate.current?0:300);
    immediate.current=false;
    return ()=>{clearTimeout(timer);request.current++;controller.abort();};
  },[version,config,query,!!draft,summaryVersion,options,ime,enter]);
  async function perform(action,input) {
    report('');
    try {
      const value=await knowledge(action,input);
      if (action==='save') {if(!input.id)initial.onCreate?.(value);setDraft(null);setActive(value);setAll(false);setQuery('');}
      if (action==='remove') {setActive(null);setQuery('');}
      await refresh();
    } catch(e){report(e.message);}
  }
  const current=action=>perform(action,{id:item.id});
  const create=()=>{report('');setSource(null);setDraft(empty());};
  async function summary() {
    const todo=docs.filter(d=>!d.summarized&&d.chunks);
    if (!todo.length||!profile||!window.confirm(t('将发送 {count} 篇文档的开头片段至 {host} 生成检索摘要，可能产生费用。继续？',{count:todo.length,host:profile.endpoint}))) return;
    const controller=job.current=new AbortController();
    try {
      report('');
      for (const [i,doc] of todo.entries()) {
        checkStop(controller.signal);
        setStatus(t('生成摘要')+' '+(i+1)+' / '+todo.length);
        const chunks=await knowledge('read',{ids:[item.id],file:doc.file,rev:doc.rev});
        const text=await helper(profile,'In the original language write a short search summary, keywords and three questions answered by these excerpts.',
          {title:doc.name,text:chunks.slice(0,4).map(c=>c.body)},controller.signal);
        checkStop(controller.signal);
        await knowledge('summarize',{ids:[item.id],file:doc.file,rev:doc.rev,summary:text});
      }
    } catch(e){report(e.message);}
    finally {
      if (job.current===controller) {
        setDocs(await knowledge('documents',{ids,compact:true}).catch(()=>[]));
        setSummaryVersion(n=>n+1);
        job.current=null;setStatus('');
      }
    }
  }
  async function outline(doc) {
    if (detail?.file===doc.file) return setDetail(null);
    try {setDetail({...await knowledge('detail',{ids,file:doc.file}),file:doc.file});}
    catch (e) {report(e.message);}
  }
  function locate(row){
    if(row.file.startsWith('lulu-index://'))return report(t('仅有索引快照。编辑知识库并选择本机来源后可恢复同步。'));
    close();openSource(row);
  }
  const action=(key,label,icon,run)=><button data-kb={key} className="icon-btn" title={t(label)} aria-label={t(label)}
    disabled={!!status} onClick={run}>{icon}</button>;
  return <dialog className="kb-dialog" ref={dialog} onCancel={e=>{e.preventDefault();close();}} aria-label={t('知识库')}>
    <div className="kb-layout">
      <aside>
        <header><LibraryBig size={18}/><strong>{t('知识库')}</strong>
          {action('create','新建知识库',<Plus size={17}/>,create)}</header>
        <nav>{items.map(lib=><button key={lib.id} disabled={!!status} data-kb="library" aria-pressed={(multiple||item===lib)&&!draft}
          onClick={()=>{setActive(lib.id);setDraft(null);setAll(false);report('');}}>
          <b>{lib.name}</b><small>{t('{count} 篇文档',{count:lib.files})}</small><State item={lib}/></button>)}</nav>
        <button className="kb-local" data-kb="preferences" disabled={!!status} onClick={()=>configure('retrieval')}>
          <Settings2 size={15}/>{t('全局检索设置')}</button>
      </aside>
      <section>
        <header><strong>{t(draft?'知识来源':'知识搜索')}</strong>
          <button className="icon-btn" data-kb="close" aria-label={t('关闭')} onClick={close}><X size={18}/></button></header>
        {(problem||error)&&<p role="alert">{problem||error}</p>}
        {draft?<LibraryForm {...{draft,items,workspaces,report,source}} change={setDraft}
          close={()=>{report('');setDraft(null);}} save={()=>perform('save',draft)}/>:
          !item?<div className="kb-empty"><LibraryBig size={38}/><h3>{t('创建你的第一个知识库')}</h3>
            <p>{t('把工作区、文件夹或单篇文档收在一起。无需联网即可搜索和定位原文。')}</p>
            <button className="btn primary" data-kb="start" onClick={create}><Plus size={15}/>{t('新建知识库')}</button></div>:
          <>
            <div className="kb-tools">
              {multiple?<div className="kb-row"><h3>{t('全部知识库')}</h3><small>{t('已选择 {count} 个知识库',{count:items.length})}</small></div>:<>
              <div className="kb-row"><h3 title={item.name}>{item.name}</h3>
                {action('edit','编辑知识库',<Pencil size={15}/>,()=>setDraft(item.detached?{...item,sources:[]}:item))}
                {!item.detached&&action('sync','立即同步',<RefreshCw size={15}/>,()=>current('sync'))}
                {!item.detached&&(item.paused?action('resume','继续索引',<Play size={15}/>,()=>current('sync')):
                  action('pause','暂停索引',<Pause size={15}/>,()=>current('pause')))}
                {action('remove','删除知识库',<Trash2 size={15}/>,()=>{
                  if (window.confirm(t('删除知识库“{name}”？原始文件会保留。',{name:item.name}))) current('remove');
                })}
              </div>
              {item.detached&&<small>{t('仅有索引快照。编辑知识库并选择本机来源后可恢复同步。')}</small>}
              {item.description&&<small>{item.description}</small>}
              <details><summary>{t('{count} 篇文档',{count:item.files})} · {t('{count} 个片段',{count:item.chunks})}
                {item.updated?' · '+new Date(item.updated).toLocaleString():''}</summary>
                {item.sources.map(p=><small key={p}>{p}</small>)}
                <div className="kb-row">
                  <button className="btn" data-kb="rebuild" disabled={!!status||item.detached} onClick={()=>{
                    if (window.confirm(t('重新建立索引并清除相关检索摘要？'))) current('rebuild');
                  }}>{t('重新建立索引')}</button>
                  {status?<button className="btn" onClick={()=>job.current?.abort()}>{status} · {t('停止')}</button>:
                    <button className="btn" disabled={!profile||multiple||!docs.some(d=>!d.summarized&&d.chunks)} onClick={summary}
                      title={profile?.endpoint||t('请先配置模型')} data-kb="summary">{t('生成摘要')}</button>}
                </div>
                <small>{t(multiple?'生成摘要前，请先取消勾选「全部知识库」。':'AI 摘要只用于检索，需手动生成。相同文件在多个知识库中共享索引。')}</small>
              </details>
              {!!item.failures.length&&<details className="kb-fail"><summary>{t('部分文件索引失败')}</summary>
                {item.failures.map((path,i)=><small key={i}>{path}</small>)}</details>}
              </>}
              {state.percent!=null&&<div className="kb-index-progress" role="status">
                <progress max={100} value={state.percent}/>{t('索引构建中')} {state.percent}%
                {item.progress?.semantic&&!multiple&&<small>{item.progress.file}{item.progress.eta?' · ≈'+item.progress.eta+' s':''}</small>}
              </div>}
              {(state.degraded||state.rank==='dedicated'&&!state.ranker)&&<small role="status">
                {t(state.degraded?(state.available?'部分模型不可用，已保留可用结果':'已回退至关键词检索'):'专用重排模型不可用')}
              </small>}
              <div className="kb-row kb-search">
                <Search size={16}/><input autoFocus data-kb="query" value={query} disabled={!!status} maxLength={512}
                  onCompositionStart={()=>composing(true)} onCompositionEnd={()=>composing(false)}
                  onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){immediate.current=true;submit(x=>x+1);}}}
                  placeholder={t('搜索标题、正文或代码…')} onChange={e=>setQuery(e.target.value)}/>
                {items.length>1&&<label><input type="checkbox" data-kb="all" checked={all} disabled={!!status}
                  onChange={e=>setAll(e.target.checked)}/>{t('全部知识库')}</label>}
              </div>
              <div className="kb-row kb-toolbar">
                <SearchControls value={options} change={change} selected={selected} state={state} disabled={!!status} configure={configure}/>
                {pending?<small role="status">{t('正在搜索…')}</small>:result?
                  <Details result={result} count={hits.length} compact onToggle={showScores}/>:<small>{t('{count} 篇文档',{count:docs.length})}</small>}
                <button className="btn" disabled={!!status||!docs.length} data-kb="ask" onClick={()=>{close();ask({ids,query,...options});}}>
                  <Sparkles size={14}/>{t('知识问答')}</button></div>
            </div>
            <div className="kb-results">
              {query.trim()?hits.map(hit=><button className="kb-result" key={hit.id} data-kb="hit" onClick={()=>locate(hit)}>
                <b>{hit.name}</b><small>{hit.heading} · L{hit.line}–{hit.last}</small>
                <Excerpt hit={hit}/>
                {scores&&(hit.semanticRank||hit.logit!=null)&&<small>{[hit.keywordRank&&t('关键词')+' #'+hit.keywordRank,
                  hit.semanticRank&&t('语义')+' #'+hit.semanticRank+' · '+hit.similarity.toFixed(3),
                  hit.logit!=null&&t('重排序')+' '+hit.logit.toFixed(3)].filter(Boolean).join('　')}</small>}
                <small title={hit.file}>{relativeName(hit.file,items)}</small>
              </button>):docs.slice(0,shown).map(doc=><div key={doc.file}>
                <div className="kb-row kb-file">
                  <button className="icon-btn" data-kb="outline" title={t('文档目录')} aria-expanded={detail?.file===doc.file}
                    onClick={()=>outline(doc)}><ChevronRight size={15}/></button>
                  <button className="kb-result" onClick={()=>locate(doc)}><b>{doc.name}</b><small title={doc.file}>{relativeName(doc.file,items)}</small></button>
                  {doc.summarized===1&&<Check size={14}/>}
                  <small>{t('{count} 个片段',{count:doc.chunks})}</small>
                </div>
                {detail?.file===doc.file&&<div className="kb-outline">
                  {detail.summary&&<p>{detail.summary}</p>}
                  {!detail.outline.length&&<small>{t('没有章节标题')}</small>}
                  {detail.outline.map(h=><button key={h.start} style={{paddingLeft:h.depth*12}}
                    onClick={()=>locate({...doc,from:h.start,to:h.start,text:'',title:h.title})}>
                    <BookOpen size={13}/> {h.title} · L{h.line}</button>)}
                </div>}
              </div>)}
              {!query.trim()&&docs.length>shown&&<button className="btn" onClick={()=>setShown(n=>n+100)}>{t('加载更多')}</button>}
              {!problem&&!pending&&query.trim()&&!hits.length&&<p>{t('未找到匹配片段，请调整关键词或检索方式。')}</p>}
            </div>
          </>}
      </section>
    </div>
  </dialog>;
}
