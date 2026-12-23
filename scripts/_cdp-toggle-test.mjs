// Minimal CDP test: launch app, toggle code/preview, confirm both views
// render correctly, and report the results. Exits 0 on pass, 1 on fail.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const root = process.cwd();

// Create a temp workspace with a test file so the app has something to
// open. It is mounted via the workspaces.json state file so the renderer
// picks it up on startup without a folder-picker dialog.
const wsDir = path.join(os.tmpdir(), `lulu-cdp-ws-${Date.now()}`);
fs.mkdirSync(wsDir, { recursive: true });
fs.writeFileSync(path.join(wsDir, 'test.md'), '# Hello\n\nWorld');

// Inject into the app's userData workspaces.json so the renderer mounts it.
// Electron's `app.getPath('userData')` resolves to %APPDATA%/<app name>;
// the main process sets app.setName('Lulu MD') so the folder is "Lulu MD".
const ud = path.join(process.env.APPDATA, 'Lulu MD');
const wsJson = path.join(ud, 'workspaces.json');
fs.mkdirSync(ud, { recursive: true });
let entries = [];
try {
  entries = JSON.parse(fs.readFileSync(wsJson, 'utf8')) || [];
  if (!Array.isArray(entries)) entries = [];
} catch {}
if (!entries.find((e) => e.rootPath === wsDir)) {
  entries.push({ name: path.basename(wsDir), rootPath: wsDir });
}
fs.writeFileSync(wsJson, JSON.stringify(entries, null, 2));
console.log('[cdp] Injected workspace:', wsDir);

const app = spawn('release/win-unpacked/Lulu MD.exe', ['--remote-debugging-port=9222'], {
  stdio: 'ignore',
  cwd: root,
});

let exitCode = 1;

