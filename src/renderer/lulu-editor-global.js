// The standalone editor module (@lulu/markdown-editor) is built as a global
// IIFE (window.LULU_EDITOR) and loaded in index.html before this bundle.
// Pulling it out of the app.js bundle means the renderer and the editor
// share a single React/CodeMirror copy, which is required for the
// code/preview toggle to mount cleanly.
//
// This module is intentionally empty of logic: esbuild will inline the
// `window.LULU_EDITOR` access here instead of re-bundling the editor
// (the editor entry is excluded from this bundle via the alias in
// scripts/build-app.mjs — see `LULU_EDITOR_ALIAS`).
export const LuluMarkdownEditor = globalThis.LULU_EDITOR
  ? globalThis.LULU_EDITOR.LuluMarkdownEditor
  : undefined;
