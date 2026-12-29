import React,{useState,useEffect,useMemo,useRef} from 'react';
import {MoreHorizontal,Brain,Star,Search,Settings2,BookOpen,Trash2,ChevronRight,Folder,Plus,ArrowLeft,Glasses,History,Check,CirclePause,X,FlaskConical,Pencil,Layers,Sparkles,FileText} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {basename,pathId,within,shorten,costOf} from '../shared/conversations.js';
import {estimateTokens} from '../shared/ai-editing.js';
import {eligibleSession,historyBatch,zoneFor,sourceRefs,origin as generatedBy,mergeRecords,inspectMemories,profileGroup,projectGroup,categories,profileItem,pending,pinned,valid,normalize,unsafe,record,revision,access,projectOf,realm,sourceOK,reusable,inactive,effectiveRoot,classify} from '../shared/memory.js';
import {sizes} from './history-storage.js';
import {usage} from './use-memory.js';
import {Toggle,Choice} from './conversation-settings.js';
import {Caption} from './setting-help.js';
import './memory.css';

const time=date=>date?new Date(date).toLocaleString():'—';
function grantLabel(m){return (m.model||m.name)+' · '+m.endpoint;}
function Fields({c}){
  const {config,prefs,grant}=c.memory,p=c.p;
  const select=(key,label,items)=><Choice name={'memory-'+key} label={label} items={items} value={p[key]} change={v=>prefs({[key]:v,...(key==='mode'&&v!=='manual'?{lastMode:v}:{})})}/>;
  const permissions=[...c.config.profiles.flatMap(m=>[['chat',m,'AI 助手'],['extract',m,'记忆整理模型']]),
    ...[config.embedding,config.rerank].filter(m=>m?.provider).map(m=>[m.kind,m,m.kind==='embedding'?'向量模型':'重排序模型'])];
  const roots=[...new Set([...c.workspaces.map(w=>w.rootPath),...p.isolatedRoots])];
  async function isolate(root,on){
    const list=on?[...p.isolatedRoots,root]:p.isolatedRoots.filter(r=>r!==root);
    if(on){
      c.memory.cancel();
      const changes=c.rows.filter(r=>!r.boundary&&(within(root,r.project)||within(root,r.link))).map(r=>({...r,boundary:root,
        ...(r.turns&&{memoryTask:null,turns:r.turns.map(t=>({...t,boundary:t.boundary||root}))}),updated:Date.now()}));
      if(changes.length&&(await c.mutate(changes))===false)return;
    }else if(!confirm(t('已有隔离记录继续受保护。确定更改新对话的范围吗？')))return;
    await prefs({isolatedRoots:list});
  }
  return <>
    <div className="mem-grid">
      {select('mode','记忆模式',{manual:'仅手动记忆',suggest:'智能建议',auto:'自动记忆'})}
      {select('display','记忆展示方式',{quiet:'静默',updates:'仅显示更新',both:'显示引用与更新'})}
      {select('recallDays','历史对话参考范围',{0:'全部已授权历史',30:'30 天',90:'90 天',180:'180 天',365:'365 天',...(![0,30,90,180,365].includes(p.recallDays)?{[p.recallDays]:String(p.recallDays)}:{})})}
      <label><Caption name="自定义天数"/><input type="number" min="0" max="36500" key={p.recallDays} defaultValue={p.recallDays} onBlur={e=>{if(e.target.validity.valid&&+e.target.value!==p.recallDays)prefs({recallDays:+e.target.value});}}/></label>
      {select('organizer','记忆整理模型',{'':'跟随当前聊天模型',...Object.fromEntries(c.config.profiles.map(m=>[m.id,grantLabel(m)]))})}
      {select('memorySearch','记忆检索策略',{auto:'自动',keyword:'关键词',semantic:'语义',hybrid:'混合'})}
      {select('memoryRank','专用模型重排',{auto:'自动',off:'关闭',on:'启用'})}
      {select('memoryBudget','记忆上下文预算',{0:'自动',256:'256',512:'512',1024:'1024',2048:'2048',4096:'4096'})}
    </div>
    <small>{[config.embedding,config.rerank].filter(Boolean).map(m=>m.name).join(' · ')||t('关键词检索')}</small>
    <details className="mem-fold">
      <summary><Caption name="模型服务授权"/><ChevronRight size={15}/></summary>
      <small>{t('自动整理仅使用已允许的服务，可能产生额外调用费用。')}</small>
      {permissions.map(([role,m,label])=><label key={role+(m.id||m.key)} className="mem-grant">
        <span>{t(label)}<small>{grantLabel(m)}</small></span>
        <select data-grant={role} value={access(p,role,m)} onChange={e=>grant(role,m,e.target.value)}>
          {Object.entries({ask:'询问',allow:'允许',deny:'禁止'}).map(([k,v])=><option value={k} key={k}>{t(v)}</option>)}
        </select></label>)}
      {!permissions.length&&<small>{t('请先配置模型')}</small>}
    </details>
    <details className="mem-fold">
      <summary><Caption name="隐私隔离工作区"/><ChevronRight size={15}/></summary>
      {roots.map(r=><Toggle key={r} help={false} label={r} checked={p.isolatedRoots.includes(r)} change={v=>isolate(r,v)}/>)}
      <Toggle name="share-style" label="隔离区使用通用写作偏好" checked={p.shareStyle} change={shareStyle=>prefs({shareStyle})}/>
    </details>
  </>;
}
function Edit({c,item={},close}){
  const [text,set]=useState(item.text||''),[star,mark]=useState(pinned(item));
  const [style,name]=useState(item.style||''),[until,expiry]=useState(item.until?new Date(item.until).toISOString().slice(0,10):'');
  const [category,choose]=useState(item.category??''),[enabled,setEnabled]=useState(item.on!==false);
  const [expand,share]=useState(false),[error,fail]=useState('');
  async function save(e){
    e.preventDefault();
    const value=text.trim();
    if(item.conflict&&c.memories.some(x=>x.id===item.conflict)){
      c.manageMemory({dialog:'detail',id:item.id});return;
    }
    if(unsafe(value)||value.length>2000)return fail(t('内容可能包含敏感信息或过长'));
    const fields={text:value,auto:false,confirmed:true,origin:item.suggest||item.origin==='accepted'?'accepted':'manual',conflict:null,star,always:false,suggest:false,locked:false,on:enabled,category:style?1:category===''?classify(value):Number(category),
      style:style.trim(),until:until?Date.parse(until+'T23:59:59'):null};
    if(style&&style!==item.style&&item.text===value)fields.text=style+value.slice(item.style.length);
    if(expand)Object.assign(fields,{scope:'global',link:'',models:[]});
    const row=item.id?revision(item,fields):record(value,{...item,...fields});
    const duplicate=c.memories.find(m=>m.id!==row.id&&normalize(m.text)===normalize(value)&&m.project===row.project&&m.boundary===row.boundary&&valid(m));
    if(duplicate)return fail(t('已存在相同记忆'));
    if(await c.memory.store(row,item.id?item:null))close();
  }
  return <form className="memory-edit mem-form" onSubmit={save}>
    <label><Caption name="记忆内容"/>
      <textarea data-chat="memory-text" autoFocus rows={5} maxLength={2000} required value={text} onChange={e=>set(e.target.value)}/>
    </label>
    {item.style&&<label>{t('风格名称')}<input value={style} onChange={e=>name(e.target.value)} required/></label>}
    {!style&&<Choice name="memory-category" label="分类" value={category} change={choose}
      items={{'':'自动',...Object.fromEntries(categories.map((s,i)=>[i,s]))}}/>}
    {item.id&&<Toggle name="memory-enabled" label="启用" checked={enabled} change={setEnabled}/>}
    <Toggle label="设为重要记忆" name="memory-star" checked={star} change={mark}/>
    <label><Caption name="有效期"/><input type="date" value={until} onChange={e=>expiry(e.target.value)}/></label>
    {(item.scope&&item.scope!=='global'||item.models?.length>0)&&<Toggle name="expand" label="解除旧范围与模型限制" checked={expand} change={share}/>}
    {(item.link||item.models?.length>0)&&<small>{[item.link,...item.models||[]].filter(Boolean).join(' · ')}</small>}
    {item.locked&&<small>{t('确认后可用于已授权的模型。')}</small>}
    {error&&<p role="alert">{error}</p>}
    <div className="mem-actions"><button type="button" className="btn" onClick={close}>{t('取消')}</button>
      <button className="btn primary" data-chat="save-memory" disabled={!c.p.memory}><Check size={15}/>{t('保存记忆')}</button></div>
  </form>;
}
function Meter({c,data}){
  const model=c.memory.config.embedding;
  const rows=[['记忆内容',data.text],['用户画像与摘要',data.summaries],['记忆向量',data.memory],['历史对话向量',data.chats],['索引与关联信息',data.metadata]];
  const total=rows.reduce((n,[,v])=>n+v,0);
  const [busy,work]=useState(false);
  return <details className="mem-fold">
    <summary><Caption name="存储与索引"/><small>≈ {sizes(total)}</small><ChevronRight size={14}/></summary>
    <div className="mem-bar">{rows.map(([name,value],i)=><i key={name} title={t(name)+' · '+sizes(value)} style={{background:'var(--mem-'+i+')',width:100*value/(total||1)+'%'}}/>)}</div>
    {rows.map(([name,value],i)=><div className="mem-stat" key={name}><span><i className="mem-dot" style={{background:'var(--mem-'+i+')'}}/>{t(name)}</span>{sizes(value)}</div>)}
    <small>{t('按未压缩内容估算，画像复用已有条目。')}</small>
    <div className="mem-stat">{t('已保存的记忆')} · {c.memories.filter(valid).length}　{t('已索引历史对话')} · {data.indexed}　{t('待处理')} · {data.waiting}</div>
    <small>{t('向量模型')} · {model?.name||t('关键词检索')}　{t('索引状态')} · {t(!c.p.memory?'关闭':busy||data.waiting?'正在处理':data.legacy?'待处理':'已完成')}</small>
    <div className="mem-actions">{[false,true].map(all=><button disabled={busy||!c.p.memory} className="btn" key={String(all)} onClick={async()=>{
      work(true);
      try{await c.memory.maintain(all);c.show(t('已处理'),'success');}finally{work(false);}
    }}>{t(all?'重新建立索引':'清理失效索引')}</button>)}</div>
  </details>;
}
export function MemorySettings({c}){
  const p=c.p,{prefs}=c.memory;
  const [item,edit]=useState(c.memoryTarget);
  useEffect(()=>{c.setMemoryTarget(null);},[]);
  const data=useMemo(()=>usage(c.rows),[c.rows]);
  const approved=c.memories.filter(valid);
  const profile=approved.filter(profileItem);
  const count=c.memories.filter(pending).length;
  const goto=filter=>c.manageMemory({filter});
  return <div className="ai-settings mem-settings">
    {item?<Edit c={c} item={item} close={()=>edit(null)}/>:<>
    <div className="mem-group">
      <Toggle name="memory" label="启用 AI 记忆" checked={p.memory} change={memory=>prefs({memory})}/>
      <small>{t('记忆保存在本机，仅向授权服务提供相关内容。')}</small>
      {p.memory&&<>
        <Toggle name="auto-memory" label="自动记住有价值的信息" checked={p.mode!=='manual'} change={v=>prefs({mode:v?p.lastMode:'manual'})}/>
        <Toggle name="recall" label="参考历史对话" checked={p.recall} change={recall=>prefs({recall})}/>
      </>}
    </div>
    <button className="mem-person" data-memory="profile" onClick={()=>goto('profile')}>
      <span><Brain size={18}/>{t('AI 对你的了解')}<ChevronRight size={16}/></span>
      <small>{profile.slice(0,3).map(m=>m.text).join(' · ')||t('记录常用语言、写作风格和个人偏好。')}</small>
    </button>
    <div className="mem-group">
      {[[Sparkles,'已保存的记忆',approved.length,'all'],[Check,'待确认',count,'pending'],[History,'已索引历史对话',data.indexed,'history']].map(([Icon,name,n,key])=>
        <button key={key} className="mem-stat" onClick={()=>goto(key)}><Icon size={15}/>{t(name)}<b>{n}</b><ChevronRight size={14}/></button>)}
    </div>
    {c.memories.slice(0,2).map(m=><button className="memory-card" key={m.id} onClick={()=>edit(m)}>{m.text}<Pencil size={14}/></button>)}
    <div className="mem-actions">
      <button className="btn primary" data-memory="manage" onClick={()=>goto('all')}>{t('管理记忆')}</button>
      <button className="btn" data-chat="add-memory" disabled={!p.memory} onClick={()=>edit({})}><Plus size={14}/>{t('添加记忆')}</button>
      <button className="btn" disabled={!p.memory} onClick={()=>c.manageMemory({dialog:'organize'})}>{t('整理历史对话')}</button>
    </div>
    <details className="mem-fold" data-memory="advanced"><summary><Settings2 size={16}/>{t('高级设置')}<ChevronRight size={15}/></summary>
      <Fields c={c}/><Meter c={c} data={data}/>
      <button className="mem-link danger" onClick={()=>c.manageMemory({dialog:'clear'})}>{t('清空全部记忆')}</button>
    </details>
    </>}
  </div>;
}

