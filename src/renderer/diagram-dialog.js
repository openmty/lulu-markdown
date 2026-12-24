import { t } from '../shared/i18n.js';
import React, { useRef, useState, useLayoutEffect } from 'react';
import { MermaidWysiwyg } from '@visimer/react';
import { mermaidOptions, styleFlowchart } from '../shared/mermaid.js';
import { currentTheme } from './preferences.js';
import {diagramInstruction,diagramSource,useAIRequest} from './ai-request.js';
import {AIActivity} from './ai-activity.js';
import {Sparkles} from 'lucide-react';

export function DiagramDialog({node, onClose, ai}) {
  const profile = ai?.enabled && ai.profiles.find(p => p.id === ai.active);
  const [instruction,setInstruction] = useState('');
  const request = useAIRequest();
  const latest = useRef();
  const dialog = useRef(null);
  const editor = useRef(null);
  const theme = currentTheme();
  const [config] = useState(() => mermaidOptions(theme));
  const [code, setCode] = useState(() => decodeURIComponent(node.dataset.src));
  latest.current = code;
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [tool, setTool] = useState('select');
  useLayoutEffect(() => {
    const el = dialog.current;
    el.showModal();
    // Visimer replaces the SVG on each edit. Reapply the endpoint colors
    // without changing its source, event handlers or zoom transform.
    const canvas = el.querySelector('main');
    const decorate = () => {
      const svg = canvas.querySelector('.mw-svg-host svg');
      if (svg) styleFlowchart(svg);
    };
    const observer = new MutationObserver(decorate);
    observer.observe(canvas, {childList:true, subtree:true});
    decorate();
    return () => {
      observer.disconnect();
      el.close();
      window.mermaid.initialize(mermaidOptions(currentTheme()));
    };
  }, []);
  function update(value) {
    setCode(value);
    setError('');
  }
  function revise() {
    setError('');
    request.send(profile.id,[
      {role:'system',content:diagramInstruction},
      {role:'user',content:instruction+'\n\nMermaid:\n'+code},
    ],async (answer,job) => {
      const source = diagramSource(answer);
      if (!await window.mermaid.parse(source,{suppressErrors:true})) throw Error(t('请检查图表语法。'));
      if (latest.current !== code) throw Error(t('原文已变化，请重新生成'));
      if (job.stopped) return;
      update(source);
      setInstruction('');
    });
  }
  async function apply() {
    setChecking(true);
    try {
      if (/^ {0,3}(?:`{3,}|~{3,})/m.test(code)) throw Error(t('仅填写图表内容，无需代码围栏。'));
      if (!await window.mermaid.parse(code)) throw Error(t('请检查图表语法。'));
      if (dialog.current?.open) onClose(code);
    } catch (e) {
      setError(t('图表未更新。') + e.message.split('\n').slice(0,2).join(' '));
    } finally { setChecking(false); }
  }
  return <dialog ref={dialog} className="diagram-editor" aria-label={t('编辑 Mermaid 图表')}
    onCancel={e => {e.preventDefault(); onClose();}}>
    <header>
      <strong>{t('编辑 Mermaid 图表')}</strong>
      <button className="btn" aria-pressed={tool === 'select'} onClick={() => setTool('select')}>{t('选择')}</button>
      <button className="btn" aria-pressed={tool === 'connect'} onClick={() => setTool('connect')}>{t('连线')}</button>
      <button className="btn" onClick={() => editor.current?.undo()}>{t('撤销')}</button>
      <button className="btn" onClick={() => editor.current?.redo()}>{t('重做')}</button>
    </header>
    <main>
      <MermaidWysiwyg code={code} mermaid={window.mermaid} mermaidConfig={config}
        onCodeChange={update} panZoom tool={tool} accentColor={theme.colors['--accent']}
        onReady={(instance, view) => {
          editor.current = instance;
          view.on('toolChange', setTool);
        }} />
      <label>{t('Mermaid 源码')}
        <textarea spellCheck={false} value={code} onChange={e => update(e.target.value)} />
      </label>
    </main>
    {profile && <AIActivity key={request.stream?.id ?? request.last?.id} activity={request.stream ?? request.last} compact/>}
    {profile && <div className="ai-row ai-revise">
      <Sparkles size={16}/><span title={profile.endpoint}>{profile.model}</span>
      <input value={instruction} onChange={e => setInstruction(e.target.value)} disabled={request.busy}
        placeholder={t('描述修改要求，发送时会附上图表源码')}/>
      {request.busy ? <button className="btn" onClick={request.stop}>{t('停止')}</button> :
        <button className="btn" disabled={!instruction.trim() || checking} onClick={revise}>{t('AI 修改草稿')}</button>}
    </div>}
    <footer>
      {error || request.error ? <span role="alert" title={error || request.error}>{error || request.error}</span> :
        <span>{t('双击节点改名。也可以直接修改右侧源码。')}</span>}
      <button className="btn" onClick={() => onClose()}>{t('取消')}</button>
      <button className="btn primary" disabled={checking || request.busy || !code.trim()} onClick={apply}>{t('应用修改')}</button>
    </footer>
  </dialog>;
}
