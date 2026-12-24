import { t } from '../shared/i18n.js';
import { formulaSyntax } from '../shared/formulas.js';
import MarkdownIt from 'markdown-it';
import { imageSyntax, imageWidth } from '../shared/markdown-images.js';

// Use the same Markdown parser as export. Accept the editor's underline
// and line break tags without loading arbitrary HTML into the editor.
const md = new MarkdownIt({ html: true, breaks: true });
md.use(imageSyntax).use(formulaSyntax);
md.renderer.rules.softbreak = md.renderer.rules.hardbreak = () => '<br>';
md.disable('html_block');
md.renderer.rules.html_inline = (tokens, i) => {
  const tag = tokens[i].content;
  return /^<\/?u>$|^<br\s*\/?>$/i.test(tag) ? tag : md.utils.escapeHtml(tag);
};
const fence = md.renderer.rules.fence;
md.renderer.rules.fence = (tokens, i, ...args) => {
  const { info, content } = tokens[i];
  if (!/^mermaid(?:\s|$)/i.test(info.trim())) return fence(tokens, i, ...args);
  return '<div class="mermaid-diagram" contenteditable="false" data-src="' +
    encodeURIComponent(content.replace(/\n$/, '')) + '" title="' + t('双击可视化编辑图表') + '"></div>';
};

const original = new WeakMap();
const escapes = s => s.replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
const list = el => el.matches('ul,ol');
const tag = el => el.tagName.toLowerCase();
const taskInput = '<input type="checkbox" contenteditable="false">';

export function makeTask(item, checked = false) {
  item.classList.add('task-item');
  item.insertAdjacentHTML('afterbegin', taskInput);
  item.firstChild.setAttribute('aria-label',t('任务完成状态'));
  item.firstChild.checked = checked;
}

function prepare(host, filePath, workspacePath) {
  for (const empty of host.querySelectorAll('blockquote:empty,li:empty')) {
    empty.innerHTML = empty.matches('li') ? '<br>' : '<p><br></p>';
  }
  for (const li of host.querySelectorAll('li')) {
    const first = li.firstElementChild?.matches('p') ? li.firstElementChild.firstChild : li.firstChild;
    const task = first?.nodeType === 3 && first.data.match(/^\[([ xX])\]\s+/);
    if (task) {
      first.deleteData(0, task[0].length);
      makeTask(li, task[1] !== ' ');
    }
  }
  for (const img of host.querySelectorAll('img')) {
    const src = img.getAttribute('src');
    if (!src || /^(?:https?:|data:)/i.test(src)) continue;
    img.dataset.path = src;
    try {
      const path = filePath.replace(/\\/g, '/');
      const local = src.startsWith('/') && workspacePath ? workspacePath.replace(/\\/g, '/') + src : src;
      img.src = new URL(/^[a-z]:\//i.test(local) ? 'file:///' + local : local, 'file://' + (path.startsWith('/') ? '' : '/') + path).href;
    } catch { /* Keep the original Markdown path. */ }
  }
}

// Keep the original source and separators for untouched blocks, including
// unusual list markers, code languages, table alignment and escaped syntax.
export function renderMarkdown(host, value, filePath = '', workspacePath) {
  const env = {};
  const tokens = md.parse(value, env);
  const lines = value.split('\n');
  const blocks = tokens.filter(t => !t.level && t.map && t.nesting !== -1);
  host.innerHTML = md.renderer.render(tokens, md.options, env) || '<p><br></p>';
  for (const parent of [host, ...host.querySelectorAll('ul,ol,blockquote')]) {
    for (const node of Array.from(parent.childNodes)) {
      if (node.nodeType === 3 && !node.data.trim()) node.remove();
    }
  }
  prepare(host, filePath, workspacePath);
  if (blocks.length !== host.children.length) return;
  Array.from(host.children).forEach((element, i) => {
    const [start, end] = blocks[i].map;
    const next = blocks[i + 1]?.map[0] ?? lines.length;
    const raw = lines.slice(start, end).join('\n');
    original.set(element, {
      raw, canonical: blockText(element),
      before: i ? '' : lines.slice(0, start).map(s => s + '\n').join(''),
      after: lines.slice(end, next).map(s => '\n' + s).join('') + (i + 1 < blocks.length ? '\n' : ''),
    });
  });
}

function inline(node) {
  if (node.nodeType === 3) return escapes(node.data);
  if (node.nodeType !== 1) return '';
  const type = tag(node);
  if (node.matches('.md-formula[data-math]')) return node.dataset.math;
  if (type === 'br') return '\n';
  if (type === 'input') return node.checked ? '[x] ' : '[ ] ';
  if (type === 'img') return imageText(node);
  if (node.dataset.src && node.classList.contains('mermaid-diagram')) return blockText(node);
  const text = children(node);
  if (type === 'a') return '[' + text.replace(/]/g, '\\]') + '](' + destination(node.getAttribute('href')) + ')';
  const mark = { strong: '**', b: '**', i: '*', em: '*', del: '~~', strike: '~~', s: '~~', code: '`' }[type];
  if (mark && text.trim()) return text.replace(/^(\s*)([\s\S]*?)(\s*)$/, '$1' + mark + '$2' + mark + '$3');
  if (type === 'u' && text) return '<u>' + text + '</u>';
  if (type === 'span' && node.style.textDecoration.includes('line-through')) return '~~' + text + '~~';
  if (type === 'span' && node.style.textDecoration.includes('underline')) return '<u>' + text + '</u>';
  if (type === 'div' || type === 'p') return text + '\n';
  return text;
}

