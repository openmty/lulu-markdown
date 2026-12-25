import { t } from '../shared/i18n.js';
import { formulaAt } from '../shared/formulas.js';
import { adjacentFormula, formulaNode, mathSelector, renderTypedMath } from './formula-editor.js';
import { readSelection, revealSelection } from './selection.js';
import { createSerializer, makeTask, renderMarkdown } from './html-to-markdown.js';
import { templates } from '../editor/markdown-commands.js';

const blockSelector = 'p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,td,th,div:not(.mermaid-diagram)';
const formats = {
  bold: 'b,strong', italic: 'i,em', strike: 's,strike,del', underline: 'u',
  inline: 'code', link: 'a',
};
const element = n => n.nodeType === 1 ? n : n.parentElement;
const create = name => document.createElement(name);
const select = range => {
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
};
function focusNode(node, atEnd = false, all = false) {
  const range = document.createRange();
  range.selectNodeContents(node);
  if (!all) range.collapse(!atEnd);
  select(range);
}
function paragraph() {
  const p = create('p');
  p.append(create('br'));
  return p;
}
function unwrap(node) {
  node.replaceWith(...node.childNodes);
}
function unformat(node) {
  for (const math of node.querySelectorAll(mathSelector)) math.replaceWith(formulaAt(math.dataset.math).tex);
  for (const mark of node.querySelectorAll('b,strong,i,em,del,s,strike,u,a,code,span,font')) unwrap(mark);
}
function liftBlock(item, replacement = item) {
  const root = item.parentElement;
  const tail = root.cloneNode(false);
  while (item.nextSibling) tail.append(item.nextSibling);
  root.after(replacement);
  if (tail.children.length) replacement.after(tail);
  if (item !== replacement) item.remove();
  if (!root.children.length) root.remove();
}
function plainBlock(block) {
  if (block.matches('p') && block.parentElement.matches('li')) {
    const li = block.parentElement;
    unwrap(block);
    block = li;
  }
  if (block.matches('td,th')) return block;
  if (block.matches('p') && !block.closest('blockquote')) return block;
  const p = create('p');
  if (block.matches('pre')) p.textContent = block.textContent.replace(/\n$/, '');
  else {
    block.querySelector(':scope > input[type=checkbox]')?.remove();
    p.append(...block.childNodes);
  }
  if (!p.hasChildNodes()) p.append(create('br'));
  if (block.matches('li')) liftBlock(block, p);
  else block.replaceWith(p);
  while (p.parentElement?.matches('blockquote')) liftBlock(p);
  return p;
}

function asBlock(block, kind) {
  const p = plainBlock(block);
  if (kind === 'clear') unformat(p);
  if (kind === 'clear' || kind === 'p' || p.matches('td,th')) return p;
  if (kind === 'quote') {
    const quote = create('blockquote');
    p.replaceWith(quote);
    quote.append(p);
    return p;
  }
  if (['ul','ol','task'].includes(kind)) {
    const list = create(kind === 'ol' ? 'ol' : 'ul');
    const li = create('li');
    li.append(...p.childNodes);
    if (kind === 'task') makeTask(li);
    list.append(li);
    p.replaceWith(list);
    const prev = list.previousElementSibling;
    if (prev?.tagName === list.tagName && prev.lastElementChild?.classList.contains('task-item') === (kind === 'task')) {
      prev.append(li);
      list.remove();
    }
    return li;
  }
  const heading = create(kind);
  heading.append(...p.childNodes);
  p.replaceWith(heading);
  return heading;
}

function blockKind(block) {
  if (block.closest('pre')) return 'code';
  if (block.closest('blockquote')) return 'quote';
  const item = block.closest('li');
  if (item) return item.classList.contains('task-item') ? 'task' : item.parentElement.localName;
  return block.matches('h1,h2,h3,h4,h5,h6') ? block.localName : 'p';
}

