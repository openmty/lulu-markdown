import { t } from '../shared/i18n.js';
import { pathToFileURL } from 'node:url';
import { formulaSyntax } from '../shared/formulas.js';
import { codeLines, ink } from '../shared/code-style.js';
import { toWord } from './word-export.js';
import { embedImages } from './export-images.js';
import { imageSyntax } from '../shared/markdown-images.js';
import electron from 'electron';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { renderDiagrams } from './mermaid-renderer.js';
import { replaceFile } from './document-io.js';
import { bounded } from '../shared/render-timeout.js';

const require = createRequire(import.meta.url);
const mathCss = pathToFileURL(require.resolve('katex/dist/katex.min.css')).href;
const formats = { pdf: 'PDF', docx: 'Word 文档', png: 'PNG' };

const preferencePath = () => path.join(electron.app.getPath('userData'), 'export-directory.json');
async function exportDirectory(sourcePath) {
  try {
    const folder = JSON.parse(await fs.readFile(preferencePath(), 'utf8'));
    if (path.isAbsolute(folder) && (await fs.stat(folder)).isDirectory()) return folder;
  } catch { /* first export, or the previous directory disappeared */ }
  return path.dirname(sourcePath);
}

export function registerExportHandlers({ getWindow }) {
  let busy = false;
  electron.ipcMain.handle('lulu:export-run', async ({ sender }, params) => {
    const parent = getWindow();
    if (!parent || parent.webContents !== sender) return { ok: false, error: t('编辑器窗口不可用') };
    if (busy) return { ok: false, error: t('已有文档正在导出') };
    busy = true;
    const report = (percent, stage) => {
      if (!sender.isDestroyed()) sender.send('lulu:export-progress', { percent, stage });
    };
    try {
      const { sourcePath, format, content, workspacePath } = params;
      if (!Object.hasOwn(formats, format)) throw new Error(t('不支持的导出格式'));
      const title = path.parse(sourcePath).name;
      report(5, t('正在解析 Markdown'));
      const markdown = typeof content === 'string' ? content : await fs.readFile(sourcePath, 'utf8');
      const { html, tokens, missing } = await prepareExport({ markdown, title, sourcePath, workspacePath, format, report, archived:params.archived });
      if (missing.length) return { ok:false, missing, error:t('请删除或修复无法载入的图片后再导出') };
      const label = format.toUpperCase();
      report(60, t('正在生成 {format}',{format:label}));
      const buffer = format === 'docx'
        ? await toWord(tokens, { editableMath:params.editableMath === true, render:withExportPage, mathCss, report })
        : await renderPage(html, format, report);

      report(90, t('请选择保存位置'));
      const { canceled, filePath } = await electron.dialog.showSaveDialog(parent, {
        title: t('导出 {format}',{format:label}),
        defaultPath: path.join(await exportDirectory(sourcePath), title + '.' + format),
        filters: [{ name: t(formats[format]), extensions: [format] }],
      });
      if (canceled || !filePath) return { ok: false, canceled: true };
      const source = await fs.realpath(sourcePath).catch(() => sourcePath);
      const target = await fs.realpath(filePath).catch(() => filePath);
      if (!path.relative(source, target)) throw new Error(t('请选择与源文档不同的保存位置'));
      report(95, t('正在写入文件'));
      await replaceFile(filePath, buffer);
      if (format !== 'png') {
        await fs.writeFile(preferencePath(), JSON.stringify(path.dirname(filePath))).catch(() => {});
      }
      report(100, t('导出完成'));
      return { ok: true, outputPath: filePath, missing };
    } catch (error) {
      const message = {
        EBUSY: t('文件正在使用中，请关闭占用它的程序后重试'),
        EPERM: t('无法访问文件，请检查文件权限或选择其他保存位置'),
        EACCES: t('没有访问权限，请选择其他保存位置'),
        ENOENT: t('文件或文件夹不存在，请检查路径后重试'),
        ENOSPC: t('磁盘空间不足，请清理空间或选择其他保存位置'),
      }[error.code] || error.message || String(error);
      return { ok: false, error: message };
    } finally {
      busy = false;
    }
  });
}

function inside(root, file) {
  const rel = path.relative(root, file);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}

