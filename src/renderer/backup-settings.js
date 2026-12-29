import React,{useEffect,useState} from 'react';
import {ArrowLeft,DatabaseBackup,Download,FileCog,LockKeyhole,Upload,CheckCircle2,LoaderCircle,FolderOpen,MessagesSquare,LibraryBig,PackageOpen} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {Caption} from './setting-help.js';
import {usage} from './use-memory.js';
import {sizes} from './history-storage.js';
import {savePreferences} from './preferences.js';

export const configurationTip='包含语言、皮肤、AI 模型与密钥、提示词、对话与记忆设置、网络与隐私、历史规则及排除列表。';
export const historyTip='包含全部文档的历史正文、图片快照、草稿、星标、备注、单文件规则和回收站。';
export const migrationTip='换电脑时选择「全部迁移」。导入时选择恢复位置，应用会新建目录，并更新历史、会话、记忆和知识库中的文件路径。';
export const filesTip='包含工作区目录、普通文件、空目录和临时 Markdown 文件。跳过符号链接和备份文件。';
export const chatsTip='包含当前及已保存的会话、历史、记忆、摘要、分支、统计和已保存的附件。临时对话除外。';
export const indexTip='包含知识库、文档片段、大纲和摘要。单独导入后可搜索快照，重新指定来源可恢复同步。';
export const passwordTip='备份文件使用密码加密。请单独保存密码，遗失后无法找回。';
const groups={
  all:{name:'全部迁移',icon:PackageOpen,tip:'一份加密备份，包含以下五类数据。',help:'将替换本机设置，合并历史和聊天记录，并将工作区恢复到新目录。'},
  files:{name:'原文件与工作区',icon:FolderOpen,tip:filesTip,help:migrationTip},
  settings:{name:'全局配置',icon:FileCog,tip:configurationTip,help:'将替换本机设置和 AI 配置，保留已有的文件排除规则。聊天记录不随配置迁移。'},
  history:{name:'全部历史版本',icon:DatabaseBackup,tip:historyTip,help:'合并历史并跳过重复版本，不会覆盖原文件。'},
  chats:{name:'AI 对话与记忆',icon:MessagesSquare,tip:chatsTip,help:'合并会话和记忆，保留本机记录。导入内容需授权才能用于模型，不含密钥。'},
  knowledge:{name:'知识库索引',icon:LibraryBig,tip:indexTip,help:indexTip},
};
const actions={export:['导出备份',Download],import:['导入备份',Upload]};