function selectedBlocks(host, range) {
  const single = element(range.commonAncestorContainer).closest(blockSelector);
  if (single && single !== host && !single.closest('.mermaid-diagram') && !single.matches('blockquote')) {
    return [single];
  }
  const blocks = Array.from(host.querySelectorAll(blockSelector)).filter(node =>
    !node.closest('.mermaid-diagram') && range.intersectsNode(node));
  return blocks.filter((node, i) => !blocks[i + 1] || !node.contains(blocks[i + 1]));
}

function insertAfter(row, node) {
  const parent = row.closest('table,blockquote,ol,ul,pre') || row;
  parent.after(node);
}

function editTable(cell, action) {
  const table = cell.closest('table');
  const row = cell.parentElement;
  let y = row.rowIndex, x = cell.cellIndex;
  const columns = row.cells.length;
  if (action === 'deleteCol') {
    if (columns < 2) return;
    for (const tr of table.rows) tr.deleteCell(x);
    x = Math.min(x, columns - 2);
  } else if (action === 'deleteRow') {
    if (!y) return;
    row.remove();
    y = Math.min(y, table.rows.length - 1);
  } else if (action.startsWith('row')) {
    y = Math.max(1, y + Number(action === 'rowBelow'));
    const body = table.tBodies[0] || table.createTBody();
    const tr = body.insertRow(y - 1);
    for (const header of table.rows[0].cells) {
      const td = tr.insertCell();
      td.style.textAlign = header.style.textAlign;
      td.append(create('br'));
    }
  } else {
    x += Number(action === 'colRight');
    for (const tr of table.rows) {
      const next = create(tr.rowIndex ? 'td' : 'th');
      next.append(create('br'));
      tr.insertBefore(next, tr.cells[x] || null);
    }
  }
  focusNode(table.rows[y].cells[x]);
}

// Bookmark text offsets within a block so splitting a list or changing the
// paragraph tag does not lose the current caret or selection.
function pointAt(block, offset) {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (offset <= n.length) {
      const math = n.parentElement.closest(mathSelector);
      if (math) return [math.parentNode, Array.prototype.indexOf.call(math.parentNode.childNodes,math) + Number(offset > 0)];
      return [n, offset];
    }
    offset -= n.length;
  }
  return [block, block.childNodes.length - (block.lastChild?.nodeName === 'BR' ? 1 : 0)];
}
function textOffset(block, node, offset) {
  if (!block.contains(node)) return 0;
  const r = document.createRange();
  r.selectNodeContents(block);
  r.setEnd(node, offset);
  return r.toString().length;
}

