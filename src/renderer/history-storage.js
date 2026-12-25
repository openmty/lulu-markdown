import React,{useEffect,useState} from 'react';
import {ArrowRight,HardDrive,RotateCcw,TriangleAlert,ShieldOff} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {basename,call,changed} from './history-client.js';
import {Caption,Help} from './setting-help.js';

const MB=1024**2;
export function sizes(n=0) {
  const unit=n>=1024*MB?'GB':n>=MB?'MB':n>=1024?'KB':'B';
  const size=n/({GB:1024*MB,MB,KB:1024,B:1}[unit]);
  return Number(size.toFixed(unit==='GB'?2:1))+' '+unit;
}
const captions={history:'文档历史',images:'图片资源',drafts:'草稿快照',trash:'回收站',unused:'无引用资源'};

export function StorageMeter({data,compact=false,quota=data.config.quota}) {
  const cap=Math.max(1,quota||0)*MB;
  const percent=data.total*100/cap;
  const value=percent>0&&percent<.1?'<0.1%':Number(percent.toFixed(1))+'%';
  const groups=Object.entries(captions).filter(([key])=>key!=='unused'||data.breakdown?.unused>0);
  return <div className={'hst-meter'+(compact?' compact':'')} data-level={percent>=100?'full':percent>=80?'high':'normal'}>
    <div className="hst-meter-title"><span><HardDrive size={15}/>{compact?t('已用空间'):<Caption name="已用空间"/>} <strong>{sizes(data.total)}</strong> / {sizes(cap)}</span><b>{value}</b></div>
    <div className="hst-track" role="meter" aria-label={t('已用空间')} aria-valuenow={Math.min(100,percent)} aria-valuemin="0" aria-valuemax="100" aria-valuetext={sizes(data.total)+' / '+sizes(cap)+' · '+value}>
      {data.total>0&&<div className="hst-filled" style={{width:Math.min(100,percent)+'%'}}>
        {groups.map(([key,name])=>data.breakdown?.[key]>0&&<span key={key} data-part={key} title={t(name)+' · '+sizes(data.breakdown[key])} style={{flexGrow:data.breakdown[key]}}/>)}
      </div>}
    </div>
    {percent>=80&&<small className="hst-alert"><TriangleAlert size={14}/>{t(percent>=100?'历史空间不足，请清理或提高上限':'历史空间即将用完')}</small>}
    {!compact&&<>
      <div className="hst-legend">{groups.map(([key,name])=><span key={key}><i data-part={key}/>{t(name)}<b>{sizes(data.breakdown?.[key])}</b></span>)}</div>
      <small>{t('压缩与去重已节省约 {size}',{size:sizes(data.saved)})}</small>
    </>}
  </div>;
}

const choices={merge:[0,30,60,180,300],draft:[1,3,5,10,15,30],days:[30,90,180,365,0],trashDays:[7,15,30,90,0],quota:[1024,2048,5120,10240,20480]};
function SelectNumber({field,label,opts,update}) {
  const [custom,setCustom]=useState(false);
  const n=opts[field];
  const values=choices[field];
  const other=custom||!values.includes(n);
  const put=value=>update({...opts,[field]:value});
  const format=value=>field==='quota'?sizes(value*MB):!value?t(field==='merge'?'关闭':'永久'):value;
  return <label className="hst-select"><Caption name={label} topic={'history.'+field}/>
    <select data-policy={field} value={other?'custom':n} onChange={e=>{
      const other=e.target.value==='custom';setCustom(other);if(!other)put(Number(e.target.value));
    }}>
      {values.map(value=><option key={value} value={value}>{format(value)}</option>)}
      <option value="custom">{t('自定义')}</option>
    </select>
    {other&&<input aria-label={t(label)} type="number" min={['quota','draft'].includes(field)?1:0} max={100000} required value={n}
      onChange={e=>put(e.target.value===''?'':Number(e.target.value))}/>}
  </label>;
}
function Options({opts,update}) {
  const check=(field,label)=><label><input type="checkbox" data-policy={field} checked={!!opts[field]}
    onChange={e=>update({...opts,[field]:field==='draft'?(e.target.checked?5:0):e.target.checked})}/><Caption name={label} topic={'history.check.'+field}/></label>;
  const choice=(field,label)=><SelectNumber {...{field,label,opts,update}}/>;
  return <div className="hopts">
    <b>{t('自动记录')}</b>
    {check('save','保存文档时创建版本')}
    {opts.save&&choice('merge','保存合并间隔（秒）')}
    {check('draft','定时创建草稿快照')}
    {!!opts.draft&&choice('draft','自动草稿（分钟）')}
    {check('ai','AI 写入前保护')}
    {check('external','记录外部修改')}
    <small>{t('每个版本均保存可读取的本地图片。')}</small>
    {check('watchImages','检测外部图片变化')}
    <b>{t('历史保留')}</b>
    {choice('days','自动版本保留（天）')}
    {choice('trashDays','回收站保留（天）')}
    {choice('quota','空间上限（MB）')}
    {check('cleanup','自动清理')}
  </div>;
}

