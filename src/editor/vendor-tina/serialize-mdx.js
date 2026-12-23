// Adapted from @tinacms/mdx stringify/index.ts, trimmed to the markdown
// path that Lulu MD needs. Converts a Plate value back to a markdown
// string. Returns the string, or the original value when it cannot be
// represented in markdown (e.g. an invalid_markdown node).
import { gfmToMarkdown } from 'mdast-util-gfm';
import { mdxJsxToMarkdown } from 'mdast-util-mdx-jsx';
import { toMarkdown } from 'mdast-util-to-markdown';
import { directiveToMarkdown } from './extensions/tina-shortcodes/to-markdown.js';
import { stringifyProps } from './acorn.js';
import { normalizeMarkWhitespace } from './mark-whitespace.js';

export const serializeMDX = (value, field, imageCallback) => {
  if (!value) return undefined;
  if (typeof value === 'string') {
    throw new Error('Expected an object to stringify, but received a string');
  }
  if (value.children && value.children[0]) {
    if (value.children[0].type === 'invalid_markdown') {
      return value.children[0].value;
    }
  }
  const tree = normalizeMarkWhitespace(rootElement(value, field, imageCallback));
  const res = toTinaMarkdown(tree, field);
  const templatesWithMatchers = (field.templates || []).filter(
    (template) => template && template.match,
  );
  return templatesWithMatchers.reduce(
    (markdown, template) =>
      template.match ? res : markdown,
    res,
  );
};

function rootElement(value, field, imageCallback) {
  const children = (value.children || []).map((child) =>
    plateElementToMdast(child, field, imageCallback),
  );
  return { type: 'root', children };
}

function plateElementToMdast(node, field, imageCallback) {
  switch (node.type) {
    case 'root':
      return rootElement(node, field, imageCallback);
    case 'p':
      return {
        type: 'paragraph',
        children: (node.children || []).map((c) => plateInlineToMdast(c, imageCallback)),
      };
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const depth = Number(node.type.slice(1));
      return {
        type: 'heading',
        depth,
        children: (node.children || []).map((c) => plateInlineToMdast(c, imageCallback)),
      };
    }
    case 'ul':
    case 'ol':
      return {
        type: node.type,
        ordered: node.type === 'ol',
        start: node.start,
        spread: node.spread,
        children: (node.children || []).map((c) => {
          const item = {
            type: 'listItem',
            checked: c.checked === undefined ? null : c.checked,
            spread: c.spread,
            children: [],
          };
          const lic = c.children ? c.children.find((x) => x.type === 'lic') : undefined;
          const contentNodes = lic ? lic.children : c.children;
          (contentNodes || []).forEach((n) => {
            if (n.type === 'code_block') item.children.push(plateCodeBlock(n, imageCallback));
            else if (n.type === 'ul' || n.type === 'ol') item.children.push(plateElementToMdast(n, field, imageCallback));
            else if (n.type === 'blockquote') item.children.push(plateElementToMdast(n, field, imageCallback));
            else item.children.push(plateElementToMdast({ type: 'p', children: [n] }, field, imageCallback));
          });
          return item;
        }),
      };
    case 'blockquote':
      return {
        type: 'blockquote',
        children: (node.children || []).map((c) => plateElementToMdast(c, field, imageCallback)),
      };
    case 'code_block':
      return plateCodeBlock(node, imageCallback);
    case 'hr':
      return { type: 'thematicBreak' };
    case 'table': {
      const rows = (node.children || []).map((row) => ({
        type: 'tableRow',
        children: (row.children || []).map((cell) => ({
          type: 'tableCell',
          align: cell.align,
          children: (cell.children || []).map((c) => plateElementToMdast(c, field, imageCallback)),
        })),
      }));
      return {
        type: 'table',
        align: node.props?.align || undefined,
        children: rows,
      };
    }
    default:
      return { type: 'paragraph', children: [{ type: 'text', value: `[unsupported ${node.type}]` }] };
  }
}

function plateCodeBlock(node, imageCallback) {
  const lang = node.lang || node.meta;
  const lines = (node.children || [])
    .map((line) => {
      if (line.type === 'code_line') {
        return (line.children || []).map((c) => c.text || '').join('');
      }
      return '';
    })
    .join('\n');
  const codeString = node.value !== undefined && node.children ? node.value : lines;
  return {
    type: 'code',
    lang: lang || undefined,
    value: codeString,
    meta: node.meta,
  };
}

function plateInlineToMdast(node, imageCallback) {
  switch (node.type) {
    case 'text':
      return { type: 'text', value: node.text || '' };
    case 'bold':
      return { type: 'strong', children: (node.children || []).map((c) => plateInlineToMdast(c, imageCallback)) };
    case 'italic':
      return { type: 'emphasis', children: (node.children || []).map((c) => plateInlineToMdast(c, imageCallback)) };
    case 'strikethrough':
      return { type: 'delete', children: (node.children || []).map((c) => plateInlineToMdast(c, imageCallback)) };
    case 'underline':
      return { type: 'underline', children: (node.children || []).map((c) => plateInlineToMdast(c, imageCallback)) };
    case 'code':
      return { type: 'inlineCode', value: (node.children || []).map((c) => c.text || '').join('') };
    case 'a':
      return { type: 'link', url: node.url, title: node.title, children: (node.children || []).map((c) => plateInlineToMdast(c, imageCallback)) };
    case 'img':
      return { type: 'image', url: imageCallback ? imageCallback(node.url) : node.url, title: node.title, alt: node.alt };
    case 'mdxJsxTextElement':
      return { type: 'mdxJsxTextElement', name: node.name, attributes: node.attributes || node.props, children: [] };
    case 'mdxJsxFlowElement':
      return { type: 'mdxJsxFlowElement', name: node.name, attributes: node.attributes || node.props, children: [] };
    default:
      return { type: 'text', value: String(node.text || '') };
  }
}

function toTinaMarkdown(tree, field) {
  const handlers = {
    ...gfmToMarkdown(),
    ...mdxJsxToMarkdown().handlers,
    ...directiveToMarkdown().handlers,
  };
  handlers.mdxJsxFlowElement = (node) => stringifyProps(node, handlers);
  handlers.mdxJsxTextElement = (node) => stringifyProps(node, handlers);
  return toMarkdown(tree, {
    extensions: [gfmToMarkdown(), mdxJsxToMarkdown(), directiveToMarkdown()],
    handlers,
  });
}
