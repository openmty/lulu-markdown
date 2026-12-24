// No Electron imports here. Tests exercise both wire formats over loopback.
export class AIError extends Error {}
const invalid = () => { throw new AIError('模型响应不完整，请重试'); };

export function endpointFor(value) {
  let url;
  try { url = new URL(value); } catch { /* handled below */ }
  if (!url || url.username || url.password || url.search || url.hash ||
    !(url.protocol === 'https:' || (url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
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
    if (count > 8 * 1024 * 1024) invalid();
    yield decoder.decode(bytes, {stream:true});
  }
  yield decoder.decode();
}

async function readJSON(response) {
  let text = '';
  for await (const piece of chunks(response.body)) text += piece;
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

export async function requestAI({endpoint, kind, model, key}, action, messages, signal, emit) {
  const native = kind === 'ollama';
  const list = action === 'models';
  const completion = action === 'complete';
  const path = native ? (list ? '/api/tags' : '/api/chat') : (list ? '/models' : '/chat/completions');
  if (!list && !model) throw new AIError('请填写模型名称');
  const timeout = AbortSignal.timeout(list || completion ? 20000 : 180000);
  const options = !completion ? {} : native ? {options:{num_predict:96}} : {max_tokens:96};
  try {
    const response = await fetch(endpointFor(endpoint) + path, {
      method:list ? 'GET' : 'POST', redirect:'error', signal:AbortSignal.any([signal,timeout]),
      headers:{'Content-Type':'application/json', ...(key ? {Authorization:'Bearer ' + key} : {})},
      body:list ? undefined : JSON.stringify({model, messages:wireMessages(messages,native), stream:true,...options}),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new AIError(response.status === 401 || response.status === 403 ? '认证失败，请检查密钥' :
        response.status === 429 ? '请求受限，请稍后重试' : '模型请求失败，请检查地址和模型名称');
    }
    if (list) {
      const result = await readJSON(response);
      const models = native ? result.models : result.data;
      if (!Array.isArray(models)) invalid();
      return models.map(m => native ? m?.name : m?.id)
        .filter(m => typeof m === 'string' && m.length && m.length <= 200).slice(0,1000);
    }
    let size = 0, usage;
    function consume(packet, complete = false) {
      if (packet?.error) invalid();
      const input = native ? packet?.prompt_eval_count : packet?.usage?.prompt_tokens;
      const output = native ? packet?.eval_count : packet?.usage?.completion_tokens;
      if ([input,output].every(n => Number.isSafeInteger(n) && n >= 0)) usage = {input,output};
      const item = native ? packet : packet?.choices?.[0];
      const reason = native ? item?.done_reason : item?.finish_reason;
      if (reason && reason !== 'stop' && !(completion && reason === 'length')) invalid();
      const content = (item?.delta ?? item?.message)?.content;
      if (content) {
        if (typeof content !== 'string' || (size += content.length) > limit) invalid();
        emit(content);
      }
      return complete || (native ? item?.done === true : !!reason);
    }
    let done = false;
    if (!native && response.headers.get('content-type')?.includes('application/json')) {
      done = consume(await readJSON(response), true);
    } else {
      for await (const event of events(response.body, native)) {
        if (!native && event === '[DONE]') { done = true; break; }
        // Compatible providers may append a usage-only event after finish_reason.
        if (consume(json(event))) {
          done = true;
          if (native) break;
        }
      }
    }
    if (!done || !size) invalid();
    return usage;
  } catch (error) {
    if (error instanceof AIError) throw error;
    if (signal.aborted) throw new AIError('已停止');
    if (timeout.aborted) throw new AIError('请求超时，请重试');
    // Provider responses / exception messages can contain credentials or prompt text.
    throw new AIError('连接失败，请检查服务和地址');
  }
}