function Organize({c,close}){
  const [index,chooseIndex]=useState(true);
  const [days,range]=useState('0'),[ids,pick]=useState([]),[query,search]=useState(''),[extract,enable]=useState(false);
  const [when,date]=useState(''),[end,to]=useState('');
  const boundary=c.viewMemory.boundary||'';
  const list=c.sessions.filter(s=>eligibleSession(s,c.p,boundary)&&s.turns.some(sourceOK));
  const visible=list.filter(s=>s.title.toLowerCase().includes(query.toLowerCase()));
  const from=days==='custom'&&when?Date.parse(when+'T00:00:00'):+days?Date.now()-Number(days)*86400000:0;
  const through=days==='custom'&&end?Date.parse(end+'T23:59:59.999'):Date.now();
  const selected=list.filter(s=>days!=='select'||ids.includes(s.id)).map(s=>({...s,turns:historyBatch(s,{from,through,boundary},c.p)})).filter(s=>s.turns.length);
  const turns=selected.flatMap(s=>s.turns);
  const {organizer}=c.memory;
  const estimatedInput=turns.reduce((n,t)=>n+estimateTokens(t.question),0);
  const batches=selected.reduce((n,s)=>n+Math.ceil(s.turns.length/5),0);
  const cost=organizer&&costOf(organizer,{input:estimatedInput+110*batches,output:180*batches});
  const blocked=extract&&(!organizer||access(c.p,'extract',organizer)!=='allow');
  return <div className="mem-form">
    <p>{t('为所选历史建立检索索引。不会处理临时对话、附件和未授权内容。')}</p>
    <small>{boundary||t('普通工作区')} · {list.length} {t('对话')} · {t('已保存的记忆')} {c.memories.filter(valid).length}</small>
    <Toggle name="build-index" label="为历史对话建立检索索引" checked={index} change={chooseIndex}/>
    <Choice label="历史对话参考范围"  name="organize" value={days} change={range} items={{0:'全部已授权历史',30:'30 天',90:'90 天',180:'180 天',365:'365 天',custom:'自定义日期',select:'手动选择会话'}}/>
    {days==='custom'&&<div className="mem-grid"><input type="date" value={when} onChange={e=>date(e.target.value)}/><input type="date" value={end} onChange={e=>to(e.target.value)}/></div>}
    {days==='select'&&<>
      <input type="search" value={query} onChange={e=>search(e.target.value)} placeholder={t('搜索对话')}/>
      <button className="mem-link" onClick={()=>pick(visible.map(s=>s.id))}>{t('全选')}</button>
      <div className="mem-scroll">{visible.map(s=><label key={s.id}><input type="checkbox" checked={ids.includes(s.id)} onChange={()=>pick(ids.includes(s.id)?ids.filter(id=>id!==s.id):[...ids,s.id])}/>{s.title}</label>)}</div>
    </>}
    <b>{selected.length} {t('对话')} · {t('{count} 轮',{count:turns.length})} · ≈ {estimatedInput} Token</b>
    <Toggle name="extract" label="使用 AI 整理历史对话" checked={extract} change={enable}/>
    {extract&&<small>{organizer&&grantLabel(organizer)} · {t('预计费用')} {cost==null?'—':'≈ $'+cost.toFixed(5)}<br/>{t('自动整理仅使用已允许的服务，可能产生额外调用费用。')}</small>}
    {(!c.config.remember||blocked)&&<button className="mem-link" onClick={()=>c.setPage(blocked?'memory':'ai')}>{t(blocked?'请先授权整理模型':'开启历史记录')}</button>}
    <button className="btn primary" data-memory="begin" disabled={!index&&!extract||!turns.length||blocked||!c.config.remember||!c.p.memory||c.sessions.some(s=>s.memoryTask&&eligibleSession(s,c.p,s.memoryTask.range?.boundary))}
      onClick={async()=>{await c.memory.start(selected.map(s=>s.id),extract,{from,through,boundary},index);close();}}>{t('开始整理')}</button>
  </div>;
}
function Task({c}){
  const {progress:x,control,update}=c.memory;
  const [,tick]=useState(0);
  useEffect(()=>{
    if(!x||x.paused||x.done>=x.total)return;
    const timer=setInterval(()=>tick(n=>n+1),1000);
    return ()=>clearInterval(timer);
  },[x]);
  if(!x||!c.p.memory)return null;
  const done=x.done>=x.total;
  return <div className="mem-task">
    <strong>{t(done?'已完成':x.paused?'已暂停':'整理历史对话')} · {x.done} / {x.total}</strong>
    <progress max={x.total||1} value={x.done||0}/>
    <small>{x.title} · {t('新增记忆')} {x.added} · {t('更新记忆')} {x.changed||0} · {t('重复')} {x.duplicates||0} · {t('待确认')} {x.pending||0} · {t('失败')} {x.failed||0} · {Math.round((Date.now()-x.started)/1000)} s</small>
    {x.error&&<small role="alert">{x.error}</small>}
    <div className="mem-actions">{done?<button className="btn" onClick={()=>update(null)}>{t('完成')}</button>:<>
      <button className="btn" data-memory="pause" onClick={()=>control(x.paused||x.failed?'resume':'pause')}>{t(x.failed?'重试':x.paused?'继续':'暂停')}</button>
      <button className="btn" onClick={()=>control('stop')}>{t('停止')}</button>
    </>}</div>
  </div>;
}
export function MemoryStatus({c}){
  const x=c.memory.progress;
  return x&&c.p.memory&&x.done<x.total&&<button className="ai-status" onClick={()=>c.manageMemory()}><Brain size={14}/>{t('整理历史对话')} {Math.floor((x.done||0)*100/(x.total||1))}%</button>;
}
function Style({c,close}){
  const {sample,project,boundary}=c.viewMemory;
  const docs=c.documents.filter(d=>!d.closed&&d.content);
  const [doc,setDoc]=useState(sample?'':docs[0]?.id||'');
  const source=doc?docs.find(d=>d.id===doc):null;
  const text=shorten(source?.content||sample||'',3000);
  const [name,setName]=useState(source?.name||t('写作风格')),[traits,setTraits]=useState([]),[selected,select]=useState([]);
  const [tags,setTags]=useState(''),[busy,setBusy]=useState(false),[error,fail]=useState('');
  const {organizer,analyze}=c.memory;
  const allowed=organizer&&access(c.p,'extract',organizer)==='allow';
  async function learn(){
    setBusy(true);fail('');
    try{
      const result=(await analyze(text,true)).filter(x=>typeof x==='string'&&x.length<=160&&!unsafe(x)&&!text.includes(x)).slice(0,8);
      if(!result.length)throw Error(t('无法解析模型结果'));
      setTraits(result);select(result);
    }catch(e){fail(e.message);}finally{setBusy(false);}
  }
  return <div className="mem-form">
    <small>{t('仅保存选中的写作特征。请先核对发送范围和模型地址。')}</small>
    <label>{t('参考文档')}<select disabled={busy} value={doc} onChange={e=>{setDoc(e.target.value);setName(docs.find(d=>d.id===e.target.value)?.name||t('写作风格'));setTraits([]);select([]);}}>
      {sample&&<option value="">{t('当前内容')}</option>}{docs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    <details><summary>{t('查看发送内容')} · {text.length}</summary><pre>{text}</pre></details>
    <small>{organizer&&grantLabel(organizer)}</small>
    {!allowed?<button className="mem-link" onClick={()=>c.setPage('memory')}>{t('请先授权整理模型')}</button>:
      <button disabled={!c.p.memory||busy||!text} className="btn" onClick={learn}>{busy?t('正在处理'):t('分析写作风格')}</button>}
    {error&&<p role="alert">{error}</p>}
    {traits.length>0&&<>
      <label>{t('风格名称')}<input maxLength={50} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>{t('适用场景')}<input value={tags} maxLength={80} onChange={e=>setTags(e.target.value)}/></label>
      {traits.map((x,i)=><label className="mem-check" key={i}><input type="checkbox" checked={selected.includes(x)} onChange={()=>select(selected.includes(x)?selected.filter(v=>v!==x):[...selected,x])}/>{x}</label>)}
      <button className="btn primary" disabled={!selected.length||unsafe(name)||tags&&unsafe(tags)} onClick={async()=>{
        const r=record([name,tags,...selected].filter(Boolean).join(' · '),{category:1,style:name,project:source?projectOf(c,{link:source.path}):project,boundary:source?effectiveRoot(c.p,source.path):boundary});
        if(await c.memory.store(r))close();
      }}>{t('保存写作风格')}</button></>}
  </div>;
}
function Forget({c,ids,all,close}){
  const [exclude,block]=useState(true),[remove,del]=useState(false),[clear,clean]=useState(true);
  const list=c.memories.filter(m=>all||ids.includes(m.id));
  async function confirmRemoval(){
    if(remove&&!confirm(t('永久删除所选对话？')))return;
    c.memory.cancel();c.memory.notify(null);
    if(await c.forget(list.map(m=>m.id),exclude,remove,all&&clear)!==false)close();
  }
  return <div className="mem-form">
    <b>{list.length} · {t('已保存的记忆')}</b>
    {!all&&<div className="mem-scroll">{list.map(m=><p key={m.id}>{m.text}</p>)}</div>}
    {all&&<Toggle label="清除历史对话的记忆索引" checked={clear} change={clean}/>}
    <Toggle label="防止从相关历史消息再次自动提取" checked={exclude} change={block}/>
    {all&&<Toggle label="同时删除原始聊天记录" checked={remove} change={del}/>}
    <small>{t('此操作无法撤销。已导出的备份不会被修改。')}</small>
    <button className="btn danger" data-memory="forget" disabled={!all&&!list.length} onClick={confirmRemoval}>{t(all?'确认清空':'忘记')}</button>
  </div>;
}
function Test({c,project}){
  const [query,set]=useState(''),[result,report]=useState(null),[waiting,wait]=useState(false);
  return <form className="mem-form" onSubmit={async e=>{
    e.preventDefault();wait(true);
    try{report(await c.memory.search(query,{test:true,project}));}finally{wait(false);}
  }}>
    <small>{t('只检索记忆，不调用聊天模型。')}</small>
    <textarea required autoFocus rows={3} value={query} onChange={e=>set(e.target.value)}/>
    <button className="btn primary" disabled={waiting||!c.p.memory}>{t(waiting?'正在处理':'测试记忆')}</button>
    {result&&<><b>{result.items.length} · {t(result.method||'关键词')} {result.ranked?' · '+t('专用重排'):''} · {result.ms} ms · ≈ {result.items.reduce((n,m)=>n+estimateTokens(m.text),0)} Token</b>
      {!result.items.length&&<small>{t('暂无记忆')}</small>}
      {result.items.map(m=><div className="mem-group" key={m.id}>{m.text}<Source c={c} item={m}/></div>)}</>}
  </form>;
}
function Source({c,item:m}){
  const s=m.source&&c.sessions.find(x=>x.id===m.source&&!x.deleted);
  return s?<button className="mem-link" onClick={()=>c.open(s,true,m.turnId)}><History size={14}/>{s.title}</button>:<small>{t(generatedBy(m)==='accepted'?'建议已确认':m.auto?'自动记忆':'手动添加')}</small>;
}

function Sheet({title,children,close}){
  const ref=useRef();
  useEffect(()=>{const el=ref.current;el.showModal();return ()=>el.close();},[]);
  return <dialog ref={ref} className="mem-modal" onCancel={close}>
    <header><strong>{t(title)}</strong><button className="icon-btn" onClick={close} aria-label={t('关闭')}><X size={18}/></button></header>
    <section>{children}</section>
  </dialog>;
}
function Overview({items,project=false,edit}){
  const [version,refresh]=useState(0);
  const groups=useMemo(()=>{
    const map=new Map();
    for(const m of items.filter(valid)){
      const k=project?projectGroup(m):profileGroup(m);
      if(!map.has(k))map.set(k,[]);
      map.get(k).push(m);
    }
    return [...map];
  },[items,project,version]);
  const used=groups.flatMap(([,rows])=>rows);
  const updated=used.reduce((last,m)=>Math.max(last,m.updated),0);
  return <div className="mem-group mem-overview" data-memory={project?'project-summary':'profile-summary'}>
    <div className="mem-stat"><strong>{t(project?'项目概览':'AI 对你的了解')} · {used.length}</strong>
      <button className="mem-link" data-memory="regroup" onClick={()=>refresh(v=>v+1)}>{t('重新整理')}</button>
    </div>
    <small>{t('最近更新')} · {time(updated)}{version>0&&' · '+t('已完成')}</small>
    <div className="mem-sections">{groups.map(([key,rows])=><section key={key}>
      <b>{t(key)}</b>{rows.slice(0,6).map(m=><button key={m.id} onClick={()=>edit(m)} title={t('编辑')}>{m.text}<Pencil size={13}/></button>)}
      {rows.length>6&&<small>+{rows.length-6}</small>}
    </section>)}</div>
  </div>;
}
function CardMenu({m,show,forget}){
  return <details className="mem-more" onToggle={e=>{
    const el=e.currentTarget;
    if(!el.open)return;
    const box=el.getBoundingClientRect(),parent=el.closest('.mem-layout>section').getBoundingClientRect();
    el.classList.toggle('above',box.bottom+175>parent.bottom&&box.top-parent.top>170);
    el.querySelector('summary').focus({preventScroll:true});
  }} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false;}}
    onKeyDown={e=>{if(e.key==='Escape')e.currentTarget.open=false;}}>
    <summary title={t('更多')}><MoreHorizontal size={17}/></summary>
    <div>{[['编辑','edit'],['查看来源','detail'],['查看更新记录','changes'],['忘记','forget']].map(([label,key])=>
      <button key={key} onClick={e=>{
        e.currentTarget.closest('details').open=false;
        if(key==='forget')forget(m);else show(m,key);
      }}>{t(label)}</button>)}</div>
  </details>;
}
const labels={add:'添加记忆',edit:'编辑记忆',detail:'记忆详情',clear:'清空全部记忆',forget:'忘记',organize:'整理历史对话',test:'测试记忆',style:'学习写作风格',merge:'合并记忆',changes:'查看更新记录'};
const filters={all:'全部记忆',star:'重要记忆',pending:'待确认',profile:'AI 对你的了解',styles:'写作风格库',projects:'项目概览',history:'已索引历史对话',changes:'更新记录',review:'整理记忆'};
export function MemoryCenter({c}){
  const init=c.viewMemory;
  const [filter,choose]=useState(init.filter||'all'),[dialog,open]=useState(init.dialog||''),[id,select]=useState(init.id||'');
  const [after,since]=useState(''),[before,until]=useState('');
  const audit=useMemo(()=>filter==='review'?inspectMemories(c.memories):null,[filter,c.rows]);
  const [query,setQuery]=useState(init.query||''),[ids,pick]=useState(init.ids||[]),[only,restrict]=useState(init.ids);
  const [project,scope]=useState(init.project||''),[mode,order]=useState('updated'),[origin,from]=useState(''),[limit,more]=useState(60);
  const [results,rank]=useState([]);
  const data=useMemo(()=>usage(c.rows),[c.rows]);
  const projects=[...new Set([...c.workspaces.map(w=>w.rootPath),...c.memories.map(m=>m.project),...c.sessions.map(s=>s.project)].filter(Boolean))];
  const target=project||projects[0];
  const chats=c.sessions.filter(s=>!inactive(s)&&s.writeMemory!==false&&s.turns.some(reusable));
  const match=(m,f)=>f==='all'||f==='review'&&(audit?.ids.has(m.id)||!!m.conflict)||f==='star'&&pinned(m)||f==='pending'&&pending(m)||f==='profile'&&valid(m)&&profileItem(m)||
    f==='styles'&&m.style||f==='changes'&&m.revisions?.length||f==='projects'&&!!target&&pathId(m.project)===pathId(target)||m.category===Number(f);
  const list=c.memories.filter(m=>(!only||only.includes(m.id))&&match(m,filter)&&(!origin||origin===generatedBy(m))&&
    (!after||m[mode]>=Date.parse(after+'T00:00:00'))&&(!before||m[mode]<=Date.parse(before+'T23:59:59.999'))&&
    (!query||normalize(m.text).includes(normalize(query))||results.includes(m.id))).sort((a,b)=>(b[mode]||0)-(a[mode]||0));
  const item=c.memories.find(m=>m.id===id);
  const selectedIds=new Set(ids);
  const picked=c.memories.filter(m=>selectedIds.has(m.id));
  const conflict=item&&c.memories.find(m=>m.id===item.conflict);
  function close(){open('');pick([]);restrict(null);}
  function show(m,key='detail'){select(m.id);open(key==='edit'&&m.conflict&&c.memories.some(x=>x.id===m.conflict)?'detail':key);}
  function changeFilter(f){choose(f);more(60);restrict(null);pick([]);setQuery('');from('');since('');until('');rank([]);}
  function mark(m){c.mutate([{...m,star:!pinned(m),always:false,updated:Date.now()}]);}
  function forget(row){pick([row.id]);open('forget');}
  const projectChats=target?chats.filter(s=>pathId(s.project)===pathId(target)||within(target,s.link)):[];
  const history=filter==='history';
  const filtered=chats.filter(s=>!query||s.title.toLowerCase().includes(query.toLowerCase()));
  const groups=Object.entries(filters).concat(categories.map((name,i)=>[String(i),name]));
  const mergeable=picked.length>=2&&picked.every(m=>valid(m)&&m.scope==='global'&&!m.models?.length&&m.project===picked[0].project&&m.boundary===picked[0].boundary);
  return <div className="mem-center">
    <header><Brain size={20}/><strong>{t('记忆管理中心')}</strong>
      <button className="btn" data-memory="test" onClick={()=>open('test')}><FlaskConical size={14}/>{t('测试记忆')}</button>
      <button className="btn" data-memory="organize" disabled={!c.p.memory} onClick={()=>open('organize')}>{t('整理历史对话')}</button>
      <button className="btn primary" data-memory="add" disabled={!c.p.memory} onClick={()=>open('add')}><Plus size={14}/>{t('添加记忆')}</button>
      <button className="icon-btn" title={t('记忆设置')} onClick={()=>c.setPage('memory')}><Settings2 size={17}/></button></header>
    <div className="mem-layout">
      <aside>{groups.map(([key,label],i)=>{
        const Icon=[Layers,Star,Check,Brain,BookOpen,Folder,History,History,Glasses][i];
        const n=key==='review'?null:key==='history'?chats.length:c.memories.filter(m=>match(m,key)).length;
        return <button key={key} data-memory-filter={key} aria-pressed={key===filter} onClick={()=>changeFilter(key)}>
          {Icon&&<Icon size={15}/>}<span>{t(label)}</span><small>{n}</small></button>;
      })}</aside>
      <section>
        <Task c={c}/>
        <div className="mem-toolbar">
          <form onSubmit={async e=>{e.preventDefault();if(query)rank((await c.memory.search(query,{test:true})).items.map(m=>m.id));}}>
            <input type="search" placeholder={t('搜索记忆')} value={query} onChange={e=>{setQuery(e.target.value);rank([]);pick([]);restrict(null);}}/>
            <button className="icon-btn" title={t('语义检索')}><Search size={16}/></button>
          </form>
          {!history&&<>
            <select aria-label={t('筛选记忆')} value={origin} onChange={e=>{pick([]);from(e.target.value);}}>
              <option value="">{t('全部来源')}</option><option value="manual">{t('手动添加')}</option><option value="auto">{t('自动记忆')}</option><option value="accepted">{t('建议已确认')}</option>
            </select>
            <select aria-label={t('排序')} value={mode} onChange={e=>{pick([]);order(e.target.value);}}>
              <option value="updated">{t('最近更新')}</option><option value="created">{t('创建时间')}</option><option value="lastUsed">{t('最近引用')}</option>
            </select>
            <details className="mem-range"><summary>{t('自定义日期')}{after||before?' •':''}</summary>
              <input type="date" value={after} max={before||undefined} onChange={e=>{pick([]);since(e.target.value);}}/> – <input type="date" value={before} min={after||undefined} onChange={e=>{pick([]);until(e.target.value);}}/>
            </details>
          </>}
        </div>
        {init.references?.map(r=><Source key={r.source+r.turnId} c={c} item={r}/>)}
        {filter==='review'&&<div className="mem-group">
          <b>{t('重复、冲突或过期')} · {list.length}</b>
          {audit.repeated.map(g=><button className="mem-link" key={g[0].id} onClick={()=>{pick(g.map(m=>m.id));open('merge');}}>{t('合并记忆')} · {g.length} · {g[0].text}</button>)}
        </div>}
        {filter==='projects'&&<div className="mem-group">
          <select value={target||''} onChange={e=>{pick([]);scope(e.target.value);}}>{projects.map(p=><option key={p} value={p}>{p}</option>)}</select>
          <Overview items={list} project edit={m=>show(m,'edit')}/>
          {effectiveRoot(c.p,target)&&<button className="mem-link" onClick={()=>c.manageMemory({dialog:'organize',boundary:effectiveRoot(c.p,target),project:target,filter:'projects'})}>{t('整理历史对话')} · {basename(target)}</button>}
          <details><summary>{t('相关历史对话')} · {projectChats.length}</summary>
            {projectChats.map(s=><button className="mem-link" key={s.id} onClick={()=>c.open(s,true)}>{s.title}</button>)}</details>
        </div>}
        {filter==='styles'&&<button className="btn" data-memory="style" disabled={!c.p.memory} onClick={()=>open('style')}><Sparkles size={16}/>{t('学习写作风格')}</button>}
        {filter==='profile'&&<Overview items={list} edit={m=>show(m,'edit')}/>}
        {filter==='profile'&&<small>{t('画像随有效记忆更新。编辑条目即可更正。')}</small>}
        {history?filtered.slice(0,limit).map(s=><button className="mem-group" key={s.id} onClick={()=>c.open(s,true)}>
          {s.title}<small>{time(s.updated)} · {s.turns.filter(reusable).length}</small></button>):
          list.slice(0,limit).map(m=><article key={m.id} className="mem-entry">
            <input type="checkbox" aria-label={t('选择')} checked={ids.includes(m.id)} onChange={e=>pick(e.target.checked?[...ids,m.id]:ids.filter(id=>id!==m.id))}/>
            <button className="icon-btn" disabled={!c.p.memory} onClick={()=>mark(m)} title={t('设为重要记忆')}><Star size={15} fill={pinned(m)?'currentColor':'none'}/></button>
            <div>
              <button className="mem-title" onClick={()=>show(m)}>{m.text}</button>
              <small>{[t(categories[m.category]||'其他'),m.style,basename(m.project),t(pending(m)?'待确认':!valid(m)?'停用':generatedBy(m)==='accepted'?'建议已确认':m.auto?'自动记忆':'手动添加'),time(m.updated)].filter(Boolean).join(' · ')}</small>
            </div>
            {pending(m)&&<button className="btn" onClick={()=>show(m)}>{t('确认')}</button>}
            <CardMenu m={m} show={show} forget={forget}/>
          </article>)}
        {!(history?filtered:list).length&&<div className="mem-empty"><Brain size={30}/><b>{t('暂无记忆')}</b>
          <small>{t('记录常用语言、写作风格和个人偏好。')}</small></div>}
        {(history?filtered:list).length>limit&&<button className="btn" onClick={()=>more(limit+60)}>{t('加载更多')}</button>}
      </section>
    </div>
    <footer><small>{c.memories.length} · ≈ {sizes(data.memory+data.chats+data.text+data.summaries+data.metadata)}</small>
      {!history&&<button className="mem-link" onClick={()=>pick(ids.length?[]:list.map(m=>m.id))}>{t(ids.length?'取消':'全选')}</button>}
      {picked.length>1&&<button disabled={!c.p.memory} className="btn" onClick={()=>{
        c.mutate(picked.map(m=>({...m,star:true,updated:Date.now()})));pick([]);
      }}>{t('设为重要记忆')}</button>}
      {mergeable&&<button className="btn" onClick={()=>open('merge')}>{t('合并记忆')}</button>}
      {ids.length>0&&<button className="btn danger" onClick={()=>open('forget')}>{t('忘记')} · {ids.length}</button>}
    </footer>
    {dialog&&<Sheet title={labels[dialog]} close={close}>
      {(dialog==='add'||dialog==='edit'&&item)&&<Edit c={c} item={dialog==='edit'?item:filter==='projects'&&target?{project:target,boundary:effectiveRoot(c.p,target)}:{}} close={close}/>}
      {(dialog==='detail'||dialog==='changes')&&item&&<div className="mem-form">
        <b>{item.text}</b>
        <small>{[t(categories[item.category]||'其他'),t(generatedBy(item)==='accepted'?'建议已确认':item.auto?'自动记忆':'手动添加'),t(pending(item)?'待确认':valid(item)?'启用':'停用'),item.project].filter(Boolean).join(' · ')}</small>
        <small>{t('创建时间')} · {time(item.created||item.updated)}<br/>{t('最近更新')} · {time(item.updated)}<br/>{t('最近引用')} · {time(item.lastUsed)} · {item.uses||0}×</small>
        <Source c={c} item={item}/>
        {item.sources?.map((r,i)=><Source key={i} c={c} item={r}/>)}
        {item.revisions?.length>0&&<details open={dialog==='changes'}><summary>{t('更新记录')}</summary>{item.revisions.map((r,i)=><p key={i}>{time(r.updated)} · {r.text} {r.source&&<Source c={c} item={r}/>}</p>)}</details>}
        {conflict&&<div className="mem-group"><b>{t('原有记忆')}</b>{conflict.text}
          <button className="btn" disabled={!c.p.memory} onClick={()=>{c.mutate([revision(conflict,{text:item.text,auto:false,confirmed:true,origin:'accepted',source:item.source,turnId:item.turnId})],[item.id]);close();}}>{t('更新记忆')}</button>
          <button className="btn" onClick={()=>{c.forget([item.id]);close();}}>{t('保留原有')}</button></div>}
        <div className="mem-actions"><button className="btn" onClick={()=>forget(item)}>{t('忘记')}</button>
          {!conflict&&<button className="btn primary" onClick={()=>open('edit')}>{t(pending(item)?'编辑后保存':'编辑')}</button>}</div>
      </div>}
      {dialog==='merge'&&mergeable&&<div className="mem-form">{picked.map(m=><p key={m.id}>{m.text}</p>)}
        <button className="btn primary" disabled={!c.p.memory||[...new Set(picked.map(m=>m.text))].join('\n').length>2000} onClick={()=>{
          c.mutate([mergeRecords(picked,[...new Set(picked.map(m=>m.text))].join('\n'))],ids.filter(id=>id!==picked[0].id));close();
        }}>{t('合并记忆')}</button></div>}
      {dialog==='organize'&&<Organize c={c} close={close}/>}
      {dialog==='style'&&<Style c={c} close={close}/>}
      {dialog==='test'&&<Test c={c} project={filter==='projects'?target:''}/>}
      {['forget','clear'].includes(dialog)&&<Forget c={c} ids={ids} all={dialog==='clear'} close={close}/>}
    </Sheet>}
  </div>;
}
