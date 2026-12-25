import { t } from '../shared/i18n.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import electron from 'electron';
import { bounded } from '../shared/render-timeout.js';
import {allowed,currentNetwork} from './network-policy.js';

const types = { png:'png', jpg:'jpeg', jpeg:'jpeg', webp:'webp', bmp:'bmp', gif:'gif', svg:'svg+xml' };
const maxBytes = 32 * 1024 * 1024;

async function download(src) {
  if (!allowed(src)) throw Error(t('当前网络模式不允许访问该地址'));
  const response = await fetch(src, { signal: AbortSignal.timeout(12000),
    redirect: currentNetwork().mode==='standard' ? 'follow' : 'error' });
  if (!response.ok || Number(response.headers.get('content-length')) > maxBytes) throw Error('图片不可用');
  const type = response.headers.get('content-type')?.split(';')[0];
  if (!type?.startsWith('image/')) throw Error('地址返回的不是图片');
  const chunks = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.length;
    if (size > maxBytes) throw Error('图片过大');
    chunks.push(part);
  }
  return 'data:' + type + ';base64,' + Buffer.concat(chunks).toString('base64');
}

async function localImage(src, root, dir) {
  if (/^data:image\//i.test(src)) return src;
  if (/^https?:\/\//i.test(src)) return download(src);
  let name = src;
  if (/^file:/i.test(src)) name = fileURLToPath(src);
  else {
    try { name = decodeURIComponent(src); } catch { /* literal % in filename */ }
  }
  if (/^[/\\]{2}/.test(name)) throw Error('不支持网络共享路径');
  const names = new Set([name, name.split(/[?#]/)[0]]);
  for (const file of names) {
    const ext = path.extname(file).slice(1).toLowerCase();
    if (!Object.hasOwn(types, ext)) continue;
    // The file picker writes ../ references for images outside the workspace.
    // Only embed actual images, never arbitrary local document contents.
    const candidates = file.startsWith('/') ? [path.resolve(root, file.slice(1)), file]
      : [path.resolve(dir, file), path.resolve(root, file)];
    for (const candidate of new Set(candidates)) {
      try {
        const stat = await fs.stat(candidate);
        if (stat.isFile() && stat.size <= maxBytes) {
          return 'data:image/' + types[ext] + ';base64,' + (await fs.readFile(candidate)).toString('base64');
        }
      } catch { /* try the next relative path */ }
    }
  }
  throw Error('未找到图片或图片超过 32 MB');
}

// Decode with Chromium so Word also receives PNGs for SVG, GIF and WebP.
// No document markup runs in this window.
async function rasterize(uri) {
  const img = new Image();
  img.src = uri;
  await img.decode();
  const scale = Math.min(1, 4096 / img.naturalWidth, 4096 / img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return { src: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
}

export async function embedImages(tokens, root, dir, report, offset, archived) {
  // Table cells inherit the row's map. A paragraph can contain several
  // images on different Markdown lines, even inside a list or blockquote.
  const images = [];
  let start = 0;
  for (const t of tokens) {
    if (t.map) start = t.map[0];
    let line = offset + start + 1;
    for (const child of t.children || []) {
      if (child.type === 'image') images.push({ image:child, line });
      if (child.type.endsWith('break')) line++;
      else if (child.type === 'html_inline' || child.type === 'math') line += child.content.split('\n').length - 1;
    }
  }
  const missing = [];
  if (!images.length) return missing;
  const win = new electron.BrowserWindow({ show: false, webPreferences: { sandbox:true, contextIsolation:true, backgroundThrottling:false } });
  try {
    await win.loadURL('about:blank');
    const cache = new Map();
    for (const [i, {image,line}] of images.entries()) {
      if (images.length > 1) report(15 + Math.floor(9 * i / images.length), t('正在处理图片') + ' ' + (i+1) + ' / ' + images.length);
      const src = image.attrGet('src');
      if (!cache.has(src)) {
        try {
          let uri;
          if(archived&&!/^data:image\//i.test(src)) {
            uri=archived.find(i=>imageKey(i.src)===imageKey(src))?.url;
            if(!uri?.startsWith('data:image/')) throw Error('找不到图片');
          } else uri = await localImage(src, root, dir);
          const data = await bounded(win.webContents.executeJavaScript('(' + rasterize + ')(' + JSON.stringify(uri) + ')'));
          cache.set(src, data);
        } catch (error) {
          if (error.code === 'RENDER_TIMEOUT' || win.isDestroyed()) throw error;
          // Remember failures for this export but mark every affected line.
          cache.set(src,null);
        }
      }
      if (cache.get(src)) {
        image.meta = cache.get(src);
        image.attrSet('src', image.meta.src);
      } else {
        const label = /^data:/i.test(src) ? t('内嵌图片') : src.slice(0, 120);
        missing.push({ line, src:label });
      }
    }
    return missing;
  } finally { if (!win.isDestroyed()) win.destroy(); }
}

function imageKey(src) {
  try {src=decodeURIComponent(src);} catch {}
  return src.replaceAll('\\','/').replaceAll('&amp;','&');
}