export function BackupSettings({c,prefs,data,restored,busy,setBusy,openHistory,backupInput}) {
  const [task,setTask]=useState(null),[result,setResult]=useState(null),[error,fail]=useState('');
  const [assets,setAssets]=useState(null);
  const withAssets=task?.action==='export'&&['all','knowledge'].includes(task.kind);
  useEffect(()=>{
    if(!withAssets)return;
    let current=true;
    Promise.all([window.lulu.knowledge('list'),task.kind==='all'?window.lulu.models('state'):null])
      .then(([libs,models])=>{
        if(!current)return;
        const bytes=models?.value?.installed.filter(m=>m.official).reduce((sum,m)=>sum+m.bytes,0);
        setAssets({vectors:!libs.ok||libs.value.some(l=>l.chunks&&l.retrieval?.ready),bytes});
      }).catch(()=>{if(current)setAssets({vectors:true});});
    return ()=>{current=false;};
  },[task,withAssets]);
  const memory=React.useMemo(()=>task?.action==='export'&&['all','chats'].includes(task.kind)?usage(c.rows):null,[task,c.rows]);
  const count=data.docs.reduce((sum,d)=>sum+d.count,0);
  function select(next) {setAssets(null);setTask(next);setResult(null);fail('');}
  async function submit(event) {
    event.preventDefault();
    const form=event.currentTarget;
    const password=form.elements.password.value;
    if(task.action==='export'&&password!==form.elements.repeat.value) {fail(t('两次输入的密码不一致'));return;}
    if(['settings','all'].includes(task.kind)&&task.action==='import'&&!savePreferences(prefs)) {fail(t('无法保存偏好设置'));return;}
    setBusy(true);fail('');
    try {
      const extra=backupInput(task.kind,task.action);
      const r=await window.lulu.backup(task.kind,task.action,{password,prefs,...extra,
        memoryVectors:!!form.elements.memoryVectors?.checked,chatVectors:!!form.elements.chatVectors?.checked,
        includeModels:!!form.elements.includeModels?.checked,includeVectors:!!form.elements.includeVectors?.checked});
      if(r.canceled)return;
      if(!r.ok)throw Error(r.error);
      if(task.action==='import')await restored(r);
      form.reset();
      setTask(null);setResult(r);
    } catch(e) {fail(e.message||t('备份操作失败，请检查文件、权限和可用空间'));}
    finally {setBusy(false);}
  }
  if(task) {
    const {kind,action}=task;
    const exporting=action==='export';
    const group=groups[kind];
    const [label,Icon]=actions[action];
    return <form className="backup-form" onSubmit={submit} aria-busy={busy}>
      <button className="backup-back" type="button" disabled={busy} onClick={()=>select(null)}><ArrowLeft size={15}/>{t('备份')}</button>
      <h3>{t(group.name)} · {t(label)}</h3>
      <p>{t(exporting?group.tip:group.help)}</p>
      {exporting&&['all','files'].includes(kind)&&<p>{t('备份包括隐藏文件，可能含有敏感信息。请先保存所有修改。')}</p>}
      {exporting&&kind==='all'&&<p>{t(chatsTip)}</p>}
      {['all','settings'].includes(kind)&&<p>{t('检索偏好随配置迁移。外部检索服务需重新授权，服务密钥不导出。')}</p>}
      {memory&&<>
        <small>{t('对话历史')} · {c.sessions.filter(s=>s.type!=='private'&&s.turns.length).length}　{t('写作风格库')} · {c.memories.filter(m=>m.style).length}</small>
        <small>{t('记忆来源、更新记录及排除规则随记忆迁移。')}</small>
        <small>{t('AI 记忆')} · {c.memories.length}　{t('已索引历史对话')} · {memory.indexed}</small>
        {memory.memory>0&&<label className="kb-choice"><input type="checkbox" name="memoryVectors" disabled={busy} defaultChecked/><Caption name="记忆向量"/> · {sizes(memory.memory)}</label>}
        {memory.chats>0&&<label className="kb-choice"><input type="checkbox" name="chatVectors" disabled={busy}/><Caption name="历史对话向量"/> · {sizes(memory.chats)}</label>}
      </>}
      {withAssets&&!assets&&<small role="status">{t('加载')}</small>}
      {withAssets&&assets?.vectors&&<label className="kb-choice"><input type="checkbox" name="includeVectors" disabled={busy} defaultChecked/><Caption name="包含向量索引"/></label>}
      {withAssets&&kind==='all'&&assets&&assets.bytes!==0&&<label className="kb-choice"><input type="checkbox" name="includeModels" disabled={busy}/><Caption name="包含已安装的官方模型"/>{!!assets.bytes&&<small>{sizes(assets.bytes)}</small>}</label>}
      {!exporting&&['all','chats'].includes(kind)&&<p>{t('导入会在本机保存并合并当前会话中的可见问答。')}</p>}
      <label><Caption name="备份密码"/>
        <input name="password" type="password" autoFocus required autoComplete="off" minLength={8} maxLength={1024}
          placeholder={t('备份密码至少需要 8 个字符')} disabled={busy}/>
      </label>
      {exporting&&<label><Caption name="再次输入密码"/><input name="repeat" type="password" required autoComplete="off" disabled={busy}/></label>}
      <p className="backup-tip"><LockKeyhole size={15}/>{t(exporting?passwordTip:'只导入可信来源的备份。不会覆盖已有文档。')}</p>
      <div className="backup-actions">
        <button type="button" className="btn" onClick={()=>select(null)} disabled={busy}>{t('取消')}</button>
        <button type="submit" className="btn primary" disabled={busy||(withAssets&&!assets)} data-backup="submit">
          {busy?<><LoaderCircle className="backup-spin" size={15}/>{t('正在处理备份')}</>:<><Icon size={15}/>{t(exporting?'选择保存位置':'选择备份文件')}</>}
        </button>
      </div>
      {busy&&<progress aria-label={t('正在处理备份')}/>}
      {error&&<p role="alert">{error}</p>}
    </form>;
  }
  return <div className="backup-list">
    {result?.modelWarning&&<p role="alert">{t('数据已导入，但检索配置或索引未完全恢复。请检查本地模型和知识库。')}</p>}
    {result&&<div role="status">{!result.modelWarning&&<CheckCircle2 size={16}/>}<span>{[
      result.file&&t('已导出')+' · '+result.file,
      result.summary?.skipped?t('已跳过 {n} 项',{n:result.summary.skipped}):'',
      result.prefs&&!result.modelWarning&&t('配置已恢复并生效'),
      result.files&&t('已恢复 {n} 个文件',{n:result.files.count})+' · '+result.files.root,
      ...[result.result||result.history].filter(Boolean).map(h=>t('新增 {added} 个版本，跳过 {skipped} 个重复版本。',{added:h.added,skipped:h.count-h.added})),
      result.turns!=null&&t('聊天记录 · {turns} 轮问答 · {memories} 条记忆',result),
      result.knowledge&&t('{libraries} 个知识库 · {indexed} 篇文档',result.knowledge),
    ].filter(Boolean).join('\n')}</span>
      {(result.result||result.history)&&<button className="backup-back" onClick={()=>openHistory('')}>{t('历史中心')}</button>}
    </div>}
    {Object.entries(groups).map(([kind,{icon:Icon,name,tip}])=>
      <article key={kind} className={kind==='all'?'backup-all':''}>
        <div className="backup-title"><span><Icon size={19}/></span><h3><Caption name={name}/></h3>
          {kind==='history'&&<small>{t('{docs} 个文档 · {count} 个版本',{docs:data.docs.length,count})} · {sizes(data.total)}</small>}
        </div>
        <p>{t(tip)}</p>
        <div className="backup-actions">
          {Object.entries(actions).map(([action,[title,Symbol]])=>
            <button key={action} className="btn" aria-label={t(name)+' · '+t(title)} data-backup={kind+'-'+action} onClick={()=>select({kind,action})}>
              <Symbol size={15}/>{t(kind==='all'?(action==='export'?'一键全部导出':'一键全部导入'):action==='export'?'导出':'导入')}
            </button>)}
        </div>
      </article>)}
    <p className="backup-tip"><LockKeyhole size={15}/>{t(passwordTip)}</p>
  </div>;
}
