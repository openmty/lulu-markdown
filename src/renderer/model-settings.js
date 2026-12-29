import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Cpu,Import,FolderOpen,RefreshCw,Check,HardDrive,Boxes,Activity,Search,Database,Server} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {Caption,Help} from './setting-help.js';
import {knowledge,retrieve} from './knowledge-rag.js';
import {modes,labels,ModelLine,Segments,summarize} from './retrieval-controls.js';
import './model-settings.css';

const formatSize=n=>n>=1048576?(n/1048576).toFixed(1)+' MiB':n>=1024?(n/1024).toFixed(1)+' KiB':n+' B';
const ms=n=>n.toFixed(1)+' ms';

const profiles={auto:'自动',light:'轻量',balanced:'均衡',high:'高性能'};
const guards={ask:'智能提示',strict:'严格',loose:'宽松'};
const kinds={embedding:'向量模型',rerank:'重排序模型'};
const keyOf=m=>m.key||m.id+'@'+m.version;
const modelsFor=(s,k)=>[...s.installed.filter(m=>m.compatible&&!s.cfg.hidden.includes(m.key)),...s.services.filter(m=>m.approved&&!m.blocked)].filter(m=>m.kind===k);
function Select({name,value,items,onChange,...props}){
  return <label className="lm-select"><Caption name={name}/><select aria-label={t(name)} value={value} onChange={e=>onChange(e.target.value)} {...props}>
    {Object.entries(items).map(([id,title])=><option key={id} value={id}>{t(title)}</option>)}
  </select></label>;
}
export function Details({result,count,compact=false,onToggle}){
  if(!result)return null;
  const {mode,ranked,ms:time,keywordMs,semanticMs,rankMs,warnings,metrics}=result;
  const failed=warnings.length>0;
  const title=t(labels[mode])+(ranked?' · '+t('专用重排'):'');
  return <details className="lm-detail" data-warn={failed} onToggle={e=>onToggle?.(e.currentTarget.open)}>
    <summary>{compact?t('前 {count} 个匹配片段',{count}):title} · {ms(time)}
      {failed?' · '+t('已降级'):''}</summary>
    {compact&&<small>{title}</small>}
    {mode!=='semantic'&&<small>{t('关键词')} · {t('{count} 个片段',{count:metrics.keyword})} · {ms(keywordMs)}</small>}
    {metrics.models.length>0&&<small>{metrics.models.join(' · ')} · {t('{count} 个片段',{count:metrics.semantic})} · {ms(semanticMs)}</small>}
    {ranked&&<small>{metrics.ranker} · {t('{count} 个片段',{count:metrics.rankCount})} · {ms(rankMs)}</small>}
    {failed&&<small>{t(warnings.includes('keyword')?'已回退至关键词检索':warnings.includes('rerank')?'专用重排模型不可用':'部分模型不可用，已保留可用结果')}</small>}
  </details>;
}
function Service({s,act}){
  const [provider,set]=useState(()=>s.services[0]?.provider||'openai');
  const record=s.services.find(m=>m.provider===provider);
  const rank=provider==='rerank';
  const submit=async e=>{
    e.preventDefault();
    const form=e.currentTarget,input=Object.fromEntries(new FormData(form));
    if(!window.confirm(t('启用后，查询和文档片段会发送到此地址。继续？')+'\n'+input.endpoint))return;
    if(await act('service',{...input,provider,dimensions:Number(input.dimensions||0)}))form.elements.key.value='';
  };
  return <details className="lm-card"><summary><Server size={16}/> {t('兼容服务')} <Help name="兼容服务"/></summary>
    <p>{t('填写完整接口地址并测试。只有选择服务后才会发送查询或索引片段，迁移后需重新授权。')}</p>
    <Select name="接口" items={{openai:'OpenAI · Embeddings',ollama:'Ollama · Embed',rerank:'Rerank · Xinference'}} value={provider} onChange={set}/>
    {record&&(record.blocked||!record.approved)&&<small role="alert">{t(record.blocked?'当前网络策略不允许此服务':'请重新授权此服务')}</small>}
    <form key={provider+(record?.endpoint||'')} onSubmit={submit}>
      <label>{t('服务地址')}<input name="endpoint" required type="url" defaultValue={record?.endpoint} placeholder={rank?'http://localhost:9997/v1/rerank':provider==='ollama'?'http://localhost:11434/api/embed':'http://localhost:8080/v1/embeddings'}/></label>
      <div className="lm-row"><input name="model" required aria-label={t('模型名称')} placeholder={t('模型名称')} defaultValue={record?.model}/>
        {!rank&&<label>{t('维度')} <input type="number" name="dimensions" min="32" max="4096" defaultValue={record?.dimensions||512} required/></label>}</div>
      <input name="key" aria-label="API Key" type="password" autoComplete="off" placeholder="API Key"/>
      <div className="lm-row"><button className="btn">{t('测试并保存')}</button>
        {record&&<button type="button" className="btn" onClick={()=>act('disconnect',{kind:record.kind})}>{t('移除')}</button>}</div>
    </form>
  </details>;
}
function Manager({s,act,save,configure}){
  const [show,setShow]=useState(''),[mirror,setMirror]=useState(''),[probe,setProbe]=useState(null);
  const [query,setQuery]=useState(t('如何恢复文档？')),[sample,setSample]=useState(t('从历史版本中恢复文档。')+'\n'+t('天气晴朗。'));
  const {cfg}=s;
  const ready=s.installed.filter(m=>m.compatible);
  const probeModel=async m=>{
    setProbe(null);
    const texts=sample.split('\n').map(x=>x.trim()).filter(Boolean).slice(0,20);
    const result=await act('test',{key:m.key,texts,query});
    if(result)setProbe({...result,key:m.key,texts});
  };
  return <>
    <div className="lm-row"><button className="btn primary" data-model="zip" onClick={()=>act('zip')}><Import size={15}/>{t('导入 ZIP')}</button>
      <button className="btn" onClick={()=>act('folder')}><FolderOpen size={15}/>{t('导入目录')}</button>
      <button className="btn" onClick={()=>act('scan')}><RefreshCw size={14}/>{t('重新扫描')}</button></div>
    {Object.entries(kinds).map(([kind,label])=>{
      const choices=modelsFor(s,kind),selected=choices.find(m=>m.key===cfg[kind]);
      return <article key={kind} className="lm-card">
        <div className="lm-row"><b>{kind==='embedding'?<Boxes size={17}/>:<Activity size={17}/>}<Caption name={label}/></b>
          <small className={'lm-tag'+(selected?' active':'')}>{selected?t(kind==='rerank'&&!cfg.rank?'按需使用':'已启用'):cfg[kind]?t('模型缺失'):choices.length?t('已停用'):t('未安装')}</small></div>
        <p>{t(kind==='embedding'?'理解相近表达，与关键词一起检索。中文资料建议先试 BGE。':'重新评估候选片段的顺序。会增加等待时间，默认关闭。')}</p>
        <div className="lm-row">
          {(choices.length>0||cfg[kind])&&<select data-model={kind} aria-label={t(label)} value={cfg[kind]} onChange={e=>{setProbe(null);save({[kind]:e.target.value});}}>
            <option value="">{t('停用')}</option>
            {cfg[kind]&&!selected&&<option value={cfg[kind]} disabled>{t('模型缺失')} · {cfg[kind]}</option>}
            {choices.map(m=><option key={m.key} value={m.key}>{m.name} · {m.version||m.provider}</option>)}</select>}
          {selected&&<button className="btn" data-model={'test-'+kind} onClick={()=>probeModel(selected)}>{t('测试模型')}</button>}
          <button className="btn" data-model={'catalog-'+kind} aria-expanded={show===kind} onClick={()=>{setShow(show===kind?'':kind);setMirror('');}}>{t('模型中心')}</button>
        </div>
        {selected&&<small>{selected.provider?selected.endpoint:[t('本地 CPU'),selected.quantization.toUpperCase(),selected.dimensions&&selected.dimensions+'d',formatSize(selected.bytes)].filter(Boolean).join(' · ')}</small>}
        {selected&&kind==='rerank'&&<button className="lm-link" onClick={()=>configure('retrieval')}>{t('全局检索设置')} ↗</button>}
        {probe&&selected?.key===probe.key&&<div className="lm-result">
          <b><Check size={15}/>{t('测试通过')} · {ms(probe.elapsed)}</b>
          {!selected.provider&&<small>{t('加载')} {ms(probe.loadMs)} · {formatSize(probe.rss)} · {(probe.texts.length*1000/Math.max(0.01,probe.ms-probe.loadMs)).toFixed(1)} / s
            {probe.cpuMs!=null?' · CPU '+ms(probe.cpuMs):''}</small>}
          {probe.scores.map((score,i)=>({score,text:probe.texts[i]})).sort((a,b)=>b.score-a.score).map(({score,text},i)=><div key={i}>{score.toFixed(4)}　{text}</div>)}</div>}
        {s.services.some(m=>m.kind===kind&&m.blocked)&&<small role="alert">{t('当前网络策略不允许此服务')}</small>}
        {show===kind&&<>
          {[...s.catalog,...s.installed.filter(m=>!m.official)].filter(m=>m.kind===kind&&(m.compatible||s.installed.some(i=>i.key===keyOf(m)))).map(m=>{
            const key=keyOf(m),exists=ready.some(x=>x.key===key),hidden=cfg.hidden.includes(key);
            return <div className="lm-entry" key={key}><b>{m.name}</b>
              <small>{m.language} · {m.arch} · {formatSize(m.bytes)} · {m.license} · v{m.version}</small>
              <div className="lm-row">{!m.compatible?<small>{t('架构不兼容')}</small>:exists?
                <><button className="btn" onClick={()=>act('verify',{key})}>{t('重新校验')}</button>
                  <button className="btn" onClick={()=>act('open',{key})}>{t('打开所在位置')}</button>
                  {ready.find(x=>x.key===key)?.folder.split(/[\\/]/).at(-1)===key&&<button className="btn" onClick={()=>act('remove',{key})}>{t('移到回收站')}</button>}
                  <button className="btn" onClick={()=>save({hidden:hidden?cfg.hidden.filter(x=>x!==key):[...cfg.hidden,key],...(cfg[kind]===key?{[kind]:'',...(kind==='rerank'?{rank:false}:{})}:{})})}>
                    {t(hidden?'恢复':'隐藏')}</button></>:
                <button className="btn" onClick={()=>act('download',{id:m.id,mirror})}>{t('下载')}</button>}
                {m.url&&<button className="btn" onClick={()=>navigator.clipboard.writeText(m.url)}>{t('复制链接')}</button>}</div>
              {m.sha256&&<details><summary>SHA-256 · {m.source?.repo}</summary><code>{m.sha256}</code></details>}</div>;
          })}
          {!s.catalog.some(m=>m.kind===kind&&m.compatible)&&<small>{t('架构不兼容')}</small>}
          {s.catalog.some(m=>m.kind===kind&&m.compatible&&!ready.some(x=>x.key===keyOf(m)))&&
            <input value={mirror} onChange={e=>setMirror(e.target.value)} placeholder={t('可选内网镜像 ZIP 地址')}/>}
        </>}
      </article>;
    })}
    <details className="lm-card"><summary>{t('自定义测试')}</summary>
      <input aria-label={t('自定义测试')} value={query} onChange={e=>setQuery(e.target.value)} maxLength={512}/>
      <textarea rows={3} value={sample} onChange={e=>setSample(e.target.value)} maxLength={10000}/>
      <small>{t('每行一段，最多 20 段。点击上方测试模型查看排序。')}</small></details>
    <Service s={s} act={act}/>
    {s.invalid.length>0&&<small>{t('模型缺失')} · {s.invalid.join(' · ')}</small>}
  </>;
}
function Compare({libs,save,configure}){
  const [scope,setScope]=useState(''),[questions,setQuestions]=useState(''),[rows,setRows]=useState([]),[working,setWorking]=useState(false),[error,fail]=useState('');
  const task=useRef(null);
  const selected=scope?libs.filter(x=>x.id===scope):libs;
  const {available,ranker}=summarize(selected,{});
  const plans=[['keyword',false]];
  if(available&&selected.every(x=>x.retrieval?.ready))plans.push(['semantic',false]);
  if(available)plans.push(['hybrid',false]);
  if(ranker)plans.push([available?'hybrid':'keyword',true]);
  const cancel=()=>task.current?.abort();
  useEffect(()=>cancel,[]);
  const version=JSON.stringify(selected.map(x=>[x.id,x.retrieval?.embedding,x.retrieval?.ready,x.retrieval?.ranker]));
  useEffect(()=>{cancel();setRows([]);},[version,questions]);
  const [progress,setProgress]=useState('');
  const lines=questions.split('\n').map(x=>x.trim()).filter(Boolean).slice(0,100);
  const run=async()=>{
    setWorking(true);setRows([]);fail('');
    const controller=new AbortController();
    task.current=controller;
    const {signal}=controller;
    try{
      let completed=0;
      for(const line of lines){
        const [query,expected]=line.split('\t');
        for(const [mode,localRank] of plans){
          if(signal.aborted)return;
          setProgress((++completed)+' / '+lines.length*plans.length);
          const result=await retrieve({query,ids:selected.map(x=>x.id),mode,localRank,limit:10},signal);
          if(signal.aborted)return;
          const match=expected?result.rows.findIndex(r=>(r.name+' '+r.heading).includes(expected))+1:null;
          setRows(old=>[...old,{...result,query,expected,match,requested:mode,localRank}]);
        }
      }
    }catch(e){if(!signal.aborted)fail(e.message);}finally{task.current=null;setWorking(false);setProgress('');}
  };
  const exportRows=(markdown)=>{
    const esc=value=>String(value??'').replace(/[\r\n|]/g,' ').replace(/^[=+@-]/,"'$&");
    const data=[['Query','Requested mode','Requested rank','Mode','Rank','ms','Hit@10','Top 1','Fallback'],...rows.map(r=>[r.query,r.requested,r.localRank,r.mode,r.ranked,r.ms.toFixed(2),r.match,r.rows[0]?.heading,r.warnings.join('/')])];
    if(markdown)data.splice(1,0,data[0].map(()=>'---'));
    const body=data.map(a=>a.map(x=>markdown?esc(x):'"'+esc(x).replaceAll('"','""')+'"').join(markdown?' | ':',')).join('\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF',body],{type:'text/plain'}));a.download='retrieval.'+(markdown?'md':'csv');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  };
  return <div className="lm-card"><Select name="知识库" disabled={working} items={{'':'全部知识库',...Object.fromEntries(libs.map(l=>[l.id,l.name]))}} value={scope} onChange={setScope}/>
    <div className="lm-plans">{plans.map(([key,rank])=><span key={key+rank}>{t(modes[key])}{rank?' + '+t('专用重排'):''}</span>)}</div>
    {!available&&<small>{t('未启用向量模型时使用关键词。分数只用于排序。')} <button className="lm-link" onClick={()=>configure('models')}>{t('配置模型')}</button></small>}
    <textarea data-model="questions" disabled={working} rows={3} placeholder={t('每行一个问题，可用 Tab 附上预期章节')} value={questions} onChange={e=>setQuestions(e.target.value)}/>
    <div className="lm-row"><button className="btn primary" data-model="compare" disabled={!selected.length||!lines.length} onClick={working?cancel:run}>
      <Search size={15}/>{t(working?'停止':'对比检索')} {progress}</button>
      <label className="btn">{t('导入')} TSV<input disabled={working} hidden type="file" accept=".txt,.tsv" onChange={async e=>{const f=e.target.files[0];if(f&&f.size<1048576)setQuestions(await f.text());}}/></label>
      {!!rows.length&&<><button className="btn" onClick={()=>exportRows(false)}>CSV</button><button className="btn" onClick={()=>exportRows(true)}>Markdown</button></>}</div>
    {error&&<small role="alert">{error}</small>}
    {rows.map((r,i)=><div className="lm-entry" data-model="comparison" key={i}><div className="lm-row">
      <b>{t(labels[r.requested])}{r.localRank?' · '+t('专用重排'):''}{r.match!=null?' · '+(r.match?'#'+r.match:t('未进入前十')):''}</b>
      <button className="btn" disabled={working||!!r.warnings.length||!r.rows.length||r.requested!==r.mode||r.localRank!==r.ranked} onClick={()=>save({mode:r.requested,rank:r.localRank})}>{t('设为默认')}</button></div>
      <small>{r.query}</small><Details result={r} count={r.rows.length} compact/>
      {r.rows.slice(0,3).map(x=><small key={x.id}>{x.name} · {x.heading} · L{x.line}</small>)}</div>)}
  </div>;
}
function Defaults({s,libs,stats,save,configure}){
  const {cfg}=s;
  const embeddings=modelsFor(s,'embedding');
  const model=embeddings.find(m=>m.key===cfg.embedding);
  const ranker=modelsFor(s,'rerank').find(m=>m.key===cfg.rerank);
  const available=!!model||libs.some(lib=>lib.retrieval?.embedding);
  const source=m=>({name:m.name,remote:!!m.provider,endpoint:m.endpoint});
  const setup=<button className="lm-link" onClick={()=>configure('models')}>{t('配置模型')}</button>;
  const inherited=t('默认')+' · '+(model?.name||t('仅关键词'));
  return <>
    <article className="lm-card lm-defaults">
      <div className="lm-row"><b><Search size={16}/><Caption name="检索方式"/></b>{setup}</div>
      <Segments label="检索方式" options={modes} selected={available?cfg.mode:'keyword'}
        choose={mode=>save({mode})} disabled={!available}/>
      {model?<ModelLine model={source(model)}/>:<small>{t(cfg.embedding?'模型缺失':'未启用向量模型时使用关键词。分数只用于排序。')}</small>}
      <div className="lm-row lm-rule"><b><Activity size={16}/><Caption name="专用模型重排" topic="重排序"/></b>
        <button className="lm-switch" data-model="default-rank" role="switch" aria-label={t('专用模型重排')}
          aria-checked={!!ranker&&cfg.rank} disabled={!ranker} onClick={()=>save({rank:!cfg.rank})}><i/></button></div>
      {ranker?<ModelLine model={source(ranker)}/>:<small>{t('专用重排模型不可用')}</small>}
      <div className="lm-rule"><Select name="证据不足时" items={guards} value={cfg.guard} onChange={guard=>save({guard})}/></div>
    </article>
    <article className="lm-card">
      <div className="lm-row"><b><Database size={16}/><Caption name="索引状态"/></b>
        <small>{t('{count} 个向量',{count:stats.count||0})} · {formatSize(stats.bytes||0)}</small></div>
      {!libs.length&&<p>{t('请先选择知识库')}</p>}
      {libs.map(l=>{
        const override=cfg.overrides[l.id]||'';
        const choices=embeddings.filter(m=>!l.detached||!m.provider);
        const options={'':l.detached&&model?.provider?t('仅关键词'):inherited,off:t('仅关键词'),
          ...Object.fromEntries(choices.map(m=>[m.key,m.name]))};
        if(override&&!options[override])options[override]=t('模型缺失')+' · '+override;
        const status=l.progress?.error||l.vector?.failed?'索引异常':l.progress?'正在索引':l.retrieval?.ready?'语义索引就绪':'关键词检索';
        return <div className="lm-entry" key={l.id}>
          {choices.length||override?<Select name={l.name} items={options} value={override} data-model="override"
            onChange={v=>save({overrides:{...cfg.overrides,[l.id]:v}})}/>:<b>{l.name}</b>}
          <small>{[t('{count} 篇文档',{count:l.files}),t('{count} 个片段',{count:l.chunks}),t(status),l.paused&&t('已暂停')].filter(Boolean).join(' · ')}
            {l.progress?.total>0?' · '+Math.floor(l.progress.done*100/l.progress.total)+'%':''}</small>
          {l.progress?.total>0&&<progress value={l.progress.done} max={l.progress.total}/>}
          {l.vector?.ready&&<small>{ms(l.vector.ms)} · {t('复用')} {l.vector.reused}</small>}
        </div>;
      })}
    </article>
  </>;
}

