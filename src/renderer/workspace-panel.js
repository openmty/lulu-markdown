import React, {useCallback,useEffect,useRef,useState} from 'react';
import {ClipboardPaste,Copy,File,FileText,Folder,FolderOpen,FolderPlus,LibraryBig,Image,Pencil,ShieldOff,Trash2,X} from 'lucide-react';
import {t} from '../shared/i18n.js';
import {HistoryContext} from './history-client.js';
import {HistoryBadge} from './history-ui.js';
import {knowledge} from './knowledge-rag.js';
import {treeParent} from './temporary-files.js';
import {useTreeTransfers} from './tree-transfers.js';
import {TreeNameDialog} from './tree-name-dialog.js';

const api=window.lulu;
// Close any open menu when a click lands outside of it.
// The pointerdown listener on document covers all in-page targets; the
// IPC listener covers clicks that land on the native title bar (which
// the renderer never sees) by having main forward them.
let closeAllMenus = null;
function closeOpenMenus() {
  if (closeAllMenus) closeAllMenus();
  closeAllMenus = null;
}
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (event) => {
    if (closeAllMenus && !event.target?.closest?.('.node-menu')) closeOpenMenus();
  }, true);
}
// Also close menus when the native title bar steals focus (main forwards
// this via IPC) or the renderer loses window focus for any reason.
if (typeof window !== 'undefined') {
  if (window.lulu?.onMenuDismiss) {
    window.lulu.onMenuDismiss(() => closeOpenMenus());
  }
  window.addEventListener('blur', () => closeOpenMenus());
}

function fileIconFor(name) {
  const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
  if (ext === '.md' || ext === '.mdx') return <FileText size={14} />;
  if (ext === '.json') return <File size={14} />;
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'].includes(ext)) {
    return <Image size={14} />;
  }
  return <File size={14} />;
}

// Position a .node-menu in fixed coordinates so it never spills out of a
// narrow sidebar. The menu CSS is position: fixed; the caller passes the
// anchor element (the three-dot button or row) and we clamp to viewport.
function menuPosStyle(anchorEl, extra) {
  const r = anchorEl.getBoundingClientRect();
  const estW = 170;
  const estH = 320;
  // Open just below the anchor element, right-aligned with it so the menu
  // hugs the dots button. Clamp to the viewport on both axes.
  let left = r.right - estW;
  if (left < 8) left = r.left;
  if (left + estW > window.innerWidth - 8) left = Math.max(8, window.innerWidth - 8 - estW);
  let top = r.bottom + 4;
  if (top + estH > window.innerHeight - 8) top = Math.max(8, r.top - estH - 4);
  return { left, '--menu-top': top + 'px', ...extra };
}
function locationAction(target,show) {
  return {label:t('打开所在位置'),icon:<FolderOpen size={13}/>,run:async () => {
    const result = await api.showInFolder(target).catch(error => ({error:error.message}));
    if (!result.ok) show(t('无法打开所在位置') + ' · ' + (result.error || target),'error');
  }};
}

function libraryAction(source,show,temporary=false) {
  return {label:t('添加到知识库'),icon:<LibraryBig size={13}/>,run:async()=>{
    try {
      const file=temporary?await knowledge('authorize',{path:source}):source;
      if (file) window.dispatchEvent(new CustomEvent('lulu-library',{detail:file}));
    } catch(e){show(e.message,'error');}
  }};
}
function directoryActions(dir, onName, rename, show) {
  return [
    { label:t('新建文件'), icon:<FileText size={13} />, run:() => onName({ type:'file', dir }) },
    { label:t('新建目录'), icon:<FolderPlus size={13} />, run:() => onName({ type:'directory', dir }) },
    { label:t('重命名'), icon:<Pencil size={13} />, run:rename },
    locationAction(dir,show),
    libraryAction(dir,show),
  ];
}

