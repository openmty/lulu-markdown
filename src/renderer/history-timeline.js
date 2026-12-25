import React,{useEffect,useRef,useState} from 'react';
import {Flag,Clock,FilePen,Bookmark,Sparkles,RefreshCw,RotateCcw,Star,ImageOff,MoreHorizontal,FileText} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {date,types,label,sizes} from './history-ui.js';

const icons={initial:Flag,save:Clock,draft:FilePen,manual:Bookmark,ai:Sparkles,diagram:Sparkles,before:RotateCcw,restore:RotateCcw,image:RefreshCw,external:RefreshCw};
function group(time) {
  const midnight=n=>{const d=new Date(n);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());};
  const days=(midnight(Date.now())-midnight(time))/86400000;
  if(days<=1)return t(days?'昨天':'今天');
  if(days<7)return t('最近 7 天');
  if(days<30)return t('最近 30 天');
  return days<365?new Date(time).toLocaleDateString(document.documentElement.lang,{year:'numeric',month:'long'}):t('更早');
}
const pageSize=60;
export function HistoryRows({rows,version,pick,action,more,setMore,tab,visible,d,offline,current,openCurrent}) {
  const [page,setPage]=useState(0);
  const list=useRef(),focus=useRef(false);
  const pages=Math.ceil(rows.length/pageSize),offset=Math.min(page,Math.max(0,pages-1))*pageSize;
  const items=rows.slice(offset,offset+pageSize);
  const index=rows.findIndex(i=>i.id===version);
  useEffect(()=>{
    setPage(index<0?0:Math.floor(index/pageSize));
  },[version,rows.length]);
  useEffect(()=>{
    if(focus.current) {
      list.current?.querySelector('.hselected .hversion')?.scrollIntoView({block:'nearest'});
      focus.current=false;
    }
  },[version,offset]);
  useEffect(()=>{
    if(!visible)return;
    function keys(e) {
      if(!['ArrowUp','ArrowDown'].includes(e.key)||e.altKey||e.ctrlKey||e.metaKey||!rows.length||more||
        document.querySelector('dialog[open]')||e.target.closest?.('input,select,textarea,.ai-panel,.search-overlay,[contenteditable=true]'))return;
      e.preventDefault();focus.current=true;
      pick(rows[Math.max(0,Math.min(rows.length-1,index+(e.key==='ArrowUp'?-1:1)))]);
    }
    window.addEventListener('keydown',keys);
    return ()=>window.removeEventListener('keydown',keys);
  },[rows,index,visible,more]);
  function menu(e,i) {
    e.stopPropagation();
    const box=e.currentTarget.getBoundingClientRect(),tab=e.currentTarget.closest('.hist-tab').getBoundingClientRect();
    setMore(more?.row?.id===i.id?'':{row:i,position:{left:Math.max(0,Math.min(tab.width-250,box.right-tab.left)),top:Math.max(4,Math.min(box.top-tab.top,tab.height-380))}});
  }
  return <>
    <div className="hversions" ref={list}>
      {!offline&&tab&&<button className="hcurrent" aria-pressed={current} onClick={openCurrent}><FileText size={14}/>{t(tab.dirty?'当前草稿':'当前内容')}</button>}
      {items.map((v,j)=>{
        const Icon=icons[v.kind]||Clock;
        const when=new Date(v.time).toLocaleTimeString(document.documentElement.lang,{hour12:false});
        const chars=v.inserted!=null;
        return <React.Fragment key={v.id}>
          {(!j||group(v.time)!==group(items[j-1].time))&&<div className="hday">{group(v.time)}</div>}
          <div className={'hitem '+(!current&&version===v.id?'hselected':'')}>
            <button className="hversion" title={[date(v.time),t(types[v.kind]),v.note].filter(Boolean).join('\n')} onClick={()=>pick(v)}>
              <b><Icon size={13}/> {label(v)}</b>
              {v.note&&<span>{v.note}</span>}
              <small>{when} · {t(types[v.kind])} {v.missing>0&&<ImageOff color="var(--warning)" size={12}/>}</small>
              <small><em>+{v.inserted??v.added}</em> −{v.deleted??v.removed} {t(chars?'字符':'行')} · {sizes(v.size)}</small>
            </button>
            <div className="hitem-actions">
              <button className="hstar" aria-pressed={v.star} title={t('星标')} onClick={()=>action(v,'star')}><Star size={14} fill={v.star?'currentColor':'none'}/></button>
              <button title={t('更多操作')} className="hmore" onClick={e=>menu(e,v)}><MoreHorizontal size={15}/></button>
            </div>
          </div>
        </React.Fragment>;
      })}
      {!rows.length&&<div className="hempty">{t('没有匹配结果')}</div>}
    </div>
    {pages>1&&<div className="hrow hpager">
      <button disabled={!offset} onClick={()=>{setPage(page-1);list.current.scrollTop=0;}}>‹</button>
      {offset/pageSize+1} / {pages}
      <button disabled={offset+pageSize>=rows.length} onClick={()=>{setPage(page+1);list.current.scrollTop=0;}}>›</button>
    </div>}
    <div className="hfoot">{t('{n} 个版本',{n:rows.length})} · {sizes(d.size)}</div>
  </>;
}

export function RowMenu({row,position,action,offline,versions,blocked}) {
  const [selected,set]=useState('');
  const index=versions.findIndex(i=>i.id===row.id);
  if(index<0)return null;
  const entries={star:row.star?'取消星标':'星标',edit:'编辑版本信息',copy:'复制源码',compare:'与当前内容对比',previous:'与上一版本对比',
    raw:'另存为 Markdown',assets:'Markdown 和图片',pdf:'导出 PDF',docx:'导出 DOCX',restore:'恢复版本',remove:'删除此历史版本'};
  return <div className="hmenu hmenubox hrowmenu" style={position}>
    {Object.entries(entries).map(([key,text])=><React.Fragment key={key}>
      {key==='raw'&&<select aria-label={t('选择其他版本对比')} value={selected} onChange={e=>{set(e.target.value);action(row,'other',e.target.value);}}>
        <option value="" disabled>{t('选择其他版本对比')}</option>
        {versions.filter(i=>i.id!==row.id).map(i=><option key={i.id} value={i.id}>{label(i)}</option>)}
      </select>}
      <button data-version-action={key} className={key==='remove'?'herror':''}
        disabled={(!!blocked&&key==='restore')||(offline&&['restore','compare'].includes(key))||(key==='previous'&&index===versions.length-1)||(key==='remove'&&versions.length<=1)}
        onClick={()=>action(row,key)}>{t(text)}</button>
    </React.Fragment>)}
  </div>;
}
