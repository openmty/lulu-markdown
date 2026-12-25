import React,{useCallback,useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {CircleHelp} from 'lucide-react';
import {locales,t} from '../shared/i18n.js';
import {settingTips} from './setting-tips.js';
import './setting-help.css';

let closeCurrent;
function Tip({anchor,id,title,body,close,hover}) {
  const box=useRef(null);
  useLayoutEffect(()=>{
    const el=box.current;
    const a=anchor.getBoundingClientRect();
    const {width,height}=el.getBoundingClientRect();
    const gap=8;
    const left=Math.max(gap,Math.min(a.left+a.width/2-width/2,innerWidth-width-gap));
    // Leave the field below its label accessible while the explanation is open.
    const above=a.top>=height+gap*2;
    el.style.left=left+'px';
    el.style.top=(above?a.top-height-gap:a.bottom+gap)+'px';
    el.style.setProperty('--tip-arrow',Math.min(width-16,Math.max(16,a.left+a.width/2-left))+'px');
    el.dataset.side=above?'above':'below';
    function escape(e) {
      if(e.key!=='Escape')return;
      e.preventDefault();e.stopPropagation();close();
    }
    function outside(e) {
      if(!anchor.contains(e.target)&&!el.contains(e.target))close();
    }
    window.addEventListener('keydown',escape,true);
    window.addEventListener('pointerdown',outside,true);
    function scroll() {
      const next=anchor.getBoundingClientRect();
      if(next.top!==a.top||next.left!==a.left)close();
    }
    window.addEventListener('scroll',scroll,true);
    window.addEventListener('resize',close);
    window.addEventListener('blur',close);
    return ()=>{
      window.removeEventListener('keydown',escape,true);
      window.removeEventListener('pointerdown',outside,true);
      window.removeEventListener('scroll',scroll,true);
      window.removeEventListener('resize',close);
      window.removeEventListener('blur',close);
    };
  },[anchor,close]);
  // A modal dialog sits above document.body. Its scrolling form must not clip the tip.
  return createPortal(<div ref={box} role="tooltip" id={id} className="setting-tip"
    onMouseEnter={hover} onMouseLeave={e=>{if(!anchor.contains(e.relatedTarget instanceof Node?e.relatedTarget:null))close();}}
    onClick={e=>{e.preventDefault();e.stopPropagation();}}>
    <div className="setting-tip-title">{title}</div>{body}
  </div>,anchor.closest('dialog')||document.body);
}

export function Help({name,topic=name}) {
  const id=useId(),anchor=useRef(null),timer=useRef(null);
  const [open,setOpen]=useState(false);
  const stop=()=>clearTimeout(timer.current);
  const close=useCallback(()=>{
    clearTimeout(timer.current);
    if(closeCurrent===close)closeCurrent=null;
    setOpen(false);
  },[]);
  useEffect(()=>()=>{
    clearTimeout(timer.current);
    if(closeCurrent===close)closeCurrent=null;
  },[close]);
  function show() {
    stop();
    if(closeCurrent!==close)closeCurrent?.();
    closeCurrent=close;
    setOpen(true);
  }
  function hover() {stop();timer.current=setTimeout(show,180);}
  function leave() {stop();timer.current=setTimeout(close,110);}
  const title=t(name);
  const texts=settingTips[topic];
  if(!texts)return null;
  // A button inside a label would take the label away from its input.
  return <span className="setting-help" ref={anchor} role="button" tabIndex={0}
    data-help={topic} aria-label={title+' · '+t('帮助')} aria-describedby={open?id:undefined}
    onMouseEnter={hover} onMouseLeave={leave} onFocus={show} onBlur={close}
    onMouseDown={e=>e.preventDefault()}
    onClick={e=>{e.preventDefault();e.stopPropagation();show();}}
    onKeyDown={e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();show();}
    }}>
    <CircleHelp size={14} strokeWidth={1.8} aria-hidden="true"/>
    {open&&<Tip anchor={anchor.current} id={id} title={title} close={close} hover={stop}
      body={texts[Object.keys(locales).indexOf(document.documentElement.lang)]??texts[0]}/>}
  </span>;
}

export function Caption({name,topic}) {
  return <span className="setting-caption">{t(name)}<Help name={name} topic={topic}/></span>;
}
