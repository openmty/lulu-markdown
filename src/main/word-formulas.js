import { t } from '../shared/i18n.js';
import { mml2omml } from 'mathml2omml';
import { typeset } from '../shared/formulas.js';
import { bounded } from '../shared/render-timeout.js';

function nativeMath(formula, ImportedXmlComponent) {
  const markup = typeset(formula, 'mathml');
  const math = markup.match(/<math\b[\s\S]*?<\/math>/)[0]
    .replace(/<annotation\b[\s\S]*?<\/annotation>/g,'');
  // mathml2omml decodes entities before writing m:t. Keep comparisons such as
  // a < b escaped until the XML importer has read the equation.
  const xml = mml2omml(math.replace(/&(?=lt;|gt;|amp;|quot;|apos;)/g, '&amp;'))
    .replace(/<m:sty m:val="undefined"\s*\/>/g,'');
  if (!/<m:t\b[^>]*>[^<]+/.test(xml) || xml.includes('"undefined"')) throw Error('Incomplete equation');
  const equation = ImportedXmlComponent.fromXmlString(xml).root[0];
  if (equation?.rootKey !== 'm:oMath') throw Error('Invalid equation');
  // OMML runs require math properties before Word properties. The converter
  // sometimes reverses these, and often omits the run font altogether.
  function normalize(node) {
    if (node.rootKey === 'm:r') {
      const props = node.root.find(child => child.rootKey === 'w:rPr') || new ImportedXmlComponent('w:rPr');
      props.root.unshift(new ImportedXmlComponent('w:rFonts', {
        'w:ascii':'Cambria Math', 'w:hAnsi':'Cambria Math', 'w:cs':'Cambria Math',
      }));
      node.root = node.root.filter(child => child !== props);
      node.root.splice(node.root[0]?.rootKey === 'm:rPr' ? 1 : 0, 0, props);
      return;
    }
    for (const [index, child] of node.root.entries()) {
      if (!(child instanceof ImportedXmlComponent)) continue;
      // A structured integrand can be emitted just outside the operator,
      // leaving a visible empty operand box in WPS.
      if (child.rootKey === 'm:nary') {
        const operand = child.root.find(item => item.rootKey === 'm:e');
        const next = node.root[index+1];
        if (operand?.root.length === 0 && ['m:sSup','m:sSub','m:sSubSup','m:f','m:rad','m:d'].includes(next?.rootKey)) {
          operand.push(next);
          node.root.splice(index+1, 1);
        }
      }
      normalize(child);
    }
  }
  normalize(equation);
  return equation;
}

// Measure in CSS pixels, capture at triple size, then embed at document size
// regardless of the desktop DPI. The window is shared by all distinct formulas.
async function captureMath(win, entries, report) {
  for (const [index, entry] of entries.entries()) {
    report(61 + Math.floor(25 * index / entries.length), t('正在排版公式') + ' ' + (index+1) + ' / ' + entries.length);
    const {width,height,scale,depth} = await bounded(win.webContents.executeJavaScript(`(async () => {
      const previous = document.querySelector('.active');
      if (previous) previous.classList.remove('active');
      const el = document.body.children[${index}];
      el.classList.add('active');
      const box = el.getBoundingClientRect();
      const base = el.querySelector('.baseline');
      const depth = base ? (box.bottom - base.getBoundingClientRect().top) / 3 : 0;
      const zoom = Math.min(1, (innerWidth-2)/box.width, (innerHeight-2)/box.height);
      el.style.transform = 'scale(' + zoom + ')';
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return {width:Math.ceil(box.width*zoom), height:Math.ceil(box.height*zoom), scale:zoom*3,depth};
    })()`));
    const bitmap = await bounded(win.webContents.capturePage({x:0,y:0,width,height}, {stayHidden:true}));
    if (bitmap.isEmpty()) throw Error(t('公式渲染失败，请尝试导出可编辑公式'));
    entry.image = {src:bitmap.toDataURL(), width:width/scale, height:height/scale, depth};
  }
}

export async function wordFormulas(tokens, ImportedXmlComponent, {editableMath, render, mathCss, report}) {
  const formulas = new Map();
  for (const token of tokens) {
    for (const part of token.children || []) {
      if (part.type !== 'math' || formulas.has(part.content)) continue;
      const entry = {};
      formulas.set(part.content, entry);
      if (editableMath) {
        try { entry.equation = nativeMath(part.meta, ImportedXmlComponent); continue; }
        catch { /* Preserve unsupported Word notation using the PDF rendering. */ }
      }
      if (!render) continue;
      try {
        entry.html = typeset(part.meta,'html');
        if (!part.meta.display) entry.html += '<i class="baseline"></i>';
      }
      catch { /* Show invalid input literally, just like the editor. */ }
    }
  }
  const images = Array.from(formulas.values()).filter(entry => entry.html);
  if (images.length) {
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' file:; font-src file:">
      <link rel="stylesheet" href="${mathCss}">
      <style>
        body { margin:0; background:white; color:#172033; overflow:hidden; }
        .formula { position:absolute; left:0; top:0; width:max-content; padding:3px 5px;
          white-space:nowrap; font-size:42px; visibility:hidden; transform-origin:top left; }
        .baseline { display:inline-block; width:0; height:0; vertical-align:baseline; }
        .active { visibility:visible; }
        .katex-display { margin:0; }
      </style></head><body>` + images.map(e => '<div class="formula">'+e.html+'</div>').join('') + '</body></html>';
    await render(html, 1850, 1100, win => captureMath(win,images,report));
  }
  return formulas;
}
