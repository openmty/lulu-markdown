// Diagnostic CDP test: launch app, open file, toggle to code, dump the full
// .editor-body DOM state and capture any JS errors via Runtime domains.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const root = process.cwd();
const wsDir = path.join(os.tmpdir(), `lulu-cdp-diag-${Date.now()}`);
fs.mkdirSync(wsDir, { recursive: true });
const mmdSrc = [
  "```mermaid",
  "%% This won't render without implementing a rendering engine (e.g. mermaid on npm)",
  "flowchart TD",
  "    id1(this is an example flow diagram)",
  "      --> id2(modify me to see changes!)",
  "    id2",
  "      --> id3(Click the top button to preview the changes)",
  "      --> id4(Learn about mermaid diagrams - mermaid.js.org)",
  "```",
].join("\n");
fs.writeFileSync(path.join(wsDir, "test.md"), mmdSrc);
const ud = path.join(process.env.APPDATA, "Lulu MD");
const wsJson = path.join(ud, "workspaces.json");
fs.mkdirSync(ud, { recursive: true });
let entries = [];
try { entries = JSON.parse(fs.readFileSync(wsJson, "utf8")) || []; if (!Array.isArray(entries)) entries = []; } catch {}
if (!entries.find((e) => e.rootPath === wsDir)) entries.push({ name: path.basename(wsDir), rootPath: wsDir });
fs.writeFileSync(wsJson, JSON.stringify(entries, null, 2));
console.log("[diag] Injected workspace:", wsDir);

const app = spawn("release/win-unpacked/Lulu MD.exe", ["--remote-debugging-port=9222"], { stdio: "ignore", cwd: root });

