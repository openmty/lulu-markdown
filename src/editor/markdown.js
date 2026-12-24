// Standalone preview for the editor component. Keep raw HTML escaped and
// use the same Markdown parser as the editable preview and document exports.
import MarkdownIt from 'markdown-it';

const markdown = new MarkdownIt({html:false, breaks:true});
export function markdownToPreviewHtml(source) {
  return markdown.render(String(source ?? ''));
}
