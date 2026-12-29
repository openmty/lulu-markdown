import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check,ChevronRight,RotateCcw,Zap} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {compatibleLevels,effortLabels} from '../shared/ai-effort.js';
import './model-picker.css';

const mac=/Mac/.test(navigator.platform);

// The composer itself can scroll. Anchor to the visible button without
// enlarging that scroll area or clipping the model list inside the sidebar.
function Popup({anchor,popup,page,children}) {
  useLayoutEffect(()=>{
    const node=popup.current,button=anchor.current;
    function position() {
      const box=button.getBoundingClientRect();
      const above=box.top-15,below=innerHeight-box.bottom-15;
      const flip=above<120&&below>above;
      node.style.maxHeight=Math.min(page==='models'?320:190,flip?below:above)+'px';
      node.style.left=Math.max(8,Math.min(box.right-node.offsetWidth,innerWidth-node.offsetWidth-8))+'px';
      // The effort controls can change height when provider metadata arrives.
      // Anchor the near edge directly, including before ResizeObserver fires.
      node.style.top=flip?(box.bottom+7)+'px':'auto';
      node.style.bottom=flip?'auto':(innerHeight-box.top+7)+'px';
    }
    position();
    const resize=new ResizeObserver(position);
    resize.observe(button);
    resize.observe(node);
    window.addEventListener('resize',position);
    window.addEventListener('scroll',position,true);
    return ()=>{
      resize.disconnect();
      window.removeEventListener('resize',position);
      window.removeEventListener('scroll',position,true);
    };
  },[page]);
  return createPortal(<div className={'model-popup model-'+page} ref={popup}
    role={page==='tip'?'tooltip':page==='models'?'menu':'dialog'}
    aria-label={page==='models'?t('选择模型'):t('选择推理强度')}>{children}</div>,document.body);
}

function Models({profile,config,choose}) {
  const items=config.profiles;
  const preferred=items.find(p=>p.id===config.defaultProfileId)||items[0];
  function navigate(e) {
    const buttons=Array.from(e.currentTarget.querySelectorAll('button'));
    const i=buttons.indexOf(e.target),n=buttons.length;
    const index={Home:0,End:n-1,ArrowUp:(i+n-1)%n,ArrowDown:(i+1)%n}[e.key];
    if(index===undefined)return;
    e.preventDefault();
    buttons[index].focus();
  }
  return <div onKeyDown={navigate}>
    <div className="model-list-title">{t('选择模型')}</div>
    <button type="button" role="menuitem" data-ai="default-model" title={preferred.model+' · '+preferred.endpoint}
      onClick={()=>choose(preferred.id)}><span><b>{t('默认')}</b><small>{preferred.model}</small></span></button>
    {items.map(p=><button type="button" role="menuitemradio" key={p.id} data-profile={p.id}
      aria-checked={p.id===profile.id} onClick={()=>choose(p.id)} title={p.model+' · '+p.endpoint}>
      <span>{p.model}{items.some(other=>other.id!==p.id&&other.model===p.model)&&<small>{p.endpoint}</small>}</span>
      {p.id===profile.id&&<Check size={16}/>}
    </button>)}
  </div>;
}

