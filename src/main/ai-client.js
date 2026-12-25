// No Electron imports here. Tests exercise both wire formats over loopback.
import http from 'node:http';
import https from 'node:https';
import {aiTimeouts} from '../shared/ai-timeouts.js';
import {effortOptions,ollamaLevels} from '../shared/ai-effort.js';
import {answerStream} from './ai-stream.js';
import {allowed,httpModelAllowed} from './network-policy.js';

export class AIError extends Error {
  constructor(message,params) {
    super(message);
    this.params = params;
  }
}
const invalid = () => { throw new AIError('模型响应不完整，请重试'); };

export function endpointFor(value,stored=false) {
  let url;
  try { url = new URL(value); } catch { /* handled below */ }
  if (!url || url.username || url.password || url.search || url.hash ||
    !(url.protocol === 'https:' || (url.protocol === 'http:' &&
      (stored || httpModelAllowed(url))))) {
    throw new AIError('请填写 HTTPS 地址，本机可使用 HTTP');
  }
  return url.href.replace(/\/+$/, '');
}

const limit = 256000;
function json(text) {
  try { return JSON.parse(text); } catch { invalid(); }
}
async function* chunks(body) {
  if (!body) invalid();
  const decoder = new TextDecoder();
  let count = 0;
  for await (const bytes of body) {
    count += bytes.length;
    // SSE repeats a substantial JSON envelope for each reasoning token.
    if (count > 32 * 1024 * 1024) invalid();
    yield decoder.decode(bytes, {stream:true});
  }
  yield decoder.decode();
}

async function readJSON(response) {
  let text = '';
  for await (const piece of chunks(response)) text += piece;
  return json(text);
}

// An HTTP chunk may end inside a UTF-8 character, a line or an SSE event.
async function* events(body, native) {
  let pending = '', data = [];
  for await (const chunk of chunks(body)) {
    const lines = (pending + chunk).split('\n');
    pending = lines.pop();
    for (const line of lines) {
      const text = line.trimEnd();
      if (native) {
        if (text) yield text;
      } else if (text.startsWith('data:')) data.push(text.slice(5).trimStart());
      else if (!text && data.length) {
        yield data.join('\n');
        data = [];
      }
    }
  }
  if (native && pending.trim()) yield pending;
  if (!native) {
    if (pending.startsWith('data:')) data.push(pending.slice(5).trim());
    if (data.length) yield data.join('\n');
  }
}

function wireMessages(messages,native) {
  return messages.map(({role,content,images}) => {
    if (!images?.length) return {role,content};
    if (native) return {role,content,images:images.map(url => url.split(',')[1])};
    return {role,content:[{type:'text',text:content},
      ...images.map(url => ({type:'image_url',image_url:{url}}))]};
  });
}

// Own the response deadlines, including time spent waiting for HTTP headers.
// Never follow redirects with the user's key or document.
function openResponse(url,key,data,signal) {
  const transport = url.startsWith('https:') ? https : http;
  return new Promise((resolve,reject) => {
    const req = transport.request(url,{
      method:data ? 'POST' : 'GET',signal,
      headers:{'Content-Type':'application/json','Accept-Encoding':'identity',
        ...(key ? {Authorization:'Bearer ' + key} : {})},
    },resolve);
    req.once('error',reject);
    req.end(data);
  });
}

// A typing suggestion is short, but some servers count hidden reasoning against
// the same output budget. Never let a failed attempt reach the editor.
class UnsupportedBudget extends Error {}
class NoAnswer extends AIError {
  constructor(usage) {
    super('模型只返回了思考内容，请检查模型输出上限');
    this.usage = usage;
  }
}
const strictServers = new Set();
export async function requestAI(profile,action,messages,signal,emit,effort) {
  if (action !== 'complete') return requestOnce(profile,action,messages,signal,emit,
    action==='chat'?effortOptions(profile.kind,effort):{});
  const native = profile.kind === 'ollama';
  const server = JSON.stringify([profile.endpoint,profile.kind,profile.model]);
  let budget = !strictServers.has(server), previous;
  const deadline = AbortSignal.timeout(60000);
  const combined = AbortSignal.any([deadline,signal]);
  for (let attempt=0;attempt<2;attempt++) {
    const tokens = attempt ? 1024 : 384;
    const options = native
      ? {options:{num_predict:tokens},...(budget && {think:false})}
      : {max_tokens:tokens,...(budget && {reasoning_budget_tokens:32})};
    let answer = '';
    try {
      const usage = await requestOnce(profile,action,messages,combined,(text,part) => {
        if (part === 'answer') answer += text;
      },options,budget);
      if (signal.aborted) throw new AIError('已停止');
      emit(answer,'answer');
      return previous && usage ? {input:previous.input+usage.input,output:previous.output+usage.output} : usage;
    } catch (error) {
      if (signal.aborted) throw new AIError('已停止');
      if (deadline.aborted) throw new AIError('请求超时，请重试');
      if (attempt || !(error instanceof UnsupportedBudget || error instanceof NoAnswer)) throw error;
      if (error instanceof UnsupportedBudget) {
        budget = false;
        if (strictServers.size >= 64) strictServers.clear();
        strictServers.add(server);
      } else previous = error.usage;
    }
  }
}

