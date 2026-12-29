import React from 'react';
import {t} from '../shared/i18n.js';
import {Caption} from './setting-help.js';
import {contextDefaults,ranges} from '../shared/conversations.js';

export const types={free:'未关联',document:'关联文档',workspace:'关联工作区',private:'临时对话'};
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
