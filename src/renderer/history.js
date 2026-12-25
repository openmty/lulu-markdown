import React,{useEffect,useState} from 'react';
import {ArrowLeft,History,Plus,Star,Settings,Archive,RotateCcw,FileText,Search,ChevronDown,Trash2,Filter,GitCompare,Download,FolderClock} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {Caption} from './setting-help.js';
import {normalize} from '../shared/history-diff.js';
import {call,changed,bytes,basename} from './history-client.js';
import {sizes,date,types,label,title,status,warning,Modal,Metadata,Metrics,MiniDiff,privacy,tip} from './history-ui.js';
import {HistoryRows,RowMenu} from './history-timeline.js';
import {Preview,Images,Diff} from './history-view.js';
import {StorageMeter,HistoryCleanup,StorageDashboard,Options} from './history-storage.js';
import './history.css';
export {HistoryStatus,HistoryForm} from './history-ui.js';

const dayKey=time=>new Date(time).toLocaleDateString('sv-SE');
const inRange=(v,from,to)=>(!from||dayKey(v.time)>=from)&&(!to||dayKey(v.time)<=to);
function Dates({from,start,to,end}) {
  return <div className="hrow hdates"><input type="date" value={from} max={to} onChange={e=>start(e.target.value)}/>–<input type="date" min={from} value={to} onChange={e=>end(e.target.value)}/></div>;
}
function Storage({h,d,close,disable}) {
  const {config}=h.data;
  const [opts,update]=useState({...config,...d?.options});
  const [inherit,reset]=useState(d&&!Object.keys(d.options).length);
  if(!d)return <Modal title="管理存储空间" close={close}>
    <StorageDashboard data={h.data} refresh={h.refresh} open={id=>{close();h.go(id);}}/>
  </Modal>;
  return <Modal title="此文件的设置" close={close} submit={async()=>{
    const changes=Object.fromEntries(Object.entries(opts).filter(([k,v])=>!['quota','cleanup','trashDays'].includes(k)&&v!==config[k]));
    await call('settings',{id:d.id,options:inherit?{}:changes});await h.refresh();
  }}>
    <strong title={d.path}>{basename(d.path)}</strong>
    <Metrics items={[['已用空间',sizes(d.size)],['独占空间',sizes(d.unique)],['共享空间',sizes(d.size-d.unique)]]}/>
    <label><input type="checkbox" checked={inherit} onChange={e=>reset(e.target.checked)}/><Caption name="使用全局设置"/></label>
    {!inherit&&<Options opts={opts} update={update}/>}
    <HistoryCleanup d={d} refresh={h.refresh}/>
    {!d.deleted&&d.state!=='off'&&<button className="herror" type="button" onClick={disable}>{t('关闭版本管理')}</button>}
    <small>{t(privacy)}</small>
  </Modal>;
}
function Disable({h,d,close,backup}) {
  const [purge,set]=useState(false);
  return <Modal title="关闭版本管理" close={close} action="确认关闭" submit={async()=>{
    if(purge&&!window.confirm(t('永久清除所选历史记录？'))) return false;
    await call(purge?'remove':'state',{id:d.id,state:'off',exclude:true});await h.refresh();
    if(purge)h.go();
  }}>
    <strong>{basename(d.path)}</strong>
    <small>{t('在文件菜单中排除敏感文档。排除优先于所有记录范围，已有历史会保留。')}</small>
    <Metrics items={[['历史版本',d.count],['星标',d.stars],['图片资源',d.pictures],['可释放',sizes(d.unique)]]}/>
    <label><input type="radio" checked={!purge} onChange={()=>set(false)}/>{t('停止记录并保留已有版本')}</label>
    <label><input type="radio" checked={purge} onChange={()=>set(true)}/>{t('同时清除全部历史记录')}</label>
    <button type="button" className="btn" onClick={backup}>{t('备份历史')}</button>
  </Modal>;
}
export function HistoryDelete({request,answer}) {
  const {file,docs,days}=request;
  const [purge,set]=useState(false);
  return <Modal title="删除文件" action="确认删除" close={()=>answer(null)} submit={()=>{
    if(purge&&!window.confirm(t('永久清除所选历史记录？')))return false;
    answer(purge);return false;
  }}>
    <strong>{file}</strong>
    <Metrics items={[['历史版本',docs.reduce((n,d)=>n+d.count,0)],['图片资源',docs.reduce((n,d)=>n+d.pictures,0)],['星标',docs.reduce((n,d)=>n+d.stars,0)],['回收站保留（天）',days||t('永久')]]}/>
    <label><input type="radio" checked={!purge} onChange={()=>set(false)}/>{t('删除原文件，历史记录保留在回收站')}</label>
    <label><input type="radio" checked={purge} onChange={()=>set(true)}/>{t('同时清除全部历史记录')}</label>
  </Modal>;
}
function Backup({h,d,close,versions}) {
  const [from,start]=useState(''),[to,end]=useState(''),[star,only]=useState(false);
  const ids=versions.filter(v=>inRange(v,from,to)&&(!star||v.star)).map(v=>v.id);
  const [info,set]=useState();
  useEffect(()=>{
    let active=true;
    call('backupInfo',{id:d.id,ids}).then(r=>{if(active)set(r);}).catch(h.report);
    return ()=>{active=false;};
  },[from,to,star,versions]);
  return <Modal title="备份历史" action="导出 ZIP" close={close} disabled={!ids.length} submit={async()=>{
    if(await call('backup',{id:d.id,ids,filename:basename(d.path).replace(/\.(mdx?|markdown)$/i,'')+'.lulu-history.zip'})===null)return false;
    h.show(t('已导出'),'success');
  }}>
    <p>{t('备份包含版本原文、说明与图片，可能包含敏感信息。请妥善保管 ZIP。')}</p>
    <Dates {...{from,start,to,end}}/>
    <label><input type="checkbox" checked={star} onChange={e=>only(e.target.checked)}/>{t('仅星标')}</label>
    <strong>{basename(d.path)}</strong>
    {info&&<Metrics items={[['历史版本',ids.length],['星标',info.stars],['图片资源',info.pictures],['预计占用',sizes(info.estimate)]]}/>}
  </Modal>;
}
function Import({h,archive:a,close}) {
  const match=h.data.docs.find(d=>d.id===a.id&&!d.deleted&&!d.missing);
  const [mode,set]=useState('new');
  return <Modal title="导入历史" action="导入" close={close} submit={async()=>{
    const r=await call('import',{digest:a.digest,id:mode==='merge'?a.id:undefined,attach:mode==='attach'});
    if(!r)return false;
    await h.refresh();h.go(r.id);h.show(t('已导入')+' × '+r.count,'success');
  }}>
    <b>{basename(a.title)}</b><small>{date(a.created)} · {t('完整性校验通过')}</small>
    <Metrics items={[['历史版本',a.count],['图片资源',a.pictures],['预计占用',sizes(a.estimate)]]}/>
    <span>{date(a.first)} – {date(a.last)}</span>
    {match&&<small>{t('此文件已有历史记录')} · {match.path}</small>}
    {['new','attach',...(match?['merge']:[])].map((k,i)=><label key={k}><input type="radio" checked={mode===k} onChange={()=>set(k)}/>{t(['新建文档','关联现有文件','合并同一文档的历史'][i])}</label>)}
    {mode==='merge'&&<small>{match.path}</small>}
    <small>{t('只导入可信来源的备份。不会覆盖已有文档。')}</small>
  </Modal>;
}

