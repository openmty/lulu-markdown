# Implementation Notes

Status: v0.5.0 - P0 complete. Added: duplicate-workspace flash highlight, tree
indentation tuning, three-dot menu repositioning (anchored at the button, global
dismiss), sidebar-resizer drag performance fix, editable preview (contentEditable
round-trip via html-to-markdown), toolbar buttons now work in both code and
preview modes, mermaid diagram support (toolbar insert + auto-render in preview
and in PDF/DOCX/PNG export). Export PDF (Chromium printToPDF) and DOCX
(html-docx-js asBlob in main process) verified working. Windows packaging
verified (setup + portable, launches clean).

## What is in place

### Architecture
- Electron 45.1.0 main process: `src/main/index.js`
- Preload bridge: `src/preload/preload.cjs`
- React 18 renderer: `src/renderer/app.js` (JSX in .js, bundled by esbuild)
- Standalone editor module: `src/editor/` (`@lulu/markdown-editor`)
  - `vendor-tina/` - TinaCMS `@tinacms/mdx` parse/serialize pipeline, vendored
    and adapted for the browser (no admin tree, no GraphQL, no Next.js)
  - `markdown-code-editor.js` - CodeMirror 6 surface with markdown highlighting,
    undo/redo history, and a bridge to the TinaCMS Plate value shape
  - `LuluMarkdownEditor.js` - stable React surface (value/onChange/mode/readOnly/
    onReady/previewStyle); preview mode renders `markdownToPreviewHtml(value)`
    with optional `previewStyle` override; handle exposes view/getValue/setValue/
    insertBlock/wrapSelection/undo/redo/focus/destroy/getTinaValue
  - Bundled to `build-output/editor/editor.js` by esbuild with path aliases in
    `scripts/editor-alias.mjs`

### P0 feature checklist (all done)

- [x] Add workspace (header + button, sidebar + button)
- [x] Remove workspace without deleting files
- [x] Restore recent workspaces on app start
- [x] File tree: new file, new folder, rename, copy, paste, delete (three-dot menu)
- [x] Tree node keyboard copy/paste: Ctrl/Cmd+C copies focused node, Ctrl/Cmd+V pastes into a directory
- [x] Drag-and-drop move between workspaces with confirmation
- [x] Multiple open tabs, Xcode-style switching; same file focuses existing tab
- [x] Save (Ctrl/Cmd+S) with unsaved dot on tab + status bar
- [x] Save As (Ctrl/Cmd+Shift+S) - opens system save dialog, updates tab path
- [x] Close guard - in-app modal listing dirty tabs with Save All / Discard / Cancel
- [x] TinaCMS editor module - `LuluMarkdownEditor` with CodeMirror 6 code view,
    undo/redo, and TinaCMS parse/serialize pipeline for preview
- [x] Export PDF (Chromium printToPDF with Defender-lock retry)
- [x] Export DOCX via html-docx-js `asBlob(html, options)` -> Buffer (Node Blob)
- [x] Export PNG via capturePage at full scroll height
- [x] Mermaid: toolbar "Mermaid diagram" button inserts a ```mermaid fence;
    preview auto-renders fences to inline SVG (lazy mermaid.min.js load from
    `build/mermaid` extraResource); export pipeline rasterizes mermaid fences to
    PNG data-URI <img> tags in a hidden BrowserWindow before printToPDF/asBlob
- [x] Duplicate-workspace flash: adding an already-known root flashes the
    existing row (accent-soft bg + inset ring, 0.9s) + toast
- [x] Tree indentation: `.workspace-files.root` / nested margin-left 22px;
    TreeNode `indentPx = depth * 22`
- [x] Three-dot menus: `menuPosStyle(anchorEl)` positions fixed-position menu
    just left of the dots button (170x240 box, clamped, flips near edges);
    global document click/scroll/keydown dismisses the menu
- [x] Sidebar resizer: rAF-batched pointermove, no layout thrash
- [x] Editable preview: `MarkdownPreview` host is contentEditable; `onInput`
    round-trips via `htmlToMarkdown`; external content changes sync in without
    clobbering an in-flight edit
- [x] Toolbar (Bold/Italic/Strikethrough/Underline/Link/List/Quote/Code/
    Mermaid/Image/Table/Formula): code mode -> CodeMirror `insertBlock` /
    `wrapSelection` handle; preview mode -> pure-markdown transforms on
    `editorContent` (last non-empty line wrap / end-of-doc block insert)
- [x] Export DOCX (html-docx-js in main process, image embedding)
- [x] Export PNG long image (capturePage)
- [x] Code view / preview view toggle
- [x] Toolbar: undo, redo, bold, italic, strike, underline, link, lists, quote, code, image, table, formula
- [x] Find in Files panel with In Project / In Directory / Scope tabs and File mask field
- [x] Keyboard shortcuts: Ctrl/Cmd+S, Ctrl/Cmd+Shift+S, Ctrl/Cmd+F, Ctrl/Cmd+C/V (tree)
- [x] Windows x64 packaging verified (NSIS + portable, launches clean)

### Remaining gaps (next iteration)

1. **macOS packaging** - `scripts/build-mac.sh` is ready but must run on a
   macOS host with Xcode Command Line Tools.
2. **Content search at scale** - `search.js` does a recursive walk per call;
   large directories should move to a background index (T7-04, P1).
3. **Tina preview rendering** - `MarkdownPreview` in `app.js` uses a local
   line-by-line renderer; the full TinaCMS `TinaMarkdown` React renderer
   (from `packages/tinacms/src/rich-text/index.tsx`) can be dropped in to
   get the full component set including MDX JSX elements.

## Build & run

```sh
npm install        # postinstall restores the Electron binary from electron-offline/
npm run build      # bundles editor + renderer to build-output/
npm start          # dev launch
npm run smoke      # headless smoke test
npm run dist:win   # Windows x64 NSIS + portable
npm run dist:mac   # macOS x86 + arm64 (must run on macOS)
```
