import React,{useEffect,useState,useRef,useMemo} from 'react';
import MarkdownIt from 'markdown-it';
import {ArrowDown,ArrowUp,ArrowLeftRight,Copy,Search,ZoomIn,ZoomOut} from 'lucide-react';
import {imageSyntax} from '../shared/markdown-images.js';
import {formulaSyntax} from '../shared/formulas.js';
import {codeLines} from '../shared/code-style.js';
import {highlightPair,normalize,restoreBlocks} from '../shared/history-diff.js';
import {diagram} from './preview-render.js';
import {t} from '../shared/i18n.js';
import {call,basename} from './history-client.js';
import {label,Modal,sizes} from './history-ui.js';

function key(src) {
  try {src=decodeURIComponent(src);} catch {}
  return src.replaceAll('\\','/').replaceAll('&amp;','&');
}
async function media(v,item) {
  if(!item)return;
  const name=label(v)||t('当前内容');
  try {
    const data=item.url||!item.hash?item:await call(v.id?'media':'currentMedia',{id:v.doc,version:v.id,src:item.src,hash:item.hash});
    return {...data,src:item.src,lines:item.lines,label:name};
  }catch{return {...item,missing:true,label:name};}
}
function render(v,source) {
  const md=new MarkdownIt({html:false}).use(imageSyntax).use(formulaSyntax);
  const esc=md.utils.escapeHtml;
  md.renderer.rules.image=(tokens,i)=>{
    const token=tokens[i],src=token.attrGet('src');
    const index=v.images.findIndex(item=>key(item.src)===key(src));
    const url=/^data:image\//i.test(src)?src:v.images[index]?.url;
    const width=token.attrGet('width');
    const image=url?'src="'+esc(url)+'"':v.images[index]?.hash?'data-archive="'+index+'"':'';
    return image?'<img '+image+' alt="'+esc(token.content)+'"'+(width?' width="'+esc(width)+'"':'')+'>':
      '<span class="herror">'+esc(src)+'</span>';
  };
  md.renderer.rules.fence=(tokens,i)=>{
    const token=tokens[i];
    if(!source&&token.info.trim()==='mermaid') return '<div class="mermaid-diagram" data-src="'+esc(encodeURIComponent(token.content))+'"></div>';
    return '<pre class="hcode">'+codeLines(token).map((line,j)=>'<div data-n="'+(j+1)+'">'+line.map(part=>
      '<span class="hc-'+part.color+'">'+esc(part.text)+'</span>').join('')+'</div>').join('')+'</pre>';
  };
  if(source) return md.renderer.rules.fence([{content:normalize(v.text)+'\n',info:'markdown'}],0);
  return md.render(normalize(v.text)).replace(/<li>\[([xX ])\] /g,(_,flag)=>'<li>'+(flag===' '?'☐ ':'☑ '));
}
export function Preview({v,source,theme,copy,partial,line}) {
  const [progress,step]=useState(null);
  const body=useRef(),[wrap,setWrap]=useState(true),[selection,select]=useState(''),[query,search]=useState('');
  const html=useMemo(()=>({__html:render(v,source)}),[v,source,theme]);
  useEffect(()=>{
    const node=body.current;
    node.scrollTop=0;select('');
    if(source&&line) {
      const dest=node.querySelector('[data-n="'+line+'"]');
      dest?.classList.add('hfound');dest?.scrollIntoView({block:'center'});
    }
    let active=true,done=0;
    const tasks=Array.from(node.querySelectorAll('img,.mermaid-diagram'));
    step(tasks.length?0:null);
    async function load() {
      const urls=new Map();
      for(const el of tasks) {
        if(!active)return;
        try {
          if(el.matches('img')) {
            if(el.hasAttribute('data-archive')) {
              const item=v.images[Number(el.dataset.archive)];
              if(!urls.has(item.hash))urls.set(item.hash,(await media(v,item))?.url);
              if(!active)return;
              if(!urls.get(item.hash))throw Error();
              el.src=urls.get(item.hash);
            }
            await el.decode();
          } else await diagram(el);
        } catch {if(active){el.classList.add('herror');el.alt=t('图片缺失')+' · '+el.alt;}}
        if(active)step(++done===tasks.length?null:Math.floor(done*100/tasks.length));
      }
    }
    load();return ()=>{active=false;};
  },[html,line,source]);
  const find=()=>{
    if(!query) return;
    const node=body.current;
    const matches=[...node.querySelectorAll('.hcode>div,p,li,h1,h2,h3,td')].filter(el=>el.textContent.toLowerCase().includes(query.toLowerCase()));
    const old=node.querySelector('.hfound');
    old?.classList.remove('hfound');
    const hit=matches[(matches.indexOf(old)+1)%matches.length];
    hit?.classList.add('hfound');hit?.scrollIntoView({block:'center'});
  };
  return <>
    <div className="hrow htools">
      <Search size={13}/><input className="hist-find" placeholder={t('搜索')} value={query} onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Enter') find();}}/>
      <button type="button" onClick={find} title={t('下一处')}><ArrowDown size={14}/></button>
      {source&&<button type="button" aria-pressed={wrap} onClick={()=>setWrap(!wrap)}>{t('自动换行')}</button>}
      <i/>
      {selection&&partial&&<button type="button" onClick={()=>partial(selection)}>{t('选择插入位置')}</button>}
      <button type="button" onClick={()=>copy(selection||v.text)}><Copy size={13}/>{t(selection?'复制选区':'复制源码')}</button>
    </div>
    {progress!=null&&<progress value={progress} max={100} aria-label={t('正在加载图片和图表')}/>}
    <article ref={body} className={'hpreview '+(wrap?'':'nowrap')} onMouseUp={()=>select(window.getSelection().toString())}
      onClick={e=>{if(e.target.closest('a'))e.preventDefault();}} dangerouslySetInnerHTML={html}/>
  </>;
}