function Center({h,run,modal}) {
  const [query,search]=useState(''),[filter,choose]=useState('all'),[sort,order]=useState('updated'),[picked,pick]=useState([]);
  const {docs,total}=h.data;
  const filters={all:'全部',recent:'最近',star:'星标',paused:'已暂停',missing:'文件缺失',deleted:'已删除',off:'已关闭'};
  const matches=(d,key)=>key==='all'||(key==='deleted'?d.deleted:!d.deleted&&(key==='recent'?Date.now()-d.updated<7*86400000:d.state===key||d[key]));
  const rows=docs.filter(d=>matches(d,filter)&&[d.path,d.named,...d.paths.map(p=>p.path)].join(' ').toLowerCase().includes(query.toLowerCase()))
    .sort((a,b)=>sort==='name'?basename(a.path).localeCompare(basename(b.path)):b[sort]-a[sort]);
  return <>
    <div className="hrow hhead"><FolderClock size={18}/><strong>{t('历史中心')}</strong><i/>
      <button disabled={h.off} onClick={()=>run(async()=>{const a=await call('importPreview');if(a)modal({archive:a});})}><Archive size={14}/>{t('导入历史')}</button>
      <button onClick={()=>modal('storage')}><Settings size={14}/>{t('管理存储空间')}</button>
    </div>
    <StorageMeter data={h.data} compact/>
    <div className="hpanes">
      <aside className="hcategories">
        {Object.entries(filters).map(([k,n])=><button key={k} aria-pressed={filter===k} onClick={()=>{pick([]);choose(k);}}>{t(n)}<small>{docs.filter(d=>matches(d,k)).length}</small></button>)}
        <button onClick={h.settings}><Settings size={14}/>{t('设置')}</button>
      </aside>
      <div className="hmain">
        <div className="hrow htools">
          <Search size={14}/><input className="hist-find" value={query} placeholder={t('文件名或路径')} onChange={e=>{pick([]);search(e.target.value);}}/>
          <select value={sort} onChange={e=>order(e.target.value)}>{Object.entries({updated:'更新时间',name:'文件名',size:'已用空间',count:'版本数'}).map(([k,n])=><option key={k} value={k}>{t(n)}</option>)}</select>
          <i/>{picked.length>0&&<button className="herror" onClick={()=>run(async()=>{
            if(!window.confirm(t('永久清除所选历史记录？')+' × '+picked.length))return;
            for(const id of picked)await call('remove',{id});
            pick([]);changed();
          })}><Trash2 size={13}/>{t('永久清除')} ({picked.length})</button>}
        </div>
        <div className="hcenter">
          {!rows.length&&<div className="hempty"><History size={34}/><p>{t(docs.length?'没有匹配结果':tip)}</p></div>}
          {rows.map(d=><div className="hrow hfile" key={d.id}>
            <input type="checkbox" aria-label={basename(d.path)} checked={picked.includes(d.id)} onChange={()=>pick(picked.includes(d.id)?picked.filter(k=>k!==d.id):[...picked,d.id])}/>
            <button onClick={()=>h.go(d.id)} title={d.path}><FileText size={16}/><span><b>{basename(d.path)} {d.star?'★':''}</b><small>{d.path}</small>
              <small>{t('{n} 个版本',{n:d.count})} · {t('图片')} × {d.pictures} · {sizes(d.size)}</small></span></button>
            <div>{status(d)}<small>{date(d.deleted||d.updated)}</small></div>
            <button onClick={()=>h.go(d.id)}>{t('查看历史')}</button>
          </div>)}
        </div>
      </div>
    </div>
    <div className="hfoot">{t('全部')} {docs.length} · {t('{n} 个版本',{n:docs.reduce((n,d)=>n+d.count,0)})} · {t('已用空间')} {sizes(total)}</div>
  </>;
}
function InsertChoice({tab,text,range,restore,close}) {
  const [position,set]=useState(range?range.from===range.to?'caret':'selection':'end');
  const [line,number]=useState(1);
  const lines=tab.content.split('\n');
  return <Modal title="选择插入位置" action="查看本次差异" close={close} submit={()=>{
    const start=position==='end'?tab.content.length:position==='line'?
      lines.slice(0,line-1).reduce((n,l)=>n+l.length+1,0):range.from;
    const end=position==='selection'?range.to:start;
    restore(tab.content.slice(0,start)+text+tab.content.slice(end));
    return false;
  }}>
    <strong>{tab.name} · {t('{count} 字符',{count:text.length})}</strong>
    {Object.entries({selection:'替换选区',caret:'插入到光标处',line:'插入到指定行',end:'追加到文末'}).map(([key,label])=>
      <label key={key}><input type="radio" disabled={key==='selection'?(!range||range.from===range.to):key==='caret'&&!range}
        checked={position===key} onChange={()=>set(key)}/>{t(label)}
        {key==='line'&&position===key&&<input type="number" min={1} max={lines.length} value={line} required onChange={e=>number(e.target.value)}/>}
      </label>)}
  </Modal>;
}
function ConfirmRestore({h,d,v,tab,partial,single,relink,close}) {
  const [mode,change]=useState('copy'),[result,stats]=useState();
  const [conflicts,check]=useState([]),[error,fail]=useState('');
  const [same,applyAll]=useState(true),[choices,choose]=useState({});
  const modes={copy:'生成副本并更新引用',keep:'保留现有图片',overwrite:'覆盖原图（立即写入）'};
  const decisions=conflicts.map(i=>({src:i.src,hash:i.current,mode:same?mode:choices[i.src]||'copy'}));
  useEffect(()=>{
    (async()=>{
      const text=bytes(tab);
      const {images}=await call('inspect',{path:d.path,root:d.root,text});
      const target=partial!=null&&!single?(await call('inspect',{path:d.path,root:d.root,text:partial})).images:null;
      check(v.images.filter(i=>i.hash&&(!single||i.src===single)&&(!target||target.some(j=>j.src===i.src))&&
        (partial==null||single||!images.some(j=>j.src===i.src))&&!images.some(j=>j.src===i.src&&j.hash===i.hash))
        .map(i=>({...i,current:images.find(j=>j.src===i.src)?.hash})));
      stats(await call('compare',{left:text,right:partial??v.text}));
    })().catch(e=>fail(e.message));
  },[]);
  return <Modal title={relink?'重新关联':'恢复版本'} action={relink?'选择图片':'恢复到编辑区'} disabled={!result} close={close} submit={async()=>{
    if(!relink&&decisions.some(i=>i.mode==='overwrite')&&!window.confirm(t('覆盖原图会影响引用该图片的其他文档，确定继续？'))) return false;
    await h.restore(d,v,tab,{partial,single,relink,mode:relink?'keep':'copy',decisions:relink?[]:decisions});
  }}>
    <b>{basename(d.path)} · {label(v)}</b>
    {error&&<span className="herror">{error}</span>}
    <small>{d.named||t('当前内容')} → {label(v)} · {date(v.time)}</small>
    {result&&<Metrics items={[['字符变化','+'+result.inserted+' −'+result.deleted],['处变化',result.blocks.length],['图片变更',conflicts.length]]}/>}
    <MiniDiff left={bytes(tab)} right={partial??v.text}/>
    <small>{t('先保护当前内容，再恢复到编辑区。保存后写入源文件。')}</small>
    {single&&<span>{single}</span>}
    {!relink&&conflicts.length>0&&<>
      <small>{t('图片不同或缺失时')} · {conflicts.length}</small>
      {conflicts.length>1&&<label><input type="checkbox" checked={same} onChange={e=>applyAll(e.target.checked)}/>{t('对所有冲突使用相同处理方式')}</label>}
      <div className="hconflicts">{conflicts.map(i=><label key={i.src}>
        <span>L{i.line} · {i.src} · {t(i.current?'图片变更':'图片缺失')}</span>
        {!same&&<select aria-label={i.src} value={choices[i.src]||'copy'} onChange={e=>choose({...choices,[i.src]:e.target.value})}>
          {Object.entries(modes).map(([k,n])=><option key={k} value={k} disabled={k==='overwrite'&&!i.current}>{t(n)}</option>)}
        </select>}
      </label>)}</div>
      {same&&Object.entries(modes).map(([k,n])=><label key={k}><input type="radio" checked={mode===k}
        disabled={k==='overwrite'&&!conflicts.some(i=>i.current)} onChange={()=>change(k)}/>{t(n)}</label>)}
    </>}
    {v.images.some(i=>i.missing)&&<small className="herror">{t('图片缺失')} · {v.images.filter(i=>i.missing).map(i=>'L'+i.line+' '+i.src).join(', ')}</small>}
  </Modal>;
}
function Edit({v,h,d,close}) {
  const [fields,set]=useState({name:v.name,star:v.star,note:v.note});
  return <Modal title="编辑版本信息" close={close} submit={async()=>{
    await call('edit',{id:d.id,version:v.id,...fields});close();await h.refresh();
  }}><Metadata fields={fields} set={set}/></Modal>;
}

