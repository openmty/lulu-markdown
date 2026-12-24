import {useEffect, useRef, useState} from 'react';
import {t} from '../shared/i18n.js';

export function useAIRequest() {
  const [stream,setStream] = useState(null);
  const [error,setError] = useState('');
  const pending = useRef();
  const stop = () => {
    if (pending.current) {
      pending.current.stopped = true;
      window.lulu.stopAI(pending.current.id);
    }
  };
  useEffect(() => stop,[]);
  async function send(profileId,messages,complete) {
    if (pending.current) return;
    const job = pending.current = {id:crypto.randomUUID()};
    setStream('');
    setError('');
    let reply = '', frame = 0;
    const off = window.lulu.onAIText((id,text) => {
      if (id !== job.id || job.stopped) return;
      reply += text;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; setStream(reply); });
    });
    try {
      const result = await window.lulu.ai('chat',{profileId,id:job.id,messages});
      if (job.stopped) throw Error(t('已停止'));
      if (!result.ok || !reply.trim()) throw Error(result.error || t('模型响应不完整，请重试'));
      await complete(reply.replace(/\r\n?/g,'\n'),job,result.usage);
    } catch (e) {
      setError(job.stopped ? t('已停止') : e.message);
    } finally {
      cancelAnimationFrame(frame);
      off();
      pending.current = null;
      setStream(null);
    }
  }
  return {send,stop,stream,error,setError,busy:stream !== null};
}

export const diagramInstruction = 'Return only complete Mermaid source. No Markdown fences, HTML, links, images, directives or explanations. Use the same language for labels as the user.';

export function diagramSource(answer) {
  const raw = answer.trim();
  const code = raw.match(/^```(?:mermaid)?[ \t]*\n([\s\S]*?)\n```$/i)?.[1]?.trim() ?? raw;
  if (!code || /^ *(?:```|~~~|---|%%\{|click\s)|<|(?:https?|data|file):|@\{[^}]*\bimg\s*:/im.test(code.replace(/<[-=.]+/g,''))) {
    throw Error(t('请检查图表语法。'));
  }
  return code;
}