function HistoryCleanup({refresh}) {
  const [before,set]=useState(''),[msg,info]=useState(''),[busy,wait]=useState(false),[includeProtected,include]=useState(false);
  async function clean(scope) {
    wait(true);
    try {
      const p={scope,orphans:scope==='orphans',includeProtected:scope==='trash'&&includeProtected,
        before:scope==='ordinary'&&before?new Date(before+'T00:00').getTime():0};
      const count=await call('cleanup',{...p,preview:true});
      if(!p.orphans&&!count) {info(t('没有可清理的记录'));return;}
      if(!p.orphans&&!window.confirm(t('清理可移除的记录？')+' × '+count))return;
      if(p.includeProtected&&!window.confirm(t('永久清除所选历史记录？')))return;
      await call('cleanup',p);await refresh();info(t('已清理'));
    } catch(e){info(e.message);}finally{wait(false);}
  }
  return <div className="hst-clean">
    <small>{t('自动清理按小时、天、周逐步精简。保留命名、备注、星标、待恢复草稿和最新版本。')}</small>
    <div className="hrow">
      <input type="date" value={before} aria-label={t('清理此前记录')} onChange={e=>set(e.target.value)}/><Help name="清理此前记录"/>
      <button className="btn" type="button" disabled={busy} onClick={()=>clean('ordinary')}>{t(before?'清理此前记录':'清理普通历史')}</button>
      <button className="btn" type="button" disabled={busy} onClick={()=>clean('orphans')}>{t('清理孤立资源')}</button>
      <Help name="清理孤立资源"/>
    </div>
    <div className="hrow">
      <button className="btn" disabled={busy} type="button" onClick={()=>clean('trash')}>{t('清理回收站')}</button>
      <label><input type="checkbox" checked={includeProtected} onChange={e=>include(e.target.checked)}/><Caption name="包含命名、备注和星标版本"/></label>
    </div>
    {msg&&<small role="status">{msg}</small>}
  </div>;
}
export function StorageDashboard({data,refresh,open}) {
  return <>
    <StorageMeter data={data}/>
    <div className="hst-table">
      <div className="hst-entry"><span>{t('文件名')}</span><span>{t('版本数')}</span><span>{t('已用空间')}</span><span>{t('可释放')}</span></div>
      {[...data.docs].sort((a,b)=>b.size-a.size).map(d=><button type="button" className="hst-entry" key={d.id} onClick={()=>open(d.id)} title={d.path}>
        <span>{basename(d.path)}</span><span>{d.count}</span><span>{sizes(d.size)}</span><span>{sizes(d.unique)}</span>
      </button>)}
    </div>
    <small>{t('共享资源只计一次。可释放空间为该文档独占的内容。')}</small>
    <HistoryCleanup refresh={refresh}/>
  </>;
}
function shortPath(file) {
  if(file.length<=52)return file;
  const sep=file.includes('\\')?'\\':'/';
  const parts=file.split(/[\\/]/);
  return parts.length>4?[parts[0],'…',...parts.slice(-2)].join(sep):file;
}
export function HistorySettings({open}) {
  const [data,setData]=useState(),[opts,set]=useState(),[msg,message]=useState(''),[manage,show]=useState(false);
  async function refresh(reset=false) {
    const result=await call('list');setData(result);if(reset)set(result.config);
    changed();
  }
  useEffect(()=>{refresh(true).catch(e=>message(e.message));},[]);
  if(!opts)return <p>{msg||'…'}</p>;
  const update=next=>{set(next);message('');};
  const restore=async path=>{
    try {await call('exclude',{path,on:false});await refresh();message(t('已保存'));}
    catch(e){message(e.message);}
  };
  const overrides=data.docs.filter(d=>!d.deleted&&Object.keys(d.options).length);
  async function resetFile(d) {
    if(!window.confirm(t('使用全局设置')+' · '+d.path+'?'))return;
    try {await call('settings',{id:d.id,options:{}});await refresh();message(t('已保存'));}
    catch(e){message(e.message);}
  }
  if(manage)return <div className="hist hst-settings">
    <div className="hrow"><button className="btn" onClick={()=>show(false)}>← {t('设置')}</button><b><Caption name="管理存储空间"/></b></div>
    <StorageDashboard data={data} refresh={refresh} open={open}/>
  </div>;
  return <form className="hist hst-settings" onSubmit={async e=>{
    e.preventDefault();
    try {await call('settings',{options:opts});await refresh(true);message(t('已保存'));}
    catch(e){message(e.message);}
  }}>
    {data.excluded.length>0&&<details className="hst-exclusions">
      <summary><ShieldOff size={13}/> <Caption name="已排除的文件"/> · {data.excluded.length}</summary>
      <small>{t('旧版已排除的文件仍不记录。取消排除后，后续编辑将自动记录。')}</small>
      {data.excluded.map(file=><div key={file}><span title={file}>{shortPath(file)}</span>
        <button type="button" onClick={()=>restore(file)}>{t('取消版本排除')}</button></div>)}
    </details>}
    {overrides.length>0&&<details className="hst-exclusions">
      <summary>{t('沿用旧版记录规则的文件')} · {overrides.length}</summary>
      {overrides.map(d=><div key={d.id}><span title={d.path}>{shortPath(d.path)}</span>
        <button type="button" onClick={()=>resetFile(d)}>{t('使用全局设置')}</button></div>)}
    </details>}
    <StorageMeter data={data} quota={opts.quota}/>
    <div className="hrow"><button className="btn" type="button" onClick={()=>show(true)}>{t('管理存储空间')}<ArrowRight size={14}/></button>
      <button className="btn" type="button" onClick={()=>{set({...data.defaults});message('');}}><RotateCcw size={13}/>{t('恢复默认设置')}</button><Help name="恢复默认设置"/></div>
    <Options opts={opts} update={update}/>
    <small>{t('历史仅保存在本机，未加密，不参与搜索、知识库索引或 AI 请求。')}</small>
    <div className="hrow hst-save"><span role="status">{msg}</span><i/><button className="btn primary">{t('保存')}</button></div>
  </form>;
}
