import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FileText, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { t } from '../shared/i18n.js';
import './search.css';

const api = window.lulu;

function Result({file, content, open, workspaces}) {
  const label = workspaces.find(ws => ws.rootPath === file.root)?.name || file.root;
  const location = label ? (file.directory === '.' ? label : label + ' / ' + file.directory.replace(/\\/g,'/')) : file.path;
  const first = file.hits[0];
  return <div className="search-file">
    <button type="button" className="search-result-item" title={file.path}
            onClick={() => open(file,content ? first : null)}>
      <FileText size={15} />
      <strong>{content ? file.name : <>
        {file.name.slice(0,first.from)}<mark>{first.text}</mark>{file.name.slice(first.to)}
      </>}</strong>
      <span className="path" dir="auto">{location}</span>
      {content && <span className="search-count">{file.matches}</span>}
    </button>
    {content && file.hits.map(hit =>
      <button type="button" className="search-hit" key={hit.from} onClick={() => open(file,hit)}
              title={t('第 {line} 行，第 {column} 列',hit)}>
        <span className="search-position">{hit.line}:{hit.column}</span>
        <span className="search-excerpt">{hit.before}<mark>{hit.text}</mark>{hit.after}</span>
      </button>
    )}
  </div>;
}

// Keep the last query and filters while the panel is closed, but never keep a
// stale result set. Reopening also picks up edits made outside the application.
export function SearchOverlay({open, onClose, onOpenFile, workspaces, documents, tabs, activeTab,onKnowledge}) {
  const dialog = useRef(null);
  const input = useRef(null);
  const immediate = useRef(false);
  const [query,setQuery] = useState('');
  const [composing,setComposing] = useState(false);
  const [mode,setMode] = useState('filename');
  const [scope,setScope] = useState('all');
  const [folder,setFolder] = useState('');
  const [fileMask,setFileMask] = useState('');
  const [offset,setOffset] = useState(0);
  const [refresh,setRefresh] = useState(0);
  const [response,setResponse] = useState(null);
  const [folderError,setFolderError] = useState('');
  const content = mode === 'content';
  const workspace = workspaces.find(item => item.rootPath === scope);
  const current = scope === 'current';
  const hasTemporary = documents.some(item => item.temporary);
  const temporaryOnly = scope === 'temporary' || (scope === 'all' && !workspaces.length);
  const tabsOnly = current || scope === 'tabs' || temporaryOnly;
  const available = temporaryOnly ? hasTemporary : tabsOnly ? (current ? !!activeTab : !!tabs.length) :
    scope === 'all' ? !!workspaces.length : !!workspace || scope === 'folder';

  useLayoutEffect(() => {
    if (!open) return;
    const el = dialog.current;
    el.showModal();
    input.current.select();
    return () => el.close();
  }, [open]);

  useEffect(() => {
    if (!open) {
      setOffset(0);
      setComposing(false);
      setResponse(null);
      setFolderError('');
      if (!available) setScope(workspaces.length || hasTemporary || !tabs.length ? 'all' : 'tabs');
    }
  }, [open,available,workspaces,hasTemporary,tabs.length]);

  const request = useMemo(() => {
    if (!open || composing || !query.trim() || !available) return null;
    const roots = tabsOnly || scope === 'all' ? workspaces.map(ws => ws.rootPath) :
      [scope === 'folder' ? folder : scope];
    const files = current ? [activeTab] : temporaryOnly ? documents.filter(item => item.temporary) :
      scope === 'all' ? documents : tabs;
    const buffers = files.map(tab =>
      ({path:tab.path, content:content ? tab.content : '', temporary:scope === 'all' && tab.temporary}));
    return {query, mode, fileMask, roots, buffers, tabsOnly, inFolder:scope === 'folder', offset};
  }, [open,composing,query,available,scope,tabsOnly,temporaryOnly,workspaces,folder,current,activeTab,documents,tabs,content,mode,fileMask,offset,refresh]);

  useEffect(() => {
    if (!request) return;
    let obsolete = false, running = false;
    const timer = setTimeout(async () => {
      running = true;
      try {
        const result = await api.search(request);
        if (obsolete) return;
        if (result.ok && request.offset && request.offset >= result.total) setOffset(0);
        else setResponse({request,result});
      } catch (error) {
        if (!obsolete) setResponse({request,result:{ok:false,error:error.message}});
      } finally {
        running = false;
      }
    }, immediate.current ? 0 : 220);
    immediate.current = false;
    return () => {
      obsolete = true;
      clearTimeout(timer);
      if (running) api.cancelSearch();
    };
  }, [request]);

  if (!open) return null;
  const result = request && response?.request === request ? response.result : null;
  const busy = !!request && !result;
  const scopeLabel = workspace?.rootPath || (scope === 'folder' ? folder : current ? activeTab?.path : '');
  function submit(next = 0) {
    if (composing || !query.trim()) return;
    immediate.current = true;
    setOffset(next);
    setRefresh(n => n+1);
  }
  async function chooseScope(value) {
    setFolderError('');
    if (value === 'browse') {
      try {
        const selected = await api.chooseSearchFolder();
        if (!selected) return;
        setFolder(selected);
        value = 'folder';
      } catch (error) {
        setFolderError(error.message);
        return;
      }
    }
    setScope(value);
    setOffset(0);
    input.current?.focus();
  }
  function openMatch(file, hit) {
    dialog.current.close();
    onClose();
    onOpenFile(file.path,file.name,hit);
  }
  function keys(event) {
    if (event.nativeEvent.isComposing || composing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'Enter' && event.target.tagName === 'INPUT') {
      event.preventDefault();
      submit();
    } else if (['ArrowDown','ArrowUp'].includes(event.key) &&
      (event.target === input.current || event.target.closest('.search-results'))) {
      event.preventDefault();
      const items = Array.from(dialog.current.querySelectorAll(content ? '.search-hit' : '.search-result-item'));
      const index = items.indexOf(event.target) + (event.key === 'ArrowDown' ? 1 : -1);
      if (index < 0) input.current.focus();
      else items[Math.min(index,items.length-1)]?.focus();
    }
  }

  return <dialog ref={dialog} className="search-overlay" aria-label={t('搜索')} onKeyDown={keys}
      onCancel={e => {e.preventDefault(); if (!composing) onClose();}}
      onClick={e => {if (e.target === e.currentTarget) onClose();}}>
    <div className="search-input-row">
      <div className="search-main-row">
        <div className="search-scope-tabs">
          {['filename','content'].map(value =>
            <button type="button" key={value} data-mode={value} aria-pressed={mode === value}
              className={'scope-tab' + (mode === value ? ' active' : '')}
              onClick={() => {setMode(value); setOffset(0); input.current.focus();}}>
              {value === 'filename' ? t('文件名') : t('文件内容')}
            </button>
          )}
          <button type="button" data-mode="knowledge" className="scope-tab" onClick={()=>onKnowledge(query)}>{t('知识搜索')}</button>
        </div>
        <input ref={input} className="search-query" value={query} autoFocus
               placeholder={content ? t('搜索文件内容…') : t('搜索文件名…')}
               aria-label={content ? t('文件内容') : t('文件名')}
               onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
               onChange={e => {setQuery(e.target.value); setOffset(0);}} />
        <button className="btn primary" disabled={!query.trim() || !available || composing} onClick={() => submit()}>
          <Search size={14}/>{t('搜索')}
        </button>
        <button className="icon-btn" title={t('关闭')} aria-label={t('关闭')} onClick={onClose}><X size={16}/></button>
      </div>
      <div className="search-filters">
        <label>{t('搜索范围')}
          <select value={scope} title={scopeLabel} onChange={e => chooseScope(e.target.value)}>
            <option value="all">{t('全部工作区')}</option>
            {hasTemporary && <option value="temporary">{t('临时文件')}</option>}
            <option value="current" disabled={!activeTab}>{t('当前文件')}{activeTab && ' · '+activeTab.name}</option>
            <option value="tabs" disabled={!tabs.length}>{t('已打开的文件')}</option>
            {!!workspaces.length && <optgroup label={t('工作区')}>
              {workspaces.map(ws => <option key={ws.rootPath} value={ws.rootPath} title={ws.rootPath}>
                {ws.name} · {ws.rootPath}
              </option>)}
            </optgroup>}
            {folder && <option value="folder">{folder}</option>}
            <option value="browse">{t('选择搜索目录')}…</option>
          </select>
        </label>
        <label className="file-mask-label">{t('文件筛选')}
          <input value={fileMask} placeholder="*.md, *.mdx, *.markdown"
                 onChange={e => {setFileMask(e.target.value); setOffset(0);}} />
        </label>
      </div>
    </div>
    <div className="search-summary" role="status">
      {!available ? t('请添加工作区或选择搜索目录。') :
       !request ? t('输入关键词自动搜索，按 Enter 立即搜索。') :
       busy ? t('搜索中…') : !result.ok ? t('搜索失败') + ' · ' + (result.error || t('未知错误')) :
       !result.total ? t('没有找到匹配的文件。') :
       t('{files} 个文件，{total} 处匹配',result)}
      {!!result?.skipped && <span className="search-warning">{t('已跳过 {n} 个无法读取的文件或目录',{n:result.skipped})}</span>}
      {result?.total > result?.pageSize && <div className="search-pagination">
        <button className="icon-btn" disabled={!offset} title={t('上一页')} onClick={() => submit(offset-result.pageSize)}><ChevronLeft size={15}/></button>
        {1+offset/result.pageSize} / {Math.ceil(result.total/result.pageSize)}
        <button className="icon-btn" disabled={offset+result.pageSize >= result.total} title={t('下一页')} onClick={() => submit(offset+result.pageSize)}><ChevronRight size={15}/></button>
      </div>}
    </div>
    {folderError && <div className="search-summary search-warning" role="alert">{folderError}</div>}
    {!!result?.results?.length && <div className="search-results" aria-busy={busy}>
      {result.results.map(file => <Result key={file.path} file={file} content={content} open={openMatch} workspaces={workspaces}/>)}
    </div>}
  </dialog>;
}
