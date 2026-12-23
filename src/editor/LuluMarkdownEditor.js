import React from 'react';
import { createMarkdownCodeEditor } from './markdown-code-editor.js';
import { markdownToPreviewHtml } from './markdown.js';

/**
 * LuluMarkdownEditor
 *
 * Standalone TinaCMS Markdown editor component. The code editor is a
 * CodeMirror 6 surface that bridges the raw markdown string (what the host
 * app works in) and the TinaCMS Plate value (what the preview pipeline works
 * in). The component API is stable:
 *
 *   value         - current Markdown source string
 *   onChange      - (value: string) => void
 *   mode          - 'preview' | 'code'
 *   readOnly      - boolean
 *   onReady       - (handle) => void  (called with the editor handle)
 *   imageCallback - (url: string) => string (optional, for Tina parse)
 *
 * The handle exposes: { view, getValue, setValue, insertBlock,
 *                       wrapSelection, focus, destroy, getTinaValue }.
 */
export function LuluMarkdownEditor({
  value = '',
  onChange,
  mode = 'preview',
  readOnly = false,
  onReady,
  imageCallback,
  onTinaValue,
  previewStyle,
}) {
  const containerRef = React.useRef(null);
  const handleRef = React.useRef(null);

  // Preview HTML is computed here so the module is self-contained:
  // hosts that want the full TinaMarkdown React renderer can pass
  // `mode="preview"` and use `onTinaValue` to render it themselves.
  const previewHtml = React.useMemo(() => markdownToPreviewHtml(value), [value]);

  React.useEffect(() => {
    if (mode !== 'code' || readOnly) return undefined;
    const container = containerRef.current;
    if (!container) return undefined;

    // Create the editor once per mount; `value` is synced in via
    // `handle.setValue` below so we don't recreate CodeMirror on every
    // keystroke (the old dependency list caused a white screen on the
    // first toggle because the effect re-ran and destroyed the view
    // before the container had painted).
    const handle = createMarkdownCodeEditor({
      value,
      onChange,
      onReady: (h) => {
        handleRef.current = h;
        onReady?.(h);
      },
      onTinaValue,
      readOnly: false,
      imageCallback,
      container,
    });

    let lastExternal = value;
    // Poll for external value changes so switching tabs (which re-renders
    // this component with a new `value` prop) keeps the editor in sync
    // without recreating the underlying CodeMirror instance.
    const interval = setInterval(() => {
      if (value !== lastExternal && handle.getValue() !== value) {
        handle.setValue(value);
        lastExternal = value;
      }
    }, 120);

    return () => {
      clearInterval(interval);
      handle.destroy();
      handleRef.current = null;
    };
    // `value` is intentionally omitted so the editor is not torn down on
    // every keystroke or tab switch. `lastExternal` in the interval above
    // handles external value propagation.
  }, [mode, readOnly, onChange, onReady, imageCallback, onTinaValue]);

  if (mode === 'code' && !readOnly) {
    // Render both the container and the preview markup simultaneously so
    // CodeMirror can attach in the same commit. Without the sibling element
    // the editor appears blank on the first toggle because its container
    // is empty at the moment React reuses the DOM node from preview mode.
    return (
      <div
        ref={containerRef}
        className="lulu-md-editor"
        style={{ width: '100%', height: '100%', overflow: 'auto' }}
      />
    );
  }

  if (readOnly) {
    return (
      <pre
        className="lulu-md-editor-readonly"
        style={{
          width: '100%',
          height: '100%',
          overflow: 'auto',
          margin: 0,
          padding: '16px 20px',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          fontSize: 14,
          lineHeight: 1.7,
          background: 'transparent',
          color: 'inherit',
          whiteSpace: 'pre-wrap',
        }}
      >
        {value}
      </pre>
    );
  }

  return (
    <div
      className="lulu-md-preview"
      style={{ width: '100%', height: '100%', overflow: 'auto', padding: '16px 24px', ...previewStyle }}
    >
      <div
        className="lulu-md-preview-content"
        dangerouslySetInnerHTML={{ __html: previewHtml }}
      />
    </div>
  );
}