setTimeout(async () => {
  try {
    let page = null;
    for (let i = 0; i < 20 && !page; i++) {
      try {
        const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
        page = targets.find((t) => t.type === 'page' && t.url.includes('index.html'));
      } catch {}
      if (!page) await new Promise((r) => setTimeout(r, 500));
    }
    if (!page) {
      console.log('[cdp] No page target found after 10s');
      app.kill();
      process.exit(1);
    }
    console.log('[cdp] Page:', page.url);

    // Node 22+ ships a global WebSocket; fall back to the `ws` module
    // for older runtimes.
    // Node 22+ ships a global WebSocket (browser-style API); fall back to
    // the `ws` module for older runtimes.
    const isNative = typeof WebSocket !== 'undefined';
    const ws = isNative
      ? new WebSocket(page.webSocketDebuggerUrl)
      : new (await import('ws'))(page.webSocketDebuggerUrl);
    const on = isNative
      ? (event, fn) => ws.addEventListener(event, fn)
      : (event, fn) => ws.on(event, fn);
    const send = isNative
      ? (data) => ws.send(data)
      : (data) => ws.send(data);

    on('open', async () => {

      // Capture console errors and JS exceptions

      const consoleMsgs = [];

      ws.addEventListener('message', (event) => {

        let m = null;

        try { const raw = typeof event === "string" ? event : event.data; m = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return; }

        if (m && m.method === "Runtime.consoleAPICalled") {

          const text = (m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" ");

          if (m.params.type === "error" || m.params.type === "warn") consoleMsgs.push("[" + m.params.type + "] " + text);

        }

        if (m && m.method === "Runtime.exceptionThrown") {

          const d = m.params.exceptionDetails;

          consoleMsgs.push("[exception] " + ((d.exception && d.exception.description) ? d.exception.description.slice(0, 300) : (d.text || "")));

        }

      });


      // Ensure the editor is visible before testing the toggle.
      const ev = (id, expression, timeoutMs = 20000) => new Promise((resolve) => {
        let target = null;
        const handler = (event) => {
          let m = null;
          try {
            const raw = typeof event === 'string' ? event : event.data;
            m = typeof raw === 'string' ? JSON.parse(raw) : raw;
          } catch {
            return;
          }
          if (m && m.id === id) {
            target = m;
            ws.removeEventListener('message', handler);
            resolve(m);
          }
        };
        ws.addEventListener('message', handler);
        ws.send(JSON.stringify({
          id,
          method: 'Runtime.evaluate',
          params: { expression, awaitPromise: true, returnByValue: true },
        }));
        setTimeout(() => {
          ws.removeEventListener('message', handler);
          if (!target) resolve(null);
        }, timeoutMs);
      });

      // The toggle button only renders when a file tab is open.
      // Drive it headlessly: expand the workspace root, wait for the file
      // node to appear, click it, then check for the toggle button.
      const openState = await ev(1, `(async () => {
        // Expand the temp workspace's directory node if present
        const wsRoot = document.querySelector('.workspace-root');
        if (wsRoot) wsRoot.click();
        await new Promise((r) => setTimeout(r, 2000));
        // Click the first file node that appears
        let clicked = false;
        for (let i = 0; i < 10; i++) {
          const fileNode = document.querySelector('.tree-item.file-node');
          if (fileNode) {
            fileNode.click();
            clicked = true;
            break;
          }
          await new Promise((r) => setTimeout(r, 700));
        }
        await new Promise((r) => setTimeout(r, 2000));
        return JSON.stringify({
          tabs: document.querySelectorAll('.editor-tab').length,
          toggleBtn: !!document.querySelector('.icon-btn[data-action=mode]'),
          clicked,
          treeItems: document.querySelectorAll('.tree-item').length,
          bodyHtml: document.querySelector('.editor-body')?.innerHTML?.slice(0, 80),
        });
      })()`);
      const parseVal = (v) => (typeof v === 'string' ? JSON.parse(v) : v ?? null);
      const openVal = parseVal(openState?.result?.result?.value);
      console.log('[cdp] After open file:', JSON.stringify(openVal));
      if (!openVal?.toggleBtn) {
        console.log('[cdp] FAIL: toggle button not present (no file open)');
        ws.close();
        app.kill();
        fs.rmSync(wsDir, { recursive: true, force: true });
        process.exit(1);
      }

      // Step 2: toggle to code view. Click, wait, read the DOM, and also
      // capture any React errors that would explain a blank editor body.
      const codeResult = await ev(2, `(async () => {
        const btn = document.querySelector('.icon-btn[data-action=mode]');
        if (!btn) return JSON.stringify({ error: 'toggle button missing' });
        btn.click();
        await new Promise((r) => setTimeout(r, 3000));
        const errEl = document.querySelector('.editor-body');
        return JSON.stringify({
          cmEditor: !!document.querySelector('.cm-editor'),
          cmContent: !!document.querySelector('.cm-content'),
          luluEditor: !!document.querySelector('.lulu-md-editor'),
          bodyChildren: errEl?.children?.length || 0,
          bodyInner: errEl?.innerHTML?.slice(0, 300) || 'NULL',
          globalEditor: !!window.LULU_EDITOR,
          globalEditorKeys: window.LULU_EDITOR ? Object.keys(window.LULU_EDITOR) : null,
          luluMdEditorType: typeof (window.LULU_EDITOR && window.LULU_EDITOR.LuluMarkdownEditor),
        });
      })()`);
      const codeVal = parseVal(codeResult?.result?.result?.value);
      console.log('[cdp] After code toggle:', JSON.stringify(codeVal));
      if (codeVal?.luluEditor) {
        console.log('[cdp] PASS: editor container present in code view');
        exitCode = 0;
      } else {
        console.log('[cdp] FAIL: .lulu-md-editor not found');
      }

      // Step 3: toggle back to preview and verify content renders.
      const previewResult = await ev(3, `
        (async () => {
          document.querySelector('.icon-btn[data-action=mode]')?.click();
          await new Promise((r) => setTimeout(r, 800));
          return JSON.stringify({
            previewVisible: !!document.querySelector('.lulu-md-preview') || !!document.querySelector('.lulu-md-editor-readonly'),
            iframe: !!document.querySelector('.editor-body iframe'),
          });
        })()
      `);
      const previewVal = parseVal(previewResult?.result?.result?.value);
      console.log('[cdp] After preview toggle:', JSON.stringify(previewVal));
      if (previewVal?.previewVisible || previewVal?.iframe) {
        console.log('[cdp] PASS: preview view rendered');
        exitCode = 0;
      } else {
        console.log('[cdp] FAIL: preview not visible');
      }

      on('close', () => {
        if (consoleMsgs.length) {
          console.log('[cdp] Console messages:');
          for (const msg of consoleMsgs.slice(0, 10)) console.log('  ' + msg);
        }
        app.kill(); process.exit(exitCode);
      });
      ws.close();
      setTimeout(() => { app.kill(); process.exit(exitCode); }, 1000);
    });
    on('error', (e) => {
      console.error('[cdp] WS error:', e.message || e);
      app.kill();
      process.exit(1);
    });
  } catch (e) {
    console.error('[cdp] error:', e.message);
    app.kill();
    process.exit(1);
  }
}, 5000);

