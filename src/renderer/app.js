import './settings.css';
import {HistoryContext,historyId,useHistory,protect,saved,call as historyCall,changed as historyChanged} from './history-client.js';
import {HistoryTab,HistoryForm,HistoryStatus,HistoryDelete} from './history.js';
import {WorkspacePanel} from './workspace-panel.js';
import {Loading,MarkdownPreview} from './markdown-preview.js';
import {History} from 'lucide-react';
import './ai.css';
import './conversations.css';
import {useMemory} from './use-memory.js';
import {MemoryCenter,MemoryStatus} from './memory-center.js';
import {memoryId,centerId,chatTab,useConversations} from './conversation-state.js';
import {ChatList,chatActions} from './conversation-ui.js';
import {AIPanel} from './ai-panel.js';
import {KnowledgeDialog} from './knowledge.js';
import {VectorProgress} from './model-settings.js';
import { t } from '../shared/i18n.js';
import { applyPreferences, loadPreferences, savePreferences } from './preferences.js';
import { SettingsDialog, Tour } from './settings.js';
import { SearchOverlay } from './search.js';
import { closedTemporaryFile, fileTab, normalizedPath, pathKey, useTemporaryFiles, useTemporarySession } from './temporary-files.js';
import { FormulaDialog } from './formula-editor.js';
import { DiagramDialog } from './diagram-dialog.js';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LuluMarkdownEditor } from './LuluMarkdownEditor.js';
import { FormatToolbar, InsertDialog } from './format-toolbar.js';
import { shortcut } from '../editor/markdown-commands.js';
import {
  ChevronDown,
  Code,
  File,
  FileInput,
  FileText,
  Folder,
  LibraryBig,
  Plus,
  Search,
  Sparkles,
  Settings,
  Save,
  X,
} from 'lucide-react';

const api = window.lulu;
const initialPreferences = loadPreferences();
applyPreferences(initialPreferences);

function useToast() {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const show = useCallback((message, type) => {
    clearTimeout(timer.current);
    setToast({ message, type: type || 'info' });
    timer.current = setTimeout(() => setToast(null), 2800);
  }, []);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  const clear = useCallback(() => {
    clearTimeout(timer.current);
    setToast(null);
  }, []);
  return { toast, show, clear };
}

// File content changes on every keystroke. The tree only needs paths, names
// and the active tab. Event handlers still need the latest editor buffers.
function useTreeAction(handler) {
  const current = useRef(handler);
  React.useLayoutEffect(() => { current.current = handler; },[handler]);
  return useCallback((...args) => current.current(...args),[]);
}

function ExportProgress({ format, name, stage, percent }) {
  const dialog = useRef(null);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog className="export-progress" ref={dialog} aria-labelledby="export-title"
            onCancel={(event) => event.preventDefault()}>
      <div className="export-heading">
        <FileText size={20} aria-hidden="true" />
        <strong id="export-title">{t('正在导出 {format}',{format:format.toUpperCase()})}</strong>
        <span>{percent}%</span>
      </div>
      <div className="export-name" title={name}>{name}</div>
      <progress aria-label={t('导出进度')} value={percent} max="100" />
      <div role="status">{stage}</div>
    </dialog>
  );
}

function EditorTabs({tabs, activeId, onSelect, onClose}) {
  const strip = useRef(null);
  React.useLayoutEffect(() => {
    const el = strip.current;
    const selected = el.querySelector('.active');
    if (!selected) return;
    const reveal = () => selected.scrollIntoView({block:'nearest', inline:'nearest'});
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(el);
    observer.observe(selected);
    return () => observer.disconnect();
  }, [activeId, tabs.length]);

  useEffect(() => {
    const el = strip.current;
    function scrollTabs(event) {
      if (event.ctrlKey || event.metaKey || event.deltaX || !event.deltaY || el.scrollWidth <= el.clientWidth) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? el.clientWidth : 1;
      el.scrollLeft += event.deltaY * unit;
    }
    el.addEventListener('wheel', scrollTabs, {passive:false});
    return () => el.removeEventListener('wheel', scrollTabs);
  }, []);

  return <div className="tab-strip" ref={strip}>
    {tabs.map(tab => (
      <div key={tab.id} className={tab.id === activeId ? 'editor-tab active' : 'editor-tab'}
        onClick={() => onSelect(tab.id)} title={tab.path}>
        {chatTab(tab.id)?<Sparkles size={13}/>:tab.id===historyId?<History size={13}/>:<FileText size={13} />}
        <span className="tab-name">{tab.name}</span>
        {tab.dirty && <span className="dirty" title={t('未保存的更改')} />}
        <button className="tab-close" aria-label={t('关闭') + ' ' + tab.name}
          onClick={e => { e.stopPropagation(); onClose(tab.id); }}>
          <X size={12} />
        </button>
      </div>
    ))}
  </div>;
}

