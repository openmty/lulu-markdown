import { t } from '../shared/i18n.js';
import React, { useLayoutEffect, useRef, useState } from 'react';

const corners = { nw:'左上', ne:'右上', sw:'左下', se:'右下' };

// Keep the frame outside contentEditable. Only the final width goes into the
// document, so a drag never copies controls to Markdown or fills undo history.
export function ImageResizer({ image, editor, setImage }) {
  const layer = useRef(null);
  const drag = useRef(null);
  const [rect, setRect] = useState(null);

  function measure() {
    if (!layer.current || !image.isConnected) { setImage(null); return; }
    const bounds = layer.current.getBoundingClientRect();
    const box = image.getBoundingClientRect();
    const left = box.left - bounds.left, top = box.top - bounds.top;
    const width = Math.round(box.width), height = Math.round(box.height);
    // Prefer the free space beside the image so the size bar doesn't cover prose.
    const side = left + width + 202 < bounds.width;
    setRect({ left, top, width, height,
      barX:side ? left + width + 14 : Math.max(4, Math.min(left + width / 2 - 86, bounds.width - 196)),
      barY:side ? Math.min(bounds.height - 34, Math.max(5, top)) :
        top >= 42 ? top - 39 : Math.min(top + height + 10, bounds.height - 34),
      hidden:box.bottom < bounds.top || box.top > bounds.bottom });
  }

  function finish(save, unmount = false) {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    image.style.width = active.style;
    if (active.handle.hasPointerCapture(active.id)) active.handle.releasePointerCapture(active.id);
    if (save && active.width !== active.start) editor.current?.resizeImage(image, active.width);
    if (!unmount) measure();
  }

  useLayoutEffect(() => {
    const host = image.closest('.md-editable-host');
    if (!host) { setImage(null); return; }
    function dismiss(e) {
      if (e.type === 'pointerdown' && (layer.current.contains(e.target) || e.target === image)) return;
      if (e.type === 'keydown' && e.key === 'Escape' && drag.current) {
        e.preventDefault();
        e.stopPropagation();
        finish(false);
        return;
      }
      if (e.type === 'keydown' && e.key !== 'Escape' && layer.current.contains(e.target)) return;
      setImage(null);
    }
    const listeners = new AbortController();
    const {signal} = listeners;
    document.addEventListener('pointerdown', dismiss, {capture:true, signal});
    document.addEventListener('keydown', dismiss, {capture:true, signal});
    host.addEventListener('input', dismiss, {signal});
    host.addEventListener('scroll', measure, {capture:true, signal});
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    observer.observe(image);
    measure();
    return () => {
      listeners.abort();
      observer.disconnect();
      finish(false, true);
    };
  }, [image, setImage, editor]);

  function limit(width) {
    const parent = image.closest('p, li, td, th, blockquote, .md-editable-host');
    const css = getComputedStyle(parent);
    const max = parent.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
    return Math.min(Math.max(1, Math.floor(max)), Math.max(16, Math.round(width)));
  }
  function start(e, corner) {
    if (e.button !== 0 || drag.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const width = Math.round(image.getBoundingClientRect().width);
    drag.current = { id:e.pointerId, handle:e.currentTarget, corner,
      x:e.clientX, y:e.clientY, start:width, width, style:image.style.width };
  }
  function move(e) {
    const active = drag.current;
    if (!active || active.id !== e.pointerId) return;
    const dx = (e.clientX - active.x) * (active.corner.endsWith('e') ? 1 : -1);
    const dy = (e.clientY - active.y) * (active.corner.startsWith('s') ? 1 : -1);
    const delta = Math.abs(dx) >= Math.abs(dy) ? dx : dy * image.naturalWidth / image.naturalHeight;
    active.width = limit(active.start + delta);
    image.style.width = active.width + 'px';
  }
  function keyboard(e) {
    if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const step = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowRight' ? 1 : -1);
    editor.current?.resizeImage(image, limit(image.width + step));
  }

  return <div ref={layer} className="image-resizer" onMouseDown={e => e.preventDefault()}>
    {rect && !rect.hidden && <>
      <div className="image-frame" style={{left:rect.left, top:rect.top, width:rect.width, height:rect.height}}>
        {Object.entries(corners).map(([corner, label]) =>
          <button type="button" data-corner={corner} key={corner}
            title={t('拖动等比缩放，按 Esc 取消')} aria-label={t('调整图片大小') + ' · ' + t(label)}
            onPointerDown={e => start(e, corner)} onPointerMove={move}
            onPointerUp={() => finish(true)} onPointerCancel={() => finish(false)}
            onLostPointerCapture={() => finish(false)} onKeyDown={keyboard} />)}
      </div>
      <div className="image-size" style={{left:rect.barX, top:rect.barY}}>
        <span>{rect.width} × {rect.height} px</span>
        <button type="button" title={t('恢复原始大小')} onClick={() => editor.current?.resizeImage(image, null)}>{t('原始大小')}</button>
      </div>
    </>}
  </div>;
}
