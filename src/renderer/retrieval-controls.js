import React,{useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowUpRight,Cpu,Globe,RotateCcw,SlidersHorizontal} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {Caption} from './setting-help.js';
import './knowledge-options.css';

export const modes={keyword:'关键词',semantic:'语义',hybrid:'混合'};
export const labels={keyword:'关键词检索',semantic:'语义检索',hybrid:'混合检索'};
const pages={libraries:'选择知识库',mode:'问答模式',settings:'检索设置'};

export function summarize(selected,options){
  const list=selected.map(x=>x.retrieval||{});
  const defaults=list[0]||{};
  const models=[...new Map(list.filter(x=>x.embedding).map(x=>[JSON.stringify(x.embedding),x.embedding])).values()];
  const wanted=options.mode||defaults.mode||'keyword';
  const available=list.some(x=>x.ready);
  const mixed=wanted==='semantic'&&available&&list.some(x=>!x.ready);
  const mode=mixed?'hybrid':available?wanted:'keyword';
  const ranker=list.length&&list.every(x=>x.ranker)?defaults.ranker:null;
  const rank=options.rerank?'ai':(options.localRank??defaults.rank)?'dedicated':'none';
  const running=selected.map(x=>x.progress||x.vector).filter(x=>x?.semantic&&!x.failed);
  const total=running.reduce((n,x)=>n+x.total,0);
  const percent=total?Math.floor(100*running.reduce((n,x)=>n+x.done,0)/total):null;
  const degraded=wanted!=='keyword'&&list.some(x=>!x.off&&(x.configured||options.mode)&&!x.ready&&!x.building);
  return {models,ranker,rank,mode,wanted,available,percent,degraded};
}

export function Popup({page,anchor,close,children}){
  const ref=useRef();
  useLayoutEffect(()=>{
    const el=ref.current,button=anchor.current;
    function place(){
      const r=button.getBoundingClientRect(),edge=10;
      const above=r.top-18,below=innerHeight-r.bottom-18;
      const flip=above<(page==='settings'?440:210)&&below>above;
      el.style.maxHeight=Math.max(100,flip?below:above)+'px';
      const left=button.closest('.kb-dialog')?r.left:r.right-el.offsetWidth;
      el.style.left=Math.max(edge,Math.min(left,innerWidth-el.offsetWidth-edge))+'px';
      el.style.top=flip?r.bottom+7+'px':'auto';
      el.style.bottom=flip?'auto':innerHeight-r.top+7+'px';
    }
    function outside(e){
      if(!el.contains(e.target)&&!button.contains(e.target)&&!e.target.closest?.('.setting-tip'))close(false);
    }
    function key(e){
      if(e.key==='Escape'&&!document.querySelector('.setting-tip')){
        e.preventDefault();e.stopPropagation();close();
      }
      if(e.key==='Tab'){
        const nodes=el.querySelectorAll('button:enabled,input:enabled,[tabindex="0"]');
        const edge=e.shiftKey?nodes[0]:nodes[nodes.length-1];
        if(document.activeElement===edge){
          e.preventDefault();nodes[e.shiftKey?nodes.length-1:0]?.focus();
        }
      }
    }
    place();
    (el.querySelector('[type=search]')||el).focus({preventScroll:true});
    const observer=new ResizeObserver(place);
    observer.observe(el);observer.observe(button);
    window.addEventListener('resize',place);
    window.addEventListener('scroll',place,true);
    window.addEventListener('pointerdown',outside,true);
    window.addEventListener('keydown',key,true);
    return ()=>{
      observer.disconnect();
      window.removeEventListener('resize',place);
      window.removeEventListener('scroll',place,true);
      window.removeEventListener('pointerdown',outside,true);
      window.removeEventListener('keydown',key,true);
    };
  },[page]);
  return createPortal(<div className={'kb-pop kb-pop-'+page} data-kb-popup={page} role="dialog"
    tabIndex={-1} aria-label={t(pages[page])} ref={ref}>{children}</div>,anchor.current?.closest('dialog')||document.body);
}

