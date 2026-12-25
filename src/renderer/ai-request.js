import {useEffect, useRef, useState} from 'react';
import {t} from '../shared/i18n.js';

export function useAIRequest() {
  const [stream,setStream] = useState(null);
  const [last,setLast] = useState(null);
  const [error,setError] = useState('');
  const pending = useRef();
  const stop = () => {
    if (pending.current) {
      pending.current.stopped = true;
      window.lulu.stopAI(pending.current.id);
    }
  };
  useEffect(() => stop,[]);
  async function send(profileId,messages,complete,effort) {
    if (pending.current) return;
    const job = pending.current = {id:crypto.randomUUID()};
    const activity = {id:job.id,startedAt:performance.now(),thought:'',omitted:false};
    setLast(null);
    setStream({...activity,reply:''});
    setError('');
    let reply = '', frame = 0;
    const off = window.lulu.onAIText((id,text,part) => {
      if (id !== job.id || job.stopped || job.activity) return;
      const now = performance.now();
      if (text.trim()) activity.firstAt ??= now;
      if (part === 'thinking') {
        if (text.trim()) activity.thoughtAt ??= now;
        activity.thought += text;
        // Bound the UI's in-memory tail independently of the editable answer.
        if (activity.thought.length > 65536) {
          activity.omitted = true;
          activity.thought = activity.thought.slice(-65536);
        }
      } else {
        if (text.trim()) activity.answerAt ??= now;
        reply += text;
      }
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        setStream({...activity,reply});
      });
    });
    try {
      const result = await window.lulu.ai('chat',{profileId,id:job.id,messages,effort});
      if (job.stopped) throw Error(t('已停止'));
      if (!result.ok || !result.answer?.trim()) throw Error(result.error || t('模型响应不完整，请重试'));
      reply = result.answer;
      const finishedAt = performance.now();
      activity.firstAt ??= finishedAt;
      activity.answerAt ??= finishedAt;
      if (result.thought?.trim()) activity.thoughtAt ??= activity.firstAt;
      activity.thought = result.thought;
      activity.omitted = result.omitted;
      job.activity = {...activity,finishedAt};
      await complete(reply.replace(/\r\n?/g,'\n'),job,result.usage);
    } catch (e) {
      activity.failed = true;
      setError(job.stopped ? t('已停止') : e.message);
    } finally {
      cancelAnimationFrame(frame);
      off();
      pending.current = null;
      setLast({...activity,finishedAt:performance.now()});
      setStream(null);
    }
  }
  return {send,stop,stream,last,error,setError,busy:stream !== null};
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