export function Diff({a,b,swap,restore,report,mini=false}) {
  const [fine,setFine]=useState(true),[sync,setSync]=useState(true),[wrap,setWrap]=useState(true);
  const [expanded,expand]=useState([]);
  const [ignore,spaces]=useState(false),[inline,toggle]=useState(false),[fold,collapse]=useState(false);
  const [result,set]=useState(),[checked,check]=useState([]),[index,go]=useState(0);
  const body=useRef();
  const left=normalize(a.text),right=normalize(b.text);
  useEffect(()=>{
    let active=true;set(null);check([]);go(0);expand([]);
    call('compare',{left,right,ignore}).then(r=>{if(active)set(r);}).catch(report);
    return ()=>{active=false;};
  },[left,right,ignore]);
  const blocks=result?.blocks||[];
  const navigate=n=>{
    if(!blocks.length) return;
    const to=(n+blocks.length)%blocks.length;
    go(to);body.current?.querySelectorAll('[data-change="'+to+'"]').forEach(el=>el.scrollIntoView({block:'center'}));
  };
  useEffect(()=>{
    const handler=e=>{if(e.key==='F7'&&body.current?.offsetWidth&&(mini||!document.querySelector('dialog[open]'))){e.preventDefault();navigate(index+(e.shiftKey?-1:1));}};
    window.addEventListener('keydown',handler);return ()=>window.removeEventListener('keydown',handler);
  },[index,result]);
  const rows=useMemo(()=>{
    if(!result) return [];
    const l=left.split('\n'),r=right.split('\n'),out=[];
    const line=(num,text,kind='')=><div className={'hdline '+kind} data-n={num}>{Array.isArray(text)?text.map(([s,mark],i)=>mark?<mark key={i}>{s}</mark>:s):text}</div>;
    let x=0,y=0;
    function unchanged(end) {
      const start=x;
      if(end>x&&fold&&!expanded.includes(start)) {
        out.push(<button type="button" className="hfold" key={'fold'+x} onClick={()=>expand([...expanded,start])}>··· {end-x} {t('行')} · {t('展开')}</button>);
        y+=end-x;x=end;
      }
      while(x<end) {
        out.push(<div key={'row'+x} className="hdrow">{!inline&&line(x+1,l[x])}{line(y+1,r[y])}</div>);x++;y++;
      }
    }
    blocks.forEach((c,k)=>{
      unchanged(c.x);
      const cells=[];
      for(let n=0;n<Math.max(c.i-c.x,c.j-c.y);n++) {
        const i=c.x+n,j=c.y+n,hasL=i<c.i,hasR=j<c.j;
        const [a,b]=hasL&&hasR&&fine?highlightPair(l[i],r[j]):[l[i],r[j]];
        cells.push(<div key={n} className="hdrow">
          {hasL?line(i+1,a,'hminus'):!inline&&<div/>}
          {hasR?line(j+1,b,'hplus'):!inline&&<div/>}
        </div>);
      }
      out.push(<section key={'block'+k} data-change={k} className={k===index?'hfocus':''}>
        <div className="hrow hblock">@@ −{c.x+1},{c.i-c.x} +{c.y+1},{c.j-c.y}
          <i/>{restore&&<><input type="checkbox" checked={checked.includes(k)} onChange={()=>check(checked.includes(k)?checked.filter(n=>n!==k):[...checked,k])}/>
          <button type="button" onClick={()=>restore(restoreBlocks(left,right,[c]))}>{t('恢复此处')}</button></>}
        </div>{cells}</section>);
      x=c.i;y=c.j;
    });
    unchanged(l.length);
    return out;
  },[left,right,result,inline,fold,index,checked,restore,fine,expanded]);
  const independent=!inline&&!sync;
  return <>
    <div className="hrow htools">
      {!mini&&<button type="button" onClick={swap} title={t('交换两侧')}><ArrowLeftRight size={14}/></button>}
      {!mini&&!inline&&<button type="button" aria-pressed={sync} onClick={()=>setSync(!sync)}>{t('同步滚动')}</button>}
      {!mini&&<button type="button" aria-pressed={fine} onClick={()=>setFine(!fine)}>{t('字符差异')}</button>}
      {!mini&&<button type="button" aria-pressed={wrap} onClick={()=>setWrap(!wrap)}>{t('自动换行')}</button>}
      <button type="button" aria-pressed={inline} onClick={()=>toggle(!inline)}>{t(inline?'行内':'并排')}</button>
      <button type="button" aria-pressed={fold} onClick={()=>{collapse(!fold);expand([]);}}>{t('仅看变化')}</button>
      <button type="button" aria-pressed={ignore} onClick={()=>spaces(!ignore)}>{t('忽略空白')}</button>
      <i/>{restore&&checked.length>0&&<button type="button" onClick={()=>restore(restoreBlocks(left,right,blocks.filter((_,k)=>checked.includes(k))))}>{t('恢复选中')} ({checked.length})</button>}
      <span className="hstats">+{result?.inserted??0} −{result?.deleted??0} {t('字符')}</span>
      <button type="button" onClick={()=>navigate(index-1)} title="Shift+F7"><ArrowUp size={14}/></button>
      {blocks.length?index+1:0}/{blocks.length}
      <button type="button" onClick={()=>navigate(index+1)} title="F7"><ArrowDown size={14}/></button>
    </div>
    {!mini&&<div className="hdnames"><b>{label(a)||t('当前内容')}</b><b>{label(b)||t('当前内容')}</b></div>}
    <div ref={body} className={'hdiff '+(inline?'hinline':independent?'hindependent':'')+(wrap?'':' hnowrap')}>
      {!result?'…':!blocks.length?<div className="hempty">{t('内容相同')}</div>:independent?<><div className="hleft">{rows}</div><div className="hright">{rows}</div></>:rows}
    </div>
  </>;
}


