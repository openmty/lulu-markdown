import React from 'react';
import {t} from '../shared/i18n.js';
import {ChevronRight,Check,TriangleAlert} from 'lucide-react';
import MarkdownIt from 'markdown-it';

const renderer=new MarkdownIt({html:false,breaks:true}).disable(['image','link','autolink']);
const plain=renderer.renderer.rules.text;
renderer.renderer.rules.text=(tokens,index,options,env,slf)=>
  plain(tokens,index,options,env,slf).replace(/\[(\d{1,8})\]/g,(_,n)=>
    env.refs[Number(n)-1]?'<button class="kb-cite" data-cite="'+n+'">['+n+']</button>':'');

export function KnowledgeReply({turn,openSource}) {
  const {refs,answer}=turn;
  const ids=new Set([...answer.matchAll(/\[(\d+)\]/g)].map(m=>+m[1]).filter(n=>refs[n-1]));
  const list=ids.size?[...ids]:refs.map((_,i)=>i+1);
  return <>
    <div className="ai-reply" onClick={e=>{
      const n=e.target.closest('[data-cite]')?.dataset.cite;
      if (n&&refs[n-1]) openSource(refs[n-1]);
    }} dangerouslySetInnerHTML={{__html:renderer.render(answer,{refs})}}/>
    {!!refs.length&&<details className="kb-references">
      <summary>{t('参考来源')} · {list.length} / {refs.length}</summary>
      <div>{list.map(i=>{
        const row=refs[i-1];
        return <button key={i} title={row.file+'\n'+row.body.slice(0,360)} onClick={()=>openSource(row)}>
          [{i}] {row.name} · L{row.line}–{row.last}<small>{row.heading||row.body.slice(0,90)}</small>
        </button>;
      })}</div>
    </details>}
    {turn.notice&&<small>{turn.notice}</small>}
  </>;
}

const timing=n=>Number.isFinite(n)?(n>=1000?(n/1000).toFixed(1)+' s':Math.max(0,n).toFixed(1)+' ms'):'';
export function RetrievalTrace({trace}){
  if(!Array.isArray(trace?.steps))return null;
  const steps=trace.steps.filter(s=>typeof s?.label==='string');
  if(!steps.length)return null;
  const warn=steps.some(s=>s.failed||s.partial);
  return <details className="kb-trace" data-warn={warn}>
    <summary><ChevronRight size={14}/>{warn&&<TriangleAlert size={13}/>}
      {t(trace.deep?'已完成深度分析':'已完成知识库检索')} · {timing(trace.ms)}
    </summary>
    <div>{steps.map((s,i)=>{
      const problem=s.failed||s.partial;
      return <div className="kb-step" key={i} data-warn={problem}>
        {problem?<TriangleAlert size={13}/>:<Check size={14}/>}
        <span>{t(s.label)}{problem?' · '+t('已降级'):''}</span>
        <span>{s.count!=null?t('{count} 个片段',{count:s.count}):''}</span>
        <span>{timing(s.ms)}</span>
        {typeof s.model==='string'&&<small>{s.model}</small>}
      </div>;
    })}
    <div className="kb-total">{t('已参考 {files} 篇文档的 {count} 个片段',{files:trace.files,count:trace.chunks})}</div></div>
  </details>;
}
