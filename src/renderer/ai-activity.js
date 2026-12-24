import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {ChevronRight,LoaderCircle} from 'lucide-react';
import {t} from '../shared/i18n.js';

function elapsed(ms) {
  const seconds = Math.max(0,Math.floor(ms/1000));
  return [Math.floor(seconds/60),seconds%60].map(n => String(n).padStart(2,'0')).join(':');
}

// Keep the clock local so a long first response doesn't re-render the editor.
function Clock({start}) {
  const [now,setNow] = useState(() => performance.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()),500);
    return () => clearInterval(timer);
  },[]);
  return <time>{elapsed(now-start)}</time>;
}

function Thought({activity,active}) {
  const id = useId();
  const [expanded,setExpanded] = useState(active);
  const follow = useRef(true);
  const body = useRef();
  useLayoutEffect(() => {
    if (!active) setExpanded(false);
  },[active]);
  useLayoutEffect(() => {
    if (active && expanded && follow.current && body.current) body.current.scrollTop = body.current.scrollHeight;
  },[active,expanded,activity.thought]);
  const duration = (activity.answerAt ?? activity.finishedAt) - activity.thoughtAt;
  return <div className="ai-thought">
    <button type="button" data-ai="thinking" aria-controls={id} aria-expanded={expanded}
      onClick={() => {follow.current = true; setExpanded(!expanded);}}>
      {active && <LoaderCircle size={13} className="ai-spin"/>}
      {active ? <>{t('正在思考')} <Clock start={activity.thoughtAt}/></> :
        duration < 1000 ? t('思考内容') : t('已思考 {time}',{time:elapsed(duration)})}
      <ChevronRight size={14} className="ai-caret"/>
    </button>
    {expanded && <div className="ai-thought-body" id={id} ref={body} tabIndex={0}
      onScroll={({currentTarget:el}) => {follow.current = el.scrollHeight-el.clientHeight-el.scrollTop < 24;}}>
      {activity.omitted && <small>{t('思考内容较长，仅显示最近片段')}</small>}
      {activity.thought}
    </div>}
  </div>;
}

export const AIActivity = React.memo(function AIActivity({activity,review=false,compact=false}) {
  if (!activity) return null;
  const {startedAt,firstAt,thoughtAt,answerAt,finishedAt,reply} = activity;
  const waiting = !firstAt;
  const thinking = !!thoughtAt && !answerAt && !finishedAt;
  const showTiming = firstAt && (thoughtAt || firstAt-startedAt >= 1000);
  if (finishedAt && !showTiming) return null;
  return <div className="ai-activity" data-phase={finishedAt ? 'done' : waiting ? 'waiting' : thinking ? 'thinking' : 'answer'}>
    {thoughtAt != null && <Thought activity={activity} active={thinking}/>}
    {!finishedAt && !thinking && <div className="ai-phase" role="status">
      <LoaderCircle size={13} className="ai-spin"/>
      {waiting ? t('等待模型响应') : review ? t('正在生成审阅建议') : t('正在生成回复')}
      <Clock start={startedAt}/>
      {!waiting && <small>{t('{count} 字符',{count:reply.length})}</small>}
    </div>}
    {showTiming && <div className="ai-timing">
      {t('首次输出 {time} 秒',{time:firstAt-startedAt < 100 ? '<0.1' : ((firstAt-startedAt)/1000).toFixed(1)})}
      {finishedAt && <> · {t('总耗时 {time}',{time:elapsed(finishedAt-startedAt)})}</>}
    </div>}
    {!finishedAt && !review && !compact && answerAt != null &&
      <pre className="ai-reply ai-stream">{reply}</pre>}
  </div>;
});