function ImageViewer({pair,close,save,restore}) {
  const [scale,zoom]=useState([1,1]),[pos,move]=useState([[0,0],[0,0]]),[fit,resize]=useState(true);
  const [sync,link]=useState(true),[side,choose]=useState(0);
  const drag=useRef();
  const adjust=f=>zoom(prev=>prev.map((value,k)=>sync||k===side?Math.min(12,Math.max(.2,value*f)):value));
  return <Modal title="图片对比" close={close}>
    <div className="hrow">
      <button type="button" onClick={()=>adjust(1/1.2)}><ZoomOut size={15}/></button>
      {Math.round(scale[side]*100)}%<button type="button" onClick={()=>adjust(1.2)}><ZoomIn size={15}/></button>
      <button type="button" onClick={()=>{zoom([1,1]);move([[0,0],[0,0]]);resize(!fit);}}>{t(fit?'原始大小':'适应窗口')}</button>
      <label><input type="checkbox" checked={sync} onChange={()=>{if(!sync){zoom([scale[side],scale[side]]);move([pos[side],pos[side]]);}link(!sync);}}/>{t('同步缩放')}</label><i/>
      {pair[0]?.url&&<button type="button" onClick={()=>save(pair[0])}>{t('另存为')}</button>}
      {pair[0]?.url&&restore&&<button type="button" onClick={()=>{close();restore(pair[0],false);}}>{t('恢复图片')}</button>}
    </div>
    <div className="hdnames">{pair.map((i,k)=><span key={k}>{i?.label||'—'} · {i?.src}</span>)}</div>
    <div className="hpair">
      {pair.map((i,k)=><div key={k} className={!sync&&side===k?'hfound':''}
        onPointerDown={e=>{choose(k);e.currentTarget.setPointerCapture(e.pointerId);drag.current=[e.clientX-pos[k][0],e.clientY-pos[k][1]];}}
        onPointerMove={e=>{if(e.buttons&&drag.current)move(pos.map((p,j)=>sync||j===k?[e.clientX-drag.current[0],e.clientY-drag.current[1]]:p));}}
        onPointerUp={()=>{drag.current=null;}}>
        {i?.url?<img draggable={false} src={i.url} style={{maxWidth:fit?'100%':'none',maxHeight:fit?'100%':'none',transform:'translate('+pos[k][0]+'px,'+pos[k][1]+'px) scale('+scale[k]+')'}}/>:'—'}
      </div>)}
    </div>
  </Modal>;
}