setTimeout(async () => {
  try {
    let page = null;
    for (let i = 0; i < 20 && !page; i++) {
      try {
        const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
        page = targets.find((t) => t.type === "page" && t.url.includes("index.html"));
      } catch {}
      if (!page) await new Promise((r) => setTimeout(r, 500));
    }
    if (!page) { console.log("[diag] No page"); app.kill(); process.exit(1); }
    console.log("[diag] Page:", page.url);

    const isNative = typeof WebSocket !== "undefined";
    const ws = isNative ? new WebSocket(page.webSocketDebuggerUrl) : new (await import("ws"))(page.webSocketDebuggerUrl);
    const on = isNative ? (e, fn) => ws.addEventListener(e, fn) : (e, fn) => ws.on(e, fn);

    const errors = [];
    on("open", async () => {
      // Enable Runtime to catch errors and exceptions
      ws.send(JSON.stringify({ id: 900, method: "Runtime.enable", params: {} }));
      ws.send(JSON.stringify({ id: 901, method: "Runtime.consoleAPICalled", params: {} }).replace('"method": "Runtime.consoleAPICalled"', '"method": "Runtime.consoleAPICalled"'));
      // Actually consoleAPICalled is an event, not a method. We listen for it.
      ws.addEventListener("message", (event) => {
        let m;
        try { const raw = typeof event === "string" ? event : event.data; m = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return; }
        if (!m || !m.method) return;
        if (m.method === "Runtime.consoleAPICalled") {
          const text = (m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
          errors.push("[" + m.params.type + "] " + text.slice(0, 200));
        }
        if (m.method === "Runtime.exceptionThrown") {
          const d = m.params.exceptionDetails;
          errors.push("[EXCEPTION] " + (d.exception?.description?.slice(0, 300) || d.text || "unknown"));
        }
      });

      const ev = (id, expression, timeoutMs = 20000) => new Promise((resolve) => {
        let target = null;
        const handler = (event) => {
          let m;
          try { const raw = typeof event === "string" ? event : event.data; m = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return; }
          if (m && m.id === id) { target = m; ws.removeEventListener("message", handler); resolve(m); }
        };
        ws.addEventListener("message", handler);
        ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
        setTimeout(() => { ws.removeEventListener("message", handler); if (!target) resolve(null); }, timeoutMs);
      });

      // Step 1: expand workspace, open file
      const step1 = ev1val(await ev(1, `(async () => {
        const fileNode = document.querySelector(".tree-item.file-node");
        if (!fileNode) {
          document.querySelector(".workspace-root")?.click();
          await new Promise(r => setTimeout(r, 1500));
        }
        document.querySelector(".tree-item.file-node")?.click();
        await new Promise(r => setTimeout(r, 1500));
        return JSON.stringify({
          tabs: document.querySelectorAll(".editor-tab").length,
          activeTab: document.querySelector(".editor-tab.active")?.textContent,
          editorBody: !!document.querySelector(".editor-body"),
          bodyHTML: (document.querySelector(".editor-body")?.innerHTML || "NULL").slice(0, 200),
        });
      })()`));
      console.log("[diag] Step 1 (after open file):", JSON.stringify(step1));

      function ev1val(r) {
        const v = r?.result?.result?.value;
        return typeof v === "string" ? JSON.parse(v) : (v ?? null);
      }

      // Step 2: check LULU_EDITOR state
      const step2 = ev1val(await ev(2, `(async () => {
        return JSON.stringify({
          LULU: !!window.LULU_EDITOR,
          keys: window.LULU_EDITOR ? Object.keys(window.LULU_EDITOR) : null,
          createMdType: typeof window.LULU_EDITOR?.createMarkdownCodeEditor,
          luluMdType: typeof window.LULU_EDITOR?.LuluMarkdownEditor,
        });
      })()`));
      console.log("[diag] Step 2 (LULU_EDITOR):", JSON.stringify(step2));

      // Step 3: toggle to code and wait 4 seconds
      const step3 = ev1val(await ev(3, `(async () => {
        document.querySelector('.icon-btn[title="Toggle code / preview view"]')?.click();
        await new Promise(r => setTimeout(r, 4000));
        const body = document.querySelector(".editor-body");
        return JSON.stringify({
          bodyExists: !!body,
          bodyChildren: body?.children?.length || 0,
          bodyInner: (body?.innerHTML || "NULL").slice(0, 500),
          cmEditor: !!document.querySelector(".cm-editor"),
          luluEditor: !!document.querySelector(".lulu-md-editor"),
          allDivs: document.querySelectorAll(".editor-body > div").length,
        });
      })()`));
      console.log("[diag] Step 3 (after code toggle):", JSON.stringify(step3));

      // Step 4: toggle back to preview
      const step4 = ev1val(await ev(4, `(async () => {
        document.querySelector('.icon-btn[title="Toggle code / preview view"]')?.click();
        await new Promise(r => setTimeout(r, 1000));
        const body = document.querySelector(".editor-body");
        return JSON.stringify({
          bodyExists: !!body,
          bodyChildren: body?.children?.length || 0,
          bodyInner: (body?.innerHTML || "NULL").slice(0, 300),
          iframe: !!document.querySelector(".editor-body iframe"),
        });
      })()`));
      console.log("[diag] Step 4 (after preview toggle):", JSON.stringify(step4));

      // Step 5: check toolbar button states in preview mode
      const step5 = ev1val(await ev(5, `(async () => {
        const btns = Array.from(document.querySelectorAll('.toolbar-row .icon-btn'));
        return JSON.stringify({
          count: btns.length,
          disabledCount: btns.filter(b => b.disabled).length,
          enabled: btns.filter(b => !b.disabled).map(b => b.title || b.textContent.trim()),
          disabled: btns.filter(b => b.disabled).map(b => b.title || b.textContent.trim()),
        });
      })()`));
      console.log("[diag] Step 5 (toolbar in preview mode):", JSON.stringify(step5));

      // Step 6: switch to code mode and check toolbar
      const step6 = ev1val(await ev(6, `(async () => {
        document.querySelector('.icon-btn[title="Toggle code / preview view"]')?.click();
        await new Promise(r => setTimeout(r, 2000));
        const btns = Array.from(document.querySelectorAll('.toolbar-row .icon-btn'));
        return JSON.stringify({
          count: btns.length,
          disabledCount: btns.filter(b => b.disabled).length,
          enabled: btns.filter(b => !b.disabled).map(b => b.title || b.textContent.trim()),
          disabled: btns.filter(b => b.disabled).map(b => b.title || b.textContent.trim()),
        });
      })()`));
      console.log("[diag] Step 6 (toolbar in code mode):", JSON.stringify(step6));

      // Step 7: switch back to preview and check mermaid rendering
      const step7 = ev1val(await ev(7, `(async () => {
        document.querySelector('.icon-btn[title="Toggle code / preview view"]')?.click();
        await new Promise(r => setTimeout(r, 3000));
        const host = document.querySelector('.md-editable-host');
        const diagrams = host ? Array.from(host.querySelectorAll('.mermaid-diagram')) : [];
        return JSON.stringify({
          hasDiagrams: diagrams.length > 0,
          diagramCount: diagrams.length,
          diagramSrcs: diagrams.map(d => (d.getAttribute('data-src') || '').slice(0, 60)),
          renderedCount: diagrams.filter(d => d.getAttribute('data-rendered')).length,
          errorCount: diagrams.filter(d => d.classList.contains('mermaid-error')).length,
          hasMermaidGlobal: !!window.mermaid,
          hostContent: (host?.innerHTML || 'NULL').slice(0, 400),
        });
      })()`));
      console.log("[diag] Step 7 (mermaid in preview):", JSON.stringify(step7));

      // Step 8: simulate a small edit in the preview host (contentEditable)
      // and confirm the round-trip back to markdown yields clean, unencoded
      // mermaid source (no %25, %20, %0A etc.).
      const step8 = ev1val(await ev(8, `(async () => {
        const host = document.querySelector('.md-editable-host');
        if (!host) return JSON.stringify({ error: 'no host' });
        host.focus();
        host.lastChild.appendChild(document.createTextNode(''));
        host.lastChild.textContent = ' x';
        host.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(r => setTimeout(r, 1200));
        // Read the actual file content via the status bar / editorContent is
        // not directly observable; instead check the preview host's mermaid
        // diagram data-src is now clean after a re-render cycle.
        const host2 = document.querySelector('.md-editable-host');
        const diagrams = host2 ? Array.from(host2.querySelectorAll('.mermaid-diagram')) : [];
        return JSON.stringify({
          diagramCount: diagrams.length,
          firstDataSrc: diagrams[0] ? diagrams[0].getAttribute('data-src') : null,
          containsPercentEncoding: diagrams.some(d => /%[0-9A-Fa-f]{2}/.test(d.getAttribute('data-src') || '')),
          renderedCount: diagrams.filter(d => d.getAttribute('data-rendered')).length,
          errorCount: diagrams.filter(d => d.classList.contains('mermaid-error')).length,
          hostSnippet: (host2?.innerHTML || '').slice(0, 300),
        });
      })()`));
      console.log("[diag] Step 8 (round-trip after preview edit):", JSON.stringify(step8));



      // Report all errors
      if (errors.length) {
        console.log("[diag] JS errors captured:");
        for (const e of errors.slice(0, 10)) console.log("  ", e);
      } else {
        console.log("[diag] No JS errors captured");
      }

      ws.close();
      app.kill();
      fs.rmSync(wsDir, { recursive: true, force: true });
      process.exit(0);
    });
  } catch (e) {
    console.log("[diag] error:", e.message);
    app.kill();
    process.exit(1);
  }
}, 5000);
