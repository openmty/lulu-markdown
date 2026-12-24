// Markdown code editor: a CodeMirror 6 surface with markdown syntax
// highlighting, that bridges between the raw markdown string (the value
// the host app works in) and the TinaCMS Plate value (the shape the
// preview pipeline works in).
//
// API:
//   createMarkdownCodeEditor({ value, onChange, onReady, onTinaValue,
//                             readOnly, field, imageCallback, container })
//
// Returns a handle: { view, getValue, setValue, insertBlock,
//                     wrapSelection, focus, destroy }.

import { EditorView, basicSetup } from 'codemirror';
import { Compartment, EditorState, StateEffect, StateField } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { indentWithTab, undo, redo, isolateHistory } from '@codemirror/commands';
import { markdownEdit } from './markdown-commands.js';
import { codeColors, fenceInfo } from './code-languages.js';
import { sourceTable, editSourceTable } from './table-commands.js';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { t } from '../shared/i18n.js';
import { keymap, Decoration } from '@codemirror/view';
// parseMDX / serializeMDX are used for the Tina-bridge value that
// `onTinaValue` exposes. They are pulled in lazily so a failure in the
// vendor pipeline never blanks the CodeMirror surface.
// LULU_FIELD is the minimal TinaCMS rich-text field shape that
// parseMDX expects; we use it here to keep the module self-contained.
import { LULU_FIELD } from './vendor-tina/rich-text-field.js';

const markImages = StateEffect.define();
const imageMarks = StateField.define({
  create: () => Decoration.none,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(markImages)) return Decoration.set(effect.value.map(pos =>
        Decoration.line({class:'missing-image'}).range(pos)), true);
    }
    return tr.docChanged ? Decoration.none : value;
  },
  provide: field => EditorView.decorations.from(field),
});

// Theme variables change in place, without reconstructing the editor or its undo history.
const markdownStyle = HighlightStyle.define([
  {tag:[tags.meta,tags.comment], color:'var(--text-muted, #536580)'},
  {tag:[tags.heading,tags.strong], fontWeight:'bold'},
  {tag:tags.emphasis, fontStyle:'italic'},
  {tag:tags.strikethrough, textDecoration:'line-through'},
  {tag:tags.link, textDecoration:'underline'},
  {tag:[tags.url,tags.labelName,tags.contentSeparator,tags.keyword,tags.atom], color:'var(--accent, #2563eb)'},
  {tag:tags.string, color:'light-dark(#006446,#75f2bf)'},
  {tag:tags.invalid, color:'var(--error, #dc2626)'},
]);

function editorPhrases() {
  return EditorState.phrases.of({
    'Fold line':t('折叠行'), 'Unfold line':t('展开行'), unfold:t('展开行'),
    'folded code':t('已折叠的代码'), 'Folded lines':t('已折叠行'), 'Unfolded lines':t('已展开行'),
    to:t('至'), close:t('关闭'),
  });
}

const baseTheme = EditorView.theme({
  '&': { height: '100%', fontSize: '14px', outline: 'none' },
  '&.cm-editor': { height: '100%' },
  '&.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  },
  '.cm-content': { padding: '16px 20px', lineHeight: 1.7, minHeight: '100%' },
  '.cm-gutters': { borderRight: 'none' },
  '.cm-line': { padding: '0 4px' },
  '.cm-cursor': { borderLeftWidth: '2px' },
  '.cm-selectionBackground': {
    background: 'var(--accent-soft,rgba(37,99,235,.16)) !important',
  },
  '.cm-focused .cm-selectionBackground': {
    background: 'color-mix(in srgb,var(--accent,#2563eb) 24%,transparent) !important',
  },
});