function inlineEdit(range, kind, data) {
  const start = element(range.startContainer);
  const enclosing = formats[kind] && start.closest(formats[kind]);
  if (kind === 'unlink' || (kind === 'link' && enclosing)) {
    const link = start.closest('a');
    if (link && kind === 'unlink') { unwrap(link); }
    else if (kind === 'unlink') document.execCommand('unlink');
    else if (link) { link.href = data.url; link.textContent = data.label || data.url; focusNode(link, false, true); }
    return;
  }
  if (kind === 'image' || kind === 'link') {
    const node = create(kind === 'link' ? 'a' : 'img');
    if (kind === 'link') {
      node.setAttribute('href', data.url);
      node.textContent = data.label || data.url;
    } else {
      node.alt = data.label || t('图片');
      node.dataset.path = data.url;
      node.src = data.src || data.url;
    }
    range.deleteContents();
    range.insertNode(node);
    if (kind === 'link') range.selectNodeContents(node.firstChild);
    else {
      range.setStartAfter(node);
      range.collapse(true);
    }
    select(range);
    return;
  }
  if (kind === 'formula') {
    const { startContainer, startOffset, endContainer, endOffset } = range;
    if (startContainer === endContainer && startContainer.nodeType === 3 &&
        startContainer.data[startOffset - 1] === '$' && startContainer.data[endOffset] === '$') {
      startContainer.deleteData(endOffset, 1);
      startContainer.deleteData(startOffset - 1, 1);
      return;
    }
    const selected = range.toString();
    const tex = selected.trim() || 'E=mc^2';
    if (selected && startContainer === endContainer && startContainer.nodeType === 3) {
      if (!selected.trim()) return;
      range.setStart(startContainer, startOffset + selected.length - selected.trimStart().length);
      range.setEnd(endContainer, endOffset - (selected.length - selected.trimEnd().length));
    }
    const raw = '$' + tex + '$';
    let node;
    try {
      const formula = formulaAt(raw);
      if (formula?.raw === raw && !start.closest('code,pre')) node = formulaNode(formula);
    } catch { /* Invalid input stays editable as source. */ }
    range.deleteContents();
    if (node) {
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
    } else {
      node = document.createTextNode(raw);
      range.insertNode(node);
      range.setStart(node, 1);
      range.setEnd(node, tex.length + 1);
    }
    select(range);
    return;
  }
  if (enclosing && enclosing.contains(range.endContainer) &&
      (!range.collapsed && enclosing.textContent === range.toString())) {
    const parent = enclosing.parentNode;
    const offset = textOffset(parent, enclosing, 0);
    const len = enclosing.textContent.length;
    unwrap(enclosing);
    range.setStart(...pointAt(parent, offset));
    range.setEnd(...pointAt(parent, offset + len));
    select(range);
    return;
  }
  if (kind === 'inline') {
    if (enclosing && !enclosing.closest('pre')) {
      if (range.collapsed) {
        const tail = document.createRange();
        tail.selectNodeContents(enclosing);
        tail.setStart(range.startContainer, range.startOffset);
        const rest = tail.extractContents();
        const gap = document.createTextNode('\u200b');
        enclosing.after(gap);
        if (rest.textContent) {
          const after = create('code');
          after.append(rest);
          gap.after(after);
        }
        focusNode(gap, true);
      } else unwrap(enclosing);
    } else {
      const code = create('code');
      code.textContent = range.toString() || '\u200b';
      range.deleteContents();
      range.insertNode(code);
      focusNode(code.firstChild, true, code.textContent !== '\u200b');
    }
    return;
  }
  document.execCommand(kind === 'strike' ? 'strikeThrough' : kind, false);
}