function App() {
  const [prefs, setPrefs] = useState(initialPreferences);
  const [page, setPage] = useState(initialPreferences.toured ? null : 'tour');
  const closePage = () => setPage(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [documents, setDocuments] = useState([]);
  const openTabs = useMemo(() => documents.filter(item => !item.closed), [documents]);
  const temporaryFiles = useMemo(() => documents.filter(item => item.temporary), [documents]);
  const [activeTabId, setActiveTabId] = useState(null);
  const latest = useRef({documents,activeTabId});
  React.useLayoutEffect(() => { latest.current = {documents,activeTabId}; },[documents,activeTabId]);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [library,setLibrary]=useState(null);
  const [knowledgeRequest,setKnowledgeRequest]=useState(null);
  useEffect(()=>{
    const open=e=>setLibrary({source:e.detail});
    window.addEventListener('lulu-library',open);
    return ()=>window.removeEventListener('lulu-library',open);
  },[]);
  const [ai,setAI] = useState(null);
  const chatRef=useRef(null);
  const [chatRevision,refreshChats]=useState(0);
  const [aiOpen,setAIOpen] = useState(false);
  const [chatSlot,setSlot]=useState(null);
  const { toast, show, clear: clearToast } = useToast();
  const chats=useConversations({config:ai,setAI,show,workspaces,documents,activeTabId,setActiveTabId,setAIOpen,setPage,revision:chatRevision});
  chats.memory=useMemory(chats);
  chats.onRootMove.current=chats.memory.prefs;
  useEffect(()=>{
    function choose({detail:{type,path,action}}) {
      if(action==='history')return chats.linkedHistory(path);
      if(!ai?.enabled)return setPage('ai');
      chats.create({type,link:path});
    }
    window.addEventListener('lulu-chat',choose);
    return ()=>window.removeEventListener('lulu-chat',choose);
  },[chats]);
  useEffect(() => {
    api.ai('read').then(result => {
      if (result.ok) setAI(result.config);
      else show(result.error || t('请检查 AI 设置'),'error');
    }).catch(() => show(t('请检查 AI 设置'),'error'));
  },[show]);
  const [viewMode, setViewMode] = useState('preview');
  const editorRef = useRef(null);
  const change = updates => {
    const next = {...prefs, ...updates};
    applyPreferences(next);
    setPrefs(next);
    if (!savePreferences(next)) show(t('无法保存偏好设置'), 'error');
  };
  useEffect(() => {
    if (page === 'tour' && !prefs.toured) {
      const next = {...prefs, toured:true};
      setPrefs(next);
      if (!savePreferences(next)) show(t('无法保存偏好设置'), 'error');
    }
  }, [page, prefs, show]);
  const pendingSelection = useRef(null);
  const previewFailed = useCallback(error => {
    setViewMode('code');
    show(t('正文渲染失败，已切换到源码模式') + ' · ' + error.message,'error');
  },[show]);
  const [diagram, setDiagram] = useState(null);
  const [formula, setFormula] = useState(null);
  const [warning, setWarning] = useState(null);
  const reveal = useCallback((handle, pending) => {
    handle.reveal(pending.range);
    // Link targets, Mermaid source and Markdown delimiters can be invisible
    // in the visual editor. Only switch views when the hit isn't selectable.
    if (pending.match && !handle.view && window.getSelection()?.toString() !== pending.match) {
      pendingSelection.current = pending;
      setViewMode('code');
    }
  }, []);
  const onReady = useCallback(handle => {
    editorRef.current = handle;
    const pending = pendingSelection.current;
    pendingSelection.current = null;
    if (pending?.tab === activeTabId && pending.range) reveal(handle,pending);
  }, [activeTabId,reveal]);
  function toggleView() {
    pendingSelection.current = {tab:activeTabId, range:editorRef.current?.selection()};
    setViewMode(mode => mode === 'preview' ? 'code' : 'preview');
  }
  useEffect(() => { setWarning(null); }, [activeTabId]);
  useEffect(() => {
    if (viewMode !== 'code') return;
    const images = warning?.tab === activeTabId ? warning.images : [];
    editorRef.current?.markMissing?.(images.map(item => item.line), images[warning?.index]);
  }, [warning, viewMode, activeTabId]);
  const [folderTargets, setFolderTargets] = useState([]);
  const onLocated = useCallback(() => setFolderTargets([]),[]);
  const locateFolders = useCallback(targets => {
    if (!targets.length) return;
    setSidebarOpen(true);
    setWorkspaces(previous => {
      const next = [...previous];
      for (const {rootPath,name} of targets) {
        if (!next.some(ws => pathKey(ws.rootPath) === pathKey(rootPath))) next.push({name,rootPath});
      }
      return next.length === previous.length ? previous : next;
    });
    setFolderTargets(targets.map(({rootPath,segments = []}) => {
      const chain = [rootPath];
      for (const segment of segments) chain.push(chain.at(-1) + '/' + segment);
      return chain;
    }));
  },[]);

  useEffect(() => {
    api.workspaceList().then((list) => {
      if (Array.isArray(list) && list.length > 0) {
        setWorkspaces(list.map((entry) => ({
          name: entry.name || entry.rootPath?.split(/[\\/]/).pop() || t('工作区'),
          rootPath: entry.rootPath,
        })));
      }
    }).catch(err => show(t('读取工作区失败') + ' · ' + err.message, 'error'));
  }, [show]);

  const addWorkspace = useCallback(async () => {
    const result = await api.workspaceAdd().catch(err=>({ok:false,error:err.message}));
    if (result.ok) {
      locateFolders([result]);
      if (result.duplicate) show(t('该工作区已经添加过了'), 'info');
    } else if (!result.canceled) {
      show(t('添加工作区失败') + ' · ' + result.error, 'error');
    }
  }, [show, locateFolders]);

  const removeWorkspace = useCallback(async (rootPath) => {
    const result = await api.workspaceRemove(rootPath);
    if (result.ok) {
      setWorkspaces(prev => prev.filter(w => w.rootPath !== rootPath));
    }
    else show(result.error, 'error');
  }, [show]);

  function onWorkspaceName(rootPath, name) {
    setWorkspaces(prev => prev.map(ws => ws.rootPath === rootPath ? {...ws, name} : ws));
  }

  function onPathChange(oldPath, newPath, moved) {
    chats.relocate(oldPath,newPath);
    historyCall('relocate',{path:oldPath,to:newPath,root:history.root(newPath)}).then(historyChanged).catch(history.report);
    const from = pathKey(oldPath);
    setDocuments(prev => prev.map(tab => {
      const current = normalizedPath(tab.path);
      if (pathKey(current) !== from && !pathKey(current).startsWith(from + '/')) return tab;
      const path = newPath + current.slice(normalizedPath(oldPath).length);
      return {...tab, path, name:path.split(/[\\/]/).pop(), temporary:tab.temporary && !moved};
    }).filter(item => !item.closed || item.temporary));
  }

  const requestId = useRef(0);
  const restoreFiles = useCallback((files,active) => {
    setDocuments(prev => {
      const existing = new Set(prev.map(tab => pathKey(tab.path)));
      const restored = new Set(files.map(tab => pathKey(tab.path)));
      return [...files.filter(tab => !existing.has(pathKey(tab.path))),
        ...prev.map(tab => restored.has(pathKey(tab.path)) ? {...tab,temporary:true} : tab)];
    });
    if (!requestId.current && active) {
      setActiveTabId(active.id);
    }
  },[]);
  const restoring = useTemporarySession(temporaryFiles,activeTabId,restoreFiles,show);
  const [opening, setOpening] = useState('');
  const openFile = useCallback(async (filePath, name, hit, temporary = false) => {
    const id = ++requestId.current;
    function locate(tab) {
      if (!hit) return;
      let {from,to,text} = hit;
      if (hit.file) {
        const value=tab.content.replace(/\r\n?/g,'\n');
        if (hit.title) {
          const line=value.slice(from).split('\n')[0];
          const offset=line.indexOf(hit.title);
          if(offset<0) return show(t('文件内容已变化，请重新搜索。'),'info');
          from+=offset; text=hit.title; to=from+text.length;
        } else if (hit.body && value.slice(hit.start,hit.start+hit.body.length)!==hit.body) {
          const start=value.indexOf(hit.body);
          if(start<0 || value.indexOf(hit.body,start+1)>=0) return show(t('文件内容已变化，请重新搜索。'),'info');
          from+=start-hit.start;to=from+text.length;
        }
      }
      if (tab.content.replace(/\r\n?/g,'\n').slice(from,to) !== text) {
        show(t('文件内容已变化，请重新搜索。'), 'info');
        return;
      }
      const pending = {tab:tab.id, range:{from,to}, match:text};
      if (tab.id === activeTabId && editorRef.current) reveal(editorRef.current,pending);
      else pendingSelection.current = pending;
    }
    setOpening('');
    const key = pathKey(filePath);
    const existing = documents.find(tab => pathKey(tab.path) === key);
    if (existing && !existing.closed) {
      if (temporary && !existing.temporary) {
        setDocuments(prev => prev.map(tab => tab.id === existing.id ? {...tab,temporary:true} : tab));
      }
      setActiveTabId(existing.id);
      locate(existing);
      return;
    }
    setOpening(name);
    const result = await api.fsReadFile(filePath).catch(err => ({ error:err.message }));
    if (id !== requestId.current) return;
    setOpening('');
    if (!result.ok) {
      show(t('无法打开 {name}', {name}) + ' · ' + result.error, 'error');
      return;
    }
    // A session restore, rename or removal may have finished during the read.
    const current = latest.current.documents.find(item => pathKey(item.path) === key);
    if (existing && current?.id !== existing.id) return;
    if (current && !current.closed) {
      setActiveTabId(current.id);
      locate(current);
      return;
    }
    const tab = fileTab(current?.path ?? filePath,name,result,temporary || !!current?.temporary,current?.id);
    setDocuments(prev => current ? prev.map(item => item.id === current.id ? tab : item) : [...prev,tab]);
    setActiveTabId(tab.id);
    locate(tab);
  }, [documents, activeTabId, reveal, show]);
  const openSource=row=>row.file.startsWith('lulu-index://')
    ?show(t('仅有索引快照。编辑知识库并选择本机来源后可恢复同步。'),'error')
    :openFile(row.file,row.name,row.from==null?null:row);

  function applyClose(next, active = activeTabId) {
    setDocuments(next);
    if (!active || chatTab(active) || active===historyId || next.some(tab => !tab.closed && tab.id === active)) return;
    const last = next.findLast(tab => !tab.closed);
    setActiveTabId(last?.id ?? null);
  }
  function closeTab(tabId, {removeFromList = false} = {}) {
    if(chatTab(tabId))return chats.close(tabId);
    if(tabId===historyId) return history.close();
    const tab = documents.find(item => item.id === tabId);
    if (!tab) return;
    if (tab.dirty && !window.confirm(t('“{name}”有未保存的更改，确定放弃更改并关闭？',{name:tab.name}))) return;
    if(tab.dirty) history.dismiss(tab);
    applyClose(tab.temporary && !removeFromList
      ? documents.map(item => item === tab ? closedTemporaryFile(tab) : item)
      : documents.filter(item => item !== tab));
  }
  const [deleteHistory,askDelete]=useState(null);
  async function onDeleted(file) {
    const key = pathKey(file);
    const affected = documents.filter(tab => pathKey(tab.path) === key || pathKey(tab.path).startsWith(key + '/'));
    if (affected.some(tab => tab.dirty) && !window.confirm(t('所选项目包含未保存的更改，仍要放弃更改并删除吗？'))) return {canceled:true};
    const tracked=history.data.docs.filter(d=>!d.deleted&&(pathKey(d.path)===key||pathKey(d.path).startsWith(key+'/')));
    const purge=tracked.length?await new Promise(resolve=>askDelete({file,docs:tracked,days:history.data.config.trashDays,resolve})):false;
    if(purge===null)return {canceled:true};
    if(!purge)for(const d of tracked) {
      try {await historyCall('check',{id:d.id});}
      catch(error) {return {ok:false,error:error.message};}
    }
    const result = await api.fsDelete(file).catch(error => ({ok:false,error:error.message}));
    if(result.ok&&tracked.length) await historyCall('trash',{path:file,purge}).then(historyChanged).catch(history.report);
    if (result.ok && affected.length) {
      // A slow directory deletion must not discard edits made while waiting.
      const {documents:current,activeTabId:active} = latest.current;
      const next = current.filter(tab => !affected.includes(tab));
      applyClose(next,active);
    }
    return result;
  }

  const selectTab = useCallback((tabId) => {
    requestId.current++;
    setOpening('');
    const tab = openTabs.find((t) => t.id === tabId);
    if (!tab) return;
    setActiveTabId(tabId);
  }, [openTabs]);

  const activeTab = openTabs.find((t) => t.id === activeTabId) || null;
  const workspacePath = useMemo(() => {
    if (!activeTab) return;
    const source = pathKey(activeTab.path);
    return workspaces.map(w => w.rootPath)
      .filter(root => source.startsWith(pathKey(root).replace(/\/$/, '') + '/'))
      .sort((a, b) => b.length - a.length)[0];
  }, [activeTab?.path, workspaces]);

  const [saving,setSaving] = useState(false);
  const savingRef = useRef(false);
  const saveOne = useCallback(async (tab,as = false,notify=false) => {
    const {path,content,id,revision} = tab;
    try {
      const bytes = tab.bom + (tab.eol === '\n' ? content : content.replace(/\n/g,tab.eol));
      const others = as ? latest.current.documents.filter(t => t.id !== id && !t.closed).map(t => t.path) : [];
      let result = as ? await api.fsSaveAs(bytes,others,{path,revision}) : await api.fsWriteFile(path,bytes,revision);
      if (result.sameDocument) as=false;
      if (result.conflict) {
        if (!window.confirm(t('“{name}”已被其他程序修改或删除。要用编辑器中的内容覆盖磁盘文件吗？',{name:tab.name}))) return false;
        if(result.revision) await historyCall('check',{path,confirmed:true}).catch(e=>show(e.message,'error'));
        // Check the confirmed revision again, in case it changed during the prompt.
        result = await api.fsWriteFile(path,bytes,result.revision);
      }
      if (result.canceled) return false;
      if (!result.ok) throw Error(result.error || t('文件内容已变化，请重试'));
      const recorded=await saved(tab,as?result.path:null,history.root(as?result.path:path),show);
      const name = as ? result.path.split(/[\\/]/).pop() : tab.name;
      setDocuments(prev => {
        const current = prev.find(t => t.id === id);
        if (!current || current.closed || current.path !== path) return prev;
        const target = as && prev.find(t => t.closed && pathKey(t.path) === pathKey(result.path));
        return prev.filter(t => t !== target).map(t => t.id !== id ? t : {
          ...t, path:as ? result.path : path, name, temporary:t.temporary || !!target,
          revision:result.revision, savedContent:content, dirty:t.content !== content, restoredFrom:undefined,
        });
      });
      if (recorded&&as) show(t('已另存为 {name}',{name}),'success');
      if (recorded&&notify&&!as) show(t('已保存'),'success');
      return true;
    } catch (error) {
      show(t(as ? '另存为失败' : '保存失败') + ' · ' + error.message,'error');
      return false;
    }
  },[show,workspaces]);

  const history=useHistory({documents,activeTab,activeTabId,setActiveTabId,setDocuments,show,latest,editorRef,workspaces,openFile,requestId,setOpening});
  history.settings=()=>setPage('history');
  history.recording=saving;
  const onEdit=useTreeAction(history.onEdit);
  const updateContent = useCallback((value) => {
    const tab=latest.current.documents.find(t=>t.id===activeTabId&&!t.closed);
    onEdit(tab,value);
    setWarning(null);
    setDocuments(prev=>prev.map(t=>t.id===activeTabId&&t.content!==value?
      {...t,content:value,dirty:value!==t.savedContent}:t));
  },[activeTabId,onEdit]);
  const saveCurrent = useCallback(async as => {
    if (!activeTab || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await saveOne(activeTab,as,true);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  },[activeTab,saveOne,show]);
  const saveActive = useCallback(() => saveCurrent(false),[saveCurrent]);
  const saveAs = useCallback(() => saveCurrent(true),[saveCurrent]);

  // Close guard: main intercepts window close when tabs are dirty.
  const [closeGuardOpen, setCloseGuardOpen] = useState(null);
  const closeDialog = useRef(null);
  const [insert, setInsert] = useState(null);
  const [exportProgress, setExportProgress] = useState(null);
  const exporting = useRef(false);
  const prepareFiles = useCallback(() => {
    setSidebarOpen(true);
    setSearchOpen(false);
    setPage(null);
  },[]);
  const {chooseFiles,dragging} = useTemporaryFiles({
    openFile, show, prepare:prepareFiles, locateFolders,
    blocked:!!(library || restoring || insert || diagram || formula || closeGuardOpen || exportProgress),
  });

  useEffect(() => api.onWindowClosing(action => {
    setLibrary(null);
    setSearchOpen(false);
    setPage(null);
    setCloseGuardOpen(previous => previous || action || 'close');
  }), []);

  React.useLayoutEffect(() => {
    if (!closeGuardOpen) return;
    const dialog = closeDialog.current;
    dialog.showModal();
    return () => dialog.close();
  },[closeGuardOpen]);

  const dirtyTabs = openTabs.filter(t => t.dirty);
  React.useLayoutEffect(() => {
    api.setDirtyTabs(dirtyTabs.length);
  },[dirtyTabs.length]);

  async function saveAll() {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      let failed = 0;
      for (const tab of dirtyTabs) if (!await saveOne(tab)) failed++;
      const changed = latest.current.documents.some(tab => tab.dirty && !dirtyTabs.some(
        saved => saved.id === tab.id && saved.content === tab.content && saved.path === tab.path));
      if (!failed && !changed) await api.isCloseAllowed(closeGuardOpen);
      else {
        setCloseGuardOpen(null);
        show(failed ? t('有 {n} 个文件保存失败',{n:failed}) : t('文件内容已变化，请重试'),'error');
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  useEffect(() => {
    return api.onMenuAction(action => {
      if (closeGuardOpen || exporting.current || document.querySelector('.backup-form[aria-busy=true]')) return;
      if (action !== 'guide' && document.querySelector('dialog[open]:not(.settings-dialog):not(.tour)')) return;
      if (['appearance','guide','about','tour'].includes(action)) {
        setSearchOpen(false);
        setPage(action);
      } else if (!page) {
        if (action === 'open-file') chooseFiles();
        if (action === 'workspace') addWorkspace();
        if (action === 'save') saveActive();
        if (action === 'save-as') saveAs();
      }
    });
  }, [saveActive, saveAs, addWorkspace, chooseFiles, page, closeGuardOpen]);
  const exportDocument = useCallback(async (format, editableMath = false, historical) => {
    const source=historical||activeTab;
    if (!source || exporting.current) return;
    exporting.current = true;
    setWarning(null);
    clearToast();
    const job = { format, name: source.name };
    setExportProgress({ ...job, stage: t('正在准备文档'), percent: 0 });
    let unsubscribe;
    try {
      unsubscribe = api.onExportProgress(({ stage, percent }) => {
        setExportProgress({ ...job, stage, percent });
      });
      const result = await api.exportDocument({
        format, editableMath, workspacePath, sourcePath:source.path, content:source.content, archived:historical?.images,
      });
      if (result.canceled) return;
      if (result.missing?.length) {
        if(historical) throw Error(t('图片无法加载，请删除或修复后重新导出。第 {line} 行',{line:result.missing[0].line}));
        pendingSelection.current = null;
        setViewMode('code');
        setWarning({tab:activeTab.id, images:result.missing, index:0});
        return;
      }
      if (!result.ok) throw new Error(result.error || t('未知错误'));
      await new Promise(resolve => setTimeout(resolve, 300));
      show(t('已导出到 {path}',{path:result.outputPath}), 'success');
    } catch (error) {
      show(t('导出失败') + ' · ' + (error.message || error), 'error');
    } finally {
      unsubscribe?.();
      exporting.current = false;
      setExportProgress(null);
    }
  }, [activeTab, workspacePath, show, clearToast]);

  const run = useCallback((kind, data) => {
    if (!activeTab || !editorRef.current || exporting.current) return;
    if (kind === 'link' || kind === 'image') {
      const initial = editorRef.current.context();
      setInsert({ kind, initial, tabId: activeTab.id });
    } else editorRef.current.execute(kind, data);
  }, [activeTab]);

  useEffect(() => {
    const handler = (event) => {
      if (exporting.current || event.isComposing || closeGuardOpen || document.querySelector('.kb-dialog,.backup-form[aria-busy=true]')) return;
      if (event.key !== 'F1' && (insert || diagram || formula || document.querySelector('.tree-name-dialog'))) return;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (key === 'f1' || (mod && key === ',')) {
        event.preventDefault();
        setSearchOpen(false);
        setPage(key === 'f1' ? 'guide' : 'appearance');
        return;
      }
      if (page) return;
      if(history.form||document.querySelector('.hist-modal[open]')) return;
      if(mod&&event.altKey&&key==='h') {
        event.preventDefault();history.open(activeTab?.path);return;
      }
      if(history.visible&&!searchOpen&&(mod&&key==='f'||key==='escape')&&!event.target.closest('.ai-panel')) {
        event.preventDefault();
        if(key==='escape'&&!document.querySelector('.hist-tab .hmenu'))history.close();
        if(key==='f')document.querySelector('.hist-version-query,.hist-find')?.focus();
        return;
      }
      if (mod && event.shiftKey && key === 'o') { event.preventDefault(); addWorkspace(); return; }
      if (mod && key === 'o') { event.preventDefault(); chooseFiles(); return; }
      if (mod && !event.altKey && key === 's') { event.preventDefault(); event.shiftKey ? saveAs() : saveActive(); return; }
      if (mod && key === 'f') {
        event.preventDefault();
        event.stopPropagation();
        setSearchOpen(true);
        document.querySelector('.search-query')?.select();
        return;
      }
      if (!event.target.closest('.editor-body')) return;
      const action = shortcut(event);
      if (action) {
        event.preventDefault();
        event.stopPropagation();
        run(action);
      }
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [saveActive, saveAs, run, insert, diagram, formula, page, closeGuardOpen, addWorkspace, chooseFiles,history]);

  const treeOpen = useTreeAction(openFile);
  const treeDelete = useTreeAction(onDeleted);
  const treeRemove = useTreeAction(id => closeTab(id,{removeFromList:true}));
  const treeRename = useTreeAction(onWorkspaceName);
  const treeMove = useTreeAction(onPathChange);
  chats.exportDocument=exportDocument;
  const treeHistory = useMemo(()=>({chatActions,find:history.find,excluded:history.excluded}),[history.data]);
  const openLabel = t('打开文件') + (/Mac/.test(navigator.platform) ? ' (⌘O)' : ' (Ctrl+O)');
  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      {dragging && <div className="open-drop-overlay"><span><FileInput size={22}/>{t('松开以打开 Markdown 文件或目录')}</span></div>}
      <div className="app-header">
        <button className="icon-btn" title={sidebarOpen ? t('收起侧栏') : t('展开侧栏')}
                onClick={() => setSidebarOpen((v) => !v)}>
          <Folder size={16} />
        </button>
        <div className="logo">
          <img src="./icons/icon.png" srcSet="./icons/icon@2x.png 2x" width="22" height="22" alt="" draggable={false} />
          Lulu MD
        </div>
        <button className="icon-btn" data-action="workspace" title={t('添加工作区')} onClick={addWorkspace}>
          <Plus size={16} />
        </button>
        <button className="icon-btn" data-action="open-file" title={openLabel} aria-label={t('打开文件')} onClick={chooseFiles}>
          <FileInput size={16} />
        </button>
        <button className="icon-btn" data-action="knowledge" title={t('知识库')} aria-label={t('知识库')} onClick={()=>setLibrary({})}>
          <LibraryBig size={16}/>
        </button>
        <button className="icon-btn" data-action="history" title={t('历史版本')+' (Ctrl+Alt+H)'} aria-label={t('历史版本')}
          onMouseDown={e=>e.preventDefault()} onClick={()=>history.open(activeTab?.path)}><History size={16}/></button>
        <button className="icon-btn" data-action="search" title={t('搜索')} onClick={() => setSearchOpen((v) => !v)}>
          <Search size={16} />
        </button>
        <button className="icon-btn" data-action="settings" title={t('设置') + (/Mac/.test(navigator.platform) ? ' (⌘,)' : ' (Ctrl+,)')} aria-label={t('设置')}
                onClick={() => setPage('appearance')}>
          <Settings size={16} />
        </button>
        <div style={{ flex: 1 }} />
        <button className="btn ai-toggle" data-action="ai" aria-pressed={aiOpen}
          onMouseDown={e => e.preventDefault()} onClick={() => setAIOpen(value => !value)}>
          <Sparkles size={15}/>{t('AI 助手')}
        </button>
        <div className="document-actions">
          <button className="btn" disabled={!activeTab || !!exportProgress} onClick={() => exportDocument('pdf')} data-export="PDF" title={t('导出 {format}', {format:'PDF'})}>
            {t('导出 {format}', {format:'PDF'})}
          </button>
          <div className="docx-actions">
            <button className="btn" disabled={!activeTab || !!exportProgress} onClick={() => exportDocument('docx')} data-export="DOCX" title={t('导出 {format}', {format:'DOCX'})}>
              {t('导出 {format}', {format:'DOCX'})}
            </button>
            <button className="btn" disabled={!activeTab || !!exportProgress} aria-label={t('DOCX 公式选项')}
              title={t('DOCX 公式选项')} popovertarget="docx-options"><ChevronDown size={14} /></button>
            <div id="docx-options" popover="auto">
              {[t('公式转高清图片（默认）'),t('Word 可编辑公式')].map((label,index) =>
                <button key={label} className="node-menu-item" onClick={e => {
                  e.currentTarget.parentElement.hidePopover();
                  exportDocument('docx', index === 1);
                }}>{label}</button>)}
            </div>
          </div>
          <button className="btn" disabled={!activeTab || saving} onClick={saveAs} title={t('另存为') + ' (Ctrl+Shift+S)'}>{t('另存为')}</button>
          <button className="btn primary" disabled={!activeTab || saving} onClick={saveActive} data-action="save" title={t('保存')}>
            <Save size={14} /> {t('保存')}
          </button>
        </div>
      </div>

      <div className="app-shell" style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        {(sidebarOpen || page === 'tour') && (
          <>
            <div
              style={{ width: window.__luluSidebarWidth || 280, flexShrink: 0 }}
              className="sidebar"
            >
              <HistoryContext.Provider value={treeHistory}><WorkspacePanel
                locale={prefs.locale}
                workspaces={workspaces}
                temporaryFiles={temporaryFiles}
                activeTabId={activeTabId}
                onRemoveTemporary={treeRemove}
                onDeleted={treeDelete}
                onOpenFile={treeOpen}
                onRemoveWorkspace={removeWorkspace}
                onWorkspaceName={treeRename}
                onPathChange={treeMove}
                show={show}
                folderTargets={folderTargets}
                onLocated={onLocated}
              /></HistoryContext.Provider>
            </div>
            <div
              className="sidebar-resizer"
              title={t('拖动调整宽度')}
              onMouseDown={(e) => {
                e.preventDefault();
                const resizerEl = e.currentTarget;
                const sidebarEl = resizerEl.previousElementSibling;
                if (!sidebarEl) return;
                const startX = e.clientX;
                const startW = sidebarEl.getBoundingClientRect().width;
                const shellEl = document.querySelector('.app-shell');
                resizerEl.classList.add('dragging');
                if (shellEl) shellEl.classList.add('resizing');
                let pendingX = null;
                let rafId = 0;
                const applyWidth = () => {
                  rafId = 0;
                  if (pendingX == null) return;
                  const next = Math.max(180, Math.min(600, startW + (pendingX - startX)));
                  sidebarEl.style.width = `${next}px`;
                  window.__luluSidebarWidth = next;
                  pendingX = null;
                };
                const onMove = (moveEvent) => {
                  pendingX = moveEvent.clientX;
                  if (!rafId) rafId = requestAnimationFrame(applyWidth);
                };
                const onUp = () => {
                  if (rafId) cancelAnimationFrame(rafId);
                  if (pendingX != null) applyWidth();
                  resizerEl.classList.remove('dragging');
                  if (shellEl) shellEl.classList.remove('resizing');
                  document.removeEventListener('mousemove', onMove);
                  document.removeEventListener('mouseup', onUp);
                  document.body.style.cursor = '';
                  document.body.style.userSelect = '';
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onUp);
                document.body.style.cursor = 'col-resize';
                document.body.style.userSelect = 'none';
              }}
            />
          </>
        )}

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, background: 'var(--panel)' }}>
          {history.files.length+chats.files.length > 0 && (
            <EditorTabs tabs={[...history.files,...chats.files]} activeId={activeTabId} onSelect={id=>chatTab(id)?chats.selectTab(id):id===historyId?history.select():selectTab(id)} onClose={closeTab} />
          )}

          {history.target&&<HistoryTab h={history} exportDocument={exportDocument} theme={prefs.theme}/>}
          <div ref={setSlot} className="chat-slot" hidden={!chats.full}/>
          {activeTabId===memoryId&&<MemoryCenter key={chats.viewMemory.stamp} c={chats}/>}
          {activeTabId===centerId&&<ChatList c={chats} center/>}
          {!history.visible&&!chatTab(activeTabId)&&<>
          <div className="toolbar-row">
            <FormatToolbar key={activeTabId + viewMode} disabled={!activeTab} editor={editorRef} run={run} />
            <button className="icon-btn" data-action="mode" title={t('切换源码与可视化编辑')}
                    onMouseDown={e => e.preventDefault()} onClick={toggleView}>
              {viewMode === 'preview' ? <Code size={14} /> : <FileText size={14} />}
            </button>
          </div>

          {warning && warning.tab === activeTabId && viewMode === 'code' && (
            <div className="image-warning" role="alert">
              <span title={warning.images[warning.index].src}>
                {t('图片无法加载，请删除或修复后重新导出。第 {line} 行',{line:warning.images[warning.index].line})} · {warning.images[warning.index].src}
              </span>
              {warning.images.length > 1 && <button onClick={() => setWarning({...warning,
                index:(warning.index+1) % warning.images.length})}>{t('下一处')} ({warning.index+1}/{warning.images.length})</button>}
              <button onClick={() => setWarning(null)}>{t('关闭')}</button>
            </div>
          )}
          <div className="editor-body" style={{ flex: 1, overflow: 'auto', position: 'relative' }}>
            {opening && <Loading stage={t('正在读取 {name}',{name:opening})} percent={5} />}
            {activeTab ? (
              viewMode === 'code' ? (
                <LuluMarkdownEditor key={activeTab.id}
                  value={activeTab.content}
                  onChange={updateContent}
                  mode="code"
                  onReady={onReady}
                />
              ) : (
                <div style={{ height: '100%', position: 'relative' }}>
                  <MarkdownPreview onReady={onReady} onFailure={previewFailed} editDiagram={setDiagram} editFormula={setFormula} key={activeTab.id} editor={editorRef} workspacePath={workspacePath} filePath={activeTab.path} content={activeTab.content} onContentChange={updateContent} />
                  <div style={{ position: 'absolute', bottom: 12, right: 12,
                                background: 'var(--panel)', border: '1px solid var(--border)',
                                borderRadius: 6, padding: '4px 8px',
                                boxShadow: '0 2px 8px rgba(0,0,0,0.08)' }}>
                    <button className="icon-btn" style={{ width: 22, height: 22 }}
                            onMouseDown={e => e.preventDefault()} onClick={toggleView} title={t('编辑源码')}>
                      <Code size={12} />
                    </button>
                  </div>
                </div>
              )
            ) : (
              <div className="open-empty">
                <button className="btn" onClick={chooseFiles}><FileInput size={16}/>{openLabel}</button>
                <span>{t('将 Markdown 文件或目录拖入窗口，或从工作区选择文件。')}</span>
              </div>
            )}
          </div>

          <div className="status-bar">
            <MemoryStatus c={chats}/>
            <VectorProgress open={()=>setLibrary({})}/>
            <span>{activeTab ? activeTab.name : t('尚未打开文件')}</span>
            {activeTab&&/\.(md|markdown|mdx)$/i.test(activeTab.path)&&<HistoryStatus h={history} tab={activeTab}/>}
            {activeTab && ai?.enabled && ai.profiles.find(p => p.id === ai.active)?.autoComplete &&
              <button className="ai-status" onClick={() => setPage('ai')} data-ai="auto-status">
                <Sparkles size={12}/>{t('自动补全已开启')}
              </button>}
            {activeTab&&<span>{t('{count} 字符',{count:activeTab.content.length.toLocaleString()})}</span>}
            <span>{activeTab ? (activeTab.dirty ? t('未保存的更改') : t('已保存')) : ''}</span>
          </div>
          </>}
        </div>
        <AIPanel c={chats} slot={chatSlot} key={chatRevision} chatRef={chatRef} config={ai} open={aiOpen||chats.full} setOpen={setAIOpen} configure={() => setPage('ai')}
          knowledgeRequest={knowledgeRequest} consumed={()=>setKnowledgeRequest(null)}
          openLibrary={initial=>setLibrary(initial||{})} openRetrieval={setPage} openSource={openSource}
          switchProfile={active => setAI(current => ({...current,active}))}
          tab={activeTab} tabs={openTabs} editor={editorRef} show={show} mode={viewMode} reveal={reveal}/>
      </div>

      {page === 'tour' && <Tour prefs={prefs} change={change} close={closePage}/>}
      {history.form&&<HistoryForm h={history}/>}
      {deleteHistory&&<HistoryDelete request={deleteHistory} answer={purge=>{askDelete(null);deleteHistory.resolve(purge);}}/>}
      {page && page !== 'tour' && <SettingsDialog c={chats} page={page} setPage={setPage} prefs={prefs} change={change} close={closePage} openHistory={history.go}
        historyData={history.data} backupInput={(kind,action)=>{
          const extra={};
          if(action==='export'&&(kind==='files'||kind==='all')) {
            if(documents.some(d=>d.dirty))throw Error(t('请先保存所有已修改的文档'));
            extra.temporary=temporaryFiles.map(tab=>({file:tab.path,closed:!!tab.closed,active:activeTabId===tab.id}));
          }
          if(kind==='all'||kind==='chats')extra.visible={...chatRef.current?.(),
            rows:action==='export'?chats.sessions.filter(s=>s.type!=='private'&&s.turns.length&&(!chats.sizes[s.id]||chats.dirty.current.has(s.id))):[]};
          return extra;
        }} restored={async result=>{
          if(result.prefs)change(result.prefs);
          if(result.ai)setAI(result.ai);
          if(result.turns!=null)refreshChats(n=>n+1);
          if(result.files) {
            const {mounted,loose}=result.files;
            setWorkspaces(prev=>[...prev,...mounted]);setSidebarOpen(true);
            const tabs=[];
            for(const entry of loose) {
              const path=entry.path,name=path.split(/[\\/]/).pop();
              const file=!entry.closed&&await api.fsReadFile(path).catch(()=>null);
              tabs.push(file?.ok?fileTab(path,name,file,true):closedTemporaryFile({path,name}));
            }
            if(tabs.length)restoreFiles(tabs,tabs[loose.findIndex(t=>t.active&&!t.closed)]||tabs.find(t=>!t.closed));
          }
          await history.refresh();
        }}
        ai={ai} saveAI={config => {setAI(config); closePage(); show(t('已保存'),'success');}}/>}

      {library&&<KnowledgeDialog initial={library} workspaces={workspaces} close={()=>setLibrary(null)}
        configure={setPage}
        openSource={openSource} profile={ai?.enabled&&ai.profiles.find(p=>p.id===ai.active)}
        ask={value=>{setKnowledgeRequest(value);setAIOpen(true);}}/>}
      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)}
                     onKnowledge={query=>{setSearchOpen(false);setLibrary({query});}}
                     onOpenFile={openFile} workspaces={workspaces} documents={documents} tabs={openTabs} activeTab={activeTab} />

      {insert && <InsertDialog {...insert} sourcePath={activeTab?.path} workspacePath={workspacePath} onDone={data => {
        setInsert(null);
        if (data && activeTab?.id === insert.tabId) {
          setTimeout(() => editorRef.current?.execute(insert.kind, data), 0);
        }
      }} />}
      {formula && <FormulaDialog node={formula} onClose={next => {
        setFormula(null);
        if (next) editorRef.current?.replaceFormula(formula, next);
      }} />}
      {diagram && <DiagramDialog node={diagram} ai={ai} onClose={async code => {
        const handle=editorRef.current;
        if(code!==undefined&&(!await protect(activeTab,'diagram')||editorRef.current!==handle)) return;
        setDiagram(null);
        if (code !== undefined) editorRef.current?.replaceDiagram(diagram, code);
      }} />}
      {exportProgress && <ExportProgress {...exportProgress} />}
      {toast && <div className={`toast ${toast.type}`}>{toast.message}</div>}
      {closeGuardOpen && (
          <dialog className="close-guard-modal" ref={closeDialog} aria-label={t('未保存的更改')}
            onCancel={event => {event.preventDefault(); if (!saving) setCloseGuardOpen(null);}}>
            <h3>{t('未保存的更改')}</h3>
            <p>
              {t('有 {n} 个文件尚未保存。',{n:dirtyTabs.length})}
            </p>
            {dirtyTabs.length > 0 && (
              <ul className="close-guard-list">
                {dirtyTabs.map((t) => (
                  <li key={t.id}>
                    {t.name}
                    <span className="close-guard-path">{t.path}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="close-guard-actions">
              <button className="btn" disabled={saving} onClick={() => setCloseGuardOpen(null)}>
                {t('取消')}
              </button>
              <button className="btn" disabled={saving} onClick={async () => {await Promise.all(dirtyTabs.map(history.dismiss));api.isCloseAllowed(closeGuardOpen);}}>
                {t('放弃更改')}
              </button>
              <button className="btn primary" disabled={saving} onClick={saveAll}>
                {t('全部保存')}
              </button>
            </div>
          </dialog>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
