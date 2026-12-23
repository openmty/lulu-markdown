import hljs from 'highlight.js';

const aliases = { shell:'bash', html:'xml', 'c++':'cpp', 'c#':'csharp' };
const escapes = { '&amp;':'&', '&lt;':'<', '&gt;':'>', '&quot;':'"', '&#x27;':"'" };
export const ink = { keyword:'A20B62', value:'004DC0', string:'006446', comment:'56657E', name:'6328C2', plain:'17233D' };

function color(type) {
  if (/^(keyword|selector-tag|meta|doctag|operator|tag)$/.test(type)) return 'keyword';
  if (/^(number|literal|built_in|type|symbol|variable|attr|attribute)$/.test(type)) return 'value';
  if (/^(string|regexp|addition)$/.test(type)) return 'string';
  if (/^(comment|quote)$/.test(type)) return 'comment';
  return 'name';
}

// Highlight.js emits only nested spans and escaped text. Count offsets in the
// original string so the very same tokens work in Chromium, CodeMirror and Word.
export function colorRanges(text, lang) {
  const language = Object.hasOwn(aliases, lang) ? aliases[lang] : lang;
  if (!text || !language || !hljs.getLanguage(language) || text.length > 250000) return [];
  const html = hljs.highlight(text, {language, ignoreIllegals:true}).value;
  const stack = [], ranges = [];
  let offset = 0;
  for (const [part, type] of html.matchAll(/<span class="(?:hljs-)?([\w-]+)[^"]*">|<\/span>|[^<]+/g)) {
    if (type) stack.push(color(type));
    else if (part === '</span>') stack.pop();
    else {
      const end = offset + part.replace(/&(?:amp|lt|gt|quot|#x27);/g, s => escapes[s]).length;
      if (stack.length) ranges.push({from:offset, to:end, color:stack.at(-1)});
      offset = end;
    }
  }
  return offset === text.length ? ranges : [];
}

export function codeLines(token) {
  const text = token.content.replace(/\r\n?/g,'\n').replace(/\n$/, '').replace(/\t/g,'    ');
  const spans = colorRanges(text, token.info.trim().split(/\s+/)[0].toLowerCase());
  const lines = [[]];
  const push = (chunk, color = 'plain') => {
    chunk.split('\n').forEach((text, i) => {
      if (i) lines.push([]);
      if (text) lines.at(-1).push({ text, color });
    });
  };
  let from = 0;
  for (const part of spans) {
    push(text.slice(from, part.from));
    push(text.slice(part.from, part.to), part.color);
    from = part.to;
  }
  push(text.slice(from));
  return lines;
}