async function requestOnce({endpoint,kind,model,key,firstSeconds=aiTimeouts.firstSeconds,
  idleSeconds=aiTimeouts.idleSeconds}, action, messages, signal, emit, options={}, budget=false) {
  const native = kind === 'ollama';
  const list = action === 'models';
  const completion = action === 'complete';
  const inspect = native && action === 'thinkingLevels';
  const path = inspect ? '/api/show' : native ? (list ? '/api/tags' : '/api/chat') : (list ? '/models' : '/chat/completions');
  if (!list && !model) throw new AIError('请填写模型名称');
  const chat = action === 'chat';
  const deadline = new AbortController();
  const combined = AbortSignal.any([signal,deadline.signal]);
  let timer, phase = 'waiting', done = false, size = 0, usage;
  const arm = ms => {
    clearTimeout(timer);
    timer = setTimeout(() => deadline.abort(),ms);
  };
  arm(inspect ? 5000 : chat ? firstSeconds*1000 : list || completion ? 20000 : 180000);
  try {
    const data = list ? undefined : JSON.stringify(inspect?{model}:{model,messages:wireMessages(messages,native),stream:true,...options});
    if (!allowed(endpoint)) throw new AIError('当前网络模式不允许访问该地址');
    const response = await openResponse(endpointFor(endpoint)+path,key,data,combined);
    const status = response.statusCode;
    if (status < 200 || status >= 300) {
      response.destroy();
      if (budget && (status === 400 || status === 422)) throw new UnsupportedBudget();
      if(chat && (status===400||status===422) && ('think' in options||'reasoning_effort' in options))
        throw new AIError('模型拒绝了请求，请尝试将推理强度重置为默认后重试。');
      if ([408,504,524].includes(status)) throw new AIError('模型服务或网关超时（HTTP {status}），请稍后重试或缩小范围',{status});
      throw new AIError(status === 401 || status === 403 ? '认证失败，请检查密钥' :
        status === 429 ? '请求受限，请稍后重试' : '模型请求失败，请检查地址和模型名称');
    }
    if (inspect) return ollamaLevels((await readJSON(response)).thinking);
    if (list) {
      const result = await readJSON(response);
      const models = native ? result.models : result.data;
      if (!Array.isArray(models)) invalid();
      return models.map(m => native ? m?.name : m?.id)
        .filter(m => typeof m === 'string' && m.length && m.length <= 200).slice(0,1000);
    }
    const stream = answerStream((text,part) => {
      if (!text) return;
      if (part === 'answer' && (size += text.length) > limit) invalid();
      // Protocol heartbeats and empty deltas are not model progress.
      if (chat && text.trim()) {
        if (part !== phase) arm(idleSeconds*1000);
        else timer.refresh();
      }
      if (completion && text.trim()) timer.refresh();
      if (text.trim()) phase = part;
      emit(text,part);
    });
    function consume(packet, complete = false) {
      if (packet?.error) invalid();
      const input = native ? packet?.prompt_eval_count : packet?.usage?.prompt_tokens;
      const output = native ? packet?.eval_count : packet?.usage?.completion_tokens;
      if ([input,output].every(n => Number.isSafeInteger(n) && n >= 0)) usage = {input,output};
      const item = native ? packet : packet?.choices?.[0];
      const reason = native ? item?.done_reason : item?.finish_reason;
      if (!done) stream.push(item?.delta ?? item?.message);
      if (reason === 'length' && !completion) throw new AIError('模型输出已达上限，请缩小范围或提高模型输出上限');
      if (reason && reason !== 'stop' && !(completion && reason === 'length')) invalid();
      return complete || (native ? item?.done === true : !!reason);
    }
    if (!native && response.headers['content-type']?.includes('application/json')) {
      done = consume(await readJSON(response), true);
    } else {
      for await (const event of events(response, native)) {
        if (!native && event === '[DONE]') { done = true; break; }
        // Compatible providers may append a usage-only event after finish_reason.
        if (consume(json(event))) {
          done = true;
          if (native || usage) break;
          // A stop packet is final even if the gateway omits [DONE].
          arm(2000);
        }
        if (done && usage) break;
      }
    }
    if (!done) invalid();
    if (!stream.end() || (!size && phase === 'thinking')) throw new NoAnswer(usage);
    if (!size) invalid();
    return usage;
  } catch (error) {
    if (signal.aborted) throw new AIError('已停止');
    if (error instanceof AIError || error instanceof UnsupportedBudget) throw error;
    if (deadline.signal.aborted) {
      if (done && size) return usage;
      if (!chat) throw new AIError('请求超时，请重试');
      if (phase === 'waiting') throw new AIError('等待 {seconds} 秒仍未收到模型输出，可在 AI 设置中延长首次响应时间或缩小范围',{seconds:firstSeconds});
      throw new AIError(phase === 'thinking' ? '思考中断，已有 {seconds} 秒未收到新输出' :
        '生成中断，已有 {seconds} 秒未收到新输出',{seconds:idleSeconds});
    }
    // Provider responses / exception messages can contain credentials or prompt text.
    throw new AIError('连接失败，请检查服务和地址');
  } finally { clearTimeout(timer); }
}
