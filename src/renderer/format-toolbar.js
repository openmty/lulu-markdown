import { t } from '../shared/i18n.js';
import React, { useEffect, useRef, useState } from 'react';
import { tableTools } from '../editor/table-commands.js';
import {
  Bold, Code, Eraser, GitBranch, Image, Italic, Link, List, ListChecks,
  ListOrdered, Minus, Quote, Redo2, Sigma, SquareCode, Strikethrough,
  Table, Underline, Undo2, Unlink,
} from 'lucide-react';

const groups = [
  [['undo','撤销',Undo2,'Ctrl+Z'], ['redo','重做',Redo2,'Ctrl+Shift+Z']],
  [['bold','加粗',Bold,'Ctrl+B'], ['italic','斜体',Italic,'Ctrl+I'],
    ['underline','下划线',Underline,'Ctrl+U'], ['strike','删除线',Strikethrough,'Ctrl+Shift+X'],
    ['inline','行内代码',Code,'Ctrl+E'], ['clear','清除格式',Eraser,'Ctrl+\\']],
  [['ul','无序列表',List], ['ol','有序列表',ListOrdered],
    ['task','任务列表',ListChecks], ['quote','引用',Quote], ['code','代码块',SquareCode]],
  [['link','链接',Link,'Ctrl+K'], ['unlink','取消链接',Unlink], ['image','图片',Image], ['table','表格',Table],
    ['rule','分隔线',Minus], ['formula','公式',Sigma], ['mermaid','Mermaid 图表',GitBranch]],
];

export function FormatToolbar({ disabled, editor, run }) {
  const [state, setState] = useState({});
  useEffect(() => {
    function update() {
      const { text, url, ...next } = editor.current?.context() || {};
      setState(prev => JSON.stringify(prev) === JSON.stringify(next) ? prev : next);
    }
    document.addEventListener('selectionchange', update);
    document.addEventListener('lulu-editor-context', update);
    return () => {
      document.removeEventListener('selectionchange', update);
      document.removeEventListener('lulu-editor-context', update);
    };
  }, [editor]);
  const api = window.LULU_EDITOR;
  const lang = state.language == null ? null : api.normalizedLanguage(state.language);
  const table = state.table;
  return (
    <div className="format-tools" role="toolbar" aria-label={t('Markdown 格式')}>
      {groups.map((group, index) => (
        <div key={index} className="format-group">
          {index === 1 && (
            <select title={t('段落和标题')} aria-label={t('段落和标题')} disabled={disabled}
                    value="" onChange={e => run(e.target.value)}>
              <option hidden disabled value="">{/^h[1-6]$/.test(state.block) ? state.block.toUpperCase() : t('正文')}</option>
              <option value="p">{t('普通段落')}</option>
              {[1,2,3,4,5,6].map(n => <option key={n} value={'h'+n}>{t('标题')} {n}</option>)}
            </select>
          )}
          {group.map(([kind, title, Icon, key]) => (
            <button key={kind} className="icon-btn" title={t(title)} aria-label={t(title)}
                    aria-keyshortcuts={key} data-command={kind}
                    aria-pressed={!!state[kind] || state.block === kind}
                    disabled={disabled}
                    onMouseDown={event => event.preventDefault()} onClick={() => run(kind)}>
              <Icon size={16} />
            </button>
          ))}
        </div>
      ))}
      {lang !== null && (
        <label className="context-tools">{t('代码语言')}
          <select aria-label={t('代码语言')} value={lang} onChange={e => run('language',e.target.value)}>
            <option value="">{t('纯文本')}</option>
            {lang && !api.languages.some(item => item.id === lang) && <option value={lang}>{lang}</option>}
            {api.languages.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      )}
      {table && (
        <div className="context-tools" aria-label={t('表格操作')}>
          <span>{t('第 {row} 行 · 第 {col} 列',{row:table.row+1,col:table.col+1})}</span>
          {tableTools.map(([action,label]) => <button key={action} data-table={action}
            disabled={(action === 'deleteRow' || action === 'rowAbove') && !table.row ||
              action === 'deleteCol' && table.columns === 1}
            onMouseDown={e => e.preventDefault()} onClick={() => run('editTable', action)}>{t(label)}</button>)}
        </div>
      )}
    </div>
  );
}

export function InsertDialog({ kind, initial, sourcePath, onDone }) {
  const dialog = useRef(null);
  const image = kind === 'image';
  const [url, setUrl] = useState(initial.url || '');
  const [label, setLabel] = useState(initial.text || '');
  const [error, setError] = useState('');
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  async function browse() {
    try {
      const file = await window.lulu.chooseImage(sourcePath);
      if (file) {
        setUrl(file.url);
        if (!label) setLabel(file.label);
      }
    } catch (err) { setError(err.message); }
  }
  function confirm(event) {
    event.preventDefault();
    const address = url.trim().replace(/\\/g, '/');
    if (!address || /^(?!https?:|mailto:|[a-z]:\/)[a-z][a-z+.-]*:/i.test(address)) {
      setError(t('请输入有效的网址或文件路径'));
      return;
    }
    let src;
    if (image) {
      const path = sourcePath.replace(/\\/g, '/');
      try {
        src = new URL(/^[a-z]:\//i.test(address) ? 'file:///' + address : address,
          'file://' + (path.startsWith('/') ? '' : '/') + path).href;
      } catch {
        setError(t('无法识别图片地址，请检查网址或文件路径'));
        return;
      }
    }
    onDone({ url: address, src, label: label || (image ? t('图片') : address) });
  }
  return (
    <dialog className="insert-dialog" ref={dialog} onCancel={() => onDone()} aria-label={image ? t('插入图片') : t('插入链接')}>
      <form onSubmit={confirm}>
        <strong>{image ? t('插入图片') : t('插入链接')}</strong>
        <label>{image ? t('图片描述') : t('显示文字')}<input value={label} onChange={e => setLabel(e.target.value)} /></label>
        <label>{image ? t('图片地址或相对路径') : t('链接地址')}
          <input autoFocus required value={url} placeholder="https://" onChange={e => setUrl(e.target.value)} />
        </label>
        {error && <div role="alert">{error}</div>}
        <div className="insert-actions">
          {image && <button type="button" className="btn" onClick={browse}>{t('选择本地图片')}</button>}
          <div style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={() => onDone()}>{t('取消')}</button>
          <button className="btn primary">{t('确定')}</button>
        </div>
      </form>
    </dialog>
  );
}