function Timeline({h,d,run,exportDocument,theme,modal,dialog,close}) {
  const {id,path}=d, [versions,list]=useState([]),[version,choose]=useState(h.target.version);
  const [mode,view]=useState(h.target.mode==='diff'?'diff':'preview'),[query,search]=useState(''),[kind,filter]=useState('');
  const [star,only]=useState(false),[more,expand]=useState(false),[from,start]=useState(''),[to,end]=useState('');
  const offline=d.deleted||d.missing;
  const [v,detail]=useState(),[other,pair]=useState(),[tab,cache]=useState(),[right,against]=useState(offline?'previous':''),[reverse,swap]=useState(false);
  const [current,showCurrent]=useState(null),[line,locate]=useState(0),[failure,fail]=useState('');
  const intent=React.useRef(h.target.mode);
  const [rev,bump]=useState(0),[menu,showMenu]=useState(''),[comparing,setComparing]=useState(false);
  useEffect(()=>{
    if(!menu)return;
    const close=e=>{if(e.key==='Escape'||!e.target.closest?.('.hmenubox'))showMenu('');};
    window.addEventListener('pointerdown',close);window.addEventListener('keydown',close);
    return ()=>{window.removeEventListener('pointerdown',close);window.removeEventListener('keydown',close);};
  },[menu]);
  const fetch=async(action,args={})=>call(action,{id,...args});
  const update=()=>{bump(n=>n+1);changed();};
  useEffect(()=>{
    let active=true;
    fetch('versions').then(items=>{if(active){list(items);choose(old=>items.some(i=>i.id===old)?old:items[0]?.id);}}).catch(h.report);
    return ()=>{active=false;};
  },[d.updated,d.count,rev,h.visible]);
  const index=versions.findIndex(i=>i.id===version);
  const comparison=right==='previous'?versions[index+1]?.id:right;
  useEffect(()=>{
    if(!version||!h.visible) return;
    let active=true;detail(null);fail('');
    fetch('detail',{version,metadata:true}).then(v=>{if(active)detail({...v,doc:id});}).catch(e=>{if(active)fail(e.message);});
    return ()=>{active=false;};
  },[version,versions,h.visible]);
  useEffect(()=>{
    if(!h.visible)return;
    let active=true;pair(null);cache(null);setComparing(mode==='diff'||mode==='images');
    (async()=>{
      const current=!offline?await h.current(d):null;
      if(active) cache(current);
      if(mode!=='diff'&&mode!=='images')return;
      const value=comparison?{...await fetch('detail',{version:comparison,metadata:true}),doc:id}:!right&&current?
        mode==='diff'?{text:bytes(current),dirty:current.dirty}:{...await call('inspect',{path,root:d.root,text:bytes(current)}),doc:id,dirty:current.dirty}:null;
      if(active)pair(value);
    })().catch(e=>{if(active)h.report(e);}).finally(()=>{if(active)setComparing(false);});
    return ()=>{active=false;};
  },[comparison,right,mode,version,h.visible,rev,d.updated,!!offline,d.path,h.files.length]);
  useEffect(()=>{
    if(intent.current==='settings'){intent.current=null;modal('file');}
    if(intent.current==='recover'&&v&&tab){intent.current=null;restore();}
  },[v,tab]);
  useEffect(()=>{if(!h.visible)showCurrent(null);},[h.visible]);
  const rows=versions.filter(i=>(!kind||i.kind===kind)&&(!star||i.star)&&inRange(i,from,to)&&
    (label(i)+' '+i.note+' '+t(types[i.kind])).toLowerCase().includes(query.toLowerCase()));
  const change=async(action,p)=>{
    if(await fetch(action,p)===null)return;
    showMenu('');update();
  };
  const setState=state=>run(()=>change('state',{state}));
  const pick=i=>{showCurrent(null);locate(0);choose(i.id);swap(false);if(right===i.id)against(offline?'previous':'');};
  function restore(partial,single,relink) {
    if(!tab)return;
    if(partial!=null)partial=tab.bom+normalize(partial).replace(/\n/g,tab.eol);
    modal({restore:{v,tab,partial,single,relink}});
  }
  const partial=text=>modal({insert:{text,tab,range:h.selection(tab)}});
  const nameFor=item=>basename(path).replace(/\.(mdx?|markdown)$/i,'-v'+item.seq+'.md');
  const filename=v&&nameFor(v);
  const copy=text=>run(async()=>{await navigator.clipboard.writeText(text);h.show(t('已复制'),'success');});
  const recover=original=>run(async()=>{
    const target=await fetch('revive',{original,version,filename});
    if(target) {await h.refresh();h.openDoc(target);}
  });
  const exportFile=(key,item=v)=>run(async()=>{
    const version=item.id,filename=nameFor(item);
    showMenu('');
    if(key==='raw'||key==='assets') {
      if(await fetch('export',{version,filename,raw:key==='raw'})!==null)h.show(t('已导出'),'success');
    } else {
      const media=await fetch('detail',{version});
      await exportDocument(key==='pdf'?'pdf':'docx',key==='editable',{name:filename,path,content:normalize(media.text),images:media.images});
    }
  });
  function rowAction(item,key,other) {
    showMenu('');
    const version=item.id;
    if(key==='star')return run(()=>change('edit',{version,star:!item.star}));
    if(key==='remove')return run(async()=>{
      if(!window.confirm(t('删除此历史版本')+' · '+label(item)+'?'))return;
      if((item.star||item.name||item.kind==='manual')&&!window.confirm(t('永久清除所选历史记录？')))return;
      if(right===version)against(offline?'previous':'');
      await change('deleteVersion',{version});
    });
    if(key==='copy')return run(async()=>{
      const data=await fetch('detail',{version,metadata:true});
      await navigator.clipboard.writeText(data.text);h.show(t('已复制'),'success');
    });
    if(['raw','assets','pdf','docx'].includes(key))return exportFile(key,item);
    if(key==='edit')return modal({edit:item});
    if(key==='restore')return run(async()=>{
      const data=await fetch('detail',{version,metadata:true});
      modal({restore:{v:data,tab:await h.current(d)}});
    });
    pick(item);against(key==='previous'?'previous':other||'');view('diff');
  }
  function openCurrent() {
    if(!tab)return;
    showCurrent({text:bytes(tab),images:[],dirty:tab.dirty});
  }

  const controls=<div className="hmenu">
    {!offline&&<button onClick={()=>h.openDoc(path)}>{t('打开文件')}</button>}
    {!offline&&!d.blocked&&<button onClick={()=>setState(d.state==='active'?'paused':'active')}>{t(d.state==='active'?'暂停记录':'继续记录')}</button>}
    {!offline&&!d.blocked&&d.automatic&&<button onClick={()=>setState('manual')}>{t('手动启用此文件')}</button>}
    {!offline&&d.state!=='off'&&<button onClick={()=>{showMenu('');modal('disable');}}>{t('关闭版本管理')}</button>}
    <button onClick={()=>{showMenu('');modal('file');}}><Settings size={13}/>{t('此文件的设置')}</button>
    <button onClick={()=>{showMenu('');modal('backup');}}><Archive size={13}/>{t('备份历史')}</button>
    <button onClick={()=>run(()=>change('link'))}>{t('重新关联文件')}</button>
    <button onClick={()=>run(()=>change('check',{confirmed:!!d.missing&&window.confirm(t('若原路径已有其他文件，将其关联到此历史？'))}))}>{t('重新检查')}</button>
    <button className="herror" onClick={()=>run(async()=>{
      if(window.confirm(t('永久清除所选历史记录？'))) {await fetch('remove');h.go();changed();}
    })}>{t('永久清除')}</button>
  </div>;
  return <>
    <div className="hrow hhead">
      <button onClick={()=>h.go()}><ArrowLeft size={15}/>{t('历史中心')}</button>
      <strong title={path}>{basename(path)}</strong><small>{status(d)} · {versions.length}</small>
      <i/>
      {warning(d)&&<small className="herror" title={warning(d)}>{warning(d)}</small>}
      {h.off?<button onClick={h.settings}>{t('记录范围')}</button>:
        d.blocked==='scope'?<button onClick={()=>setState('active')}>{t('手动启用此文件')}</button>:
        d.blocked==='excluded'?<button onClick={()=>d.deleted?setState('active'):h.exclude(path,false)}>{t('取消版本排除')}</button>:
        offline?<><button onClick={()=>recover(true)}>{t('恢复到原位置')}</button><button onClick={()=>recover(false)}>{t('恢复到新位置')}</button></>:
        <button className="btn primary" data-history="create" onClick={()=>h.open(path,true)}><Plus size={14}/>{t('创建版本')}</button>}
      <div className="hmenubox"><button onClick={()=>showMenu(menu==='file'?'':'file')} title={t('管理版本')}><Settings size={16}/><ChevronDown size={12}/></button>
        {menu==='file'&&controls}</div>
    </div>
    <div className="hpanes" onClick={e=>{if(!e.target.closest('.hmenubox'))showMenu('');}}>
      <aside>
        <div className="hrow hbar"><input className="hist-version-query" value={query} placeholder={t('名称或说明')} onChange={e=>search(e.target.value)}/>
          <button aria-pressed={star} title={t('仅星标')} onClick={()=>only(!star)}><Star size={14}/></button>
          <button aria-pressed={more} title={t('筛选')} onClick={()=>expand(!more)}><Filter size={14}/></button></div>
        {more&&<div className="hfilters">
          <select value={kind} onChange={e=>filter(e.target.value)}><option value="">{t('全部')}</option>{Object.entries(types).map(([k,n])=><option value={k} key={k}>{t(n)}</option>)}</select>
          <Dates {...{from,start,to,end}}/>
        </div>}
        <HistoryRows {...{rows,version,pick,tab,d,offline,current,openCurrent}} visible={h.visible} action={rowAction} more={menu} setMore={showMenu}/>
      </aside>
      <div className="hmain">
        {menu?.row&&<RowMenu {...menu} action={rowAction} offline={offline} blocked={d.blocked} versions={versions}/>}
        {current?<><div className="hrow hmeta"><b>{t(current.dirty?'当前草稿':'当前内容')}</b><i/><button onClick={()=>{showCurrent(null);against('');view('diff');}}>{t('与当前内容对比')}</button></div>
          <Preview source v={current} theme={theme} copy={copy}/></>:failure?<div className="hempty herror">{failure}</div>:!v?<div className="hempty"><progress/></div>:<>
          <div className="hrow hmeta">
            <button title={t('编辑版本信息')} onClick={()=>modal({edit:v})}><strong>{label(v)}</strong> ✎</button>
            <small title={date(v.time)}>{sizes(v.size)}{v.from?' ← #'+v.from:''}</small>
            <i/>
            <button onClick={()=>exportFile('assets')} title={t('Markdown 和图片')}>{t('另存为')}</button>
            <div className="hmenubox">
              <button onClick={()=>showMenu(menu==='export'?'':'export')}><Download size={14}/>{t('导出')}<ChevronDown size={12}/></button>
              {menu==='export'&&<div className="hmenu">{Object.entries({raw:'Markdown 原文',assets:'Markdown 和图片',pdf:'PDF',docx:'DOCX · 高清公式',editable:'DOCX · 可编辑公式'}).map(([k,n])=>
                <button key={k} onClick={()=>exportFile(k)}>{t(n)}</button>)}</div>}
            </div>
            {!offline&&!d.blocked&&<button data-history="restore" disabled={!tab} onClick={()=>restore()}><RotateCcw size={13}/>{t('恢复版本')}</button>}
          </div>
          <div className="hrow htools hviews">
            {Object.entries({preview:'预览',source:'源码',diff:'对比',images:'图片'}).map(([k,n])=>
              <button key={k} data-view={k} aria-pressed={mode===k} onClick={()=>{locate(0);view(k);}}>{k==='diff'&&<GitCompare size={14}/>}{t(n)}{k==='images'?' '+v.images.length:''}</button>)}
            <i/>
            {!offline&&!d.blocked&&mode==='diff'&&comparison&&other?.id===comparison&&<button onClick={()=>rowAction(other,'restore')}>{t('恢复版本')} #{other.seq}</button>}
            {['diff','images'].includes(mode)&&<select value={right} onChange={e=>{against(e.target.value);swap(false);}}>
              {!offline&&<option value="">{t(tab?.dirty?'当前草稿':'当前内容')}</option>}
              <option value="previous">{t('上一版本')}</option>
              {versions.filter(i=>i.id!==v.id).map(i=><option key={i.id} value={i.id}>{label(i)}</option>)}
            </select>}
          </div>
          {['preview','source'].includes(mode)&&<Preview key={version} v={v} theme={theme} source={mode==='source'} line={line} copy={copy} partial={tab&&!d.blocked?partial:null}/>}
          {mode==='diff'&&(other?<Diff a={reverse?other:v} b={reverse?v:other} swap={()=>swap(!reverse)} report={h.report}
            restore={!d.blocked&&!reverse&&!right&&tab?restore:null}/>:<div className="hempty">{t('请选择版本')}</div>)}
          {mode==='images'&&(comparing?<progress/>:
            <Images key={v.id} v={v} other={other?.images?other:null} locate={n=>{locate(n);view('source');}} restore={tab&&!d.blocked?(i,relink)=>restore(tab.content,i.src,relink):null}
              save={i=>run(()=>fetch('image',{version,hash:i.hash,filename:'image-'+i.hash.slice(0,8)+'.'+i.ext}))}/>)}
          <div className="hfoot" title={v.note}>{date(v.time)} · {t(types[v.kind])} · {t('只读')}{v.note?' · '+v.note:''}</div>
        </>}
      </div>
    </div>
    {dialog?.edit&&<Edit v={dialog.edit} {...{h,d}} close={()=>{close();update();}}/>}
    {dialog==='file'&&<Storage {...{h,d,close}} disable={()=>modal('disable')}/>}
    {dialog==='disable'&&<Disable {...{h,d,close}} backup={()=>modal('backup')}/>}
    {dialog==='backup'&&<Backup {...{h,d,close,versions}}/>}
    {dialog?.restore&&<ConfirmRestore {...{h,d,close}} {...dialog.restore}/>}
    {dialog?.insert&&<InsertChoice {...dialog.insert} {...{restore,close}}/>}
  </>;
}
export function HistoryTab({h,...props}) {
  const [dialog,modal]=useState(),[busy,set]=useState(false);
  const d=h.data.docs.find(d=>d.id===h.target.id);
  const close=()=>modal(null);
  async function run(fn) {
    if(busy)return;
    set(true);
    try {await fn();} catch(e){h.report(e);} finally {set(false);}
  }
  return <div className="hist hist-tab" hidden={!h.visible}>
    {d?<Timeline key={[d.id,h.target.request].join('-')} {...{h,d,run,modal,dialog,close}} {...props}/>:<Center {...{h,run,modal}}/>}
    {dialog==='storage'&&<Storage {...{h,close}}/>}
    {dialog?.archive&&<Import {...{h,close}} archive={dialog.archive}/>}
    {busy&&<div className="hbusy"><progress/></div>}
  </div>;
}
