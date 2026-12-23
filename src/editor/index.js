// @lulu/markdown-editor
//
// Standalone React wrapper around the TinaCMS Markdown rich-text editor.
// This module intentionally does NOT pull in the TinaCMS admin SPA, admin
// routes, GraphQL client, or any CMS plumbing.  It exposes only what a
// host application (such as the Lulu MD desktop shell) needs to embed the
// Markdown body editor as a first-class React component.
//
// Browser-facing bridge: when this module is bundled as a global IIFE
// (scripts/build-app.mjs sets globalName: 'LULU_EDITOR'), every public
// export lands on window.LULU_EDITOR. The renderer reads it from there,
// guaranteeing a single React/CodeMirror copy across both bundles.

export { LuluMarkdownEditor } from './LuluMarkdownEditor.js';
export { createMarkdownCodeEditor } from './markdown-code-editor.js';
export { languages, normalizedLanguage, colorRanges } from './code-languages.js';
export { markdownToPreviewHtml } from './markdown.js';
export { LULU_FIELD, richTextField } from './vendor-tina/rich-text-field.js';

// parseMDX / serializeMDX are re-exported lazily; they are heavy
// (remark + Plate pipeline) and only needed when the host explicitly
// asks for the Tina-bridge value.
const tinaLazy = {};
export function getTinaBridge() {
  if (!tinaLazy.promise) {
    tinaLazy.promise = Promise.all([
      import('./vendor-tina/parse-mdx.js'),
      import('./vendor-tina/serialize-mdx.js'),
    ]);
  }
  return tinaLazy.promise;
}
export async function parseMDX() {
  const [p] = await tinaLazy.promise;
  return p.parseMDX;
}
export async function serializeMDX() {
  const [, s] = await tinaLazy.promise;
  return s.serializeMDX;
}