async function prepareExport({ markdown, title, sourcePath, workspacePath, format, report, archived }) {
  const md = require('markdown-it')({ linkify: true, html: true, breaks:true });
  // Preserve simple inline formatting (including the editor's underline
  // action), but never execute arbitrary HTML from a Markdown document.
  md.disable('html_block');
  md.use(imageSyntax).use(formulaSyntax);
  md.renderer.rules.fence = md.renderer.rules.code_block = (tokens, i) => {
    const rows = codeLines(tokens[i]).map((runs,n) => {
      const text = runs.map(run => '<span style="color:#' + ink[run.color] + '">' +
        md.utils.escapeHtml(run.text) + '</span>').join('');
      return '<div class="code-line" data-n="' + (n+1) + '">' + (text || '<br>') + '</div>';
    });
    return '<div class="code-block">' + rows.join('') + '</div>';
  };
  md.renderer.rules.html_inline = (tokens, i) => {
    const tag = tokens[i].content;
    return /^<\/?(?:u|br|sub|sup|kbd|mark|del|strong|em)\s*\/?>$/i.test(tag)
      ? tag : md.utils.escapeHtml(tag);
  };
  // A leading thematic break followed by a Setext heading is ordinary text.
  // Only remove a metadata block when it starts with a YAML mapping key.
  const text = markdown.replace(/^\uFEFF/,'');
  const front = text.match(/^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m);
  const first = front?.[1].split('\n').find(line => !/^\s*(#|$)/.test(line));
  const body = front?.index === 0 && first && /^[^:\s][^:\r\n]*:(?:\s|$)/.test(first)
    ? text.slice(front[0].length) : text;
  const tokens = md.parse(body, {});
  const dir = path.dirname(sourcePath);
  const root = workspacePath && inside(workspacePath, sourcePath) ? workspacePath : dir;
  report(15, t('正在嵌入图片'));
  const offset = markdown.slice(0,markdown.length-body.length).split('\n').length - 1;
  const missing = await embedImages(tokens, root, dir, report, offset, archived);
  if (missing.length) return { missing };
  const diagrams = tokens.filter(t => t.type === 'fence' && /^mermaid(?:\s|$)/i.test(t.info.trim()));
  if (diagrams.length) {
    await renderDiagrams(electron.BrowserWindow, diagrams, (index) => {
      report(25 + Math.floor(index * 35 / diagrams.length),
        t('正在渲染图表') + ' ' + (index + 1) + ' / ' + diagrams.length);
    });
  }
  if (format === 'docx') return { tokens, missing };
  const content = md.renderer.render(tokens, md.options, {});
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https: http:; style-src 'unsafe-inline' file:; font-src file:">
    <link rel="stylesheet" href="${mathCss}">
    <title>${md.utils.escapeHtml(title)}</title><style>${EXPORT_CSS}</style></head>
    <body>${content}</body></html>`;
  return { html, missing };
}

async function renderPage(html, format, report) {
  const png = format === 'png';
  return withExportPage(html, png ? 1200 : 900, png ? 800 : 1200, async win => {
    if (png) {
      const height = await win.webContents.executeJavaScript('document.documentElement.scrollHeight');
      const image = await win.webContents.capturePage({ x: 0, y: 0, width: 1200, height });
      return image.toPNG();
    }
    report(75, t('正在排版 PDF'));
    // Await printing before finally destroys the WebContents.
    return await win.webContents.printToPDF({
      printBackground: true,
      margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 },
    });
  });
}

async function withExportPage(html, width, height, render) {
  const win = new electron.BrowserWindow({
    show:false, width, height, useContentSize:true,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  let tmpDir;
  try {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lulu-export-'));
    const file = path.join(tmpDir, 'document.html');
    await fs.writeFile(file, html);
    // Fresh temp files can be briefly locked by antivirus on Windows.
    for (let attempt = 0; ; attempt++) {
      try {
        await win.loadFile(file);
        break;
      } catch (err) {
        if (attempt >= 3) throw err;
        await delay(300);
      }
    }
    await bounded(win.webContents.executeJavaScript('Promise.all([document.fonts.ready, ...Array.from(document.images, img => img.decode())]).then(() => true)'));
    return await render(win);
  } finally {
    if (!win.isDestroyed()) win.destroy();
    if (tmpDir) await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}

const EXPORT_CSS = `
  body { font: 14px/1.65 "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif; color: #1f2937; margin: 0; padding: 1em; overflow-wrap: anywhere; }
  h1, h2, h3, h4, h5, h6 { break-after: avoid; line-height: 1.35; }
  h1 { font-size: 1.9em; border-bottom: 1px solid #e5e7eb; padding-bottom: .3em; }
  h2 { font-size: 1.5em; margin-top: 1.4em; }
  .code-block { margin: 1em 0; padding: 8px 0; border-radius:6px; background:#f1f5fa; font:13px/1.6 Consolas,monospace; }
  .code-line { position:relative; padding:0 10px 0 4.8em; white-space:pre-wrap; overflow-wrap:anywhere; word-break:break-all; }
  .code-line::before { content:attr(data-n); position:absolute; left:0; width:3em; padding-right:.75em; border-right:1px solid #ccd5e4; text-align:right; color:#64748b; }
  pre, code { background: #f3f4f6; border-radius: 4px; font-family: Consolas, monospace; }
  pre { padding: .8em 1em; white-space: pre-wrap; }
  code { padding: .15em .35em; }
  pre code { padding: 0; }
  table { border-collapse: collapse; width: 100%; margin: 1em 0; }
  th, td { border: 1px solid #cbd5e1; padding: .4em .6em; text-align: left; }
  th { background: #f1f5f9; }
  blockquote { margin: 1em 0; padding: .25em 1em; border-left: 3px solid #cbd5e0; color: #4a5568; }
  img { max-width: 100%; height: auto; }
  tr, img, .md-formula { break-inside: avoid; }
  .display-math { display:block; }
`;
