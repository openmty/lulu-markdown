import { t } from '../shared/i18n.js';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const inside = (path, root) => path === root || path.startsWith(root + '/');

function stopDrag(drag) {
  if (!drag.current) return;
  const {row, over} = drag.current;
  delete row.dataset.dragging;
  if (over) delete over.dataset.drop;
  drag.current = null;
}

export function useTreeTransfers({dirCache, refreshDir, expand, onPathChange, show}) {
  const clipboard = useRef(null);
  const drag = useRef(null);
  const flash = useRef(null);
  const [arrival, setArrival] = useState(null);
  useEffect(() => () => stopDrag(drag), []);

  // Wait for React to commit the new listing before locating the entry.
  useLayoutEffect(() => {
    if (!arrival) return;
    const row = document.querySelector('[data-tree-path="' + CSS.escape(arrival.path) + '"]');
    if (!row) return;
    row.scrollIntoView({block:'nearest', inline:'nearest'});
    flash.current?.cancel();
    flash.current = row.animate([{backgroundColor:'var(--accent-soft)'}, {backgroundColor:'transparent'}], {duration:1200});
  }, [arrival]);

  function copy(item) {
    clipboard.current = item;
    show(t('已复制「{name}」',{name:item.name}), 'success');
  }

  function blocked(source, dir) {
    if (source.parent === dir) return t('该项目已经在此目录中');
    if (inside(dir, source.path)) return t('不能放入自身或其子目录');
    return '';
  }

  function rebase(oldPath, newPath, moved = false) {
    const item = clipboard.current;
    if (item && inside(item.path,oldPath)) {
      const path = newPath + item.path.slice(oldPath.length);
      const i = path.lastIndexOf('/');
      clipboard.current = {...item, path, parent:path.slice(0,i), name:path.slice(i+1), temporary:item.temporary && !moved};
    }
    onPathChange(oldPath, newPath, moved);
  }

  async function transfer(source, dir, move, temporaryTarget = false) {
    if (!source) return show(t('剪贴板为空'), 'error');
    const problem = blocked(source,dir);
    if (problem) return show(problem, 'error');
    const target = dir + '/' + source.name;
    const failure = t(move ? '移动失败' : '粘贴失败');
    try {
      const result = move ? await window.lulu.fsMove(source.path, target) : await window.lulu.fsCopy(source.path, target);
      if (!result.ok) return show(failure + ' · ' + result.error, 'error');
      if (move) rebase(source.path,target,true);
      const listed = !temporaryTarget || !!dirCache[dir];
      if (listed) expand(dir);
      await Promise.all([listed && refreshDir(dir),
        move && (!source.temporary || dirCache[source.parent]) && refreshDir(source.parent)]);
      if (listed) setArrival({path:target});
      show(t(move ? '已移动「{name}」' : '已粘贴「{name}」',{name:source.name}), 'success');
    } catch (err) {
      show(failure + ' · ' + err.message, 'error');
    }
  }

  const paste = (dir,temporary) => transfer(clipboard.current,dir,false,temporary);

  function rowProps(item) {
    const {path, parent, isDir} = item;
    const pasteDir = isDir ? path : parent;

    function dropState(source) {
      if (!isDir || blocked(source,path)) return 'blocked';
      const listing = dirCache[path];
      if (listing?.ok && (listing.files.includes(source.name) || listing.directories.includes(source.name))) return 'conflict';
      return 'move';
    }
    // Hover changes only two rows, even with thousands of visible files.
    function over(e) {
      const current = drag.current;
      if (!current) return;
      e.preventDefault();
      const row = e.currentTarget;
      if (current.over !== row) {
        if (current.over) delete current.over.dataset.drop;
        current.over = row;
        row.dataset.drop = dropState(current.source);
      }
      e.dataTransfer.dropEffect = row.dataset.drop === 'move' ? 'move' : 'none';
    }
    return {
      'data-tree-path':path,
      tabIndex:0,
      draggable:!!parent,
      onKeyDown(e) {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.currentTarget.click();
        } else if (e.ctrlKey || e.metaKey) {
          const key = e.key.toLowerCase();
          if (key === 'c' && parent) { e.preventDefault(); copy(item); }
          if (key === 'v') { e.preventDefault(); paste(pasteDir,item.temporary); }
        }
      },
      onDragStart(e) {
        if (!parent) return;
        flash.current?.cancel();
        drag.current = {source:item, row:e.currentTarget};
        e.dataTransfer.setData('application/x-lulu-file', path);
        e.dataTransfer.effectAllowed = 'move';
        e.currentTarget.dataset.dragging = 'true';
      },
      onDragEnter:over,
      onDragOver:over,
      onDragLeave(e) {
        if (drag.current?.over !== e.currentTarget || (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) return;
        delete e.currentTarget.dataset.drop;
        drag.current.over = null;
      },
      onDragEnd() { stopDrag(drag); },
      onDrop(e) {
        // Only move a source from our active tree drag, never a path supplied
        // by another application or a document.
        if (!drag.current) return;
        e.preventDefault();
        const {source} = drag.current;
        stopDrag(drag);
        if (dropState(source) !== 'move') return;
        const destination = path.includes('\\') ? path.replaceAll('/','\\') : path;
        if (window.confirm(t('将“{name}”移动到“{dir}”？',{name:source.name,dir:item.name}) + '\n' + destination)) {
          transfer(source,path,true);
        }
      },
    };
  }

  return {copy, paste, rowProps, rebase, hasCopy:() => !!clipboard.current};
}
