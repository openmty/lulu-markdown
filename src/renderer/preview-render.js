import { t } from '../shared/i18n.js';
import { mermaidOptions, styleFlowchart } from '../shared/mermaid.js';
import { currentTheme } from './preferences.js';

let loader, sequence = 0;
let configuredTheme;
let renderQueue = Promise.resolve();
const jobs = new WeakMap();
function loadMermaid() {
  if (!loader) loader = new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = './mermaid/mermaid.min.js';
    script.onload = () => resolve(window.mermaid);
    script.onerror = () => {
      loader = null;
      script.remove();
      reject(Error(t('无法加载 Mermaid')));
    };
    document.head.appendChild(script);
  });
  return loader;
}

function bounded(job, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error(t('渲染超时'))), ms);
  });
  return Promise.race([job, timeout]).finally(() => clearTimeout(timer));
}

// Mermaid configuration is shared by the whole window. Serialize renders
// and keep the previous SVG visible until the current theme is ready.
async function renderDiagram(node) {
  while (node.isConnected) {
    const source = node.dataset.src;
    const theme = currentTheme();
    const themeId = document.documentElement.dataset.theme;
    node.dataset.rendered = 'pending';
    try {
      const engine = await bounded(loadMermaid(), 15000);
      if (!node.isConnected) return;
      if (theme !== configuredTheme) {
        engine.initialize(mermaidOptions(theme));
        configuredTheme = theme;
      }
      const { svg } = await bounded(engine.render('lulu-mmd-' + ++sequence, decodeURIComponent(source)), 30000);
      if (!node.isConnected || node.dataset.src !== source || theme !== currentTheme()) continue;
      node.innerHTML = svg;
      styleFlowchart(node.querySelector('svg'));
      node.classList.remove('mermaid-error');
      node.dataset.renderTheme = themeId;
      node.dataset.rendered = '1';
    } catch (error) {
      if (!node.isConnected || node.dataset.src !== source || theme !== currentTheme()) continue;
      node.classList.add('mermaid-error');
      node.dataset.rendered = 'failed';
      node.textContent = t('Mermaid 渲染失败') + ' · ' + error.message;
    }
    return;
  }
}

function diagram(node) {
  if (jobs.has(node)) return jobs.get(node);
  if (node.dataset.rendered === '1' && node.dataset.renderTheme === document.documentElement.dataset.theme) return;
  const job = renderQueue.then(() => renderDiagram(node)).finally(() => jobs.delete(node));
  jobs.set(node, job);
  renderQueue = job;
  return job;
}

document.addEventListener('lulu-theme', () => {
  for (const node of document.querySelectorAll('.md-editable-host .mermaid-diagram')) diagram(node);
});

const palette = ['keyword','value','string','comment','name'];
const cache = new WeakMap();

export function clearColors() {
  for (const key of palette) CSS.highlights.delete('syntax-' + key);
}

function colorCode(host) {
  const groups = Object.fromEntries(palette.map(key => [key, new Highlight()]));
  for (const code of host.querySelectorAll('pre > code')) {
    const lang = code.className.match(/language-(\S+)/)?.[1]?.toLowerCase() || '';
    code.parentElement.dataset.language = lang || t('纯文本');
    const text = code.textContent;
    const count = text.replace(/\n$/, '').split('\n').length;
    const pre = code.parentElement;
    if (pre.dataset.count !== String(count)) {
      pre.dataset.count = String(count);
      pre.dataset.lines = Array.from({length:count}, (_,i) => i + 1).join('\n');
      pre.style.setProperty('--digits', Math.max(2, String(count).length));
    }
    if (!lang) continue;
    let entry = cache.get(code);
    if (entry?.text !== text || entry.lang !== lang) {
      entry = {text, lang, tokens:window.LULU_EDITOR.colorRanges(text, lang)};
      cache.set(code, entry);
    }
    const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
    let base = 0, i = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      while (i < entry.tokens.length && entry.tokens[i].from < base + n.length) {
        const t = entry.tokens[i];
        if (t.to > base) {
          const range = document.createRange();
          range.setStart(n, Math.max(0, t.from-base));
          range.setEnd(n, Math.min(n.length,t.to-base));
          groups[t.color].add(range);
        }
        if (t.to > base + n.length) break;
        i++;
      }
      base += n.length;
    }
  }
  for (const key of palette) CSS.highlights.set('syntax-' + key, groups[key]);
}

export async function finishPreview(host, progress) {
  colorCode(host);
  const diagrams = Array.from(host.querySelectorAll('.mermaid-diagram:not([data-rendered])'));
  if (!progress) {
    for (const node of diagrams) await diagram(node);
    return;
  }
  const images = Array.from(host.querySelectorAll('img'));
  const total = diagrams.length + images.length;
  let done = 0;
  function report() {
    progress({percent: 30 + Math.round(done * 65 / Math.max(1, total)),
      stage: total ? t('正在加载图片和图表') + ' ' + done + ' / ' + total : t('正在排版正文')});
  }
  report();
  const pictures = images.map(async img => {
    try { await bounded(img.decode(), 12000); }
    catch { img.dataset.loadError = '1'; img.title = t('图片加载失败，请检查图片地址'); }
    done++;
    report();
  });
  for (const node of diagrams) {
    if (!host.isConnected) return;
    await diagram(node);
    done++;
    report();
  }
  await Promise.all(pictures);
  await document.fonts.ready;
}
