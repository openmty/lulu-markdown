import React,{useEffect,useState} from 'react';
import {Brain,ChevronRight,History,RotateCcw,Settings2} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {isPrivate} from '../shared/conversations.js';
import {citedText,projectOf,realm,visible,scopeFor,pending,valid,reusable,inactive} from '../shared/memory.js';
import {Toggle} from './conversation-settings.js';

export function MemorySwitches({c}){
  const s=c.session;
  if(!c.p.memory||isPrivate(s))return null;
  const styles=c.memories.filter(m=>m.style&&visible(m,scopeFor(c),c.p));
  return <details className="mem-fold"  data-memory="session">
    <summary><Brain size={15}/>{t('记忆设置')}<ChevronRight size={14}/></summary>
    {['readMemory','writeMemory'].map((k,i)=><Toggle key={k} name={k} label={i?'允许生成新记忆':'使用已有记忆'} checked={s[k]!==false} change={v=>c.patch(s.id,{[k]:v})}/>)}
    {styles.length>0&&<label>{t('写作风格')}<select data-memory="select-style" value={s.styleId||''}
      onChange={e=>c.patch(s.id,{styleId:e.target.value})}>
      <option value="">{t('自动')}</option>{styles.map(m=><option key={m.id} value={m.id}>{m.style}</option>)}
    </select></label>}
    <button className="btn" onClick={()=>c.patch(s.id,{readMemory:undefined,writeMemory:undefined,styleId:undefined})}>{t('恢复全局设置')}</button>
  </details>;
}
export function LocalMemory({c}){
  const [input,setInput]=useState('');
  const composer=React.useRef(null);
  if(!c.ready||!c.p.memory||isPrivate(c.session))return null;
  return <div className="mem-local">
    <MemoryCommands c={c} input={input} setInput={setInput} composer={composer}/>
    <input type="text" data-memory="local" ref={composer} value={input} onChange={e=>setInput(e.target.value)}
      placeholder="/memory" aria-label={t('AI 记忆')}/>
    <button className="btn" onClick={()=>c.manageMemory()}>{t('管理记忆')}</button>
  </div>;
}
export function MemoryCommands({c,input,setInput,composer}){
  const [idx,select]=useState(0);
  const s=c.session,shown=/^\/(memory|memories|记忆)$/i.test(input.trim())&&c.p.memory&&!s?.imported&&!isPrivate(s);
  const actions=[
    ['AI 对你的了解',()=>c.manageMemory({filter:'profile'})],
    ['添加记忆',()=>c.editMemory({project:projectOf(c),boundary:realm(c)})],
    ['管理全部记忆',()=>c.manageMemory()],
    ...s?[['使用已有记忆',()=>c.patch(s.id,{readMemory:s.readMemory===false}),s.readMemory!==false],
    ['允许生成新记忆',()=>c.patch(s.id,{writeMemory:s.writeMemory===false}),s.writeMemory!==false],
    ['新建临时对话',()=>c.create({type:'private'})]]:[],
  ];
  function choose(i){setInput('');select(0);actions[i%actions.length][1]();}
  useEffect(()=>{
    if(!shown)return;
    const key=e=>{
      if(e.target!==composer.current||e.isComposing)return;
      if(!['Escape','Enter','ArrowDown','ArrowUp'].includes(e.key))return;
      e.stopPropagation();e.preventDefault();
      if(e.key==='Escape'){setInput('');select(0);}
      else if(e.key==='Enter')choose(idx);
      else select(v=>(v+(e.key==='ArrowDown'?1:actions.length-1))%actions.length);
    };
    window.addEventListener('keydown',key,true);
    return ()=>window.removeEventListener('keydown',key,true);
  });
  return shown&&<div className="mem-menu" role="menu">
    {actions.map(([label,fn,on],i)=><button type="button" key={label} role="menuitem" className={i===idx?'picked':''} onClick={()=>choose(i)}>{t(label)}{on&&' ✓'}</button>)}
  </div>;
}
export function MemoryNotices({c}){
  const {auth,answerAuth,notice,notify,undo,prefs}=c.memory;
  const s=c.session,[always,save]=useState(false);
  const [shown,dismiss]=useState(true);
  const edit=id=>c.manageMemory({dialog:'detail',id,filter:'all'});
  const current=notice&&c.memories.find(m=>m.id===notice.id);
  const old=c.sessions.some(x=>!inactive(x)&&x.writeMemory!==false&&x.turns.some(t=>t.indexed===undefined&&!t.noRecall));
  useEffect(()=>save(false),[auth]);
  if(auth)return <section role="dialog" className="chat-note mem-auth" data-memory="auth">
    <b>{t('允许当前模型使用 AI 记忆？')}</b>
    <small>{auth.profile.model} · {auth.profile.endpoint}</small>
    <details><summary>{t('查看发送内容')} · {auth.items.length}</summary>
      {auth.items.map(m=><p key={m.id}>{m.text}</p>)}</details>
    <label><input type="checkbox" checked={always} onChange={e=>save(e.target.checked)}/>{t('记住本次选择')}</label>
    <div className="chat-actions">
      <button className="btn" onClick={()=>answerAuth(null,false)}>{t('取消')}</button>
      <button className="btn" onClick={()=>answerAuth(false,always)}>{t('不使用记忆发送')}</button>
      <button className="btn primary" data-memory="allow" onClick={()=>answerAuth(true,always)}>{t('允许')}</button>
    </div>
  </section>;
  if(!c.p.memory||isPrivate(s))return null;
  if(s.readMemory===false||s.writeMemory===false)return <button className="mem-line" onClick={()=>c.setPanel('menu')}>
    <Settings2 size={14}/>{[s.readMemory===false?t('不使用已有记忆'):'',s.writeMemory===false?t('不生成新记忆'):''].filter(Boolean).join(' · ')}</button>;
  if(current&&pending(current)&&notice.session===s.id&&c.p.display!=='quiet')return <div className="chat-note">
    <strong>{t(current.conflict?'需要确认一条记忆':'建议保存记忆')}</strong>
    <p>{current.text}</p>
    <div className="chat-actions">
      <button className="mem-link" onClick={()=>{c.forget([current.id]);notify(null);}}>{t('忽略')}</button>
      <button className="mem-link" onClick={()=>edit(current.id)}>{t('查看')}</button>
      {!current.conflict&&<>
        <button className="btn" onClick={()=>c.editMemory(current)}>{t('编辑后保存')}</button>
        <button className="btn primary" data-memory="accept" onClick={()=>c.memory.store({...current,auto:false,confirmed:true,origin:'accepted',suggest:false,updated:Date.now()},current)}>{t('记住')}</button>
      </>}
    </div>
  </div>;
  if(current&&notice.session===s.id&&c.p.display!=='quiet')return <div className="mem-line" role="status">
    <Brain size={14}/>{t(pending(current)?'建议保存记忆':'已更新记忆')}
    <button data-memory="view" onClick={()=>edit(current.id)}>{t('查看')}</button>
    <button onClick={undo}>{t('撤销')}</button><button aria-label={t('关闭')} onClick={()=>notify(null)}>×</button>
  </div>;
  if(!s.turns.length&&shown&&c.config.consent&&(!c.p.intro||old&&!c.p.legacyPrompt))return <div className="chat-note mem-intro">
    <small>{t('记忆保存在本机，仅向授权服务提供相关内容。')}</small>
    {old&&<small>{t('对话历史')} · {c.sessions.filter(x=>!inactive(x)).length}　{t('已保存的记忆')} · {c.memories.length}</small>}
    <div className="chat-actions"><button className="mem-link" onClick={()=>{if(old){void prefs({intro:true,legacyPrompt:true});c.manageMemory({dialog:'organize'});}else c.setPage('memory');}}>{t(old?'整理历史对话':'记忆设置')}</button>
      <button className="mem-link" onClick={()=>{dismiss(false);void prefs({intro:true,legacyPrompt:true});}}>{t('知道了')}</button></div>
  </div>;
  return null;
}
export function MemoryTrace({c,turn,retry,children}){
  if(c.p.display!=='both'||!c.p.memory||isPrivate(c.session)||!turn.memory?.length&&!turn.recall?.length)return children;
  const records=(turn.memory||[]).flatMap(id=>{
    const m=c.memories.find(item=>item.id===id&&valid(item));
    const text=m&&citedText(m,turn.memoryAt||turn.time);
    return text?[{id,text}]:[];
  });
  const history=(turn.recall||[]).filter(r=>c.sessions.some(s=>s.id===r.source&&!inactive(s)&&s.turns.some(t=>t.id===r.turnId&&reusable(t))));
  const count=records.length+history.length;
  if(!count)return children;
  return <details className="mem-trace">
    <summary><Brain size={14}/>{t('已参考 {count} 条记忆',{count:records.length})}{history.length?' · '+t('对话历史')+' '+new Set(history.map(r=>r.source)).size:''}{turn.refs?.length?' · '+t('知识库')+' '+turn.refs.length:''}<ChevronRight size={14}/></summary>
    <section>
      {records.map(m=><div className="mem-line" key={m.id}>
        <button onClick={()=>c.manageMemory({dialog:'detail',id:m.id})}>{m.text}</button>
        <button title={t('编辑')} onClick={()=>c.editMemory(m)}>{t('编辑')}</button>
        <button title={t('忘记')} onClick={()=>c.manageMemory({dialog:'forget',ids:[m.id]})}>{t('忘记')}</button>
        {retry&&<button title={t('本次忽略并重新生成')} onClick={()=>retry([m.id])}><RotateCcw size={14}/></button>}
      </div>)}
      {history.map(({source,turnId})=>{
        const s=c.sessions.find(x=>x.id===source);
        return <div key={source+turnId} className="mem-line"><History size={14}/>
          <button onClick={()=>c.open(s,true,turnId)}>{s.title}</button>
          {retry&&<button title={t('本次忽略并重新生成')} onClick={()=>retry(['h_'+source+'_'+turnId])}><RotateCcw size={14}/></button>}
        </div>;
      })}
      {turn.memoryInfo&&<small>{t(turn.memoryInfo.method)} · {turn.memoryInfo.ranked?t('专用重排')+' · ':''}{turn.memoryInfo.ms} ms · ≈{turn.memoryInfo.tokens} Token</small>}
      {children}
      <button className="mem-link" onClick={()=>c.manageMemory()}>{t('管理全部记忆')}</button>
    </section>
  </details>;
}