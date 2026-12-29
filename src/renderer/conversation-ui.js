import React,{useEffect,useState} from 'react';
import {ArrowLeft,History,MessageSquare,MessageSquarePlus,MessageSquareText,Brain,Plus,Pin,Star,Archive,Trash2,RotateCcw,Maximize2,Minimize2,MoreHorizontal,Download,GitBranch,BarChart3,Pencil,Shield,FileText,Folder,Unlink} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {basename,stats,within,isPrivate,pathId} from '../shared/conversations.js';
import {Caption} from './setting-help.js';
import {MemorySwitches} from './memory-chat.js';
import {realm,projectOf,effectiveRoot} from '../shared/memory.js';
import {types} from './conversation-settings.js';
import {citedMarkdown} from './knowledge-rag.js';
import {sizes} from './history-storage.js';

export function chatActions(path,type) {
  const file=type==='document';
  return [
    ['new',file?'为此文件新建对话':'为此工作区新建对话',MessageSquarePlus,'新对话会记住关联位置，不会自动发送正文。'],
    ['history',file?'查看此文件的对话':'查看此工作区的对话',MessageSquareText,'只显示关联到这里的对话，点击一条即可继续。'],
  ].map(([action,name,Icon,hint])=>({label:t(name),hint:hint&&t(hint),icon:<Icon size={13}/>,
    run:()=>window.dispatchEvent(new CustomEvent('lulu-chat',{detail:{path,type,action}}))}));
}
export function IconButton({icon:Icon,label,...props}) {
  return <button type="button" className="icon-btn" title={t(label)} aria-label={t(label)} {...props}><Icon size={15}/></button>;
}
export function ChatHead({c,children}) {
  return <div className="chat-subhead"><IconButton icon={ArrowLeft} label="返回" onClick={()=>c.setPanel('')}/><b>{children}</b></div>;
}
const preset={all:'全部',document:'当前文档',workspace:'工作区',free:'未关联',fav:'收藏',pin:'置顶',archive:'已归档',trash:'回收站'};
const days=['今天','昨天','最近 7 天','最近 30 天','更早'];
export function ChatList({c,center=false}) {
  const [filter,choose]=useState('all'),[query,search]=useState(''),[order,sort]=useState('updated'),[model,pick]=useState('');
  const [centerLink,setLink]=useState('');
  const link=center?centerLink:c.linked;
  const [from,since]=useState(''),[files,attach]=useState(false);
  const [selected,select]=useState([]),[limit,more]=useState(40),[matches,setMatches]=useState(new Map());
  const [exports,exportList]=useState(null);
  const rows=c.sessions.filter(s=>s.turns.length&&!isPrivate(s));
  const needle=query.trim().toLowerCase();
  useEffect(()=>{
    more(40);
    const hits=new Map();
    if(!needle)return;
    let i=0,timer;
    function batch(){
      const end=Math.min(rows.length,i+32);
      for(;i<end;i++){
        const s=rows[i];
        const hit=s.turns.find(m=>[m.question,m.answer].some(x=>x.toLowerCase().includes(needle)));
        if(hit||[s.title,s.link,s.summary?.text].some(x=>x?.toLowerCase().includes(needle)))hits.set(s.id,hit);
      }
      if(i<rows.length)timer=setTimeout(batch,0);
      else setMatches(hits);
    }
    timer=setTimeout(batch,100);return ()=>clearTimeout(timer);
  },[needle,c.sessions.map(s=>s.updated).join()]);
  const group=s=>s.deleted?'trash':s.archive?'archive':'all';
  function filterRow(s) {
    if(needle&&!matches.has(s.id)||model&&s.model!==model&&!s.turns.some(m=>m.model===model)||from&&s.created<new Date(from).getTime()
      ||files&&!s.turns.some(m=>m.files?.length)||link&&pathId(s.link)!==pathId(link))return false;
    if(['archive','trash'].includes(filter))return group(s)===filter;
    if(group(s)!=='all')return false;
    if(filter==='document')return s.type==='document'&&(center||!c.doc||pathId(s.link)===pathId(c.doc.path));
    if(filter==='workspace')return center?s.type==='workspace':within(c.space,s.link);
    if(filter==='free')return s.type==='free';
    return filter==='all'||s[filter];
  }
  const score=s=>order==='turns'?s.turns.length:order==='cost'?stats(s).cost:order==='tokens'?stats(s).input+stats(s).output:
    order==='bytes'?c.sizes[s.id]||0:s[order];
  const list=rows.filter(filterRow).sort((a,b)=>(+!!b.pin- +!!a.pin)||(order==='title'?a.title.localeCompare(b.title):score(b)-score(a)));
  const picked=list.filter(s=>selected.includes(s.id));
  function bulk(fields) {c.mutate(picked.map(s=>({...s,...fields,updated:Date.now()})));select([]);}
  const bytes=c.memories.reduce((n,m)=>n+(c.sizes[m.id]||0),0)+rows.reduce((n,s)=>n+(c.sizes[s.id]||0),0),max=c.p.quota*1024**2;
  const midnight=new Date().setHours(0,0,0,0);
  const period=s=>s.pin?'置顶':days[[0,1,7,30,Infinity].findIndex(n=>s.updated>=midnight-n*86400000)];
  function key(e){
    if(e.key==='Escape')return c.setPanel('');
    if(!['ArrowDown','ArrowUp','Enter'].includes(e.key)||e.target.tagName==='SELECT')return;
    const buttons=Array.from(e.currentTarget.querySelectorAll('.chat-select'));
    if(e.key==='Enter'&&e.target.tagName==='INPUT')buttons[0]?.click();
    if(e.key!=='Enter'){e.preventDefault();buttons[Math.max(0,buttons.indexOf(e.target)+(e.key==='ArrowDown'?1:-1))]?.focus();}
  }
  if(exports)return <ChatExport c={c} list={exports} close={()=>exportList(null)}/>;
  return <section className={'chat-list '+(center?'chat-center':'')} onKeyDown={key}>
    {center?<div className="chat-subhead"><History size={18}/><b>{t('对话管理中心')} · {rows.length}</b>
      <button className="btn" onClick={()=>c.create()}><Plus size={15}/>{t('新建对话')}</button></div>:
      <ChatHead c={c}>{t('对话历史')}</ChatHead>}
    <div className="chat-filters">
      {!center&&link&&<button type="button" className="btn" title={link} onClick={()=>c.linkedHistory()}>{basename(link)} ×</button>}
      <input type="search" data-chat="search" value={query} placeholder={t('搜索对话')} onChange={e=>search(e.target.value)}/>
      <select value={filter} data-chat="filter" onChange={e=>{choose(e.target.value);more(40);select([]);}}>
        {Object.entries(preset).map(([k,v])=><option key={k} value={k}>{t(v)}</option>)}</select>
      {center&&<>
        <select value={model} onChange={e=>pick(e.target.value)}><option value="">{t('模型名称')}</option>
          {[...new Set(rows.flatMap(s=>[s.model,...s.turns.map(m=>m.model)]).filter(Boolean))].map(n=><option key={n}>{n}</option>)}</select>
        <select value={link} onChange={e=>setLink(e.target.value)}><option value="">{t('关联对象')}</option>
          {[...new Set(rows.map(s=>s.link).filter(Boolean))].map(n=><option key={n} value={n}>{n}</option>)}</select>
        <select value={order} onChange={e=>sort(e.target.value)}>{Object.entries({updated:'最近更新',created:'创建时间',turns:'轮数',title:'会话标题',cost:'预计费用',tokens:'Token',bytes:'占用空间'}).map(([k,v])=><option key={k} value={k}>{t(v)}</option>)}</select>
        <input type="date" title={t('创建时间')} value={from} onChange={e=>since(e.target.value)}/>
        <label><input type="checkbox" checked={files} onChange={e=>attach(e.target.checked)}/>{t('附件')}</label>
      </>}
    </div>
    {center&&<div className="chat-actions">
      <input type="checkbox" aria-label={t('全部')} checked={!!list.length&&picked.length===list.length} onChange={e=>select(e.target.checked?list.map(s=>s.id):[])}/>
      {picked.length} / {list.length}
      {picked.length>0&&<>
        {filter==='trash'?<button className="btn" onClick={()=>bulk({deleted:0})}>{t('恢复')}</button>:<>
          <button className="btn" onClick={()=>bulk({fav:true})}>{t('收藏')}</button>
          <button className="btn" onClick={()=>bulk({archive:filter!=='archive'})}>{t(filter==='archive'?'恢复':'归档')}</button>
          <button className="btn" onClick={()=>exportList(picked)}>{t('导出')}</button></>}
        <button className="btn" onClick={()=>{c.remove(picked,filter==='trash');select([]);}}>{t(filter==='trash'?'永久删除':'删除')}</button>
      </>}
    </div>}
    <div className="chat-scroll">
      {!list.length&&<div className="chat-empty"><MessageSquare/>{t('暂无对话')}</div>}
      {list.slice(0,limit).map((s,i)=>{
        const hit=needle&&matches.get(s.id),line=hit&&[hit.question,hit.answer].find(x=>x.toLowerCase().includes(needle));
        const pos=line?.toLowerCase().indexOf(needle);
        return <React.Fragment key={s.id}>
          {!center&&(!i||period(list[i-1])!==period(s))&&<h4>{t(period(s))}</h4>}
          <article className={'chat-card '+(s.id===c.active?'selected':'')}>
            {center&&<input type="checkbox" checked={selected.includes(s.id)} onChange={e=>select(e.target.checked?[...selected,s.id]:selected.filter(k=>k!==s.id))}/>}
            <button className="chat-select" disabled={!!s.deleted} onClick={()=>c.open(s,center,hit?.id)}>
              <strong>{s.pin&&<Pin size={12}/>} {s.fav&&<Star size={12}/>} {s.title||t('新建对话')}</strong>
              <small>{basename(s.link)||t(types[s.type])} · {s.model} · {t('{count} 轮',{count:s.turns.length})} · {new Date(s.updated).toLocaleDateString()}</small>
              {line&&<small>{line.slice(Math.max(0,pos-20),pos)}<mark>{line.slice(pos,pos+needle.length)}</mark>{line.slice(pos+needle.length,pos+needle.length+50)}</small>}
            </button>
            {center&&<small>{sizes(c.sizes[s.id]||0)}</small>}
            {s.deleted?<IconButton icon={RotateCcw} label="恢复" onClick={()=>c.patch(s.id,{deleted:0})}/>:<>
              {center&&<IconButton icon={Pin} label="置顶" aria-pressed={!!s.pin} onClick={()=>c.patch(s.id,{pin:!s.pin})}/>}
              <IconButton icon={Star} label="收藏" aria-pressed={!!s.fav} onClick={()=>c.patch(s.id,{fav:!s.fav})}/>
              <IconButton icon={s.archive?RotateCcw:Archive} label={s.archive?'恢复':'归档'} onClick={()=>c.patch(s.id,{archive:!s.archive})}/>
            </>}
            <IconButton icon={Trash2} label={s.deleted?'永久删除':'删除'} onClick={()=>c.remove([s],!!s.deleted)}/>
          </article>
        </React.Fragment>;
      })}
      {limit<list.length&&<button className="btn" onClick={()=>more(limit+40)}>{t('加载更多')}</button>}
    </div>
    {center?<footer><span>{sizes(bytes)} / {sizes(max)} · {(100*bytes/max).toFixed(1)}%</span>
      <progress max={max} value={bytes}/>{Object.entries({all:'对话',archive:'已归档',trash:'回收站'}).map(([k,name])=><small key={k}>
        {t(name)} {sizes(rows.filter(s=>group(s)===k).reduce((n,s)=>n+(c.sizes[s.id]||0),0))}</small>)}</footer>:
      <button className="btn" data-chat="center" onClick={c.manage}>{t('对话管理中心')} →</button>}
  </section>;
}

