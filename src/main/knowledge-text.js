import MarkdownIt from 'markdown-it';
import path from 'node:path';

const parser = new MarkdownIt({html:false,linkify:false});
const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const tokens = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}])[\p{L}\p{N}])+/gu;
const stop = new Set('a the is are and of in how what which to for with please do does find about 如何 怎么 什么 哪些 哪个 是否 一个 以及 为什么 请问 有哪些 可以 进行 这个 について です'.split(' '));
const split = new Intl.Segmenter('zh',{granularity:'word'});
const fold = value => value.normalize('NFKC').toLowerCase();

// unicode61 treats an unseparated CJK sentence as one token. Supply words,
// overlapping pairs and single characters so short queries still work.
export function terms(value,query=false) {
  const out = [];
  for (const [part] of value.normalize('NFKC').matchAll(tokens)) {
    if (cjk.test(part)) {
      const chars = Array.from(part);
      if (!query || chars.length === 1) out.push(...chars);
      for (const {segment} of split.segment(part)) if (segment.length > 1) out.push(segment);
      for (let i=1;i<chars.length;i++) {
        out.push(chars[i-1]+chars[i]);
        if (i>1) out.push(chars[i-2]+chars[i-1]+chars[i]);
      }
    } else {
      out.push(part.toLowerCase());
      const names = part.replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/([A-Z])([A-Z][a-z])/g,'$1 $2').split(' ');
      if (names.length > 1) out.push(...names.map(name=>name.toLowerCase()));
    }
  }
  if (!query) return out.filter(s=>s.length<=100);
  const unique = [...new Set(out)].filter(s=>s.length<=100);
  const filtered = unique.filter(s=>!stop.has(s));
  return (filtered.length ? filtered : unique).slice(0,48);
}

export const normalizeText = text => text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
const maxChars = 1550;
export function sections(value,file) {
  const text = normalizeText(value);
  const starts = [0];
  for (let i=0;i<text.length;i++) if (text[i]==='\n') starts.push(i+1);
  const at = line => starts[line] ?? text.length;
  const lineAt = off => {
    let lo=0,hi=starts.length;
    while (lo<hi) {
      const mid=(lo+hi)>>>1;
      if (starts[mid]<=off) lo=mid+1; else hi=mid;
    }
    return lo;
  };
  const blocks = [], headings = [], outline = [];
  let metadata='', skip=0;
  if (/^---[ \t]*\n/.test(text)) {
    const front = /^---[ \t]*\n([\s\S]{1,4096}?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(text);
    if (front) {
      skip=front[0].length;
      metadata=front[1].split('\n').filter(s=>/^(title|tags?|keywords?|author)\s*:/i.test(s)).join(' ').slice(0,400);
    }
  }
  const ast = path.extname(file).toLowerCase()==='.txt' ? [] : parser.parse(text.slice(skip),{});
  const boundaries = new Set([0,skip,text.length]);
  const titles = new Map();
  const offsets = skip ? lineAt(skip)-1 : 0;
  for (let i=0;i<ast.length;i++) {
    const token=ast[i];
    if (token.level || !token.map) continue;
    const offset=at(token.map[0]+offsets);
    boundaries.add(offset);
    if (token.type==='heading_open') {
      titles.set(offset,{title:ast[i+1].content.trim().slice(0,200),depth:Number(token.tag.slice(1))});
    }
  }
  const ordered=[...boundaries].sort((a,b)=>a-b);
  let current;
  for (let i=0;i<ordered.length-1;i++) {
    let start=ordered[i];
    const end=ordered[i+1];
    const title=titles.get(start);
    if (title) {
      headings.length=title.depth-1;
      headings.push(title.title);
      outline.push({...title,line:lineAt(start),start});
      current=null;
    }
    if (current && end-current.start<=maxChars) {current.end=end; continue;}
    while (start<end) {
      let next=Math.min(start+maxChars,end);
      if (next<end) {
        const last=text.lastIndexOf('\n',next-1);
        if (last>start) next=last+1;
        else if (/[\uDC00-\uDFFF]/.test(text[next])) next--;
      }
      current={start,end:next,heading:headings.filter(Boolean).join(' › ')};
      blocks.push(current);
      start=next;
    }
  }
  const chunks=blocks.map(({start,end,heading})=>{
    const body=text.slice(start,end).trimEnd();
    return {start,heading,body,line:lineAt(start),last:lineAt(start+Math.max(0,body.length-1))};
  }).filter(chunk=>chunk.body.trim());
  return {chunks,metadata,outline};
}

// Reciprocal rank fusion keeps short title hits and long body matches on a
// common scale, without comparing raw BM25 values from different queries.
// Optional local adapters return ranked chunk IDs, never file paths or bodies.
// Only the worker may install adapters. A missing model leaves lexical search intact.
export function retrieve(db,ids,question,expansion='',limit=24,adapters={}) {
  if (!ids.length || !question.trim()) return [];
  const pins=ids.map(()=>'?').join(',');
  const ranked=new Map();
  const primary=terms(question,true);
  if (!primary.length) return [];
  const search=db.prepare(`SELECT f.rowid AS id, bm25(fts, 5, 4, 1, 1.5) AS score
    FROM fts f JOIN chunks c ON c.id=f.rowid WHERE fts MATCH ?
    AND c.file IN (SELECT file FROM members WHERE library IN (`+pins+`))
    ORDER BY score, f.rowid LIMIT 120`);
  function collect(words,field,weight) {
    if (!words.length) return;
    const expr=words.map(w=>'"'+w+'"').join(' OR ');
    const rows=search.all(field ? field+' : ('+expr+')' : expr,...ids);
    rows.forEach(({id},i)=>ranked.set(id,(ranked.get(id)||0)+weight/(32+i)));
  }
  collect(primary,'',1);
  collect(primary,'heading',0.6);
  collect(primary,'filename',0.55);
  collect(primary,'body',0.8);
  if (expansion) collect(terms(expansion,true),'',0.65);
  const query=fold(question.trim());
  const get=db.prepare('SELECT * FROM chunks WHERE id=? AND EXISTS (SELECT 1 FROM members m WHERE m.file=chunks.file AND m.library IN ('+pins+'))');
  if (adapters.semantic) {
    try {
      const suggestions=adapters.semantic({question,ids:[...ids],limit:120});
      [...new Set(suggestions.slice(0,120))].forEach((id,i)=>{
        if (Number.isSafeInteger(id)) ranked.set(id,(ranked.get(id)||0)+1/(32+i));
      });
    } catch { /* Lexical retrieval remains available offline. */ }
  }
  const scored=[];
  for (const [id,score] of ranked) {
    const c=get.get(id,...ids);
    if (!c) continue;
    const title=fold(path.basename(c.file)+' '+c.heading), body=fold(c.body);
    const coverage=primary.filter(s=>title.includes(s)||body.includes(s)).length/primary.length;
    const exact=(title.includes(query)?0.08:0)+(body.includes(query)?0.075:0);
    scored.push({...c,score:score+exact+coverage*0.045});
  }
  scored.sort((a,b)=>b.score-a.score||a.id-b.id);
  if (adapters.rerank) {
    try {
      const candidates=scored.slice(0,120).map(({id,heading,body})=>({id,heading,body}));
      const order=adapters.rerank({question,candidates});
      const safe=new Map(scored.map(c=>[c.id,c]));
      const preferred=order.slice(0,120).map(id=>safe.get(id)).filter(Boolean);
      return [...new Set([...preferred,...scored])].slice(0,limit);
    } catch { /* Preserve the original order if a local reranker fails. */ }
  }
  return scored.slice(0,limit);
}
