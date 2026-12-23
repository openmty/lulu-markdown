import { t } from '../shared/i18n.js';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { formulaAt, typeset } from '../shared/formulas.js';

export const mathSelector = '.md-formula[data-math]';

export function formulaNode(formula) {
  const node = document.createElement('span');
  node.className = 'md-formula' + (formula.display ? ' display-math' : '');
  node.title = t('双击编辑公式');
  node.contentEditable = 'false';
  node.dataset.math = formula.raw;
  node.innerHTML = typeset(formula);
  return node;
}

export function adjacentFormula(range) {
  const parent = range.startContainer;
  if (parent.nodeType !== 1) return;
  const child = parent.childNodes[range.startOffset];
  if (range.endContainer === parent && range.endOffset === range.startOffset + 1 && child?.matches?.(mathSelector)) return child;
  if (!range.collapsed) return;
  const previous = parent.childNodes[range.startOffset-1];
  if (previous?.matches?.(mathSelector)) return previous;
}

// Only replace completed formulas in the active text run. Don't rerender the
// document during typing or disturb the caret in a Chinese IME composition.
export function renderTypedMath(host) {
  const selection = window.getSelection();
  const node = selection.anchorNode;
  if (!selection.isCollapsed || node?.nodeType !== 3 || !host.contains(node) ||
      node.parentElement.closest('code,pre,[contenteditable=false]')) return;
  const text = node.data;
  if (!/[$\\]/.test(text)) return;
  const caret = selection.anchorOffset;
  const fragment = document.createDocumentFragment();
  let at = 0, point;
  function addText(end) {
    const part = document.createTextNode(text.slice(at, end));
    fragment.append(part);
    if (!point && caret >= at && caret <= end) point = [part, caret-at];
  }
  for (let i = 0; i < text.length; i++) {
    const formula = formulaAt(text, i);
    if (!formula) {
      if (text[i] === '\\') i++;
      continue;
    }
    const end = i + formula.raw.length;
    if (caret > i && caret < end) { i = end - 1; continue; }
    let math;
    try { math = formulaNode(formula); }
    catch { i = end - 1; continue; }
    addText(i);
    fragment.append(math);
    at = end;
    i = end - 1;
  }
  if (!at) return;
  addText(text.length);
  node.replaceWith(fragment);
  selection.collapse(...point);
}

export function FormulaDialog({node, onClose}) {
  const source = formulaAt(node.dataset.math);
  const [tex, setTex] = useState(source.tex);
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    el.showModal();
    el.querySelector('textarea').select();
    return () => el.close();
  }, []);
  const raw = source.open + tex + source.close;
  const next = formulaAt(raw);
  let preview, error;
  try {
    if (!next || next.raw !== raw) throw Error(t('请只填写公式内容，保留原来的分隔符。'));
    preview = typeset(next);
  } catch (err) { error = err.message; }
  return <dialog className="insert-dialog formula-dialog" ref={ref} aria-label={t('编辑公式')}
    onCancel={() => onClose()}>
    <form onSubmit={e => { e.preventDefault(); if (!error) onClose(next); }}>
      <strong>{t('编辑公式')}</strong>
      <label>LaTeX<textarea autoFocus spellCheck={false} value={tex}
        onChange={e => setTex(e.target.value)} /></label>
      {error ? <div role="alert">{error}</div> :
        <div className="math-preview" dangerouslySetInnerHTML={{__html:preview}} />}
      <div className="insert-actions">
        <button type="button" className="btn" onClick={() => onClose()}>{t('取消')}</button>
        <button className="btn primary" disabled={!!error}>{t('应用修改')}</button>
      </div>
    </form>
  </dialog>;
}
