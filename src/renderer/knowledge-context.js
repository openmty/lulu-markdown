import React from 'react';
import {t} from '../shared/i18n.js';
import {useLibraries} from './knowledge.js';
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
    <details className="kb-references">
      <summary>{t('参考来源')} · {list.length} / {refs.length}</summary>
      <div>{list.map(i=>{
        const row=refs[i-1];
        return <button key={i} title={row.file+'\n'+row.body.slice(0,360)} onClick={()=>openSource(row)}>
          [{i}] {row.name} · L{row.line}–{row.last}<small>{row.heading||row.body.slice(0,90)}</small>
        </button>;
      })}</div>
    </details>
    {turn.notice&&<small>{turn.notice}</small>}
  </>;
}

export function KnowledgeOptions({value,change,disabled,openLibrary,endpoint}) {
  const {items,error,ready}=useLibraries(true);
  const selected=items.filter(item=>value.ids.includes(item.id));
  const [expanded,setExpanded]=React.useState(!value.ids.length);
  React.useEffect(()=>{
    if (!ready||disabled||selected.length===value.ids.length) return;
    change({...value,ids:selected.map(item=>item.id)});
    if (!selected.length) setExpanded(true);
  },[items,ready,disabled,value,change]);
  return <details className="kb-options" open={expanded} onToggle={e=>setExpanded(e.currentTarget.open)}>
    <summary>{selected.map(x=>x.name).join(' · ')||t('请先选择知识库')} · {t(value.deep?'深度分析':'知识问答')}</summary>
    <fieldset disabled={disabled}>
      {items.map(item=><label key={item.id}><input type="checkbox" data-kb="select" value={item.id}
        checked={value.ids.includes(item.id)} onChange={e=>change({...value,ids:e.target.checked?[...value.ids,item.id]:value.ids.filter(id=>id!==item.id)})}/>
        {item.name} · {t('{count} 篇文档',{count:item.files})}</label>)}
      <button className="btn" data-kb="manage" onClick={openLibrary}>{t('管理知识库')}</button>
    </fieldset>
    {error&&<small>{error}</small>}
    <div>{Object.entries({expand:'AI 查询扩展',rerank:'AI 重排',deep:'深度分析'}).map(([key,label])=>
      <label key={key}><input type="checkbox" data-kb={key} checked={!!value[key]}
        disabled={disabled||(key!=='deep'&&value.deep)}
        onChange={e=>change({...value,[key]:e.target.checked})}/>{t(label)}</label>)}</div>
    <small>{t('扩展与重排会额外调用当前模型。深度分析将分批读取所有已索引文档。')}</small>
    <small>{endpoint}</small>
  </details>;
}
