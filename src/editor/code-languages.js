import hljs from 'highlight.js';
import { Decoration, ViewPlugin } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';

import { colorRanges } from '../shared/code-style.js';
export { colorRanges };

const preferred = ['java','rust','go','javascript','typescript','shell','bash','c','cpp','csharp','python','xml','html','css','json','sql','yaml','kotlin','swift','php','ruby','powershell'];
export const languages = [...new Set([...preferred, ...hljs.listLanguages().sort()])].map(id =>
  ({id, name: id === 'html' ? 'HTML' : id === 'shell' ? 'Shell' : hljs.getLanguage(id)?.name || id}));
export function normalizedLanguage(lang) {
  const name = lang.toLowerCase();
  if (languages.some(item => item.id === name)) return name;
  return languages.find(item => hljs.getLanguage(item.id) === hljs.getLanguage(name))?.id || name;
}

export function fenceInfo(state, pos) {
  let node = syntaxTree(state).resolve(pos, 1);
  while (node && node.name !== 'FencedCode') node = node.parent;
  if (!node) return;
  const opening = state.doc.lineAt(node.from);
  const match = opening.text.match(/^(\s*(?:`{3,}|~{3,}))\s*(\S*)/);
  if (!match) return;
  return { language: match[2], from:opening.from + match[1].length, to:opening.from + match[0].length };
}

function decorations(view) {
  const {state, viewport} = view;
  const marks = [];
  syntaxTree(state).iterate({from: viewport.from, to: viewport.to, enter(node) {
    if (node.name !== 'FencedCode') return;
    const info = node.node.getChild('CodeInfo');
    const first = state.doc.lineAt(node.from).number + 1;
    const last = state.doc.lineAt(node.to).number - Number(node.node.lastChild?.name === 'CodeMark' && node.node.lastChild.from > node.from);
    const end = Math.min(last, state.doc.lineAt(viewport.to).number);
    for (let i = Math.max(first, state.doc.lineAt(viewport.from).number); i <= end; i++) {
      marks.push(Decoration.line({class:'code-row', attributes:{'data-number':String(i-first+1)}})
        .range(state.doc.line(i).from));
    }
    if (!info) return false;
    const lang = state.sliceDoc(info.from, info.to).split(/\s/)[0].toLowerCase();
    for (const chunk of node.node.getChildren('CodeText')) {
      for (const part of colorRanges(state.sliceDoc(chunk.from, chunk.to), lang)) {
        marks.push(Decoration.mark({class:'syntax-' + part.color}).range(chunk.from + part.from, chunk.from + part.to));
      }
    }
    return false;
  }});
  return Decoration.set(marks, true);
}

export const codeColors = ViewPlugin.fromClass(class {
  constructor(view) { this.colors = decorations(view); }
  update(update) {
    if (update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
      this.colors = decorations(update.view);
    }
  }
}, { decorations: plugin => plugin.colors });