export function createMarkdownCodeEditor({
  value,
  onChange,
  onReady,
  onTinaValue,
  readOnly = false,
  field,
  imageCallback,
  container,
}) {
  const tinaField = field || LULU_FIELD;
  const cb = imageCallback || ((url) => url);

  let tinaTimer = null;
  let currentSource = value || '';
  let lastTinaValue = null;

  // Lazy Tina-bridge loader: parseMDX and serializeMDX are large; pull
  // them in only when the host actually asks for the Tina value so a
  // failure in the vendor pipeline can never blank the CodeMirror view.
  let tinaLoaderPromise = null;
  const getTinaBridge = () => {
    if (!tinaLoaderPromise) {
      tinaLoaderPromise = Promise.all([
        import('./vendor-tina/parse-mdx.js'),
        import('./vendor-tina/serialize-mdx.js'),
      ]).then(([p, s]) => ({ parse: p.parseMDX, serialize: s.serializeMDX }));
    }
    return tinaLoaderPromise;
  };

  const pushTinaValue = () => {
    if (!onTinaValue) return;
    getTinaBridge().then((bridge) => {
      try {
        lastTinaValue = bridge.parse(currentSource, tinaField, cb);
        onTinaValue(lastTinaValue);
      } catch {
        onTinaValue(null);
      }
    }).catch(() => onTinaValue(null));
  };
  const scheduleTinaValue = () => {
    if (!onTinaValue) return;
    clearTimeout(tinaTimer);
    tinaTimer = setTimeout(pushTinaValue, 120);
  };

  const language = new Compartment();
  const extensions = [
    language.of(editorPhrases()),
    syntaxHighlighting(markdownStyle),
    baseTheme,
    basicSetup,
    markdown(),
    codeColors,
    imageMarks,
    // Keep the active selection visible over line backgrounds (code and image diagnostics).
    EditorView.decorations.compute(['selection','doc'], state => {
      const {from,to} = state.selection.main;
      return from >= to ? Decoration.none :
        Decoration.set([Decoration.mark({class:'selected-source'}).range(from,to)]);
    }),
    keymap.of([indentWithTab]),
    EditorView.lineWrapping,
    EditorView.updateListener.of((update) => {
      if (update.docChanged || update.selectionSet) {
        document.dispatchEvent(new Event('lulu-editor-context'));
      }
      if (update.docChanged) {
        currentSource = update.state.doc.toString();
        onChange?.(currentSource);
        scheduleTinaValue();
      }
    }),
    ...(readOnly ? [EditorView.editable.of(false)] : []),
  ];

  const view = new EditorView({
    parent: container,
    state: EditorState.create({ doc: currentSource, extensions }),
  });

  const updateLanguage = () => view.dispatch({effects:language.reconfigure(editorPhrases())});
  document.addEventListener('lulu-language', updateLanguage);
  const handle = {
    view,
    selection() {
      const {from, to} = view.state.selection.main;
      return {from, to};
    },
    reveal({from, to}) {
      const clamp = n => Math.min(view.state.doc.length, Math.max(0, n));
      view.dispatch({selection:{anchor:clamp(from), head:clamp(to)},
        effects:EditorView.scrollIntoView(clamp(from), {y:'center'})});
      view.focus();
    },
    markMissing(lines, active) {
      const doc = view.state.doc;
      const positions = [...new Set(lines.filter(n => n > 0 && n <= doc.lines).map(n => doc.line(n).from))];
      view.dispatch({effects:markImages.of(positions)});
      if (active && active.line <= doc.lines) {
        const {from, text} = doc.line(active.line);
        // Never select unrelated prose or table delimiters for deletion.
        const matches = [...text.matchAll(/!\[[^\]\n]*\]\((?:[^()\n]|\([^()\n]*\))*\)|<img\b[^>]*>/gi)];
        const image = matches.find(m => m[0].replace(/\\/g,'/').replace(/ /g,'%20').includes(active.src));
        const start = from + (image?.index || 0);
        this.reveal({from:start, to:start + (image?.[0].length || 0)});
      }
    },
    context() {
      const { from, to } = view.state.selection.main;
      const line = view.state.doc.lineAt(from);
      const state = { text: view.state.sliceDoc(from, to), block: 'p' };
      const marks = { StrongEmphasis: 'bold', Emphasis: 'italic', Strikethrough: 'strike',
        InlineCode: 'inline', Link: 'link' };
      const blocks = { BulletList: 'ul', OrderedList: 'ol', Blockquote: 'quote', FencedCode: 'code' };
      for (let node = syntaxTree(view.state).resolveInner(from, 1); node; node = node.parent) {
        if (marks[node.name]) state[marks[node.name]] = true;
        if (blocks[node.name]) state.block = blocks[node.name];
        if (/^ATXHeading[1-6]$/.test(node.name)) state.block = 'h' + node.name.at(-1);
      }
      if (/^\s*[-+*] \[[ xX]\] /.test(line.text)) state.block = 'task';
      const fence = fenceInfo(view.state, from);
      if (fence) state.language = fence.language;
      else {
        const table = sourceTable(view.state.doc, from);
        if (table) state.table = { row:table.row, col:table.col, columns:table.separator.length };
      }
      return state;
    },
    execute(kind, data) {
      view.focus();
      if (kind === 'undo') return undo(view);
      if (kind === 'redo') return redo(view);
      const { from, to } = view.state.selection.main;
      let change;
      if (kind === 'language') {
        const fence = fenceInfo(view.state, from);
        if (!fence) return;
        change = {changes:{from:fence.from, to:fence.to, insert:data}};
      } else if (kind === 'editTable') {
        const table = sourceTable(view.state.doc, from);
        if (table) change = editSourceTable(table, data);
      } else change = markdownEdit(view.state.doc.toString(), from, to, kind, data);
      if (change) view.dispatch({ ...change, scrollIntoView: true, annotations: isolateHistory.of('full') });
    },
    getValue: () => view.state.doc.toString(),
    replaceRange({from,to}, insert) {
      view.dispatch({changes:{from,to,insert}, selection:{anchor:from, head:from+insert.length},
        scrollIntoView:true, annotations:isolateHistory.of('full')});
      view.focus();
    },
    setValue: (text) =>
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
      }),
    insertBlock: (block) => {
      const { state } = view;
      const { from, to } = state.selection.main;
      view.dispatch({
        changes: { from, to, insert: block },
        selection: { anchor: from + block.length },
      });
    },
    wrapSelection: (before, after) => {
      const { state } = view;
      const { from, to } = state.selection.main;
      const selected = state.sliceDoc(from, to);
      view.dispatch({
        changes: [{ from, to, insert: before + selected + after }],
        selection: {
          anchor: from + before.length,
          head: from + before.length + selected.length,
        },
      });
    },
    focus: () => view.focus(),
    destroy() {
      clearTimeout(tinaTimer);
      document.removeEventListener('lulu-language', updateLanguage);
      view.destroy();
    },
    getTinaValue: () => lastTinaValue,
    serializeTina: () => {
      if (!lastTinaValue) return '';
      return getTinaBridge().then((b) => {
        try { return b.serialize(lastTinaValue, tinaField); }
        catch { return ''; }
      }).catch(() => '');
    },
  };

  pushTinaValue();
  onReady?.(handle);
  return handle;
}
