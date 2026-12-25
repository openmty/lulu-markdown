import React, {useEffect, useRef, useState} from 'react';
import {Check, Plus, Trash2} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {aiTimeouts,minAISeconds,maxAISeconds} from '../shared/ai-timeouts.js';
import {Caption,Help} from './setting-help.js';
import {ChatOptions} from './conversation-settings.js';
import {options,contextDefaults} from '../shared/conversations.js';

const nativeURL = 'http://127.0.0.1:11434';
const compatibleURL = 'https://api.openai.com/v1';
const emptyProfile = () => ({id:crypto.randomUUID(),kind:'ollama',endpoint:nativeURL,model:''});

export function AISettings({config,onSave}) {
  // Choosing a model in a conversation must not silently change the saved default.
  const [form,setForm] = useState(()=>config&&{...config,active:config.defaultProfileId||config.active});
  const [section,select]=useState('model');
  const [busy,setBusy] = useState('');
  const [status,setStatus] = useState(null);
  const [models,setModels] = useState([]);
  const pending = useRef();
  useEffect(() => () => {
    if (pending.current) window.lulu.stopAI(pending.current);
  },[]);
  if (!form) return <p role="alert">{t('请检查 AI 设置')}</p>;
  const {profiles,active,prompts,enabled} = form;
  const profile = profiles.find(p => p.id === active);
  function update(patch) {
    setForm({...form,...patch});
    setStatus(null);
    if (patch.active) setModels([]);
  }
  function edit(patch) {
    if (['kind','endpoint','model'].some(key => key in patch && patch[key] !== profile[key])) {
      patch = {...patch,autoComplete:false,inputPrice:'',outputPrice:''};
    }
    if (patch.endpoint !== undefined && patch.endpoint !== profile.endpoint) {
      setModels([]);
      patch = {...patch, key:'',clearKey:true};
    }
    update({profiles:profiles.map(p => p === profile ? {...p,...patch} : p)});
  }
  function add() {
    const p = emptyProfile();
    update({profiles:[...profiles,p],active:p.id,enabled:true});
  }
  function remove() {
    const rest = profiles.filter(p => p !== profile);
    update({profiles:rest,active:rest[0]?.id ?? '',enabled:!!rest.length && enabled});
  }
  function editPrompt(index,patch) {
    update({prompts:prompts.map((p,i) => i === index ? {...p,...patch} : p)});
  }
  async function request(action) {
    if (busy) return;
    setBusy(action);
    setStatus(null);
    try {
      const id = crypto.randomUUID();
      if (action !== 'save') pending.current = id;
      const result = await window.lulu.ai(action,action === 'save' ? form : {profile,id});
      if (!result.ok) throw Error(result.error || t('请检查 AI 设置'));
      if (action === 'save') {
        const saved=result.config;
        const keepCurrent=saved.active===config.defaultProfileId&&saved.profiles.some(p=>p.id===config.active);
        onSave(keepCurrent?{...saved,active:config.active}:saved);
        return;
      }
      if (action === 'models') {
        setModels(result.models);
        if (!profile.model && result.models.length) edit({model:result.models[0]});
      }
      setStatus({message: action === 'models' ? t('找到 {count} 个模型',{count:result.models.length}) : t('连接成功')});
    } catch (error) {
      setStatus({error:true,message:error.message});
    } finally {
      pending.current = null;
      setBusy('');
    }
  }
  return <form className="ai-settings ai-preferences" onSubmit={e => { e.preventDefault(); request('save'); }}>
    <nav className="chat-tabs" aria-label={t('AI 助手')}>
      {Object.entries({model:'模型服务',chat:'对话',context:'上下文',prompts:'自定义指令'}).map(([id,name])=>
        <button key={id} type="button" disabled={!!busy} data-chat={'config-'+id}
          aria-pressed={section===id} onClick={()=>select(id)}>{t(name)}</button>)}
    </nav>
    <fieldset key={section} disabled={!!busy}>
      {section==='chat'&&<><label className="ai-switch"><input type="checkbox" checked={form.remember}
        onChange={e=>update({remember:e.target.checked,consent:true})}/><Caption name="在本机加密保存完整对话"/></label>
        <ChatOptions value={{...options(),...form.options}} change={fields=>update({options:{...form.options,...fields}})}/></>}
      {section==='context'&&<>
        <ChatOptions context value={{...options(),...form.options}} change={fields=>update({options:{...form.options,...fields}})}/>
        {profile&&<><label className="ai-switch"><input type="checkbox" checked={!!profile.context} onChange={e=>edit({context:e.target.checked?options(form.options,contextDefaults):undefined})}/><span><Caption name="模型独立配置"/> · {profile.model}</span></label>
          {profile.context&&<ChatOptions context value={profile.context} change={fields=>edit({context:{...profile.context,...fields}})}/>}</>}
      </>}
      {section==='model'&&<>
      <label className="ai-switch">
        <input type="checkbox" checked={enabled} data-ai="enable"
          onChange={e => e.target.checked && !profiles.length ? add() : update({enabled:e.target.checked})}/>
        <Caption name="启用 AI 助手"/>
      </label>
      <small>{t('默认关闭。手动请求和已开启的自动补全会访问所选服务。')}</small>
      <label className="ai-switch">
        <input type="checkbox" checked={form.remember} data-ai="remember"
          onChange={e => update({remember:e.target.checked,consent:true})}/>
        <Caption name="在本机加密保存完整对话"/>
      </label>
      <small>{t('关闭保存后保留已有记录。回复可能包含文档原文。')}</small>
      </>}
      {(section==='model'||section==='context')&&(enabled || profile) && <div className="ai-row">
        <select aria-label={t('默认模型')} value={active} data-ai="profiles" onChange={e => update({active:e.target.value})}>
          {profiles.map((p,i) => <option value={p.id} key={p.id}>{i+1}. {p.model || t('新模型')} · {p.endpoint}</option>)}
        </select>
        <Help name="默认模型"/>
        <button type="button" className="btn" disabled={profiles.length >= 20} onClick={add}><Plus size={14}/>{t('新增')}</button>
        <button type="button" className="icon-btn" title={t('删除模型')} onClick={remove}><Trash2 size={16}/></button>
      </div>}
      {section==='model'&&profile && <>
        <div className="ai-profile">
          <label><Caption name="接口类型"/>
            <select data-ai="kind" value={profile.kind} onChange={e => edit({kind:e.target.value,
              endpoint:e.target.value === 'ollama' ? nativeURL : compatibleURL,model:'',key:'',clearKey:true})}>
              <option value="ollama">Ollama</option>
              <option value="compatible">{t('OpenAI 兼容')}</option>
            </select>
          </label>
          <label><Caption name="服务地址"/>
            <input data-ai="endpoint" type="url" required spellCheck={false} value={profile.endpoint}
              onChange={e => edit({endpoint:e.target.value})}/>
          </label>
        </div>
        <small>{profile.kind === 'ollama' ? t('填写 Ollama 根地址。') : t('填写基础地址，例如 http://127.0.0.1:1234/v1。')}</small>
        <label><Caption name="API Key"/>
          <div className="ai-row">
            <input type="password" data-ai="key" autoComplete="new-password" value={profile.key ?? ''}
              placeholder={profile.hasKey && !profile.clearKey ? t('已加密保存，留空保留') : t('可选')}
              onChange={e => edit({key:e.target.value})}/>
            {profile.hasKey && !profile.clearKey && <button type="button" className="btn"
              onClick={() => edit({key:'',clearKey:true})}>{t('移除密钥')}</button>}
          </div>
        </label>
        {profile.hasKey && profile.clearKey && <small>{t('保存后原密钥将被移除。')}</small>}
        <label><Caption name="模型名称"/>
          <div className="ai-row">
            <input data-ai="model" value={profile.model} required list="ai-models" placeholder={t('手动输入或获取模型')}
              onChange={e => edit({model:e.target.value})}/>
            <datalist id="ai-models">{models.map(name => <option key={name} value={name}/>)}</datalist>
            <button disabled={!enabled} className="btn" type="button" data-ai="models" onClick={() => request('models')}>{t('获取模型')}</button>
            <button disabled={!enabled || !profile.model.trim()} className="btn" type="button" data-ai="test" onClick={() => request('test')}>{t('测试连接')}</button>
          </div>
        </label>
        {models.length > 1 && <select aria-label={t('获取模型')} value={profile.model}
          onChange={e => edit({model:e.target.value})}>
          {!models.includes(profile.model) && <option value={profile.model}>{profile.model}</option>}
          {models.map(name => <option key={name}>{name}</option>)}
        </select>}
        <small>{t('测试会发送一条简短消息，服务商可能计费。密钥由系统加密保存。')}</small>
        <div className="ai-profile ai-rates">
          {Object.entries(aiTimeouts).map(([key,value]) => <label key={key}>
            <Caption name={key === 'firstSeconds' ? '首次响应超时（秒）' : '输出中断超时（秒）'}/>
            <input type="number" data-ai={key} min={minAISeconds} max={maxAISeconds} required
              value={profile[key] ?? value} onChange={e => edit({[key]:e.target.value})}/>
          </label>)}
        </div>
        <small>{t('用于对话、审阅和图表修改。收到思考或正文后开始计时，每次新输出都会重新计时。')}</small>
        <label className="ai-switch">
          <input type="checkbox" data-ai="auto" checked={!!profile.autoComplete}
            onChange={e => edit({autoComplete:e.target.checked})}/>
          <Caption name="为此模型开启自动补全"/>
        </label>
        <small>{t('开启后，停笔时会自动发送光标前 1200 字和后 200 字，可能计费。手动补全请按 Alt + 反斜杠。')}</small>
        <div className="ai-profile ai-rates">
          {['inputPrice','outputPrice'].map((key,i) => <label key={key}>
            <Caption name={i ? '输出单价' : '输入单价'}/>
            <input type="number" data-ai={key} min="0" max="1000000" step="any" placeholder={t('可选')}
              value={profile[key] ?? ''} onChange={e => edit({[key]:e.target.value})}/>
          </label>)}
        </div>
        <small>{t('每百万 Token 的美元价格。填写两项后显示预估费用，实际费用以服务商账单为准。')}</small>
      </>}
      {(section==='model'||section==='prompts')&&<><div className="ai-row">
        <strong><Caption name="自定义指令"/></strong>
        <button type="button" className="btn" data-ai="add-prompt" disabled={prompts.length >= 50}
          onClick={() => update({prompts:[...prompts,{name:'',text:''}]})}><Plus size={14}/>{t('新增')}</button>
      </div>
      {(section==='prompts'||prompts.length > 0) && <small>{t('用 {{input}} 代表补充要求。选区或全文由发送范围决定。')}</small>}
      {prompts.map((p,i) => <div key={i} className="ai-template">
        <div className="ai-row">
          <input required maxLength={60} placeholder={t('指令名称')} value={p.name} onChange={e => editPrompt(i,{name:e.target.value})}/>
          <Help name="指令名称"/>
          <button className="icon-btn" type="button" title={t('删除指令')}
            onClick={() => update({prompts:prompts.filter(item => item !== p)})}><Trash2 size={15}/></button>
        </div>
        <label><Caption name="输入指令"/><textarea required maxLength={4000} rows={3} placeholder={t('输入指令')} value={p.text} onChange={e => editPrompt(i,{text:e.target.value})}/></label>
      </div>)}
      </>}
    </fieldset>
    <div className="ai-row ai-settings-footer">
      <span role={status?.error ? 'alert' : 'status'}>{busy ? t('处理中…') : status?.message}</span>
      {busy && busy !== 'save' ? <button type="button" className="btn" onClick={() => window.lulu.stopAI(pending.current)}>{t('停止')}</button>
      : <button type="submit" data-ai="save" className="btn primary" disabled={!!busy}><Check size={16}/>{t('保存')}</button>}
    </div>
  </form>;
}