export function ModelSettings({library=false,configure}){
  const tabs=library?['检索设置','检索测试']:['模型管理','性能与资源','存储'];
  const [tab,pick]=useState(0),[s,set]=useState(),[libs,setLibs]=useState([]),[stats,setStats]=useState({});
  const [status,note]=useState(''),[error,fail]=useState('');
  const sequence=useRef(0);
  const [actionName,setAction]=useState('');
  const refresh=useCallback(async()=>{
    const version=++sequence.current;
    try{
      const r=await window.lulu.models('state');
      if(version!==sequence.current)return;
      if(!r.ok)throw Error(r.error);
      // Don't expose an actionable test tab until its library selection exists.
      if(!library){set(r.value);if(tab!==2)return;}
      const [items,info]=await Promise.all([library?knowledge('list'):null,tab===0||!library?knowledge('stats'):null]);
      if(version!==sequence.current)return;
      if(items){setLibs(items);set(r.value);}
      if(info)setStats(info);
    }catch(e){if(version===sequence.current)fail(e.message);}
  },[library,tab]);
  useEffect(()=>{
    refresh();
    let timer;
    const off=window.lulu.onKnowledgeState(({id,progress})=>{
      if(progress){
        if(library)setLibs(items=>items.map(l=>l.id===id?{...l,progress}:l));
      }else{
        clearTimeout(timer);
        timer=setTimeout(refresh,90);
      }
    });
    return ()=>{sequence.current++;clearTimeout(timer);off();};
  },[refresh]);
  // Index events drive normal updates. Poll only a live transfer or the CPU monitor.
  const active=actionName==='download'||!!s?.busy;
  useEffect(()=>{
    if(!active&&(library||tab!==1))return;
    let stopped=false,timer;
    const poll=async()=>{
      const r=await window.lulu.models('state');
      if(stopped)return;
      if(r.ok)set(r.value);
      timer=setTimeout(poll,active?400:3000);
    };
    timer=setTimeout(poll,active?400:3000);
    return ()=>{stopped=true;clearTimeout(timer);};
  },[library,tab,active]);
  const act=async(action,input)=>{
    if(action==='stop'){await window.lulu.models(action);return;}
    if(actionName)return;
    setAction(action);fail('');note(t('处理中…'));
    try{
      const r=await (action==='clean'?window.lulu.knowledge('clean'):action==='drop'?window.lulu.dropModel(input):window.lulu.models(action,input));
      if(!r.ok)throw Error(r.error);
      if(r.value?.paused)note(t('已暂停'));
      else if(['zip','folder','drop','download','service'].includes(action))note(r.value?t('已验证，请选择模型启用'):'');
      else note(t('完成'));
      return r.value;
    }catch(e){fail(e.message);note('');}
    finally{await refresh();setAction('');}
  };
  const save=patch=>act('save',patch);
  if(!s)return <p>{error||t('加载')}</p>;
  const {hw,cfg,limits,progress}=s;
  return <div className="lm" onDragOver={e=>{e.preventDefault();e.stopPropagation();}} onDrop={e=>{
    e.preventDefault();e.stopPropagation();const f=e.dataTransfer.files[0];if(f&&!library&&!s.busy)act('drop',f);
  }}>
    <div className="lm-tabs">{tabs.map((title,i)=><button data-model-tab={i} key={title} aria-pressed={tab===i} onClick={()=>{fail('');note('');pick(i);}}>{t(title)}</button>)}</div>
    {error&&<small role="alert">{error}</small>}
    {progress&&<div className="lm-row"><b>{s.catalog.find(m=>m.id===progress.id)?.name}</b><progress max={progress.total} value={progress.done}/><small>{formatSize(progress.done)} / {formatSize(progress.total)}</small>
      <button className="btn" disabled={s.busy&&progress.done>=progress.total} onClick={()=>s.busy?act('stop'):act('download',{id:progress.id})}>{t(s.busy?'暂停':'重试')}</button>
      {!s.busy&&<button className="btn" onClick={()=>act('cancel')}>{t('取消')}</button>}</div>}
    <fieldset className="lm-content" disabled={!!actionName||s.busy}>
    {library?tab===1?<Compare libs={libs} save={save} configure={configure}/>:<Defaults {...{s,libs,stats,save,configure}}/>:
      tab===0?<Manager {...{s,act,save,configure}}/>:tab===1?<>
      <article className="lm-card"><b><Cpu size={16}/>{hw.cpu}</b><small>{hw.arch} · {hw.threads} CPU · {hw.avx2?'AVX2 · ':''}{hw.ram} MiB</small>
        <Select name="性能模式" items={profiles} value={cfg.profile} onChange={profile=>save({profile})}/>
        <p>{t(profiles[limits.level])} · {limits.threads} {t('线程')} · Batch {limits.batch} · Top {limits.top} · {t('重排序')} {limits.rerank}</p>
        <small>RSS {formatSize(s.rss)} · {t('空闲释放')} {limits.idle} min</small>
        <div className="lm-row"><button className="btn" onClick={()=>act('release')}>{t('释放内存')}</button>
          <button className="btn" onClick={()=>act('diagnose')}>{t('导出诊断')}</button></div>
      </article>
    </>:<>
      {['root','index'].map(k=><article key={k} className="lm-card">
        <b><HardDrive size={16}/><Caption name={k==='root'?'模型目录':'向量索引目录'}/></b><small>{s[k]}</small>
        <div className="lm-row"><button className="btn" onClick={()=>act('open',{index:k==='index'})}>{t('打开所在位置')}</button>
          <button className="btn" onClick={()=>act(k)}>{t('选择目录')}</button>
          {k==='root'?<button className="btn" onClick={()=>act(k,{copy:true})}>{t('复制并切换')}</button>:
            <button className="btn" disabled={stats.running>0} onClick={()=>act('clean')}>{t('清理失效索引')}</button>}</div>
        {k==='root'?s.installed.map(m=><div key={m.key}><small>{m.name} · {formatSize(m.bytes)}</small>
          <progress value={m.bytes} max={s.installed.reduce((n,x)=>n+x.bytes,0)}/></div>):<small>{t('{count} 个向量',{count:stats.count||0})} · {formatSize(stats.bytes||0)}</small>}
      </article>)}
    </>}
    </fieldset>
    <small role="status">{status}</small>
  </div>;
}
export function VectorProgress({open}){
  const [tasks,set]=useState({});
  useEffect(()=>window.lulu.onKnowledgeState(({id,progress})=>set(old=>{
    if(!progress?.semantic&&!old[id])return old;
    const next={...old};if(progress?.semantic)next[id]=progress;else delete next[id];return next;
  })),[]);
  const job=Object.values(tasks)[0];
  return job?<button className="ai-status" title={job.file} onClick={open}>{t('语义')} {job.done}/{job.total}</button>:null;
}
