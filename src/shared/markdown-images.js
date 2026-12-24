// File and workspace paths are OS strings. The Markdown destination is
// already a URL, so only encode the base path before resolving it.
export function previewImageUrl(src, sourcePath, workspace) {
  function base(path) {
    const normalized = path.replace(/\\/g,'/');
    const encoded = encodeURI(normalized).replace(/[#?]/g,encodeURIComponent);
    return (normalized.startsWith('//') ? 'file:' : normalized.startsWith('/') ? 'file://' : 'file:///') + encoded;
  }
  if (workspace && /^\/[^/]/.test(src)) return new URL(src.slice(1),base(workspace.replace(/[\\/]$/,'') + '/')).href;
  return new URL(/^[a-z]:\//i.test(src) ? 'file:///' + src : src, base(sourcePath)).href;
}

// The editor stores one width and lets the browser preserve the image ratio.
export function imageWidth(value) {
  const match = value?.trim().match(/^(\d+(?:\.\d+)?)(px|%)?$/i);
  if (!match || Number(match[1]) <= 0) return '';
  if (match[2] === '%') return Math.min(100, Number(match[1])) + '%';
  return String(Math.max(1, Math.min(32768, Math.round(Number(match[1])))));
}

// Accept common pasted paths with backslashes or unescaped spaces, and
// convert HTML images to ordinary tokens without trusting arbitrary HTML.
export function imageSyntax(md) {
  md.inline.ruler.before('image', 'desktop-image', (state, silent) => {
    const at = state.pos;
    if (!['!', '<'].includes(state.src[at])) return false;
    const text = state.src.slice(at, state.posMax);
    let src, alt, title, width, length;
    const html = text.match(/^<img\s+((?:[^>"']|"[^"]*"|'[^']*')*)>/i);
    if (html) {
      // Parse quoted values as a whole. Only allow image metadata and a
      // numeric width through, never arbitrary styles or event attributes.
      const attrs = Object.create(null);
      for (const m of html[1].replace(/\/\s*$/, '').matchAll(/(?:^|\s)([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
        attrs[m[1].toLowerCase()] = md.utils.unescapeAll(m[2] ?? m[3] ?? m[4]);
      }
      src = attrs.src;
      alt = attrs.alt || '';
      title = attrs.title;
      const css = attrs.style?.match(/(?:^|;)\s*width\s*:\s*([^;]+)/i);
      width = imageWidth(css?.[1]) || imageWidth(attrs.width);
      length = html[0].length;
    } else {
      const m = text.match(/^!\[([^\]\n]*)\]\(\s*(<[^>\n]+>|(?:[^()\n]|\([^()\n]*\))+)\s*\)/);
      if (!m) return false;
      const path = m[2].trim();
      const caption = path.match(/\s+(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')$/);
      if (caption) title = md.utils.unescapeAll(caption[1] ?? caption[2]);
      src = (caption ? path.slice(0, caption.index) : path).replace(/^<(.+)>$/, '$1');
      if (!/[\\\s]/.test(src) && !/^(file:|data:image\/)/i.test(src)) return false;
      alt = m[1];
      length = m[0].length;
    }
    if (!src || /^(?!https?:|file:|data:image\/(?:png|gif|jpe?g|svg\+xml|webp|bmp);base64,|[a-z]:[\\/])[a-z][\w+.-]*:/i.test(src)) return false;
    if (!silent) {
      const token = state.push('image', 'img', 0);
      token.attrs = [['src',src.replace(/\\/g, '/').replace(/ /g, '%20')], ['alt',alt]];
      if (width) token.attrSet('width', width);
      if (title) token.attrSet('title', title);
      token.content = alt;
      token.children = [Object.assign(new state.Token('text', '', 0), { content: alt })];
    }
    state.pos += length;
    return true;
  });
}