function ImageCard({v,other,src,locate,save,restore,view}) {
  const first=v.images.find(i=>i.src===src),second=other?.images.find(i=>i.src===src);
  const ref=useRef(),[pair,loaded]=useState([]);
  const [a,b]=pair,i=a||b||first||second;
  useEffect(()=>{
    let active=true;
    loaded([]);
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting))return;
      observer.disconnect();
      Promise.all([media(v,first),media(other,second)]).then(items=>{if(active)loaded(items);});
    },{rootMargin:'250px'});
    observer.observe(ref.current);return ()=>{active=false;observer.disconnect();};
  },[first,second]);
  const state=i.remote?'仅保存网址':i.missing||b?.missing?'图片缺失':!other?'':!first?'新增':!second?'已删除':second.hash!==first.hash?'图片变更':'相同';
  return <div ref={ref} className="himage" data-change={!first?'added':other&&!second?'removed':second?.hash!==first.hash?'changed':''}>
    <button type="button" onClick={()=>view(pair)} disabled={!a?.url&&!b?.url} className="hthumb" title={t('图片对比')}>
      {i.url?<img src={i.url} onLoad={e=>{const img=e.target;img.nextElementSibling.textContent=img.naturalWidth+' × '+img.naturalHeight;}}/>:'—'}<small/>
    </button>
    <strong title={src}>{basename(src)}</strong><small>{src}</small>
    <small>{i.ext?.toUpperCase()} {sizes(i.size)} · {t(state)}</small>
    <div className="hrow">
      {first?.lines.map(n=><button className="hline" key={n} onClick={()=>locate(n)}>L{n}</button>)}
      {a?.url&&<button type="button" onClick={()=>save(a)}>{t('另存为')}</button>}
      {a?.url&&restore&&<button type="button" onClick={()=>restore(a,false)}>{t('恢复图片')}</button>}
      {(i.missing||b?.missing)&&restore&&<button type="button" onClick={()=>restore(i,true)}>{t('重新关联')}</button>}
    </div>
  </div>;
}
export function Images({v,other,restore,save,locate}) {
  const [pair,view]=useState();
  const srcs=[...new Set([...v.images,...(other?.images||[])].map(i=>i.src))];
  return <div className="hgrid">
    {!srcs.length&&<div className="hempty">{t('没有图片')}</div>}
    {srcs.map(src=><ImageCard key={src} {...{v,other,restore,save,locate,view,src}}/>)}
    {pair&&<ImageViewer {...{pair,save,restore}} close={()=>view(null)}/>}
  </div>;
}
