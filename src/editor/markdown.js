// Local Markdown-to-HTML renderer used by the LuluMarkdownEditor preview mode
// and by the PDF / DOCX / PNG export pipeline in the main process.
//
// Kept deliberately dependency-free so it can run in any context.

export function markdownToPreviewHtml(markdown) {
  const lines = String(markdown || '').split('\n');
  let html = '';
  let inCode = false;
  let codeBuf = [];
  let tableRows = [];
  let inTable = false;

  const flushTable = () => {
    if (tableRows.length === 0) return;
    const header = tableRows[0];
    const body = tableRows.slice(2);
    html += '<table><thead><tr>';
    for (const cell of header) html += `<th>${inline(cell)}</th>`;
    html += '</tr></thead><tbody>';
    for (const row of body) {
      html += '<tr>';
      for (const cell of row) html += `<td>${inline(cell)}</td>`;
      html += '</tr>';
    }
    html += '</tbody></table>';
    tableRows = [];
  };

  const inline = (text) => {
    let out = String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
    out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
    return out;
  };

  for (const line of lines) {
    if (inCode) {
      if (/^```/.test(line)) {
        html += `<pre><code>${codeBuf.join('\n')}</code></pre>`;
        codeBuf = [];
        inCode = false;
      } else {
        codeBuf.push(line);
      }
      continue;
    }
    if (/^```/.test(line)) {
      if (inTable) { flushTable(); inTable = false; }
      inCode = true;
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      inTable = true;
      const cells = line.split('|').map((c) => c.trim()).filter((c, i, arr) => i > 0 && i < arr.length - 1);
      if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
      tableRows.push(cells);
      continue;
    }
    if (inTable) { flushTable(); inTable = false; }

    const h = line.match(/^(#{1,6})\s+(.*)/);
    if (h) {
      const lvl = h[1].length;
      html += `<h${lvl}>${inline(h[2])}</h${lvl}>`;
      continue;
    }
    if (/^>\s?/.test(line)) {
      html += `<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`;
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      html += `<li>${inline(line.replace(/^\s*[-*+]\s+/, ''))}</li>`;
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      html += `<li>${inline(line.replace(/^\s*\d+\.\s+/, ''))}</li>`;
      continue;
    }
    if (/^---+\s*$/.test(line)) {
      html += '<hr />';
      continue;
    }
    if (line.trim() === '') continue;
    html += `<p>${inline(line)}</p>`;
  }
  if (inCode && codeBuf.length) html += `<pre><code>${codeBuf.join('\n')}</code></pre>`;
  if (inTable) flushTable();
  return html;
}
