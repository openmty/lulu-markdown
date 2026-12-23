import { t } from './i18n.js';
import katex from 'katex';

// Parse delimiters before Markdown handles escapes and emphasis. Keep the
// original spelling to round-trip formulas through the editable preview.
export function formulaAt(text, start = 0, end = text.length) {
  const ch = text[start];
  if (ch !== '$' && ch !== '\\') return;
  const pair = text.slice(start, start + 2);
  const open = ch === '$' && pair !== '$$' ? '$' : pair;
  const close = ({ '$':'$', '$$':'$$', '\\(':'\\)', '\\[':'\\]' })[open];
  if (!close) return;
  const display = open === '$$' || open === '\\[';
  const from = start + open.length;
  if (open === '$' && (/\s/.test(text[from]) || text[start-1] === '$')) return;
  for (let i = from; i + close.length <= end; i++) {
    if (!display && text[i] === '\n') return;
    if (text.startsWith(close, i)) {
      if (open === '$' && (/\s/.test(text[i-1]) || /\d/.test(text[i+1]))) return;
      const tex = text.slice(from, i);
      if (!tex.trim()) return;
      return { raw:text.slice(start, i + close.length), tex, display, open, close };
    }
    if (text[i] === '\\') i++;
  }
}

export function typeset({tex, display}, output = 'htmlAndMathml') {
  return katex.renderToString(tex, {
    displayMode:display, output, trust:false, throwOnError:true,
    strict:'ignore', maxSize:30, maxExpand:1000,
  });
}

export function formulaSyntax(md) {
  md.inline.ruler.before('escape', 'lulu-math', (state, silent) => {
    const match = formulaAt(state.src, state.pos, state.posMax);
    if (!match) return false;
    if (!silent) {
      const token = state.push('math', 'span', 0);
      token.meta = match;
      token.content = match.raw;
    }
    state.pos += match.raw.length;
    return true;
  });
  md.renderer.rules.math = (tokens, i) => {
    const formula = tokens[i].meta;
    try {
      return '<span class="md-formula' + (formula.display ? ' display-math' : '') +
        '" contenteditable="false" title="' + t('双击编辑公式') + '" data-math="' +
        md.utils.escapeHtml(formula.raw) + '">' + typeset(formula) + '</span>';
    } catch {
      return md.utils.escapeHtml(formula.raw);
    }
  };
}