function Effort({levels,level,change,label,profile,openModels}) {
  const pos=Math.max(0,levels?.indexOf(level)??0);
  return <>
    <div className="model-effort-head">
      <button type="button" className="model-icon" title={t('快速响应')} aria-label={t('快速响应')}
        disabled={!levels?.length} onClick={()=>change(levels[0])}><Zap size={15}/></button>
      <div>
        <strong aria-live="polite">{label}</strong>
        <button type="button" data-ai="pick-model" title={profile.model+' · '+profile.endpoint} aria-label={t('选择模型')+' · '+profile.model}
          aria-haspopup="menu" onClick={openModels}><span>{profile.model}</span><ChevronRight size={13}/></button>
      </div>
      <button type="button" className="model-icon" data-ai="reset-effort" title={t('恢复默认')} aria-label={t('恢复默认')}
        disabled={!level} onClick={()=>change('')}><RotateCcw size={15}/></button>
    </div>
    {levels?.length?<div className="model-track" data-auto={!level} style={{'--ratio':pos/(levels.length-1)}}>
      <div className="model-stops">{levels.map((value,i)=><i key={value} data-filled={i<pos}/>)}</div>
      <input type="range" data-ai="effort" aria-label={t('推理强度')} aria-valuetext={label}
        min="0" max={levels.length-1} step="1" value={pos}
        onChange={e=>change(levels[e.target.value])}
        onClick={e=>change(levels[e.currentTarget.value])}/>
    </div>:<small role="status">{levels===null?t('正在读取推理档位…'):levels===false?
      t('无法读取推理档位，使用模型默认值'):t('此模型未提供可调节的推理档位')}</small>}
  </>;
}

export function ModelPicker({profile,config,busy,level,change,pick,onOpen}) {
  const anchor=useRef(),popup=useRef();
  const [page,setPage]=useState('');
  const [levels,setLevels]=useState(profile.kind==='ollama'?null:compatibleLevels);
  const label=t(effortLabels[level]||'默认');
  const open=page==='models'||page==='effort';
  function close() {
    setPage('');
    anchor.current?.focus({preventScroll:true});
  }
  function toggle() {
    if(open)return close();
    onOpen();
    setPage('effort');
    if(levels===null||levels===false){
      const {id:profileId,endpoint,model}=profile;
      window.lulu.ai('thinkingLevels',{profileId,endpoint,model})
        .then(result=>setLevels(result.ok?result.levels:false),()=>setLevels(false));
    }
  }
  useLayoutEffect(()=>{
    if(!open)return;
    const target=popup.current.querySelector(page==='models'?'[aria-checked=true]':'[data-ai=pick-model]');
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest'});
  },[page]);
  useEffect(()=>{if(busy)setPage('');},[busy]);
  useEffect(()=>{
    function keydown(e) {
      if(e.isComposing||busy)return;
      if(e.key==='Escape'&&open){
        e.preventDefault();
        e.stopPropagation();
        if(page==='models')setPage('effort');
        else close();
      }else if(e.shiftKey&&(mac?e.metaKey:e.ctrlKey)&&!e.altKey&&e.key.toLowerCase()==='m'
        &&anchor.current.getClientRects().length&&!document.querySelector('[role=dialog]:not(.model-popup),dialog[open]')){
        e.preventDefault();
        e.stopPropagation();
        if(!e.repeat)toggle();
      }
    }
    function outside(e) {
      if(!popup.current?.contains(e.target)&&!anchor.current.contains(e.target))setPage('');
    }
    document.addEventListener('keydown',keydown,true);
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside,true);
    return ()=>{
      document.removeEventListener('keydown',keydown,true);
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside,true);
    };
  },[page,busy,levels]);
  return <>
    <button type="button" className="model-trigger" ref={anchor} data-ai="switch" value={profile.id} disabled={busy}
      aria-label={t('选择推理强度')+' · '+profile.model+' · '+label} aria-expanded={open} aria-haspopup="dialog" data-popup={page}
      aria-keyshortcuts={mac?'Meta+Shift+M':'Control+Shift+M'} onClick={toggle}
      onMouseEnter={()=>{if(!busy&&!open)setPage('tip');}} onMouseLeave={()=>{if(!open)setPage('');}}>
      <span>{profile.model}</span><strong>{label}</strong>
    </button>
    {page&&<Popup anchor={anchor} popup={popup} page={page}>
      {page==='tip'?<>{t('选择推理强度')}<kbd>{mac?'⌘⇧M':'Ctrl+Shift+M'}</kbd></>:
        page==='models'?<Models profile={profile} config={config} choose={id=>{
          close();
          if(id!==profile.id)pick(id);
        }}/>:<Effort {...{profile,levels,level,change,label}} openModels={()=>setPage('models')}/>}
    </Popup>}
  </>;
}