export function ModelLine({model}){
  if(!model)return null;
  return <span className="kb-model-line">
    {model.remote?<Globe size={13}/>:<Cpu size={13}/>}
    <span>{model.name}</span><small>{model.remote?model.endpoint:t('本地 CPU')}</small>
  </span>;
}
export function Segments({label,options,selected,choose,disabled=false}){
  return <div className="kb-segments" role="group" aria-label={t(label)}>
    {Object.entries(options).map(([id,name])=><button key={id} disabled={disabled} data-kb-choice={id}
      aria-pressed={id===selected} onClick={()=>choose(id)}>{t(name)}</button>)}
  </div>;
}
export function Settings({value,selected,apply,configure,close,profile}){
  const [draft,setDraft]=useState(value);
  const update=fields=>setDraft(x=>({...x,...fields}));
  const {ranker,models,rank,wanted,available}=summarize(selected,draft);
  const [missing,setMissing]=useState('');
  const keywordOnly=selected.every(x=>x.retrieval?.off);
  const go=key=>{close(false);configure(key);};
  const clear=()=>{setDraft(profile?{once:draft.once}:{});setMissing('');};
  return <>
    <header>{t('检索设置')}
      <button data-kb="reset-search" onClick={clear} title={t('恢复默认')}><RotateCcw size={13}/>{t('重置')}</button>
    </header>
    <div className="kb-settings-body">
      <Caption name="检索方式"/>
      <Segments label="检索方式" options={modes} selected={models.length?wanted:'keyword'}
        choose={mode=>{
          if(mode!=='keyword'&&!models.length){setMissing('embedding');return;}
          setMissing('');update({mode});
        }}/>
      {models.length>0&&wanted!=='keyword'&&<div className="kb-models">
        <Caption name="向量模型"/>{models.map((m,i)=><ModelLine key={i} model={m}/>)}
        {!available&&<small>{t('索引尚未就绪，暂用关键词检索')}</small>}
      </div>}
      {missing==='embedding'&&<div className="kb-hint" role="alert">{t(keywordOnly?'此知识库仅使用关键词':'尚未配置向量模型')}
        <div><button onClick={()=>{setMissing('');update({mode:'keyword'});}}>{t('继续使用关键词')}</button>
          <button data-kb="configure-models" onClick={()=>go(keywordOnly?'retrieval':'models')}>{t(keywordOnly?'检索设置':'配置模型')}<ArrowUpRight size={14}/></button></div>
      </div>}
      <hr/>
      <Caption name="重排方式" topic={profile?'重排方式':'重排序'}/>
      {Object.entries({none:'关闭重排',dedicated:'专用模型重排',...(profile&&{ai:'大模型重排'})}).map(([key,label])=>
        <button key={key} className="kb-choice-row" data-kb={key==='ai'?'rerank':key}
          aria-pressed={key===(rank==='dedicated'&&!ranker?'none':rank)}
          onClick={()=>{
            if(key==='dedicated'&&!ranker){setMissing('rank');return;}
            setMissing('');update({localRank:key==='dedicated',rerank:key==='ai'});
          }}>
          <i/><span>{t(label)}
            {key==='dedicated'&&ranker&&<ModelLine model={ranker}/>}
            {key==='ai'&&<small>{profile.model} · {t('额外调用聊天模型')}</small>}
          </span>
          {key==='dedicated'&&ranker&&<small className="kb-recommend">{t('推荐')}</small>}
        </button>)}
      {(missing==='rank'||rank==='dedicated'&&!ranker)&&<div className="kb-hint" role="alert">
        {t('专用重排模型不可用')}<button data-kb="configure-ranker" onClick={()=>go('models')}>{t('配置模型')}<ArrowUpRight size={14}/></button>
      </div>}
      {profile&&<>
      <hr/>
      <div className="kb-switch-line"><Caption name="AI 查询扩展"/>
        <button data-kb="expand" type="button" role="switch" aria-label={t('AI 查询扩展')}
          aria-checked={!!draft.expand} onClick={()=>update({expand:!draft.expand})}><i/></button>
      </div>
      <small>{t('额外调用聊天模型扩展检索词')}</small>
      <small className="kb-endpoint">{t('聊天服务')} · {profile.endpoint}</small>
      <hr/>
      <Caption name="应用范围" topic="检索应用范围"/>
      <Segments label="应用范围" options={{once:'仅本次提问',chat:'当前会话'}} selected={draft.once?'once':'chat'}
        choose={k=>update({once:k==='once'})}/>
      </>}
    </div>
    <footer>
      {profile?<button data-kb="global-search" onClick={()=>go('retrieval')}><SlidersHorizontal size={14}/>{t('全局检索设置')}</button>:<small>{t('仅用于当前搜索')}</small>}
      <button className="btn primary" data-kb="apply-search" onClick={()=>{apply(draft);close();}}>{t('完成')}</button>
    </footer>
  </>;
}

export function summaryLabel(state,value){
  return [t(labels[state.mode]),state.rank==='ai'?t('AI 重排'):state.rank==='dedicated'&&state.ranker?t('专用重排'):'',
    value.expand?t('AI 查询扩展'):''].filter(Boolean).join(' · ');
}

// Only local or explicitly configured retrieval services are available outside chat.
export function SearchControls({value,change,selected,state,disabled,configure}){
  const [open,show]=useState(false),anchor=useRef();
  const close=(focus=true)=>{show(false);if(focus)anchor.current?.focus({preventScroll:true});};
  const models=[...(state.mode==='keyword'?[]:state.models),...(state.rank==='dedicated'&&state.ranker?[state.ranker]:[])];
  return <>
    <button type="button" className="kb-method" data-kb="search-options" ref={anchor} aria-haspopup="dialog"
      aria-expanded={open} disabled={disabled} onClick={()=>show(!open)}
      title={[t('检索设置'),...models.map(x=>x.name+' · '+(x.endpoint||t('本地 CPU')))].join('\n')}>
      <SlidersHorizontal size={14}/>{summaryLabel(state,value)}
    </button>
    {open&&<Popup page="settings" anchor={anchor} close={close}>
      <Settings value={value} selected={selected} apply={change} configure={configure} close={close}/>
    </Popup>}
  </>;
}
