// No provider-specific tokenizer is shipped. For text-only estimates, count
// roughly four ASCII characters or one non-ASCII code point per token.
export function estimateTokens(text) {
  let units = 0;
  for (const c of text) units += c.codePointAt(0) < 128 ? 1 : 4;
  return Math.ceil(units/4);
}

export function priceFor({input,output},{inputPrice,outputPrice}) {
  if (inputPrice == null || outputPrice == null) return '';
  const amount = (input*inputPrice + output*outputPrice)/1e6;
  return amount > 0 && amount < .000001 ? '< $0.000001' : '$'+amount.toFixed(6);
}

export const reviewInstruction = 'Review the entire Markdown for grammar, clarity, inconsistencies and broken formatting. '+
  'Return ONLY valid JSON {"issues":[{"line":1,"original":"exact excerpt","replacement":"corrected excerpt","reason":"why"}]}. '+
  'Count lines from 1 inside the Markdown. Give at most 30 non-overlapping changes. Each original must match exactly, '+
  'including punctuation and Markdown. Keep each excerpt under 2000 characters. If no issues, return {"issues":[]}.';

export function unwrapFence(text,kind) {
  const match = text.trim().match(/^```(\w*)[ \t]*\n([\s\S]*?)\n```$/);
  return match && (!match[1] || match[1].toLowerCase() === kind) ? match[2] : text;
}

function locate(source,lines,original,line) {
  const start = lines[line-1];
  if (Number.isInteger(line) && start != null) {
    const end = lines[line] ?? source.length;
    const first = source.indexOf(original,start);
    if (first >= 0 && first < end) {
      const second = source.indexOf(original,first+1);
      if (second < 0 || second >= end) return first;
    }
  }
  // Models often miscount lines. Only fall back to a unique exact match.
  const first = source.indexOf(original);
  return first >= 0 && source.indexOf(original,first+1) < 0 ? first : -1;
}

export function readReview(text,source) {
  let issues;
  try { issues = JSON.parse(unwrapFence(text,'json'))?.issues; } catch { return null; }
  if (!Array.isArray(issues) || issues.length > 30) return null;
  const lines = [0];
  for (let i=0;i<source.length;i++) if (source[i] === '\n') lines.push(i+1);
  const result = [];
  for (const item of issues) {
    const {original,replacement,line,reason} = item ?? {};
    if (![original,replacement,reason].every(s => typeof s === 'string' && s.length <= 2000 && !s.includes('\r')) ||
        !original.trim() || !reason.trim() || original === replacement) return null;
    const from = locate(source,lines,original,line);
    const to = from + original.length;
    const conflict = result.some(issue => issue.range && from < issue.range.to && to > issue.range.from);
    result.push({original,replacement,reason,range:from < 0 || conflict ? null : {from,to}});
  }
  return result;
}

// Offsets refer to the submitted snapshot. Only our own accepted changes
// can advance that snapshot, so an unrelated edit never silently retargets it.
export function resolveIssue(issues,selected,accept) {
  const delta = selected.replacement.length - selected.original.length;
  return issues.map(issue => {
    if (issue === selected) return {...issue,state:accept ? 'applied' : 'dismissed'};
    if (!accept || !issue.range || issue.range.from < selected.range.to) return issue;
    return {...issue,range:{from:issue.range.from+delta,to:issue.range.to+delta}};
  });
}
