import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mermaidOptions, styleFlowchart } from '../shared/mermaid.js';
import { bounded } from '../shared/render-timeout.js';

// This function runs in a sandboxed Chromium page. Use SVG text labels
// so canvas can rasterize the result for both Word and Chromium.
async function diagramToPng(source, index, styleFlowchart) {
  const { svg } = await window.mermaid.render('lulu-diagram-' + index, source);
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  styleFlowchart(root);
  const box = root.viewBox.baseVal;
  const width = Math.ceil(box.width || 800);
  const height = Math.ceil(box.height || 600);
  root.setAttribute('width', width);
  root.setAttribute('height', height);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], {
    type: 'image/svg+xml',
  }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(2, 4096 / width, 4096 / height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { png: canvas.toDataURL('image/png'), width: Math.min(600, width), height: height * Math.min(1, 600 / width) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function renderDiagrams(BrowserWindow, diagrams, onProgress) {
  const win = new BrowserWindow({
    show: false, width: 800, height: 600,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  try {
    const bundle = path.join(process.resourcesPath, 'mermaid', 'mermaid.min.js');
    const local = fileURLToPath(new URL('../../build/mermaid/mermaid.min.js', import.meta.url));
    const script = await fs.readFile(bundle, 'utf8').catch(() => fs.readFile(local, 'utf8'));
    await win.loadURL('about:blank');
    await win.webContents.executeJavaScript(script + '\n;true');
    await win.webContents.executeJavaScript(`
      window.mermaid.initialize(${JSON.stringify(mermaidOptions())});
      window.renderDiagram = (source, index) => (${diagramToPng})(source, index, ${styleFlowchart});
      true;
    `);
    for (const [index, token] of diagrams.entries()) {
      onProgress(index);
      try {
        const { png, width, height } = await bounded(win.webContents.executeJavaScript(
          `window.renderDiagram(${JSON.stringify(token.content)}, ${index})`
        ));
        token.type = 'html_block';
        token.meta = { src:png, width, height };
        token.content = `<p><img src="${png}" width="${width}" alt="Mermaid 图表"></p>\n`;
      } catch (error) {
        if (error.code === 'RENDER_TIMEOUT' || win.isDestroyed()) throw error;
        // Keep the original code block if this diagram cannot be rendered.
      }
    }
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}
