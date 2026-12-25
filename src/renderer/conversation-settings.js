import React,{useState} from 'react';
import {Brain,Check,Plus,Trash2,Pencil} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {Caption,Help} from './setting-help.js';
import {basename,contextDefaults,modelKey,ranges,isPrivate} from '../shared/conversations.js';

export const types={free:'未关联',document:'关联文档',workspace:'关联工作区',private:'临时对话'};
const scopes={global:'全局',workspace:'工作区',document:'当前文档',session:'当前会话'};
const categories=['个人偏好','写作风格','输出格式','业务背景','项目约束','技术规范','专业术语','已确认决策','禁止事项','其他'];
export function Choice({name,label,value,items,change}) {
  return <label><Caption name={label}/><select data-chat={name} value={value} onChange={e=>change(e.target.value)}>
    {Object.entries(items).map(([key,text])=><option key={key} value={key}>{t(text)}</option>)}
  </select></label>;
}
export function Toggle({name,label,checked,change,help=true}) {
  return <label className="ai-switch"><input data-chat={name} type="checkbox" checked={!!checked} onChange={e=>change(e.target.checked)}/>{help?<Caption name={label}/>:label}</label>;
}
export function ChatOptions({value:p,change,context=false}) {
  const number=(key,label)=><label><Caption name={label}/><input required data-chat={key} type="number" min={ranges[key][0]} max={ranges[key][1]}
    value={p[key]} onChange={e=>change({[key]:e.target.value})}/></label>;
  const select=(key,label,items)=><Choice name={key} label={label} value={p[key]} items={items} change={v=>change({[key]:v})}/>;
  const toggle=(key,label)=><Toggle name={key} label={label} checked={p[key]} change={v=>change({[key]:v})}/>;
  if(context)return <>
    <div className="ai-profile ai-rates">
      {number('rounds','上下文轮数')}{number('window','上下文窗口')}
      {number('reserve','输出预留')}{number('historyPercent','历史占比上限 (%)')}
      {number('memoryPercent','记忆占比上限 (%)')}{number('threshold','压缩阈值 (%)')}
      {number('summaryLimit','摘要长度上限')}{select('compression','上下文压缩',{off:'关闭',local:'本地规则',ai:'AI 智能压缩'})}
    </div>
    <small>{t('0 轮不携带历史问答或摘要。AI 压缩会调用当前模型，可能计费。')}</small>
    <div className="ai-row">{[0,3,6,10,20,50].map(n=><button key={n} className="btn" type="button" onClick={()=>change({rounds:n})}>{n}</button>)}
      <button type="button" className="btn" onClick={()=>change(contextDefaults)}>{t('恢复默认')}</button></div>
  </>;
  return <>
    <div className="ai-profile ai-rates">
      {select('follow','切换文档',{hint:'智能提示',stay:'保持当前会话',follow:'自动跟随文档'})}
      {select('start','新对话自动关联',{document:'当前文档',workspace:'所在工作区',none:'不自动关联'})}
      {select('title','会话标题',{manual:'手动',local:'本地规则',ai:'AI 智能生成'})}
      {select('attachments','附件',{none:'仅问答',reference:'附件引用',snapshot:'附件快照'})}
      {select('retention','保留时间',{0:'永久保留',7:'7 天',30:'30 天',90:'90 天',180:'180 天'})}
      {number('trash','回收站保留（天）')}{number('quota','空间上限（MB）')}
    </div>
    {toggle('resume','启动时恢复上次会话')}{toggle('cross','允许跨模型继续对话')}
    {toggle('clean','自动清理')}{toggle('background','允许后台智能压缩')}
    {toggle('keepThinking','保存服务返回的思考内容')}
    <small>{t('智能标题和压缩使用当前服务，可能计费。关闭保存后保留已有记录。')}</small>
  </>;
}
export function MemorySettings({c}) {
  const [edit,setEdit]=useState(c.memoryTarget);
  const [filter,setFilter]=useState('all'),[query,search]=useState('');
  const [picked,pick]=useState([]),[conflict,setConflict]=useState(null);
  const [pref,update]=useState(c.p);
  const [notice,report]=useState('');
  React.useEffect(()=>{c.setMemoryTarget(null);},[]);
  async function savePref(fields) {
    const next={...pref,...fields};
    const r=await window.lulu.ai('save',{...c.config,active:c.config.defaultProfileId||c.config.active,options:next});
    if(!r.ok)return report(r.error);
    update(next);c.setAI({...r.config,active:c.config.active});report(t('已保存'));
  }
  const list=c.memories.filter(m=>(filter==='all'||m.scope===filter||filter==='pending'&&(m.suggest||m.locked))&&
    m.text.toLowerCase().includes(query.toLowerCase()));
  function save(replace=false) {
    const now=Date.now(),m={id:crypto.randomUUID(),scope:'global',on:true,priority:1,category:0,...edit,
      text:edit.text.trim(),auto:false,locked:false,suggest:false,updated:now};
    if(m.scope==='global')m.link='';
    if(!m.text||m.scope!=='global'&&!m.link)return;
    const other=c.memories.find(x=>m.id!==x.id&&x.scope===m.scope&&x.link===m.link&&
      (x.text===m.text||x.category===m.category&&x.on&&m.category!==9));
    if(other&&!conflict){setConflict(other);return;}
    c.mutate([m],replace&&conflict?[conflict.id]:[]);
    setEdit(null);setConflict(null);
  }
  if(edit) {
    const form={scope:'global',on:true,priority:1,category:0,text:'',...edit};
    const patch=fields=>{setEdit({...form,...fields});setConflict(null);};
    const links={session:c.sessions.filter(s=>!isPrivate(s)&&!s.deleted).map(s=>[s.id,s.title||t('当前会话')]),
      document:c.documents.map(d=>[d.path,d.name]),workspace:c.workspaces.map(w=>[w.rootPath,w.name])}[form.scope];
    if(links&&form.link&&!links.some(([id])=>id===form.link))links.push([form.link,basename(form.link)]);
    return <form className="ai-settings memory-edit" onSubmit={e=>{e.preventDefault();save();}}><fieldset>
      <label><Caption name="记忆内容"/><textarea data-chat="memory-text" required autoFocus rows={4} maxLength={2000} value={form.text} onChange={e=>patch({text:e.target.value})}/></label>
      <div className="ai-profile ai-rates">
        <Choice name="memory-scope" label="作用范围" value={form.scope} items={scopes} change={scope=>patch({scope,link:scope==='session'?c.active:scope==='document'?c.doc?.path:scope==='workspace'?c.space:''})}/>
        {links&&<label><Caption name="关联对象"/><select value={form.link||''} required onChange={e=>patch({link:e.target.value})}>
          <option value="">—</option>{links.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
        <Choice label="分类" value={form.category} items={categories} change={n=>patch({category:+n})}/>
        <Choice label="优先级" value={form.priority} items={['低','中','高']} change={n=>patch({priority:+n})}/>
        <label><Caption name="有效期"/><input type="date" value={form.until?new Date(form.until-1).toLocaleDateString('sv-SE'):''}
          onChange={e=>patch({until:e.target.value?new Date(e.target.value+'T23:59:59').getTime()+1:0})}/></label>
      </div>
      <div className="ai-row">{[7,30,90,0].map(n=><button className="btn" key={n} type="button" onClick={()=>patch({until:n?Date.now()+n*86400000:0})}>{t(n?n+' 天':'永久保留')}</button>)}</div>
      <Toggle label="启用" checked={form.on} change={on=>patch({on})}/>
      <Toggle label="优先携带" checked={form.always} change={always=>patch({always})}/>
      <strong><Caption name="允许的模型（留空为全部）"/></strong>
      {c.config.profiles.map(p=>{
        const key=modelKey(p),items=form.models||[];
        return <Toggle help={false} key={p.id} label={p.model+' · '+p.endpoint} checked={items.includes(key)}
          change={on=>patch({models:on?[...items,key]:items.filter(k=>k!==key)})}/>;
      })}
      {conflict&&<div className="chat-note">{t('发现相同范围的相关记忆')}<p>{conflict.text}</p>
        <button type="button" className="btn" onClick={()=>save(true)}>{t('替换')}</button></div>}
      <div className="ai-row"><button className="btn" type="button" onClick={()=>{setEdit(null);setConflict(null);}}>{t('取消')}</button>
        <button className="btn primary" data-chat="save-memory"><Check size={14}/>{t(conflict?'同时保留':'保存记忆')}</button></div>
    </fieldset></form>;
  }
  return <div className="ai-settings chat-memory"><fieldset>
    <Toggle label="启用 AI 记忆" checked={pref.memory} change={memory=>savePref({memory})}/>
    <Choice name="memory-mode" label="记忆模式" value={pref.mode} items={{manual:'仅手动记忆',suggest:'智能建议',auto:'自动记忆'}} change={mode=>savePref({mode})}/>
    <small>{notice||t('只分析你的提问。请勿保存密钥或敏感资料。')}</small>
    <div className="ai-row"><select aria-label={t('筛选记忆')} value={filter} onChange={e=>setFilter(e.target.value)}>{Object.entries({all:'全部',...scopes,pending:'待确认'}).map(([key,v])=><option key={key} value={key}>{t(v)}</option>)}</select>
      <Help name="筛选记忆"/>
      <input type="search" value={query} placeholder={t('搜索记忆')} onChange={e=>search(e.target.value)}/>
      <Help name="搜索记忆"/>
      <button className="btn primary" data-chat="add-memory" onClick={()=>setEdit({})}><Plus size={14}/>{t('添加记忆')}</button></div>
    {picked.length>0&&<div className="ai-row">
      <button className="btn" onClick={()=>{c.mutate(c.memories.filter(m=>picked.includes(m.id)).map(m=>({...m,on:false,updated:Date.now()})));pick([]);}}>{t('停用')}</button>
      <button className="btn" onClick={()=>{if(confirm(t('删除所选记忆并清除旧摘要？'))){c.forget(picked);pick([]);}}}>{t('删除')} ({picked.length})</button>
    </div>}
    {list.map(m=><article className="memory-card" key={m.id}>
      <input type="checkbox" checked={picked.includes(m.id)} onChange={e=>pick(e.target.checked?[...picked,m.id]:picked.filter(k=>k!==m.id))}/>
      <div>{m.text}<small>{t(scopes[m.scope])} · {t(categories[m.category||0])} · {t(m.locked||m.suggest?'待确认':m.until<Date.now()&&m.until?'已过期':m.on?'启用':'停用')} · {m.uses||0}× {m.lastUsed&&new Date(m.lastUsed).toLocaleDateString()}</small>
      {m.source&&<small>{c.sessions.find(x=>x.id===m.source)?.title}</small>}</div>
      <button className="icon-btn" title={t('编辑')} onClick={()=>setEdit(m)}><Pencil size={15}/></button>
      <button className="icon-btn" title={t('删除')} onClick={()=>confirm(t('删除所选记忆并清除旧摘要？'))&&c.forget([m.id])}><Trash2 size={15}/></button>
    </article>)}
    {!list.length&&<div className="chat-empty"><Brain/>{t('暂无记忆')}</div>}
  </fieldset></div>;
}
