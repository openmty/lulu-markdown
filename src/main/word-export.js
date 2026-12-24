import { wordFormulas } from './word-formulas.js';
import { codeLines, ink } from '../shared/code-style.js';
// Build native Word paragraphs, tables and image relationships. Some Word
// readers skip the altChunk / MHTML used by html-docx-js entirely.
export async function toWord(tokens, options = {editableMath:true}) {
  const { Document, Packer, Paragraph, TextRun, ImageRun, HeadingLevel,
    ImportedXmlComponent, ExternalHyperlink, Table, TableRow, TableCell, WidthType,
    HeightRule, TableLayoutType, VerticalAlign, BorderStyle } = await import('docx');
  const formulas = await wordFormulas(tokens, ImportedXmlComponent, options);
  const body = [];
  const lists = [];
  let heading, quoting = 0;
  const append = item => body.push(item);
  // A4, with the existing one-inch margins. Widths in Word are in twips.
  const pageWidth = 11906, margin = 1440;
  const contentWidth = pageWidth - 2 * margin;
  let drawingId = 0;

  function picture({ src, width, height, depth }, alt, requested, maxWidth = 600) {
    // Use each occurrence's width, even when several images share the same PNG.
    const target = requested?.endsWith('%') ? maxWidth * parseFloat(requested) / 100 : Number(requested) || width;
    const scale = Math.min(target / width, maxWidth / width, 800 / height);
    const run = new ImageRun({
      type: 'png', data: Buffer.from(src.split(',')[1], 'base64'),
      transformation: { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) },
      altText: { name: alt || '图片', title: alt || '图片', description: alt || '' },
    });
    // docx 9 creates a fresh counter per ImageRun. Word requires a distinct
    // drawing ID per occurrence, even for repeated uses of the same image.
    const drawing = run.root.find(node => node.rootKey === 'w:drawing');
    const inlineDrawing = drawing?.root.find(node => node.rootKey === 'wp:inline');
    const properties = inlineDrawing?.root.find(node => node.rootKey === 'wp:docPr');
    const id = properties?.root.find(node => node.rootKey === '_attr')?.root.id;
    if (id) id.value = ++drawingId;
    // An inline drawing normally sits entirely above the text baseline.
    // Lower it by the measured formula descent, expressed in half-points.
    if (depth) run.properties.push(new ImportedXmlComponent('w:position', {'w:val':String(-Math.round(depth*scale*1.5))}));
    return run;
  }

  function inline(parts, column) {
    const result = [];
    const styles = {};
    let url;
    const add = run => result.push(url ? new ExternalHyperlink({link:url, children:[run]}) : run);
    for (const t of parts) {
      const marks = { strong:'bold', em:'italics', s:'strike' };
      const [key, action] = t.type.split('_');
      if (marks[key]) { styles[marks[key]] = action === 'open'; continue; }
      if (key === 'link') { url = action === 'open' ? t.attrGet('href') : null; continue; }
      if (t.type === 'math') {
        const {equation, image} = formulas.get(t.content);
        // WPS 2019 skips equations wrapped in mc:AlternateContent. Keep native
        // math directly in the paragraph and use drawings only as a fallback.
        if (equation && parts.length === 1 && t.meta.display) {
          const block = new ImportedXmlComponent('m:oMathPara');
          block.push(equation);
          add(block);
        } else if (equation) add(equation);
        else if (image) add(picture(image, t.meta.tex, undefined, column?.maxWidth));
        else add(new TextRun({text:t.content}));
        continue;
      }
      if (t.type === 'image') { add(picture(t.meta, t.content, t.attrGet('width'), column?.maxWidth)); continue; }
      if (t.type === 'html_inline' && /^<\/?(?:u|strong|em|del|mark|sup|sub)>$/i.test(t.content)) {
        const key = t.content.replace(/[<>/]/g,'').toLowerCase();
        const prop = {u:'underline', strong:'bold', em:'italics',del:'strike',mark:'highlight',sup:'superScript',sub:'subScript'}[key];
        if (t.content.startsWith('</')) delete styles[prop];
        else styles[prop] = key === 'u' ? {} : key === 'mark' ? 'yellow' : true;
        continue;
      }
      if (t.type.endsWith('break') || (t.type === 'html_inline' && /^<br/i.test(t.content))) {
        add(new TextRun({break:1}));
        continue;
      }
      add(new TextRun({
        ...(column ? {font:{ascii:'Calibri', hAnsi:'Calibri', eastAsia:'Microsoft YaHei'}, size:22,
          color:'1F2937'} : {}),
        ...styles, ...(column?.header ? {bold:true} : {}), text:t.content, ...(url ? {style:'Hyperlink'} : {}),
        ...(t.type === 'code_inline' ? {font:'Consolas', shading:{ fill:'F1F5F9' }} : {}) }));
    }
    return result;
  }

  function wordTable(rows) {
    // Some readers only consult tblGrid or tcW. Supply matching absolute
    // widths everywhere instead of docx's default 100-twip placeholder grid.
    const weights = rows[0].map((_, i) => {
      let weight = 8;
      for (const row of rows) {
        const text = row[i].parts.map(p => p.content || '').join('');
        weight = Math.max(weight, Math.min(28, text.replace(/[^\x00-\x7F]/g,'xx').length));
      }
      return weight;
    });
    const total = weights.reduce((a,b) => a+b,0);
    const widths = weights.map(n => Math.floor(contentWidth * n / total));
    widths[widths.length-1] += contentWidth - widths.reduce((a,b) => a+b,0);
    const border = {style:BorderStyle.SINGLE, size:5, color:'CBD5E1'};
    const padding = {top:120,bottom:120,left:150,right:150};
    return new Table({
      width:{size:contentWidth,type:WidthType.DXA}, columnWidths:widths,
      layout:TableLayoutType.FIXED, margins:padding,
      borders:{top:border,bottom:border,left:border,right:border,insideHorizontal:border,insideVertical:border},
      rows:rows.map(row => new TableRow({
        tableHeader:row[0].header, height:{rule:HeightRule.ATLEAST,value:540},
        children:row.map(({header,alignment,parts},i) => {
          const maxWidth = Math.max(1, Math.floor((widths[i] - padding.left - padding.right) / 15));
          return new TableCell({
            width:{size:widths[i],type:WidthType.DXA}, verticalAlign:VerticalAlign.CENTER,
            shading:header ? {fill:'EAF0FA'} : undefined,
            children:[new Paragraph({
              children:inline(parts,{header,maxWidth}), alignment,
              spacing:{before:0,after:0,line:288}, keepNext:header,
            })],
          });
        }),
      })),
    });
  }

  let rows;
  for (const t of tokens) {
    if (t.type === 'table_open') { rows = []; continue; }
    if (rows) {
      if (t.type === 'tr_open') rows.push([]);
      if (t.type === 'th_open' || t.type === 'td_open') {
        const alignment = t.attrGet('style')?.match(/text-align:\s*(left|right|center)/)?.[1] || 'left';
        rows.at(-1).push({header:t.type === 'th_open', alignment, parts:[]});
      }
      if (t.type === 'inline') rows.at(-1).at(-1).parts.push(...(t.children || []));
      if (t.type === 'table_close') {
        if (rows.length) append(wordTable(rows));
        rows = null;
      }
      continue;
    }
    switch (t.type) {
      case 'heading_open': heading = HeadingLevel['HEADING_' + t.tag[1]]; break;
      case 'heading_close': heading = undefined; break;
      case 'blockquote_open': quoting++; break;
      case 'blockquote_close': quoting--; break;
      case 'bullet_list_open': lists.push({}); break;
      case 'ordered_list_open': lists.push({n: Number(t.attrGet('start')) || 1}); break;
      case 'ordered_list_close': case 'bullet_list_close': lists.pop(); break;
      case 'list_item_open': lists.at(-1).pending = true; break;
      case 'inline': {
        const list = lists.at(-1);
        const children = inline(t.children);
        if (list?.pending) {
          children.unshift(new TextRun(list.n ? list.n++ + '.  ' : '•  '));
          list.pending = false;
        }
        const display = t.children.length === 1 && t.children[0].type === 'math' && t.children[0].meta.display;
        const image = t.children.some(child => child.type === 'image');
        append(new Paragraph({children, heading, alignment:display ? 'center' : undefined,
          indent:{left:(lists.length + quoting) * 320},
          spacing:display ? {before:160,after:160} : {before:image ? 120 : 0,after:120}}));
        break;
      }
      case 'html_block':
        // In WPS an inline diagram with no top gap can paint over the bottom
        // border of the preceding table.
        if (t.meta?.src) append(new Paragraph({
          children:[picture(t.meta, 'Mermaid 图表')], spacing:{before:160,after:120},
        }));
        break;
      case 'code_block': case 'fence':
        // Paragraph boundaries survive readers that collapse soft line breaks.
        // Use a hanging indent so wrapped continuations stay under the code.
        codeLines(t).forEach((runs,i) => {
          const style = {font:'Consolas', size:19};
          append(new Paragraph({
            shading:{fill:'F1F5F9'}, spacing:{after:0, before:0, line:300},
            indent:{left:780, hanging:720}, wordWrap:true,
            children:[
              new TextRun({...style, text:String(i+1).padStart(4) + '  ', color:'64748B'}),
              ...runs.map(run => new TextRun({...style, text:run.text, color:ink[run.color]})),
            ],
          }));
        });
        break;
      case 'hr': append(new Paragraph({thematicBreak:true})); break;
    }
  }
  const doc = new Document({sections:[{
    properties:{page:{size:{width:pageWidth,height:16838},margin:{left:margin,right:margin}}},
    children:body,
  }]});
  if (options.editableMath && formulas.size) {
    const math = new ImportedXmlComponent('m:mathPr');
    math.push(new ImportedXmlComponent('m:mathFont', {'m:val':'Cambria Math'}));
    doc.Settings.addChildElement(math);
  }
  return Packer.toBuffer(doc);
}
