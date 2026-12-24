// Separate provider-supplied reasoning from editable output. Only recognize
// leading <think> blocks so literal examples in Markdown remain ordinary text.
export function answerStream(write) {
  let prefix = '', inside = false, started = false, tagged = false;

  function content(text) {
    if (started) return write(text,'answer');
    prefix += text;
    while (prefix) {
      if (inside) {
        const end = prefix.search(/<\/think>/i);
        if (end === -1) {
          // Keep only a suffix that could be a split closing delimiter.
          const tail = prefix.lastIndexOf('<');
          const cut = tail >= 0 && '</think>'.startsWith(prefix.slice(tail).toLowerCase()) ? tail : prefix.length;
          if (cut) write(prefix.slice(0,cut),'thinking');
          prefix = prefix.slice(cut);
          return;
        }
        if (end) write(prefix.slice(0,end),'thinking');
        prefix = prefix.slice(end+8);
        inside = false;
        tagged = true;
      } else {
        const lead = prefix.trimStart();
        if (!lead || (lead.length < 7 && '<think>'.startsWith(lead.toLowerCase()))) return;
        if (/^<think>/i.test(lead)) {
          prefix = lead.slice(7);
          inside = true;
        } else {
          started = true;
          write(tagged ? lead : prefix,'answer');
          prefix = '';
        }
      }
    }
  }

  function thinking(value) {
    if (typeof value === 'string' && value) write(value,'thinking');
    else if (Array.isArray(value)) {
      for (const item of value) thinking(typeof item === 'string' ? item : item?.text ?? item?.summary);
    }
  }

  return {
    push(delta) {
      if (!delta) return;
      thinking(delta.reasoning_content || delta.thinking || delta.reasoning || delta.reasoning_text ||
        delta.reasoning_summary || delta.think || delta.reasoning_details);
      const body = delta.content;
      if (typeof body === 'string') content(body);
      else if (Array.isArray(body)) {
        for (const item of body) {
          if (['thinking','reasoning','reasoning_content','reasoning_text','reasoning_summary','summary_text'].includes(item?.type)) {
            thinking(item.thinking ?? item.text ?? item.summary);
          } else if (['text','output_text'].includes(item?.type) && typeof item.text === 'string') content(item.text);
        }
      } else if (body != null) throw new TypeError('Invalid content');
    },
    end() {
      if (!inside && prefix.trim()) write(prefix,'answer');
      return !inside;
    },
  };
}
