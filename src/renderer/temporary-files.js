import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { t } from '../shared/i18n.js';

const api = window.lulu;
export function normalizedPath(file) {
  return file.replace(/\\/g,'/').replace(/([^/])\/+/g,'$1/');
}

export function pathKey(file) {
  const normalized = normalizedPath(file);
  return /Win/i.test(navigator.platform) ? normalized.toLowerCase() : normalized;
}

// Workspace paths come from the OS, with forward slashes for tree descendants.
// Reuse that exact parent key so a rename or paste refreshes any visible listing.
export function treeParent(file, workspaces) {
  const slash = normalizedPath(file);
  const end = slash.lastIndexOf('/');
  const dir = slash.slice(0,end) || '/';
  const root = workspaces.map(ws => ws.rootPath)
    .filter(root => pathKey(slash).startsWith(pathKey(root).replace(/\/$/,'') + '/'))
    .sort((a,b) => b.length-a.length)[0];
  if (!root) return dir;
  return root + dir.slice(root.replace(/[\\/]$/,'').length);
}

export function fileTab(path, name, {text,revision}, temporary, id = 'tab-' + crypto.randomUUID()) {
  // CodeMirror and rendered selection offsets both count LF as one character.
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  const eol = text.match(/\r\n?|\n/)?.[0] || '\n';
  const content = text.slice(bom.length).replace(/\r\n?/g,'\n');
  return {id,path,name,revision,bom,eol,content,savedContent:content,dirty:false,temporary};
}

// Closing a tab keeps its sidebar position, but releases both editor buffers.
export function closedTemporaryFile({id = 'tab-' + crypto.randomUUID(), path, name}) {
  return {id,path,name,temporary:true,closed:true};
}

const sessionKey = 'lulu.temporaryFiles';
function readSession() {
  try {
    const session = JSON.parse(localStorage.getItem(sessionKey));
    if (!Array.isArray(session?.paths)) return null;
    const paths = session.paths.filter(path => typeof path === 'string' && /\.(md|mdx|markdown)$/i.test(path));
    // Older sessions only stored open tabs.
    const closed = new Set(Array.isArray(session.closed) ? session.closed.filter(path => typeof path === 'string').map(pathKey) : []);
    return {paths:[...new Map(paths.map(path => [pathKey(path),path])).values()], closed, active:session.active};
  } catch {
    return null;
  }
}

// Restore the full sidebar, reading content only for tabs that were left open.
export function useTemporarySession(temporary, activeId, restore, show) {
  const [initial] = useState(readSession);
  const [restoring,setRestoring] = useState(!!initial?.paths.length);
  useEffect(() => {
    if (!restoring) return;
    let disposed = false;
    async function restoreOne(file) {
      const name = file.split(/[\\/]/).pop();
      if (initial.closed.has(pathKey(file))) return closedTemporaryFile({path:file,name});
      const result = await api.fsReadFile(file).catch(() => null);
      if (result?.ok) return fileTab(file,name,result,true);
    }
    async function load() {
      const files = [];
      // Preserve sidebar order and bound simultaneous IPC and disk reads.
      for (let i=0;i<initial.paths.length;i+=4) {
        const batch = await Promise.all(initial.paths.slice(i,i+4).map(restoreOne));
        if (disposed) return;
        files.push(...batch.filter(Boolean));
      }
      const missing = initial.paths.length - files.length;
      if (missing) show(t('有 {n} 个临时文件无法读取，已跳过。',{n:missing}),'info');
      const opened = files.filter(item => !item.closed);
      if (files.length) restore(files,opened.find(item => item.path === initial.active) || opened.at(-1));
      setRestoring(false);
    }
    load();
    return () => { disposed = true; };
  },[initial,restoring,restore,show]);

  const session = JSON.stringify({
    paths:temporary.map(tab => tab.path),
    closed:temporary.filter(tab => tab.closed).map(tab => tab.path),
    active:temporary.find(tab => tab.id === activeId)?.path,
  });
  useLayoutEffect(() => {
    if (restoring) return;
    try {
      localStorage.setItem(sessionKey,session);
    } catch {
      show(t('无法保存临时文件列表'),'error');
    }
  },[restoring,session,show]);
  return restoring;
}

export function useTemporaryFiles({openFile, show, prepare, locateFolders, blocked}) {
  const [queue,setQueue] = useState([]);
  const [dragging,setDragging] = useState(false);
  const choosing = useRef(false);
  const reading = useRef(false);
  const receive = useCallback(files => {
    const paths = files.filter(file => file && /\.(md|mdx|markdown)$/i.test(file));
    if (paths.length !== files.length) show(t('仅支持打开目录或 .md、.mdx 和 .markdown 文件。'),'info');
    if (!paths.length) return;
    prepare();
    setQueue(prev => [...new Map([...prev,...paths].map(file => [pathKey(file),file])).values()]);
  },[prepare,show]);

  // A tree click intentionally supersedes previous reads. Process a batch of
  // standalone files one by one so they all get a tab, including OS launches
  // arriving while an earlier file is being opened.
  useEffect(() => {
    if (blocked || reading.current || !queue.length) return;
    reading.current = true;
    const file = queue[0];
    openFile(file,file.split(/[\\/]/).pop(),null,true).finally(() => {
      reading.current = false;
      setQueue(prev => prev.slice(1));
    });
  },[queue,openFile,blocked]);

  const chooseFiles = useCallback(async () => {
    if (choosing.current) return;
    choosing.current = true;
    try {
      receive(await api.chooseMarkdown());
    } catch (err) {
      show(t('打开文件失败') + ' · ' + err.message,'error');
    } finally {
      choosing.current = false;
    }
  },[receive,show]);

  useEffect(() => {
    const unsubscribe = api.onOpenFiles(receive);
    function external(event) {
      if(event.target?.closest?.('.settings-dialog .lm'))return false;
      const types = event.dataTransfer?.types;
      return types?.includes('Files') && !types.includes('application/x-lulu-file');
    }
    function over(event) {
      if (!external(event)) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = 'copy';
      setDragging(true);
    }
    function leave(event) {
      if (!event.relatedTarget) setDragging(false);
    }
    async function drop(event) {
      setDragging(false);
      if (!external(event)) return;
      event.preventDefault();
      event.stopPropagation();
      try {
        const paths = Array.from(event.dataTransfer.files,file => api.pathForFile(file));
        const {files,targets,errors} = await api.workspaceDrop(paths);
        if (targets.length) {
          prepare();
          locateFolders(targets);
        }
        receive(files);
        if (errors.length) show(errors.join(' · '),'error');
      } catch (err) {
        show(err.message,'error');
      }
    }
    const listeners = {dragenter:over,dragover:over,dragleave:leave,drop,dragend:leave};
    for (const [name,fn] of Object.entries(listeners)) window.addEventListener(name,fn,true);
    return () => {
      unsubscribe();
      for (const [name,fn] of Object.entries(listeners)) window.removeEventListener(name,fn,true);
    };
  },[receive,prepare,locateFolders]);
  return {chooseFiles,dragging};
}
