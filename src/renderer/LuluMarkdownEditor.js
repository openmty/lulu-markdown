// Host-side React component for the Lulu Markdown editor.
//
// This component is bundled into app.js so it uses the same React
// instance as the host renderer. The heavy CodeMirror / Tina pipeline
// lives in editor.js (window.LULU_EDITOR) and is called imperatively
// through the handle API, so no React code crosses the bundle boundary.
import React, { useEffect, useMemo, useRef } from 'react';

const LULU = globalThis.LULU_EDITOR;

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
  const containerRef = useRef(null);
  const handleRef = useRef(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  const previewHtml = useMemo(
    () => (mode === 'preview' && !readOnly && LULU?.markdownToPreviewHtml ? LULU.markdownToPreviewHtml(value) : ''),
    [mode, readOnly, value],
  );

  useEffect(() => {
    if (mode !== 'code' || readOnly || !LULU?.createMarkdownCodeEditor) return undefined;
    const container = containerRef.current;
    if (!container) return undefined;

    const handle = LULU.createMarkdownCodeEditor({
      value,
      onChange,
      onReady: (h) => {
        handleRef.current = h;
        onReadyRef.current?.(h);
      },
      onTinaValue,
      readOnly: false,
      imageCallback,
      container,
    });

    return () => {
      handle.destroy();
      handleRef.current = null;
    };
  }, [mode, readOnly, onChange, imageCallback, onTinaValue]);

  if (mode === 'code' && !readOnly) {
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
      style={{
        width: '100%',
        height: '100%',
        overflow: 'auto',
        padding: '16px 24px',
        ...previewStyle,
      }}
    >
      <div
        className="lulu-md-preview-content"
        dangerouslySetInnerHTML={{ __html: previewHtml }}
      />
    </div>
  );
}
