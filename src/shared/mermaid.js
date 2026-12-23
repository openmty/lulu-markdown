// Mermaid computes further colors at initialization, so provide concrete RGB
// values rather than CSS custom properties.
function tint(base, accent, ratio) {
  return '#' + [1,3,5].map(i => {
    const from = parseInt(base.slice(i,i+2),16);
    const to = parseInt(accent.slice(i,i+2),16);
    return Math.round(from + (to-from)*ratio).toString(16).padStart(2,'0');
  }).join('');
}

function diagramPalette(theme) {
  // The print window has no editor theme and always uses white paper.
  if (!theme) return {
    dark:false, background:'#ffffff', text:'#30295c', line:'#657ba3',
    cluster:'#f8faff', border:'#c9d7ee',
    primary:'#f1efff', stroke:'#a092e9',
    start:'#e6f1ff', startStroke:'#6097ef', startText:'#194b92',
    end:'#dff8f1', endStroke:'#37af99', endText:'#075f54',
  };
  const {dark, colors} = theme;
  const background = colors['--panel'];
  const text = colors['--text'];
  const accent = colors['--accent'];
  const secondary = tint(dark ? '#cb9aff' : '#8662d4', accent, .24);
  const success = tint(dark ? '#50e1b5' : '#0a957d', accent, .25);
  const fill = color => tint(background, color, dark ? .19 : .105);
  const stroke = color => tint(background, color, dark ? .82 : .72);
  return {
    dark, background, text, line:colors['--text-muted'],
    cluster:colors['--panel-alt'], border:tint(colors['--border'],accent,.28),
    primary:fill(secondary), stroke:stroke(secondary),
    start:fill(accent), startStroke:stroke(accent), startText:tint(text,accent,.34),
    end:fill(success), endStroke:stroke(success), endText:tint(text,success,.34),
  };
}

// Use the same font and SVG layout for the editor and the export window.
// HTML labels inherit the editor's paragraph line-height after measurement.
export function mermaidOptions(theme) {
  const p = diagramPalette(theme);
  const fontFamily = 'Segoe UI, PingFang SC, Microsoft YaHei, Arial, sans-serif';
  return {
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    theme: 'base',
    fontFamily,
    htmlLabels: false,
    flowchart: {
      htmlLabels: false, padding: 30, diagramPadding: 12, rankSpacing: 40,
    },
    themeVariables: {
      fontFamily, fontSize: '16px',
      darkMode:p.dark, background:p.background, textColor:p.text, titleColor:p.text,
      primaryColor:p.primary, primaryBorderColor:p.stroke, primaryTextColor:p.text,
      secondaryColor:p.start, secondaryBorderColor:p.startStroke, secondaryTextColor:p.text,
      tertiaryColor:p.end, tertiaryBorderColor:p.endStroke, tertiaryTextColor:p.text,
      lineColor:p.line, arrowheadColor:p.line, edgeLabelBackground:p.background,
      clusterBkg:p.cluster, clusterBorder:p.border, nodeTextColor:p.text,
      actorBkg:p.start, actorBorder:p.startStroke, actorTextColor:p.text, actorLineColor:p.line,
      signalColor:p.line, signalTextColor:p.text, labelTextColor:p.text, loopTextColor:p.text,
      noteBkgColor:p.end, noteBorderColor:p.endStroke, noteTextColor:p.text,
      activationBkgColor:p.primary, activationBorderColor:p.stroke,
    },
    themeCSS: `
      .node.default .label-container { stroke-width: 1.5px; }
      .node.default rect.label-container[rx="5"] { rx: 9px; ry: 9px; }
      .node.default .label text { font-weight: 500; }
      .edgeLabel .label rect { opacity: 1; fill: ${p.background}; stroke: ${p.background}; stroke-width: 5px; }
      .node.lulu-start .label-container { fill: ${p.start}; stroke: ${p.startStroke}; }
      .node.lulu-start .label text { fill: ${p.startText}; }
      .node.lulu-end .label-container { fill: ${p.end}; stroke: ${p.endStroke}; }
      .node.lulu-end .label text { fill: ${p.endText}; }
    `,
  };
}

// Runs in both Chromium contexts. Mermaid emits LS-/LE- classes for the
// source and target of each edge. Infer endpoints independently of DOM order.
export function styleFlowchart(svg) {
  const sources = new Set();
  const targets = new Set();
  for (const edge of svg.querySelectorAll('.flowchart-link')) {
    for (const name of edge.classList) {
      if (name.startsWith('LS-')) sources.add(name.slice(3));
      if (name.startsWith('LE-')) targets.add(name.slice(3));
    }
  }
  for (const node of svg.querySelectorAll('.node.default[data-id]')) {
    const id = node.getAttribute('data-id');
    if (sources.has(id) && !targets.has(id)) node.classList.add('lulu-start');
    if (targets.has(id) && !sources.has(id)) node.classList.add('lulu-end');
  }
}
