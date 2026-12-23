import { t } from '../shared/i18n.js';
import React, { useLayoutEffect, useRef, useState } from 'react';

const labels = {
  file: ['新建文件', '文件名', '笔记.md'],
  directory: ['新建目录', '目录名', '新目录'],
  workspace: ['重命名工作区', '工作区显示名'],
  rename: ['重命名', '新名称'],
};

export function TreeNameDialog({ action, onSubmit, onClose }) {
  const dialog = useRef(null);
  const [value, setValue] = useState(action.name || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [title, label, placeholder] = labels[action.type].map(key => t(key));
  useLayoutEffect(() => {
    const el = dialog.current;
    el.showModal();
    el.querySelector('input').select();
    return () => el.close();
  }, []);

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const name = value.trim();
    if (!name) return setError(t('名称不能为空'));
    setBusy(true);
    try {
      const result = await onSubmit(name);
      if (result.ok) return onClose();
      setError(result.error || t('请检查名称和目录权限'));
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return <dialog className="insert-dialog tree-name-dialog" ref={dialog} aria-label={title}
    onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    <form onSubmit={submit}>
      <strong>{title}</strong>
      <label>{label}
        <input autoFocus required value={value} placeholder={placeholder} disabled={busy}
          onChange={e => { setValue(e.target.value); setError(''); }} />
      </label>
      {action.type === 'workspace' && <small>{t('只更改工作区显示名，磁盘上的目录名保持不变。')}</small>}
      {action.type === 'file' && <small>{t('省略扩展名时，自动添加 .md')}</small>}
      {error && <div role="alert">{error}</div>}
      <div className="insert-actions">
        <button type="button" disabled={busy} className="btn" onClick={onClose}>{t('取消')}</button>
        <button disabled={busy} className="btn primary">{placeholder ? t('创建') : t('确定')}</button>
      </div>
    </form>
  </dialog>;
}
