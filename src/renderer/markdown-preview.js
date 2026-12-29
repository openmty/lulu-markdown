import React, {useRef,useState} from 'react';
import {t} from '../shared/i18n.js';
import {ImageResizer} from './image-resizer.js';
import {createPreviewEditor} from './preview-editor.js';
import {finishPreview,clearColors} from './preview-render.js';

export function MarkdownPreview({ content, onContentChange, filePath, workspacePath, editor, onReady, onFailure, editDiagram, editFormula }) {
  const hostRef = useRef(null);
  const [progress, setProgress] = useState({ stage: t('正在排版正文'), percent: 15 });
  const [image, setImage] = useState(null);
  React.useLayoutEffect(() => {
    const host = hostRef.current;
    let disposed = false, ready = false, frame;
    const fail = error => { if (!disposed) onFailure(error); };
    const refresh = () => {
      if (!ready) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => finishPreview(host).catch(fail));
    };
    let handle;
    async function initialize() {
      // Let Chromium paint the loading state before parsing a large file.
      if (content.length > 50000 || content.includes('mermaid')) {
        await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
      }
      if (disposed) return;
      handle = createPreviewEditor(host, content, filePath, onContentChange, refresh, workspacePath);
      await finishPreview(host, state => { if (!disposed) setProgress(state); });
    }
    editor.current = null;
    setProgress({stage:t('正在排版正文'),percent:15});
    setImage(null);
    initialize()
      .then(() => {
        if (disposed) return;
        ready = true;
        editor.current = handle;
        setProgress(null);
      }).catch(fail);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      clearColors();
      handle?.destroy();
      editor.current = null;
    };
  }, [editor, onContentChange, filePath, workspacePath, onFailure]);

  React.useLayoutEffect(() => {
    if (!progress && editor.current) onReady(editor.current);
  }, [progress, editor, onReady]);
  return (
    <>
    {progress && <Loading {...progress} />}
    <div
      aria-busy={!!progress}
      ref={hostRef}
      className="md-editable-host"
      onDragStart={e => { if (e.target.matches('img')) e.preventDefault(); }}
      onClick={e => {
        const img = e.target;
        if (!img.matches('img') || img.closest('.md-formula,.mermaid-diagram')) return;
        e.preventDefault();
        if (!img.naturalWidth || !img.naturalHeight || !onContentChange) return;
        hostRef.current.focus({ preventScroll:true });
        const range = document.createRange();
        range.selectNode(img);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        setImage(img);
      }}
      onDoubleClick={event => {
        const math = event.target.closest('.md-formula[data-math]');
        if (math) {
          event.preventDefault();
          editFormula(math);
          return;
        }
        const node = event.target.closest('.mermaid-diagram');
        if (node && window.mermaid) {
          event.preventDefault();
          editDiagram(node);
        }
      }}
      contentEditable={onContentChange ? "true" : "false"}
      data-gramm="false"
      spellCheck={false}
      style={{
        visibility: progress ? 'hidden' : 'visible',
        minHeight: '100%', height: '100%', overflow: 'auto',
        padding: '24px 32px',
        fontFamily: '-apple-system, "Segoe UI", Roboto, sans-serif',
        fontSize: 15, lineHeight: 1.7, color: 'var(--text)',
        outline: 'none', caretColor: 'var(--accent)',
        background: 'var(--panel)',
      }}
    />
    {image && <ImageResizer image={image} editor={editor} setImage={setImage} />}
    </>
  );
}

export function Loading({stage, percent}) {
  return <div className="document-loading" role="status">
    <div><span>{stage}</span><strong>{percent}%</strong></div>
    <progress aria-label={t('打开文档进度')} value={percent} max="100" />
  </div>;
}
