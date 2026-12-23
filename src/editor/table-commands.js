export const tableTools = [
  ['rowAbove','上方插行'], ['rowBelow','下方插行'], ['colLeft','左侧插列'], ['colRight','右侧插列'],
  ['deleteRow','删除行'], ['deleteCol','删除列'],
];

const split = line => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(s => s.trim());

export function sourceTable(doc, pos) {
  const line = doc.lineAt(pos);
  if (!line.text.includes('|')) return;
  let top = line.number, bottom = top;
  while (top > 1 && doc.line(top-1).text.includes('|')) top--;
  while (bottom < doc.lines && doc.line(bottom+1).text.includes('|')) bottom++;
  if (top === bottom) return;
  const separator = split(doc.line(top+1).text);
  if (!separator.length || !separator.every(s => /^:?-+:?$/.test(s))) return;
  const rows = [];
  for (let i = top; i <= bottom; i++) {
    if (i === top+1) continue;
    const row = split(doc.line(i).text);
    if (row.length > separator.length) return;
    while (row.length < separator.length) row.push('');
    rows.push(row);
  }
  const prefix = line.text.slice(0, pos-line.from).trimStart().replace(/^\|/, '');
  const col = Math.min(separator.length-1, prefix.split(/(?<!\\)\|/).length-1);
  return {rows, separator, row:Math.max(0, line.number-top-1), col,
    from:doc.line(top).from, to:doc.line(bottom).to};
}

export function editSourceTable(table, action) {
  const { rows, separator, from, to } = table;
  let {row, col} = table;
  if (action === 'deleteRow') {
    if (row === 0) return;
    rows.splice(row, 1);
    row = Math.min(row, rows.length-1);
  } else if (action === 'deleteCol') {
    if (separator.length <= 1) return;
    for (const cells of [...rows, separator]) cells.splice(col, 1);
    col = Math.min(col, separator.length-1);
  } else if (action.startsWith('row')) {
    row = Math.max(1, row + Number(action === 'rowBelow'));
    rows.splice(row, 0, Array(separator.length).fill(''));
  } else {
    col += Number(action === 'colRight');
    separator.splice(col, 0, '---');
    for (const cells of rows) cells.splice(col, 0, '');
  }
  const lines = [rows[0], separator, ...rows.slice(1)].map(cells => '| ' + cells.join(' | ') + ' |');
  const before = lines.slice(0, row ? row + 1 : 0).reduce((n, line) => n + line.length + 1, 0);
  const offset = rows[row].slice(0,col).reduce((n,s) => n + s.length + 3, 2);
  return {changes:{from, to, insert:lines.join('\n')}, selection:{anchor:from + before + offset}};
}
