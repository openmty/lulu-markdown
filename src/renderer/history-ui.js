import React,{useState,useEffect,useLayoutEffect,useRef} from 'react';
import {X,History,Star} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {call,changed,bytes,basename} from './history-client.js';

import {sizes,Options} from './history-storage.js';
import {Diff} from './history-view.js';
import {CircleAlert,FileWarning,ImageOff,PauseCircle} from 'lucide-react';
export {sizes};
export const date=n=>new Date(n).toLocaleString(document.documentElement.lang,{dateStyle:'medium',timeStyle:'medium'});
export const types={initial:'初始版本',save:'保存',manual:'手动版本',draft:'自动草稿',ai:'AI 写入前',diagram:'图表修改前',before:'恢复前',restore:'已恢复',external:'外部修改',image:'图片变更'};
export const title=v=>v.name||(v.kind==='ai'&&v.operation?t('AI {action}前',{action:t(v.operation)}):v.kind==='restore'&&v.from?t('恢复自 #{n}',{n:v.from}):t(types[v.kind]));
export const label=v=>v?.seq?'#'+v.seq+' '+title(v):v?.dirty?t('当前草稿'):'';
export const status=d=>t(d.deleted?'已删除':d.unavailable?'路径不可用':d.missing?'文件缺失':
  d.blocked==='excluded'?'已排除':d.blocked==='global'?'全局已关闭':d.blocked==='scope'?'不在记录范围内':d.state==='paused'?'已暂停':d.automatic?'自动记录':'记录中');
export const warning=d=>d.error?t(d.error):d.missingImages?t('图片缺失')+' × '+d.missingImages:'';
export const privacy='历史仅保存在本机，未加密，不参与搜索、知识库索引或 AI 请求。';
export const tip='默认按文件手动开启历史版本。可在设置中选择记录范围，自动保存首次编辑前的原文。';