function imageText(img) {
  const src = img.dataset.path || img.getAttribute('src') || '';
  const width = imageWidth(img.getAttribute('width'));
  const escape = md.utils.escapeHtml;
  if (width) {
    const title = img.title ? ' title="' + escape(img.title) + '"' : '';
    return '<img src="' + escape(src) + '" alt="' + escape(img.alt) + '"' +
      title + ' width="' + width + '">';
  }
  const title = img.title ? ' "' + img.title.replace(/["\\]/g, '\\$&') + '"' : '';
  return '![' + img.alt.replace(/]/g, '\\]') + '](' + destination(src) + title + ')';
}

function destination(url) {
  return (url || '').replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
}

function children(el) {
  return Array.from(el.childNodes, inline).join('').replace(/\n\n(?=\S)/g, '\n');
}

// Browsers can paste a mix of text, BR and DIV into a contenteditable PRE.
// textContent alone joins those lines and loses breaks during export.
export function codeText(el) {
  const read = node => {
    if (node.nodeType === 3) return node.data;
    if (node.nodeName === 'BR') return '\n';
    let result = '';
    for (const child of node.childNodes) {
      if (/^(DIV|P)$/.test(child.nodeName) && child.previousSibling) result += '\n';
      result += read(child);
    }
    return result;
  };
  return escapes(read(el));
}

function blockText(el) {
  const type = tag(el);
  if (el.classList.contains('mermaid-diagram')) {
    const diagram = decodeURIComponent(el.dataset.src);
    const raw = original.get(el)?.raw;
    const fence = raw?.match(/^( {0,3})(?:`{3,}|~{3,})[^\n]*?(\r?\n)[\s\S]*?\n( {0,3}(?:`{3,}|~{3,})[ \t]*\r?)$/);
    if (fence) {
      const [indent, eol, end] = fence.slice(1);
      const start = raw.slice(0,raw.indexOf('\n') + 1);
      return start + diagram.split('\n').map(line => indent + line).join(eol) + eol + end;
    }
    return '```mermaid\n' + diagram + '\n```';
  }
  if (type === 'img') return imageText(el);
  if (type === 'hr') return '---';
  if (type === 'pre') {
    const lang = el.querySelector('code')?.className.match(/language-(\S+)/)?.[1] || '';
    const body = codeText(el).replace(/\n$/, '');
    const ticks = '`'.repeat(Math.max(3, ...Array.from(body.matchAll(/`+/g), m => m[0].length + 1)));
    return ticks + lang + '\n' + body + '\n' + ticks;
  }
  if (type === 'table') {
    const rows = Array.from(el.rows, row => '| ' + Array.from(row.cells,
      c => children(c).trim().replace(/\|/g, '\\|').replace(/\n/g, '<br>')).join(' | ') + ' |');
    if (rows.length) rows.splice(1, 0, '| ' + Array.from(el.rows[0].cells, c =>
      ({left:':---', center:':---:', right:'---:'})[c.style.textAlign] || '---').join(' | ') + ' |');
    return rows.join('\n');
  }
  if (list(el)) {
    return Array.from(el.children, (li, i) => {
      const bullet = type === 'ol' ? (el.start + i) + '. ' : '- ';
      const body = Array.from(li.childNodes, n => {
        if (n.nodeType === 1 && list(n)) return '\n' + blockText(n) + '\n';
        if (n.nodeType === 3 && /^\s*\n\s*$/.test(n.data)) return '';
        return inline(n);
      }).join('').replace(/\n+$/, '');
      return bullet + body.replace(/\n/g, '\n' + ' '.repeat(bullet.length));
    }).join('\n');
  }
  if (type === 'blockquote') {
    return serialize(el).trimEnd().split('\n').map(s => '> ' + s).join('\n');
  }
  const text = children(el).replace(/\n+$/, '');
  return (/^h[1-6]$/.test(type) ? '#'.repeat(+type[1]) + ' ' : '') + text;
}

export function serialize(host, visit) {
  let offset = 0;
  const nodes = Array.from(host.childNodes).filter(n => n.nodeType === 1 || (n.nodeType === 3 && n.data.trim()));
  return nodes.map((node, index) => {
    const saved = original.get(node);
    const text = node.nodeType === 3 ? escapes(node.data) : blockText(node);
    const body = saved && saved.canonical === text ? saved.raw : text;
    const separator = index < nodes.length - 1 ? saved?.after || '\n\n' : saved?.after || '';
    const before = saved?.before || '';
    if (visit) {
      offset += before.replace(/\r\n?/g,'\n').length;
      const text = body.replace(/\r\n?/g,'\n');
      visit(node, text, offset);
      // A Windows CRLF can straddle the body/spacing boundary. Count it
      // only once when mapping a search hit to the next rendered block.
      offset += (body + separator).replace(/\r\n?/g,'\n').length;
    }
    return before + body + separator;
  }).join('');
}