export function ChatExport({c,list=[c.session],close=()=>c.setPanel('')}) {
  const [format,choose]=useState('md'),[first,start]=useState(1),[last,end]=useState(list[0].turns.length);
  const [flags,set]=useState({question:true,answer:true,model:true,refs:true,files:false,usage:false,summary:false});
  const [selected,pick]=useState(null);
  async function save() {
    if(isPrivate(list[0])&&!confirm(t('导出会在磁盘上保留副本。继续？')))return;
    const content=list.map(s=>['# '+(s.title||t('AI 助手')),flags.summary?s.summary?.text:'',
      ...s.turns.filter((m,i)=>list.length>1||(selected?selected.includes(m.id):i+1>=first&&i+1<=last)).map(m=>[
        flags.question?'## '+t('提问')+'\n\n'+m.question:'',
        flags.answer?'## '+t('AI 助手')+'\n\n'+(flags.refs?citedMarkdown(m):m.answer):'',
        flags.model?[m.model,m.time&&new Date(m.time).toLocaleString()].filter(Boolean).join(' · '):'',
        flags.files?m.files?.map(f=>f.url?'!['+f.name+']('+f.url+')':f.name+'\n\n'+(f.content||'')).join('\n\n'):'',
        flags.usage&&m.usage?'Token · '+m.usage.input+' / '+m.usage.output:'',
      ].filter(Boolean).join('\n\n'))].filter(Boolean).join('\n\n')).join('\n\n---\n\n');
    const name=(list[0].title||'Lulu MD').replace(/[\\/:*?"<>|]/g,'-')+'.md';
    if(format==='md') {
      const r=await window.lulu.fsSaveAs(content,c.documents.map(s=>s.path));
      if(!r.canceled)c.show(r.ok?t('已保存'):r.error,r.ok?'success':'error');
    } else await c.exportDocument(format,false,{path:name,name,content,images:[]});
    close();
  }
  return <section className="chat-sheet ai-settings">
    <div className="chat-subhead"><IconButton icon={ArrowLeft} label="返回" onClick={close}/><b>{t('导出对话')}</b></div>
    <fieldset>
      <select value={format} onChange={e=>choose(e.target.value)}>{['md','pdf','docx'].map(v=><option value={v} key={v}>{v==='md'?'Markdown':v.toUpperCase()}</option>)}</select>
      {list.length===1&&<>
        <label className="ai-switch"><input type="checkbox" checked={!!selected} onChange={e=>pick(e.target.checked?[]:null)}/>{t('选择消息')}</label>
        {selected?<div className="chat-checks">{list[0].turns.map((m,i)=><label className="ai-switch" key={m.id}><input type="checkbox" checked={selected.includes(m.id)}
          onChange={e=>pick(e.target.checked?[...selected,m.id]:selected.filter(id=>id!==m.id))}/>{i+1} · {m.question.slice(0,50)}</label>)}</div>:
          <div className="ai-row"><input type="number" min={1} max={last} value={first} onChange={e=>start(+e.target.value)}/>—<input type="number" min={first} max={list[0].turns.length} value={last} onChange={e=>end(+e.target.value)}/></div>}
      </>}
      {Object.entries({question:'提问',answer:'AI 助手',model:'模型与时间',refs:'参考来源',files:'附件快照',usage:'Token',summary:'会话摘要'}).map(([key,v])=>
        <label key={key} className="ai-switch"><input type="checkbox" checked={flags[key]} onChange={e=>set({...flags,[key]:e.target.checked})}/>{t(v)}</label>)}
      <button className="btn primary" disabled={selected?!selected.length:first>last||first<1} onClick={save}>{t('导出')}</button>
    </fieldset>
  </section>;
}

function Association({c}) {
  const s=c.session;
  const roots=new Map(c.workspaces.map(w=>[pathId(w.rootPath),w.rootPath]));
  const paths=new Map(c.documents.filter(d=>d.path&&!d.closed).map(d=>[pathId(d.path),d.path]));
  // A restored chat can point to a document or workspace that isn't open.
  if(s.link)(s.type==='workspace'?roots:paths).set(pathId(s.link),s.link);
  function change(link) {
    const type=!link?'free':roots.has(pathId(link))?'workspace':'document';
    const boundary=effectiveRoot(c.p,link);
    if(s.turns.length&&link&&pathId(realm(c,s))!==pathId(boundary)){
      c.show(t('工作区隔离范围不同，请新建对话'),'error');return;
    }
    c.patch(s.id,{type,link,...(!s.turns.length&&{project:'',boundary})});
    c.suggest('');
  }
  const group=(items,title)=>{
    if(!items.size)return null;
    const names=new Map();
    for(const path of items.values())names.set(basename(path),(names.get(basename(path))||0)+1);
    return <optgroup label={t(title)}>{[...items.values()].map(path=>
      <option key={path} value={path} title={path}>{names.get(basename(path))>1?path:basename(path)}</option>)}</optgroup>;
  };
  return <div className="chat-association">
    <label><Caption name="关联对象" topic="chat.link"/>
      <select data-chat="link" title={s.link} value={s.link||''} onChange={e=>change(e.target.value)}>
        <option value="">{t('未关联')}</option>
        {group(paths,'关联文档')}{group(roots,'关联工作区')}
      </select>
    </label>
    <div className="chat-actions">
      {s.link&&<button className="btn" data-chat="unlink" onClick={()=>change('')}><Unlink size={14}/>{t('解除关联')}</button>}
      <button className="btn" data-chat="new-private" onClick={()=>c.create({type:'private'})}><Shield size={14}/>{t('新建临时对话')}</button>
    </div>
  </div>;
}

export function ChatMenu({c,busy,compress}) {
  const s=c.session,[title,name]=useState(s.title),[text,edit]=useState(s.summary?.text||'');
  const patch=fields=>c.patch(s.id,fields);
  const info=stats(s);
  return <section className="chat-sheet ai-settings">
    <ChatHead c={c}>{t('当前会话')}</ChatHead>
    <fieldset disabled={busy}>
      {!isPrivate(s)&&<><Association c={c}/><MemorySwitches c={c}/></>}
      <div className="ai-row"><input maxLength={100} data-chat="rename" placeholder={t('会话标题')} value={title} onChange={e=>name(e.target.value)}/>
        <button className="btn" onClick={()=>{patch({title:title.trim(),custom:true});c.setPanel('');}}>{t('重命名')}</button></div>
      {!isPrivate(s)&&<>
        <div className="chat-actions">{[['pin','置顶'],['fav','收藏'],['archive','归档']].map(([k,v])=><button key={k} className="btn" aria-pressed={!!s[k]} onClick={()=>patch({[k]:!s[k]})}>{t(v)}</button>)}</div>
        <div className="chat-actions">
          <button className="btn" disabled={!s.turns.length} onClick={()=>c.fork(s.turns.length-1)}>{t('复制会话')}</button>

          <button className="btn" onClick={()=>c.remove([s])}>{t('删除')}</button>
        </div>
      </>}
      <label>{t('上下文轮数')}<input data-chat="local-rounds" type="number" min={0} max={100} value={s.rounds??c.profile?.context?.rounds??c.p.rounds}
        onChange={e=>patch({rounds:e.target.value===''?undefined:Math.max(0,Math.min(100,+e.target.value))})}/></label>
      <label>{t('会话摘要')}<textarea rows={5} value={text} onChange={e=>edit(e.target.value)}/></label>
      <div className="chat-actions"><button className="btn" disabled={!s.turns.length||s.imported} onClick={async()=>{const item=await compress(true);if(item)edit(item.text);}}>{t('压缩上下文')}</button>
        <button className="btn" onClick={()=>patch({summary:{text,last:s.summary?.last||s.turns.at(-1)?.id,count:s.summary?.count||s.turns.length,manual:true}})}>{t('保存')}</button>
        <button className="btn" onClick={()=>{patch({summary:null});edit('');}}>{t('清空')}</button></div>
      <h4>{t('会话统计')}</h4>
      <small>{t('{count} 轮',{count:s.turns.length})} · {t('输入 {input} · 输出 {output} Token',info)} {info.estimated?'≈':''}</small>
      <small>{t('预计费用')} {info.unknown?'—':'$'+info.cost.toFixed(5)} · {sizes(c.sizes[s.id]||0)} · {t('失败')} {info.failed}</small>
      <small>{t('首次输出')} / {t('总耗时')} · Ø {(info.first/Math.max(1,info.count)/1000).toFixed(1)} s / {(info.elapsed/Math.max(1,info.count)/1000).toFixed(1)} s</small>
      {Object.entries(info.models).map(([model,n])=><small key={model}>{model} · {n}</small>)}
    </fieldset>
  </section>;
}
export function ChatTitle({c,busy,openSource}) {
  const s=c.session;
  const hint=c.sessions.find(x=>x.id===c.hint);
  return <>
    <div className="chat-title">
      {isPrivate(s)?<Shield size={15}/>:<MessageSquare size={15}/>}
      <button className="chat-select" title={s.link} onClick={()=>c.setPanel('menu')}>
        <strong>{isPrivate(s)?t('临时对话'):s.title||t('新建对话')}</strong>
      </button>
      <IconButton icon={c.full?Minimize2:Maximize2} label={c.full?'返回':'展开对话'} data-chat="expand" onClick={c.full?c.collapse:c.expand}/>
      <IconButton icon={MoreHorizontal} label="当前会话" data-chat="menu" onClick={()=>c.setPanel('menu')}/>
    </div>
    {s.link&&<button className="chat-link" title={s.link} data-chat="association"
      onClick={()=>s.type==='document'?openSource({file:s.link,name:basename(s.link)}):c.setPanel('menu')}>
      {s.type==='document'?<FileText size={13}/>:<Folder size={13}/>}
      {t(s.type==='document'?'关联文档':'关联工作区')} · {basename(s.link)}
    </button>}
    {isPrivate(s)&&<small className="chat-note">{t('临时对话不会保存，也不会使用记忆。')}</small>}
    {s.imported&&<div className="chat-note">{t('历史内容尚未授权发送')}
      <button className="btn" onClick={()=>confirm(t('允许将历史发送至当前服务？')+'\n'+c.profile.endpoint)&&c.patch(s.id,{imported:false,allowed:c.profile.endpoint})}>{t('允许')}</button></div>}
    {hint&&<div className="chat-note">{t('当前文档有历史对话')}
      <button className="btn" disabled={busy} onClick={()=>c.open(hint)}>{t('继续上次对话')}</button>
      <button className="btn" onClick={()=>c.linkedHistory()}>{t('查看全部')}</button>
      <button className="btn" onClick={()=>c.suggest('')}>×</button></div>}
  </>;
}
export function ChatTools({c,turn,index,busy,choose}) {
  const [details,toggle]=useState(false);
  const s=c.session;
  function version(offset) {
    const next=turn.index+offset;
    const record={...turn.alternatives[next],index:next,alternatives:turn.alternatives};
    if(index<s.turns.length-1)return c.fork(index,false,record);
    choose(record);
  }
  return <>
    {!busy&&!isPrivate(s)&&<>
      {c.p.memory&&s.writeMemory!==false&&!s.imported&&<IconButton icon={Brain} label="记住" data-chat="remember" onClick={()=>c.editMemory({project:turn.project||projectOf(c),boundary:turn.boundary||realm(c),source:s.id,turnId:turn.id,
        text:(getSelection()?.toString()||turn.answer).slice(0,2000)})}/>}
      <IconButton icon={GitBranch} label="分支" data-chat="branch" onClick={()=>c.fork(index)}/>
      <IconButton icon={Pencil} label="编辑后提问" onClick={()=>c.fork(index,true)}/>
      <IconButton icon={Trash2} label="删除" onClick={()=>{if(confirm(t('删除此轮问答？'))){
        if(s.turns.length===1)c.remove([s]);
        else c.patch(s.id,{turns:s.turns.filter(x=>x.id!==turn.id),summary:null});
      }}}/>
    </>}
    <IconButton icon={BarChart3} label="使用详情" onClick={()=>toggle(!details)}/>
    {turn.alternatives&&<span><button disabled={!turn.index||busy} onClick={()=>version(-1)}>‹</button> {turn.index+1}/{turn.alternatives.length} <button disabled={turn.index===turn.alternatives.length-1||busy} onClick={()=>version(1)}>›</button></span>}
    {details&&<div className="chat-note">
      <small>{turn.model} · {turn.time&&new Date(turn.time).toLocaleString()} · {turn.elapsed?(turn.elapsed/1000).toFixed(1)+' s':''} {turn.cost!=null?'$'+turn.cost.toFixed(5):''}</small>
      <small>{t('{count} 轮',{count:turn.rounds||0})} · {t('参考来源')} {turn.refs?.length||0} · {t('AI 记忆')} {turn.memory?.length||0}</small>
      {turn.memory?.map(id=><small key={id}>{c.memories.find(m=>m.id===id)?.text||t('已删除')}</small>)}
      {turn.files?.map((file,i)=><details key={i}><summary>{file.name} · {t(file.url||file.content!=null?'附件快照':'附件引用')}</summary>
        {file.content!=null?<pre>{file.content}</pre>:file.url?<img style={{maxWidth:'100%'}} src={file.url}/>:<small>{file.path}</small>}
        <button className="btn" onClick={()=>c.patch(s.id,{turns:s.turns.map(m=>m.id===turn.id?{...m,files:m.files.filter((_,j)=>i!==j)}:m)})}>{t('移除')}</button>
      </details>)}
    </div>}
  </>;
}