export function Modal({title,close,children,action,submit,disabled}) {
  const ref=useRef(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useLayoutEffect(()=>{const node=ref.current;node.showModal();return ()=>node.close();},[]);
  async function run(e) {
    e.preventDefault();if(busy||disabled) return;
    setBusy(true);setError('');
    try {if(await submit()!==false) close();}
    catch(e){setError(e.message);}
    finally {setBusy(false);}
  }
  return <dialog ref={ref} className="hist-modal hist" onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <form onSubmit={run}>
      <div className="hrow"><History size={17}/><b>{t(title)}</b><i/><button className="icon-btn" type="button" disabled={busy} onClick={close} aria-label={t('关闭')}><X size={16}/></button></div>
      {children}
      {error&&<div className="herror" role="alert">{error}</div>}
      {submit&&<div className="hrow"><i/><button className="btn" type="button" disabled={busy} onClick={close}>{t('取消')}</button>
        <button className="btn primary" disabled={disabled||busy}>{busy?'…':t(action||'保存')}</button></div>}
    </form>
  </dialog>;
}
export function HistoryBadge({doc:d}) {
  const Icon=d.missing?FileWarning:d.error?CircleAlert:d.blocked||d.state==='paused'?PauseCircle:d.missingImages?ImageOff:History;
  const tip=[status(d),warning(d),t('历史版本')+' · '+d.count,t('星标')+' · '+d.stars,t('图片资源')+' · '+d.pictures,
    t('更新时间')+' · '+date(d.latest.time),t('已用空间')+' · '+sizes(d.size)].filter(Boolean).join('\n');
  return <span className="htree-badge" style={{color:d.error||d.missing||d.missingImages?'var(--warning)':'var(--text-muted)'}} title={tip}><Icon size={13} aria-label={status(d)}/></span>;
}
export function HistoryStatus({h,tab}) {
  const d=h.active;
  if(!d||d.state==='off')return null;
  const low=h.data.total>=h.data.config.quota*1048576*.8;
  const base=d.named&&(tab.dirty||d.disk!==d.baseHash?t('基于 {name}',{name:d.named}):d.named);
  const text=d.blocked?status(d):h.recording?t('正在记录版本'):warning(d)||((d.state!=='active'||d.missing?status(d):base||t('历史版本'))+' · '+t('{n} 个版本',{n:d.count}));
  return <button className="ai-status" data-action="history-status" title={text} onMouseDown={e=>e.preventDefault()} onClick={()=>h.open(tab.path)}>
    {low&&<span style={{color:'var(--warning)'}}>{t('已用空间')} {Math.floor(h.data.total/(h.data.config.quota*1048576)*100)}%</span>}
    <HistoryBadge doc={d}/><span>{text}</span>
  </button>;
}
export function Metrics({items}) {
  return <div className="hmetrics">{items.map(([key,value])=><div key={key}><small>{t(key)}</small><b>{value}</b></div>)}</div>;
}
export function MiniDiff({left,right}) {
  const [show,view]=useState(false);
  return <><button className="btn" type="button" onClick={()=>view(!show)}>{t(show?'收起':'查看本次差异')}</button>
    {show&&<div className="hmini-diff"><Diff a={{text:left}} b={{text:right}} mini report={()=>{}}/></div>}</>;
}
function suggest(d) {
  if(!d) return 'V1.0';
  const m=d.named?.match(/^(.*?)(\d+)$/);
  return m?m[1]+String(+m[2]+1).padStart(m[2].length,'0'):'V1.'+d.count;
}
export function Metadata({fields,set}) {
  return <>
    <label>{t('版本名称')}<input autoFocus type="text" maxLength={120} value={fields.name} onChange={e=>set({...fields,name:e.target.value})}/></label>
    <label>{t('版本说明')}<textarea rows="3" maxLength={2000} value={fields.note} onChange={e=>set({...fields,note:e.target.value})}/></label>
    <label><input type="checkbox" checked={fields.star} onChange={e=>set({...fields,star:e.target.checked})}/><Star size={13}/>{t('星标')}</label>
  </>;
}
export function HistoryForm({h}) {
  if(h.form.policy) {
    const {path,off}=h.form;
    return <Modal title={off?'全局已关闭':'已排除'} action="设置" close={()=>h.setForm(null)} submit={()=>h.settings()}>
      <strong>{basename(path)}</strong><small>{t(off?'停止所有版本记录，保留已有历史。':'在文件菜单中排除敏感文档。排除优先于所有记录范围，已有历史会保留。')}</small>
      {!off&&<button type="button" className="btn" onClick={async()=>{await h.exclude(path,false);h.setForm(null);}}>{t('取消版本排除')}</button>}
    </Modal>;
  }
  return <CreateForm h={h}/>;
}
function CreateForm({h}) {
  const f=h.form,{path,tab,doc}=f;
  const [fields,set]=useState({name:suggest(doc),note:doc?'':t('初始版本'),star:true}),[write,setWrite]=useState(true);
  const [info,inspect]=useState(),[opts,update]=useState(),[error,fail]=useState('');
  const close=()=>h.setForm(null);
  useEffect(()=>{
    let active=true;
    (f.recovery?call('recovery',{id:doc.id}):call('inspect',{path,root:f.root,text:tab&&bytes(tab),estimate:true})).then(data=>{
      if(!active)return;
      if(data)inspect(data);else {h.dismiss(tab);close();}
    }).catch(e=>fail(e.message));
    return ()=>{active=false;};
  },[]);
  if(f.recovery) return <Modal title="发现未保存的草稿" close={close} action="对比草稿" disabled={!info} submit={()=>h.go(doc.id,doc.pending,'diff')}>
    <strong>{basename(path)}</strong>
    {error&&<span className="herror">{error}</span>}
    {info&&<Metrics items={[['磁盘文件',date(info.modified)],['自动草稿',date(info.version.time)],['字符变化','+'+info.diff.inserted+' −'+info.diff.deleted]]}/>}
    <div className="hrow">
      <button type="button" className="btn" onClick={()=>{h.dismiss(tab);close();}}>{t('保留磁盘内容')}</button>
      <button type="button" className="btn" disabled={!info} onClick={()=>{h.go(doc.id,doc.pending,'recover');close();}}>{t('恢复草稿')}</button>
    </div>
  </Modal>;
  const missing=info?.images.filter(i=>i.missing);
  return <Modal title={doc?'创建版本':'启用版本管理'} close={close} disabled={!info||!fields.name.trim()} action={doc?'创建版本':'启用版本管理'}
    submit={()=>h.create(f,{...fields,options:opts},write)}>
    <strong title={path}>{basename(path)}</strong><small>{path}</small>
    {error&&<span className="herror">{error}</span>}
    {info&&<Metrics items={doc&&info.diff?[
      ['上一个命名版本',doc.named||'—'],['字符变化','+'+info.diff.inserted+' −'+info.diff.deleted],['图片变更',info.changed],['预计占用',sizes(info.estimate)]
    ]:[['正文',sizes(info.size)],['本地图片',info.images.filter(i=>!i.remote).length],['图片资源',sizes(info.pictureSize)],['预计占用',sizes(info.estimate)]]}/>}
    {missing?.length>0&&<small className="herror">{t('图片缺失')} · {missing.map(i=>'L'+i.line+' '+i.src).join(', ')}</small>}
    <Metadata fields={fields} set={set}/>
    {tab?.dirty&&<>
      <label><input type="radio" checked={write} onChange={()=>setWrite(true)}/>{t('保存文档并创建版本')}</label>
      <label><input type="radio" checked={!write} onChange={()=>setWrite(false)}/>{t('仅对当前编辑内容创建版本')}</label>
    </>}
    {info?.diff&&<MiniDiff left={info.base} right={info.text}/>}
    {!doc&&<Options short opts={opts||h.data.config} update={update}/>}
    <small>{t(privacy)}</small>
  </Modal>;
}