export function createPreviewEditor(host, value, filePath, changed, refresh, workspacePath) {
  let current = value;
  let savedRange;
  let pending;
  let applying = false;
  let typingUntil = 0;
  const undo = [], redo = [];
  let serializer;
  function ensureDiagramCaret() {
    // Chromium cannot put a text caret after a final contenteditable=false block.
    if (host.lastChild?.classList?.contains('mermaid-diagram')) host.append(paragraph());
  }
  const render = () => {
    serializer?.destroy();
    renderMarkdown(host, current, filePath, workspacePath);
    ensureDiagramCaret();
    serializer = createSerializer(host);
    savedRange = null;
    refresh();
  };
  render();

  function remember() {
    const sel = window.getSelection();
    if (sel.rangeCount && host.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      savedRange = sel.getRangeAt(0).cloneRange();
    }
  }
  function restore() {
    remember();
    host.focus({ preventScroll: true });
    if (savedRange && host.contains(savedRange.commonAncestorContainer)) select(savedRange);
    else {
      if (!host.firstElementChild) host.append(paragraph());
      if (host.firstElementChild.contentEditable === 'false') host.prepend(paragraph());
      focusNode(host.firstElementChild);
    }
    return window.getSelection().getRangeAt(0);
  }
  function snapshot() {
    const r = savedRange;
    function position(node, offset) {
      let row = element(node);
      while (row && row !== host && row.parentElement !== host) row = row.parentElement;
      if (!row || row === host) return [offset, 0];
      return [Array.prototype.indexOf.call(host.children, row), textOffset(row, node, offset)];
    }
    return { value: current,
      start: r && position(r.startContainer, r.startOffset),
      end: r && position(r.endContainer, r.endOffset) };
  }
  function commit(before, typing = false) {
    ensureDiagramCaret();
    const next = serializer.read();
    remember();
    if (next === current) return;
    if (!typing || Date.now() > typingUntil) {
      undo.push(before || snapshot());
      if (undo.length > 100) undo.shift();
    }
    typingUntil = typing ? Date.now() + 650 : 0;
    redo.length = 0;
    current = next;
    changed(next);
    refresh();
  }
  function history(from, to) {
    const step = from.pop();
    if (!step) return;
    to.push(snapshot());
    current = step.value;
    typingUntil = 0;
    render();
    host.focus();
    const locate = ([i, offset]) => pointAt(host.children[i] || host.lastElementChild || host, offset);
    if (step.start && step.end) {
      const range = document.createRange();
      range.setStart(...locate(step.start));
      range.setEnd(...locate(step.end));
      select(range);
    }
    changed(current);
    remember();
  }
  function context() {
    remember();
    if (!savedRange) return {};
    const start = element(savedRange.startContainer);
    const link = start.closest('a');
    const block = start.closest(blockSelector);
    const cell = start.closest('td,th');
    const pre = start.closest('pre');
    return {
      formula: !!adjacentFormula(savedRange),
      language: pre ? pre.querySelector('code')?.className.match(/language-(\S+)/)?.[1] || '' : undefined,
      table: cell ? {row:cell.parentElement.rowIndex, col:cell.cellIndex, columns:cell.parentElement.cells.length} : undefined,
      text: savedRange.toString() || link?.textContent || '',
      url: link?.getAttribute('href'),
      block: block && block !== host ? blockKind(block) : 'p',
      ...Object.fromEntries(Object.entries(formats).map(([name, selector]) => [name, !!start.closest(selector)])),
    };
  }
  function execute(kind, data = {}) {
    const r = restore();
    if (kind === 'undo') return history(undo, redo);
    if (kind === 'redo') return history(redo, undo);
    const before = snapshot();
    applying = true;
    try {
      const math = adjacentFormula(r);
      if (math && (kind === 'formula' || kind === 'clear')) {
        const plain = document.createTextNode(formulaAt(math.dataset.math).tex);
        math.replaceWith(plain);
        focusNode(plain, false, true);
        return;
      }
      if (kind === 'editTable') {
        const cell = element(r.startContainer).closest('th,td');
        if (cell) editTable(cell, data);
        return;
      }
      if (kind === 'language') {
        const code = element(r.startContainer).closest('pre')?.querySelector('code');
        if (code) code.className = data ? 'language-' + data : '';
        return;
      }
      let rows = selectedBlocks(host, r);
      if (!rows.length) {
        const p = paragraph();
        const anchor = r.startContainer === host ? host.childNodes[r.startOffset] : null;
        host.insertBefore(p, anchor || null);
        focusNode(p);
        rows = [p];
        r.selectNodeContents(p);
        r.collapse(true);
      }
      const first = rows[0], last = rows.at(-1);
      const a = textOffset(first, r.startContainer, r.startOffset);
      const b = last.contains(r.endContainer) ? textOffset(last, r.endContainer, r.endOffset) : last.textContent.length;
      if (kind === 'exit') {
        const p = paragraph();
        insertAfter(last, p);
        focusNode(p);
      } else if (kind === 'code' && blockKind(first) !== 'code') {
        const pre = create('pre'), code = create('code');
        pre.append(code);
        code.textContent = rows.map(row => row.textContent).join('\n') || 'code';
        if (first.closest('table')) insertAfter(first, pre);
        else {
          const plain = rows.map(plainBlock);
          plain[0].replaceWith(pre);
          plain.slice(1).forEach(n => n.remove());
        }
        focusNode(code.firstChild, false, true);
      } else if (templates[kind]) {
        const fragment = create('div');
        renderMarkdown(fragment, templates[kind]);
        const node = fragment.firstElementChild;
        const after = paragraph();
        if (first.matches('p') && !first.textContent && !first.querySelector('img')) first.replaceWith(node);
        else if (first.matches('p') && first === last && first.contains(r.startContainer) && a < first.textContent.length) {
          const tail = r.cloneRange();
          tail.collapse(true);
          tail.setEnd(first, first.childNodes.length);
          after.replaceChildren(tail.extractContents());
          first.after(node);
          if (!first.textContent && !first.querySelector('img')) first.remove();
        } else insertAfter(last, node);
        node.after(after);
        if (kind === 'table') focusNode(node.querySelector('th'), false, true);
        else focusNode(after);
      } else if (kind === 'clear' && !r.collapsed && first === last && r.toString() !== first.textContent) {
        const text = r.toString();
        document.execCommand('removeFormat');
        document.execCommand('unlink');
        const code = element(window.getSelection().anchorNode).closest('code:not(pre code)');
        if (code && code.textContent === text) unwrap(code);
      } else if (['ul','ol','task','p','quote','clear','code'].includes(kind) || /^h[1-6]$/.test(kind)) {
        const target = rows.every(row => blockKind(row) === kind) ? 'p' : kind;
        const updated = rows.map(row => asBlock(row, target));
        const range = document.createRange();
        range.setStart(...pointAt(updated[0], a));
        range.setEnd(...pointAt(updated.at(-1), b));
        select(range);
      } else inlineEdit(r, kind, data);
    } finally {
      applying = false;
      commit(before);
      document.dispatchEvent(new Event('lulu-editor-context'));
    }
  }

  function insertCode(range, text) {
    const before = snapshot();
    range.deleteContents();
    const node = document.createTextNode(text.replace(/\r\n?/g,'\n'));
    range.insertNode(node);
    focusNode(node, true);
    commit(before);
  }
  function paste(event) {
    remember();
    if (savedRange && element(savedRange.commonAncestorContainer).closest('pre > code')) {
      event.preventDefault();
      insertCode(savedRange, event.clipboardData.getData('text/plain'));
    }
  }
  function keydown(event) {
    if (event.isComposing || !['Enter','Backspace','Escape',' '].includes(event.key)) return;
    remember();
    if (!savedRange) return;
    if (!savedRange.collapsed) {
      if (event.key === 'Enter' && element(savedRange.commonAncestorContainer).closest('pre > code')) {
        event.preventDefault();
        insertCode(savedRange, '\n');
      }
      return;
    }
    const r = savedRange;
    const start = element(r.startContainer);
    const row = start.closest(blockSelector);
    if (!row || row === host) return;
    const kind = blockKind(row);
    const offset = textOffset(row, r.startContainer, r.startOffset);
    const empty = !row.textContent.replace(/\u200b/g, '').trim() && !row.querySelector('img');
    const end = offset >= row.textContent.replace(/\n$/, '').length;
    if (event.key === ' ') {
      if (kind !== 'p' || !end || !row.matches('p,div') || row.querySelector('img,code')) return;
      const token = row.textContent.trim();
      const action = /^#{1,6}$/.test(token) ? 'h' + token.length
        : ({ '>': 'quote', '-': 'ul', '*': 'ul', '+': 'ul', '1.': 'ol', '[]': 'task', '[ ]': 'task' })[token];
      if (!action || typeof action !== 'string') return;
      event.preventDefault();
      const before = snapshot();
      row.replaceChildren(create('br'));
      const next = asBlock(row, action);
      window.getSelection().collapse(...pointAt(next, 0));
      commit(before);
      return;
    }
    const enter = event.key === 'Enter' && !event.shiftKey;
    const back = event.key === 'Backspace' && !offset;
    let command;
    if (event.key === 'Escape') {
      if (kind !== 'p' || row.closest('table')) command = 'exit';
      else {
        // End active inline styles without stripping them from previous text.
        let outer = start;
        while (outer !== row && outer.parentElement !== row) outer = outer.parentElement;
        if (outer !== row) {
          event.preventDefault();
          const tail = r.cloneRange();
          tail.setEndAfter(outer);
          const rest = tail.extractContents();
          const gap = document.createTextNode('\u200b');
          outer.after(gap, rest);
          focusNode(gap, true);
          remember();
        }
      }
    } else if (kind !== 'p' && (back || (enter && empty))) command = 'p';
    else if (enter && end && (kind === 'quote' || /^h/.test(kind) || row.closest('table') ||
      (kind === 'p' && start.closest('code,b,strong,i,em,del,strike,s,a,u')))) command = 'exit';
    else if (enter && end && kind === 'task') {
      event.preventDefault();
      const before = snapshot();
      const item = create('li');
      makeTask(item);
      item.append(create('br'));
      row.closest('li').after(item);
      window.getSelection().collapse(item, 1);
      commit(before);
      return;
    }
    else if (enter && kind === 'code' && end && row.textContent.slice(0,offset).endsWith('\n')) command = 'exit';
    if (command) { event.preventDefault(); execute(command); }
    else if (event.key === 'Enter' && kind === 'code') {
      event.preventDefault();
      insertCode(r, '\n');
    }
  }

  function beforeInput(event) {
    if (applying) return;
    if (['historyUndo','historyRedo'].includes(event.inputType)) {
      event.preventDefault();
      execute(event.inputType === 'historyUndo' ? 'undo' : 'redo');
      return;
    }
    remember();
    pending = snapshot();
  }
  function input(event) {
    if (applying) return;
    // Chromium can leave bare text at the root after select-all + replace.
    // Give it a block again so subsequent paragraph commands target it.
    if (!event.isComposing && host.firstChild?.nodeType === 3) {
      const r = window.getSelection();
      const node = host.firstChild;
      const caret = r.anchorNode === node ? r.anchorOffset : null;
      const p = create('p');
      node.before(p);
      p.append(node);
      if (caret !== null) r.collapse(node, caret);
    }
    if (!event.isComposing) renderTypedMath(host);
    commit(pending, ['insertText','insertCompositionText','deleteContentBackward'].includes(event.inputType));
    pending = null;
  }
  document.addEventListener('selectionchange', remember);
  host.addEventListener('keydown', keydown);
  host.addEventListener('beforeinput', beforeInput);
  host.addEventListener('input', input);
  host.addEventListener('paste', paste);
  return {
    execute, context,
    getValue: () => current,
    replaceRange({from,to}, insert) {
      const next = current.slice(0,from) + insert + current.slice(to);
      if (current === next) return;
      undo.push(snapshot());
      if (undo.length > 100) undo.shift();
      redo.length = 0;
      typingUntil = 0;
      current = next;
      render();
      changed(current);
      revealSelection(host, {from,to:from+insert.length});
      remember();
    },
    selection() {
      remember();
      return readSelection(host, savedRange);
    },
    reveal(range) {
      revealSelection(host, range);
      remember();
    },
    resizeImage(node, width) {
      if (!host.contains(node)) return;
      const before = snapshot();
      node.style.removeProperty('width');
      node.style.removeProperty('height');
      node.removeAttribute('height');
      if (width === null) node.removeAttribute('width');
      else node.setAttribute('width', String(width));
      commit(before);
    },
    replaceFormula(node, formula) {
      if (!host.contains(node) || node.dataset.math === formula.raw) return;
      const before = snapshot();
      const next = formulaNode(formula);
      node.replaceWith(next);
      const range = document.createRange();
      range.setStartAfter(next);
      range.collapse(true);
      select(range);
      commit(before);
    },
    replaceDiagram(node, code) {
      if (!host.contains(node) || node.dataset.src === encodeURIComponent(code)) return;
      const before = snapshot();
      node.dataset.src = encodeURIComponent(code);
      delete node.dataset.rendered;
      node.classList.remove('mermaid-error');
      node.textContent = t('正在更新图表…');
      commit(before);
      node.scrollIntoView({block:'nearest'});
    },
    destroy() {
      serializer.destroy();
      document.removeEventListener('selectionchange', remember);
      host.removeEventListener('keydown', keydown);
      host.removeEventListener('beforeinput', beforeInput);
      host.removeEventListener('input', input);
      host.removeEventListener('paste', paste);
    },
  };
}
