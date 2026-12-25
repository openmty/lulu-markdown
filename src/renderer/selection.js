import { isDiagramCaret, serialize } from './html-to-markdown.js';

// Match each visible text run only within its own serialized block. Moving
// forward (including over links and images) disambiguates repeated phrases.
function positions(host) {
  const runs = [];
  serialize(host, (block, raw, base) => {
    if (isDiagramCaret(block)) {
      runs.push({node:block, caret:true, start:base, end:base});
      return;
    }
    let cursor = 0;
    const skip = re => {
      const match = raw.slice(cursor).match(re);
      if (match) cursor += match[0].length;
    };
    function walk(node) {
      if (node.nodeType === 3) {
        const text = node.data.replace(/\u00a0/g,' ');
        if (!text) return;
        const start = raw.indexOf(text, cursor);
        if (start !== -1) {
          cursor = start + text.length;
          runs.push({node, start:base+start, end:base+cursor});
          return;
        }
        // Entity references and backslash escapes can expand one character.
        const offsets = [base + cursor];
        for (const c of text.split('')) {
          if (c !== '\u200b') {
            const entity = raw.slice(cursor,cursor+36).match(/^&(?:#\d+|#x[\da-f]+|\w+);/i);
            if (entity) cursor += entity[0].length;
            else {
              const at = raw.indexOf(c, cursor);
              if (at >= 0) cursor = at + 1;
            }
          }
          offsets.push(base + cursor);
        }
        runs.push({node, start:offsets[0], end:offsets.at(-1), offsets});
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.matches('.mermaid-diagram,hr')) return;
      if (node.matches('.md-formula[data-math]')) {
        const at = raw.indexOf(node.dataset.math, cursor);
        if (at >= 0) {
          cursor = at + node.dataset.math.length;
          runs.push({node, atomic:true, start:base+at, end:base+cursor});
        }
        return;
      }
      if (node.matches('img')) {
        const match = raw.slice(cursor).match(/!\[(?:\\.|[^\]\\\n])*\](?:\((?:[^()\n]|\([^()\n]*\))*\)|\[[^\]]*\])|<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/i);
        if (match) {
          const start = cursor + match.index;
          cursor = start + match[0].length;
          runs.push({node, atomic:true, start:base+start, end:base+cursor});
        }
        return;
      }
      if (node.matches('input')) return skip(/^.*?\[[ xX]\]\s*/);
      if (node.matches('br')) return skip(/^(?: {0,2}\n|<br\s*\/?>)/i);
      if (node.matches('pre')) skip(/^\s*(?:`{3,}|~{3,})[^\n]*\n/);
      if (node.matches('li')) skip(/^\s*(?:[-*+]|\d+[.)])\s+/);
      if (node.matches('h1,h2,h3,h4,h5,h6')) skip(/^#{1,6}\s+/);
      if (node.matches('a')) skip(/^\[/);
      for (const child of node.childNodes) walk(child);
      if (node.matches('a')) skip(/^\](?:\((?:[^()]|\([^)]*\))*\)|\[[^\]]*\])?/);
    }
    walk(block);
  });
  return runs;
}

export function readSelection(host, range) {
  if (!range || !host.contains(range.commonAncestorContainer)) return;
  const runs = positions(host);
  // A selected image or formula has its range endpoints in the parent.
  if (range.startContainer === range.endContainer && range.endOffset === range.startOffset + 1) {
    const child = range.startContainer.childNodes[range.startOffset];
    const selected = runs.find(r => r.atomic && r.node === child);
    if (selected) return {from:selected.start, to:selected.end};
  }
  function offset(node, n) {
    const run = runs.find(r => r.node === node);
    if (run?.caret) return run.start;
    if (run) return run.offsets?.[n] ?? run.start + n;
    const point = document.createRange();
    point.setStart(node,n);
    point.collapse(true);
    return runs.find(r => point.comparePoint(r.node,0) > 0)?.start ?? runs.at(-1)?.end;
  }
  if (!runs.length) return;
  return {from:offset(range.startContainer,range.startOffset), to:offset(range.endContainer,range.endOffset)};
}

export function revealSelection(host, {from, to}) {
  const runs = positions(host);
  if (!runs.length) return;
  function point(pos, right) {
    const run = runs.find(r => right ? pos < r.end : pos <= r.end) || runs.at(-1);
    if (run.caret) return [run.node, 0];
    if (run.atomic) {
      const after = pos >= run.end || (pos > run.start && !right);
      return [run.node.parentNode, Array.prototype.indexOf.call(run.node.parentNode.childNodes, run.node) + Number(after)];
    }
    const index = run.offsets ? run.offsets.findIndex(n => n >= pos) : Math.max(0, pos-run.start);
    return [run.node, index < 0 ? run.node.length : Math.min(index, run.node.length)];
  }
  const range = document.createRange();
  range.setStart(...point(from, from !== to));
  if (from !== to) range.setEnd(...point(to,false));
  host.focus({ preventScroll:true });
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  const start = range.startContainer;
  const first = range.getClientRects()[0] || (start.nodeType === 1 ? start : start.parentElement).getBoundingClientRect();
  const box = host.getBoundingClientRect();
  host.scrollTop += first.top - box.top - (box.height-first.height)/2;
  const pre = range.startContainer.parentElement.closest('pre');
  if (pre) pre.scrollLeft += first.left - pre.getBoundingClientRect().left - pre.clientWidth/2;
}