function TreeNode({ node, path: nodePath, parent, isDir, expanded, onName, onOpenFile, onDirToggle, onRefresh, show, transfers, registerMenu, onClose, active, onDeleted }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const isFile = !isDir;
  const history=React.useContext(HistoryContext);
  const markdown=isFile&&/\.(md|mdx|markdown)$/i.test(node.name);
  const tracked=markdown&&history.find(nodePath);
  const excluded=markdown&&history.excluded(nodePath);
  const item = { name:node.name, path:nodePath, parent, isDir, temporary:node.temporary };
  const doCopy = () => transfers.copy(item);
  const doPaste = () => transfers.paste(isDir ? nodePath : parent,node.temporary);
  const doRename = () => onName({ type:'rename', path:nodePath, name:node.name, refresh:onRefresh });
  const doDelete = async () => {
    const message = isFile
      ? t('删除文件“{name}”？此操作不可撤销。', {name:node.name})
      : t('删除目录“{name}”及其全部内容？此操作不可撤销。', {name:node.name});
    if (!tracked&&!window.confirm(message)) return;
    const result = await onDeleted(nodePath);
    if (result.canceled) return;
    if (result.ok) { show(t('已删除'), 'success'); onRefresh(); }
    else show(t('删除失败') + ' · ' + result.error, 'error');
  };

  const menuItems = isFile
    ? [
        ...(onClose ? [{ label:t('从临时列表移除'), icon:<X size={13} />, run:onClose }] : []),
        { label: t('重命名'), icon: <File size={13} />, run: doRename },
        { label: t('复制'), icon: <Copy size={13} />, run: doCopy },
        { label: t('粘贴'), icon: <ClipboardPaste size={13} />, run: doPaste },
        locationAction(nodePath,show),
        libraryAction(nodePath,show,node.temporary),
        ...(markdown?history.chatActions(nodePath,'document'):[]),
        { label: t('删除文件'), icon: <Trash2 size={13} />, danger: true, run: doDelete },
      ]
    : [
        ...directoryActions(nodePath, onName, doRename, show),
        { label: t('复制'), icon: <Copy size={13} />, run: doCopy },
        { label: t('粘贴'), icon: <ClipboardPaste size={13} />, run: doPaste },
        { label: t('删除目录'), icon: <Trash2 size={13} />, danger: true, run: doDelete },
      ];

  const dotsRef = React.useRef(null);
  const rowMenuStyle = menuOpen && dotsRef.current
    ? menuPosStyle(dotsRef.current)
    : { display: 'none' };

  return (
    <div style={{ position: 'relative' }}>
      <div
        className={'tree-item ' + (isFile ? 'file-node' : 'dir-node') + (active ? ' active' : '')}
        aria-current={active ? 'true' : undefined}
        aria-expanded={isDir ? expanded : undefined}
        {...transfers.rowProps(item)}
        onClick={() => {
          if (isDir) onDirToggle?.(nodePath);
          else onOpenFile(nodePath, node.name);
        }}
      >
        {isDir && <span className="chevron" aria-hidden="true">{expanded ? '▾' : '▸'}</span>}
        <span className="file-icon">
          {isDir ? <Folder size={14} /> : fileIconFor(node.name)}
        </span>
        <span className="tree-name" title={node.temporary ? node.path : node.name}>{node.name}</span>
        {excluded?<ShieldOff size={13} aria-label={t('已排除')}/>:tracked&&<HistoryBadge doc={tracked}/>}
        <button className="tree-dots" title={t('更多操作')}
                  ref={dotsRef}
                  onClick={(e) => {
                    e.stopPropagation();
                    const next = !menuOpen;
                    setMenuOpen(next);
                    registerMenu?.(next ? () => setMenuOpen(false) : null);
                  }}>
            <span className="tree-dots-icon" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <circle cx="2.5" cy="7" r="1.6" fill="currentColor" />
                <circle cx="7" cy="7" r="1.6" fill="currentColor" />
                <circle cx="11.5" cy="7" r="1.6" fill="currentColor" />
              </svg>
            </span>
        </button>
      </div>

      {menuOpen && (
        <div className="node-menu" data-keep="1"
             style={rowMenuStyle}
        >
          {menuItems.map((item) => (
            <button key={item.label} title={item.hint}
                    className={`node-menu-item ${item.danger ? 'danger' : ''}`}
                    onClick={() => { closeOpenMenus(); item.run(); }}>
              {item.icon} {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export const WorkspacePanel = React.memo(WorkspaceTree,(prev,next) => {
  for (const key of Object.keys(next)) {
    if (key !== 'temporaryFiles' && prev[key] !== next[key]) return false;
  }
  return prev.temporaryFiles.length === next.temporaryFiles.length && next.temporaryFiles.every((file,i) => {
    const old = prev.temporaryFiles[i];
    return file.id === old.id && file.path === old.path && file.name === old.name;
  });
});

function WorkspaceTree({ workspaces, temporaryFiles, activeTabId, onRemoveTemporary, onDeleted, onOpenFile, onRemoveWorkspace, onWorkspaceName, onPathChange, show, folderTargets, onLocated }) {
  const {chatActions}=React.useContext(HistoryContext);
  const [expanded, setExpanded] = useState({});
  const [dirCache, setDirCache] = useState({});
  const [wsMenuOpen, setWsMenuOpen] = useState(null);
  const [naming, setNaming] = useState(null);
  const requests = useRef(new Map());
  const wsDotsRefs = React.useRef({});
  const temporaryList = useRef(null);
  React.useLayoutEffect(() => {
    temporaryList.current?.querySelector('.active')?.scrollIntoView({block:'nearest'});
  },[activeTabId,temporaryFiles.length]);

  // One closer at a time: when a node's menu opens it replaces the current
  // closer; when it closes it clears itself. The global pointerdown handler
  // above calls this to dismiss any open menu on outside click.
  const registerMenu = useCallback((closer) => {
    closeAllMenus = closer || null;
  }, []);

  const refreshDir = useCallback(async dirPath => {
    const request = Symbol();
    requests.current.set(dirPath, request);
    const result = await api.fsListDir(dirPath).catch(err => ({ok:false, error:err.message}));
    if (requests.current.get(dirPath) !== request) return;
    requests.current.delete(dirPath);
    setDirCache(prev => ({ ...prev, [dirPath]:result }));
  }, []);

  useEffect(() => {
    for (const ws of workspaces) refreshDir(ws.rootPath);
  }, [workspaces, refreshDir]);

  // The tree loads lazily. Expand and reload the whole chain, then wait for
  // React to commit the actual destination row before scrolling to it.
  useEffect(() => {
    if (!folderTargets.length) return;
    const next = {};
    for (const chain of folderTargets) {
      for (const dir of chain) next[dir] = true;
    }
    setExpanded(prev => ({...prev,...next}));
    for (const dir of Object.keys(next)) refreshDir(dir);
  },[folderTargets,refreshDir]);

  React.useLayoutEffect(() => {
    if (!folderTargets.length) return;
    const target = folderTargets.at(-1).at(-1);
    const row = document.querySelector('[data-tree-path="' + CSS.escape(target) + '"][aria-expanded="true"]');
    if (!row) return;
    row.scrollIntoView({block:'center',inline:'nearest'});
    row.focus({preventScroll:true});
    row.animate([{backgroundColor:'var(--accent-soft)',boxShadow:'inset 0 0 0 2px var(--accent)'},
      {backgroundColor:'transparent',boxShadow:'none'}], {duration:1500});
    onLocated();
  },[folderTargets,expanded,dirCache,onLocated]);

  const expand = path => setExpanded(prev => ({...prev, [path]:true}));
  function moveBranch(from, to, moved) {
    onPathChange(from, to, moved);
    // Keep an expanded subtree readable at its new path. Do not leave stale
    // listings for the next folder created under the old name.
    const affected = key => key === from || key.startsWith(from + '/');
    function rekey(previous) {
      const keys = Object.keys(previous).filter(affected);
      if (!keys.length) return previous;
      const next = {...previous};
      for (const key of keys) {
        next[to + key.slice(from.length)] = previous[key];
        delete next[key];
      }
      return next;
    }
    setDirCache(rekey);
    setExpanded(rekey);
    for (const key of requests.current.keys()) {
      if (affected(key)) {
        requests.current.delete(key);
        refreshDir(to + key.slice(from.length));
      }
    }
  }
  const transfers = useTreeTransfers({dirCache, refreshDir, expand, onPathChange:moveBranch, show});

  function toggleDir(path, open) {
    setExpanded(prev => ({...prev, [path]:!open}));
    if (!open) refreshDir(path);
  }

  async function submitName(name) {
    const { type, dir } = naming;
    if (name === naming.name) return {ok:true};
    if (type === 'workspace') {
      const result = await api.workspaceRename(dir, name);
      if (result.ok) onWorkspaceName(dir, result.name);
      return result;
    }
    if (type === 'rename') {
      const result = await api.fsRename(naming.path, name);
      if (result.ok) {
        const parent = naming.path.slice(0, naming.path.lastIndexOf('/'));
        transfers.rebase(naming.path, parent + '/' + name);
        await naming.refresh();
      }
      return result;
    }
    if (type === 'file' && !name.includes('.')) name += '.md';
    const result = type === 'file' ? await api.fsCreateFile(dir, name) : await api.fsCreateDir(dir, name);
    if (!result.ok) return result;
    expand(dir);
    await refreshDir(dir);
    if (type === 'file') onOpenFile(dir + '/' + name, name);
    return result;
  }

  // Only workspace roots start open. A child is loaded on its first expansion.
  const renderDirChildren = (dirPath, depth) => {
    const cache = dirCache[dirPath];
    const refreshWs = () => refreshDir(dirPath);
    if (!cache) return <div className="tree-status" role="status">{t('加载中…')}</div>;
    if (!cache.ok) return <button className="tree-status" title={cache.error} onClick={refreshWs}>{t('无法读取目录，点击重试')}</button>;
    if (!cache.files.length && !cache.directories.length) return <div className="tree-status">{t('空目录')}</div>;
    return (
      <div className={`workspace-files${depth ? '' : ' root'}`}>
        {cache.directories.map((d) => {
          const childPath = `${dirPath}/${d}`;
          const childExpanded = expanded[childPath] === true;
          return (
              <div key={childPath}>
                <TreeNode
                  node={{ name: d }}
                  path={childPath}
                  isDir
                  expanded={childExpanded}
                  onName={setNaming}
                  onDirToggle={() => toggleDir(childPath, childExpanded)}
                  onOpenFile={onOpenFile}
                  onRefresh={refreshWs}
                  onDeleted={onDeleted}
                  show={show}
                  parent={dirPath}
                  transfers={transfers}
                  registerMenu={registerMenu} />
                {childExpanded && renderDirChildren(childPath, depth + 1)}
              </div>
          );
        })}
        {cache.files.map((f) => (
          <TreeNode key={`${dirPath}/${f}`}
                  node={{ name: f }}
                  path={`${dirPath}/${f}`}
                  onName={setNaming}
                  onOpenFile={onOpenFile}
                  onRefresh={refreshWs}
                  onDeleted={onDeleted}
                  show={show}
                  parent={dirPath}
                  transfers={transfers}
                  registerMenu={registerMenu} />
        ))}
      </div>
    );
  };

  return (
    <div className="workspace-panel">
      {/* Only scrolling the tree moves the anchor. The menu scrolls independently. */}
      <div className="workspace-tree" onScroll={closeOpenMenus}>
        {temporaryFiles.length > 0 && (
          <div className="temporary-files" role="group" aria-label={t('临时文件')} ref={temporaryList}>
            {temporaryFiles.map(tab => {
              const parent = treeParent(tab.path,workspaces);
              return <TreeNode key={tab.id} node={tab} path={parent + '/' + tab.name} parent={parent}
                active={tab.id === activeTabId} onClose={() => onRemoveTemporary(tab.id)}
                onName={setNaming} onOpenFile={onOpenFile} onDeleted={onDeleted}
                onRefresh={() => dirCache[parent] && refreshDir(parent)}
                show={show} transfers={transfers} registerMenu={registerMenu} />;
            })}
          </div>
        )}
        {!workspaces.length && !temporaryFiles.length && (
          <div style={{ padding: '14px 8px', color: 'var(--text-muted)', fontSize: 13 }}>
            {t('点击上方的 + 添加工作区。')}
          </div>
        )}
        {workspaces.map((ws) => {
          const key = ws.rootPath;
          const isExpanded = expanded[key] !== false;
          return (
            <div key={ws.rootPath} style={{ marginBottom: 6 }}>
              <div className="workspace-root"
                   {...transfers.rowProps({name:ws.name,path:key,isDir:true})}
                   aria-expanded={isExpanded}
                   onClick={() => toggleDir(key, isExpanded)}
                   title={ws.rootPath}>
                <span className="chevron" aria-hidden="true">{isExpanded ? '▾' : '▸'}</span>
                <Folder size={15} />
                <span className="tree-name">{ws.name}</span>
                <button className="tree-dots" title={t('工作区菜单')}
                        ref={(el) => { wsDotsRefs.current[ws.rootPath] = el; }}
                        onClick={(e) => {
                          e.stopPropagation();
                          const next = wsMenuOpen === ws.rootPath ? null : ws.rootPath;
                          setWsMenuOpen(next);
                          registerMenu(next ? () => setWsMenuOpen(null) : null);
                        }}>
                  <span className="tree-dots-icon" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                      <circle cx="2.5" cy="7" r="1.6" fill="currentColor" />
                      <circle cx="7" cy="7" r="1.6" fill="currentColor" />
                      <circle cx="11.5" cy="7" r="1.6" fill="currentColor" />
                    </svg>
                  </span>
                </button>
                {wsMenuOpen === ws.rootPath && (
                  <div className="node-menu" data-keep="1" onClick={e => e.stopPropagation()}
                        style={wsMenuOpen === ws.rootPath && wsDotsRefs.current[ws.rootPath]
                          ? menuPosStyle(wsDotsRefs.current[ws.rootPath])
                          : { display: 'none' }}>
                    {directoryActions(key, setNaming, () => setNaming({type:'workspace', dir:key, name:ws.name}), show).map(item => (
                      <button className="node-menu-item" key={item.label} onClick={() => { closeOpenMenus(); item.run(); }}>
                        {item.icon} {item.label}
                      </button>
                    ))}
                    {chatActions(ws.rootPath,'workspace').map(item=><button className="node-menu-item" key={item.label} title={item.hint} onClick={()=>{closeOpenMenus();item.run();}}>{item.icon}{item.label}</button>)}
                    {transfers.hasCopy() && <button className="node-menu-item" onClick={() => {
                      closeOpenMenus();
                      transfers.paste(key);
                    }}><ClipboardPaste size={13} /> {t('粘贴')}</button>}
                    <button className="node-menu-item danger"
                            onClick={() => {
                              setWsMenuOpen(null);
                              registerMenu(null);
                              if (window.confirm(t('从列表移除工作区“{name}”？磁盘文件将保留。',{name:ws.name}))) {
                                onRemoveWorkspace(ws.rootPath);
                              }
                            }}>
                      <X size={13} /> {t('删除工作区')}
                    </button>
                  </div>
                )}
              </div>
              {isExpanded && renderDirChildren(ws.rootPath, 0)}
            </div>
          );
        })}
      </div>
      {naming && <TreeNameDialog action={naming} onSubmit={submitName} onClose={() => setNaming(null)} />}
    </div>
  );
}
