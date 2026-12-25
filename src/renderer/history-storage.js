import React,{useEffect,useState} from 'react';
import {ArrowRight,HardDrive,RotateCcw,TriangleAlert,Power,FileCheck,Folders,Files,ShieldOff} from 'lucide-react';
import {pathKey} from './temporary-files.js';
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
export function Options({opts,update,global=false,short=false}) {
  const check=(field,label)=><label><input type="checkbox" data-policy={field} checked={!!opts[field]}
    onChange={e=>update({...opts,[field]:field==='draft'?(e.target.checked?5:0):e.target.checked})}/><Caption name={label} topic={'history.check.'+field}/></label>;
  const choice=(field,label)=><SelectNumber {...{field,label,opts,update}}/>;
  return <div className="hopts">
    {!short&&<b>{t('自动记录')}</b>}
    {check('save','保存文档时创建版本')}
    {!short&&opts.save&&choice('merge','保存合并间隔（秒）')}
    {check('draft','定时创建草稿快照')}
    {!short&&!!opts.draft&&choice('draft','自动草稿（分钟）')}
    {check('ai','AI 写入前保护')}
    {!short&&check('external','记录外部修改')}
    <small>{t('每个版本均保存可读取的本地图片。')}</small>
    {!short&&<>
      {check('watchImages','检测外部图片变化')}
      <b>{t('历史保留')}</b>
      {choice('days','自动版本保留（天）')}
      {global&&<>{choice('trashDays','回收站保留（天）')}{choice('quota','空间上限（MB）')}{check('cleanup','自动清理')}</>}
    </>}
  </div>;
}

export function HistoryCleanup({d,refresh}) {
  const [before,set]=useState(''),[msg,info]=useState(''),[busy,wait]=useState(false),[includeProtected,include]=useState(false);
  async function clean(scope) {
    wait(true);
    try {
      const p={id:d?.id,scope,orphans:scope==='orphans',includeProtected:scope==='trash'&&includeProtected,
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
    {!d?.deleted&&<div className="hrow">
      <input type="date" value={before} aria-label={t('清理此前记录')} onChange={e=>set(e.target.value)}/><Help name="清理此前记录"/>
      <button className="btn" type="button" disabled={busy} onClick={()=>clean('ordinary')}>{t(before?'清理此前记录':'清理普通历史')}</button>
      {!d&&<button className="btn" type="button" disabled={busy} onClick={()=>clean('orphans')}>{t('清理孤立资源')}</button>}
      {!d&&<Help name="清理孤立资源"/>}
    </div>}
    {!d&&<div className="hrow">
      <button className="btn" disabled={busy} type="button" onClick={()=>clean('trash')}>{t('清理回收站')}</button>
      <label><input type="checkbox" checked={includeProtected} onChange={e=>include(e.target.checked)}/><Caption name="包含命名、备注和星标版本"/></label>
    </div>}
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
const scopes={
  off:[Power,'全部关闭','停止所有版本记录，保留已有历史。'],
  manual:[FileCheck,'仅手动开启的文档','只记录手动启用的文件。自动纳入的文件暂停记录，保留已有历史。'],
  workspaces:[Folders,'指定工作区','选中工作区内的文件首次编辑时保存原文。其他位置仅记录手动启用的文件。'],
  all:[Files,'所有文档','包括临时文件。首次编辑时保存原文，仅打开或浏览不会创建版本。'],
};
function shortPath(file) {
  if(file.length<=52)return file;
  const sep=file.includes('\\')?'\\':'/';
  const parts=file.split(/[\\/]/);
  return parts.length>4?[parts[0],'…',...parts.slice(-2)].join(sep):file;
}
function RecordingScope({opts,update,workspaces,excluded,restore}) {
  return <div className="hst-scope">
    <b><Caption name="记录范围"/></b>
    <div role="group" aria-label={t('记录范围')} className="hst-modes">
      {Object.entries(scopes).map(([key,[Icon,label]])=><button type="button" key={key} data-scope={key}
        aria-pressed={opts.scope===key} onClick={()=>update({...opts,scope:key})}><Icon size={16}/>{t(label)}</button>)}
    </div>
    <small>{t(scopes[opts.scope][2])}</small>
    {opts.scope==='workspaces'&&<div className="hst-roots">
      {workspaces.map(({rootPath,name})=>{
        const checked=opts.roots.some(r=>pathKey(r)===pathKey(rootPath));
        return <label key={rootPath}>
          <input type="checkbox" data-root={rootPath} checked={checked} onChange={()=>update({...opts,
            roots:checked?opts.roots.filter(r=>pathKey(r)!==pathKey(rootPath)):[...opts.roots,rootPath]})}/>
          <span title={rootPath}><strong>{name}</strong><small>{shortPath(rootPath)}</small></span><Help name="指定工作区"/>
        </label>;
      })}
      {!opts.roots.length&&<small className="herror">{t(workspaces.length?'请至少选择一个工作区':'请先添加工作区')}</small>}
    </div>}
    <details className="hst-exclusions">
      <summary><ShieldOff size={13}/> <Caption name="已排除的文件"/> · {excluded.length}</summary>
      <small>{t('在文件菜单中排除敏感文档。排除优先于所有记录范围，已有历史会保留。')}</small>
      {excluded.map(file=><div key={file}><span title={file}>{shortPath(file)}</span>
        <button type="button" onClick={()=>restore(file)}>{t('取消版本排除')}</button></div>)}
    </details>
  </div>;
}

export function HistorySettings({open,workspaces=[]}) {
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
  if(manage)return <div className="hist hst-settings">
    <div className="hrow"><button className="btn" onClick={()=>show(false)}>← {t('设置')}</button><b><Caption name="管理存储空间"/></b></div>
    <StorageDashboard data={data} refresh={refresh} open={open}/>
  </div>;
  return <form className="hist hst-settings" onSubmit={async e=>{
    e.preventDefault();
    try {await call('settings',{options:opts});await refresh(true);message(t('已保存'));}
    catch(e){message(e.message);}
  }}>
    <RecordingScope {...{opts,update,workspaces,restore}} excluded={data.excluded}/>
    <StorageMeter data={data} quota={opts.quota}/>
    <div className="hrow"><button className="btn" type="button" onClick={()=>show(true)}>{t('管理存储空间')}<ArrowRight size={14}/></button>
      <button className="btn" type="button" onClick={()=>{set({...data.defaults});message('');}}><RotateCcw size={13}/>{t('恢复默认设置')}</button><Help name="恢复默认设置"/></div>
    <Options opts={opts} update={update} global/>
    <small>{t('历史仅保存在本机，未加密，不参与搜索、知识库索引或 AI 请求。')}</small>
    <div className="hrow hst-save"><span role="status">{msg}</span><i/><button disabled={opts.scope==='workspaces'&&!opts.roots.length} className="btn primary">{t('保存')}</button></div>
  </form>;
}
