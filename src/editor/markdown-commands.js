import { t } from '../shared/i18n.js';
const marks = {
  bold: ['**', '**'], italic: ['*', '*'], strike: ['~~', '~~'],
  underline: ['<u>', '</u>'], inline: ['`', '`'], formula: ['$', '$'],
};

export const templates = {
  get table() {
    const col = t('列'), value = t('内容');
    return `| ${col} 1 | ${col} 2 |\n| --- | --- |\n| ${value} | ${value} |`;
  },
  mermaid: '```mermaid\ngraph TD\n    A[Start] --> B{Decision}\n    B -->|Yes| C[Result]\n    B -->|No| D[End]\n```',
  rule: '---',
};

export function shortcut(event) {
  if (event.isComposing || !(event.ctrlKey || event.metaKey) || event.altKey) return;
  const key = event.key.toLowerCase();
  if (event.shiftKey) return ({ z: 'redo', x: 'strike', '7': 'ol', '8': 'ul', '&': 'ol', '*': 'ul' })[key];
  return ({ z: 'undo', y: 'redo', b: 'bold', i: 'italic', u: 'underline', k: 'link',
    e: 'inline', '\\': 'clear', enter: 'exit' })[key];
}

const prefix = /^([ \t]*)(#{1,6} +|> ?|[-*+] +\[[ xX]\] +|[-*+] +|\d+[.)] +)/;
const marker = (kind, i) => ({
  p: '', quote: '> ', ul: '- ', ol: (i + 1) + '. ', task: '- [ ] ',
})[kind] ?? '#'.repeat(Number(kind.slice(1))) + ' ';

function unmark(value) {
  let text = value.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<\/?u>/gi, '');
  for (let i = 0; i < 5; i++) {
    const next = text.replace(/(\*\*|__|~~|`|\*|\$)(.+?)\1/g, '$2');
    if (next === text) break;
    text = next;
  }
  return text;
}

export function codeDelimiter(text, minimum = 3) {
  let size = minimum;
  for (const match of text.matchAll(/`+/g)) size = Math.max(size,match[0].length+1);
  return '`'.repeat(size);
}

function enclosingFence(doc, from, to) {
  let open;
  for (const m of doc.matchAll(/^ {0,3}(`{3,}|~{3,})([^\n]*)$/gm)) {
    if (!open) {
      if (m.index > to) break;
      if (m[1][0] === '`' && m[2].includes('`')) continue;
      open = m;
    } else if (!m[2].trim() && m[1].startsWith(open[1])) {
      const end = m.index + m[0].length;
      if (open.index <= from && to <= end) return [open.index, end, doc.slice(open.index + open[0].length + 1, m.index).replace(/\n$/, '')];
      open = null;
    }
  }
}

// All source commands return one transaction, with a selection relative to
// the replacement. This keeps undo atomic and the next tool on the same text.
export function markdownEdit(doc, from, to, kind, data = {}) {
  const selected = doc.slice(from, to);
  const edit = (start, end, insert, a = 0, b = insert.length) =>
    ({ changes: { from: start, to: end, insert }, selection: { anchor: start + a, head: start + b } });
  const first = from ? doc.lastIndexOf('\n', from - 1) + 1 : 0;
  const last = doc.indexOf('\n', Math.max(from, to - 1));
  const stop = last < 0 ? doc.length : last;
  const lines = doc.slice(first, stop).split('\n');
  if (kind === 'link' || kind === 'image') {
    const label = (data.label || selected || (kind === 'link' ? t('链接') : t('图片'))).replace(/]/g, '\\]');
    const start = kind === 'image' ? '![' : '[';
    const url = data.url.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
    return edit(from, to, start + label + '](' + url + ')', start.length, start.length + label.length);
  }
  if (kind === 'unlink') {
    for (const m of doc.slice(first, stop).matchAll(/!?\[([^\]]*)\]\([^)]*\)/g)) {
      const start = first + m.index;
      if (start <= from && start + m[0].length >= to) return edit(start, start + m[0].length, m[1]);
    }
    return;
  }
  if (marks[kind]) {
    let [left, right] = marks[kind];
    if (kind === 'bold' && doc.slice(from-2,from) === '__') left = right = '__';
    const before = doc.slice(0, from), after = doc.slice(to);
    const canStrip = kind !== 'italic' || !before.endsWith('**') || before.endsWith('***');
    if (selected.includes('\n')) {
      const outside = canStrip && before.endsWith(left) && after.startsWith(right);
      const body = outside ? left + selected + right : selected;
      const parts = body.split('\n');
      const strip = parts.every(line => !line.trim() ||
        (line.trim().startsWith(left) && line.trim().endsWith(right) &&
          line.trim().length > left.length + right.length &&
          !(kind === 'italic' && /^\*\*[^*]/.test(line.trim()))));
      if (strip) {
        const plain = parts.map(line => line.trim() ? line.replace(line.trim(),
          () => line.trim().slice(left.length, -right.length)) : line).join('\n');
        return edit(outside ? from - left.length : from, outside ? to + right.length : to, plain);
      }
    }
    if (canStrip && before.endsWith(left) && after.startsWith(right)) {
      return edit(from - left.length, to + right.length, selected);
    }
    if (selected.length >= left.length + right.length && selected.startsWith(left) && selected.endsWith(right)
        && !(kind === 'italic' && selected.startsWith('**') && !selected.startsWith('***'))) {
      return edit(from, to, selected.slice(left.length, -right.length));
    }
    if (!selected && canStrip) {
      const start = before.lastIndexOf(left), end = after.indexOf(right);
      if (start >= first && end >= 0 && to + end <= stop && start + left.length <= from
          && (left !== right || before.slice(first, start).split(left).length % 2 === 1)) {
        const pos = from - start - left.length;
        return edit(start, to + end + right.length, doc.slice(start + left.length, to + end), pos, pos);
      }
    }
    const body = selected || (kind === 'formula' ? 'E=mc^2' : '');
    if (body && !body.trim()) return;
    const insert = body.split('\n').map(line => line.replace(/^(\s*)(.*?)(\s*)$/, (_, a, text, b) =>
      text || !body ? a + left + text + right + b : line)).join('\n');
    return edit(from, to, insert, insert.indexOf(left) + left.length, insert.lastIndexOf(right));
  }
  if (['code', 'clear', 'p', 'exit'].includes(kind)) {
    const fence = enclosingFence(doc, from, to);
    if (fence) {
      if (kind !== 'exit') return edit(...fence);
      return edit(fence[1], fence[1], '\n\n', 2, 2);
    }
  }
  if (kind === 'code' || templates[kind]) {
    const body = selected || 'code';
    const fence = kind === 'code' ? codeDelimiter(body) : '';
    const block = kind === 'code' ? fence + '\n' + body + '\n' + fence : templates[kind];
    if (kind !== 'code') to = from;
    const pre = from && doc[from - 1] !== '\n' ? '\n\n' : '';
    const post = doc[to] === '\n' ? '' : '\n\n';
    const insert = pre + block + post;
    if (kind === 'code') {
      const contentStart = pre.length + fence.length + 1;
      return edit(from, to, insert, contentStart, contentStart + body.length);
    }
    const pos = pre.length + (kind === 'table' ? 2 : kind === 'mermaid' ? block.indexOf('Start') : block.length + post.length);
    return edit(from, to, insert, pos, pos + (kind === 'table' ? 3 : kind === 'mermaid' ? 5 : 0));
  }
  if (kind === 'exit') return edit(stop, stop, '\n\n', 2, 2);
  if (kind === 'clear' && selected && lines.length === 1) {
    let start = from, end = to;
    for (let i = 0; i < 6; i++) {
      const mark = Object.values(marks).find(([left, right]) =>
        doc.slice(0, start).endsWith(left) && doc.slice(end).startsWith(right));
      if (!mark) break;
      start -= mark[0].length;
      end += mark[1].length;
    }
    if (start > first + (lines[0].match(prefix)?.[0].length || 0) || end < stop) {
      return edit(start, end, unmark(selected));
    }
  }
  const same = lines.every((line, i) => {
    if (lines.length > 1 && !line.trim()) return true;
    const mark = line.match(prefix)?.[2];
    return kind === 'quote' ? mark?.startsWith('>') : kind === 'ol' ? /^\d+[.)]/.test(mark) : kind === 'task' ? /\[[ xX]\]/.test(mark)
      : kind === 'ul' ? /^[-*+] +$/.test(mark) : mark === marker(kind, i);
  });
  const result = lines.map((line, i) => {
    if (kind === 'clear') {
      let plain = line;
      while (prefix.test(plain)) plain = plain.replace(prefix, '$1');
      return unmark(plain);
    }
    if (!line.trim() && lines.length > 1) return line;
    const indent = line.match(/^[ \t]*/)[0];
    return indent + (same ? '' : marker(kind, i)) + line.slice(indent.length).replace(prefix, '');
  });
  const delta = result[0].length - lines[0].length;
  const insert = result.join('\n');
  const offset = Math.max(0, Math.min(insert.length, from - first + delta));
  const final = Math.max(offset, insert.length - (stop - to));
  return edit(first, stop, insert, offset, selected ? final : offset);
}
