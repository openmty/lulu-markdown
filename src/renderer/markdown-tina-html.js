// Convert raw markdown to the same rich HTML the TinaCMS preview pipeline
// produces. We reuse the standalone editor module's `markdownToPreviewHtml`
// (window.LULU_EDITOR) so preview-mode editing and the code view stay in
// visual sync.
export function markdownToTinaHtml(markdown) {
  const LULU = globalThis.LULU_EDITOR;
  if (LULU?.markdownToPreviewHtml) return LULU.markdownToPreviewHtml(markdown || '');
  return '';
}
