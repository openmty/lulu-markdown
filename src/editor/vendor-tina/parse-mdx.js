// Adapted from @tinacms/mdx (parse/index.ts), trimmed to the markdown
// pipeline that Lulu MD needs. Runs in the browser via the esbuild bundle.
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';
import { remark } from 'remark';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import { tinaDirective } from './extensions/tina-shortcodes/extension.js';
import { directiveFromMarkdown } from './extensions/tina-shortcodes/from-markdown.js';
import { parseShortcode } from './parseShortcode.js';
import { remarkToSlate, sanitizeUrl, RichTextParseError } from './remarkToPlate.js';
import { invalidMarkdown, MDX_PARSE_ERROR_MSG } from './error.js';

function toLineFeeds(value) {
  return String(value || '').replace(/\r\n/g, '\n');
}

export function mdxToAst(value) {
  return remark().use(remarkMdx).use(remarkGfm).parse(value);
}

export function markdownToAst(value, field) {
  const patterns = [];
  (field.templates || []).forEach((template) => {
    if (typeof template === 'string') return;
    if (template && template.match) {
      patterns.push({
        ...template.match,
        name: (template.match && template.match.name) || template.name,
        templateName: template.name,
        type:
          template.fields &&
          template.fields.find((f) => f.name === 'children')
            ? 'block'
            : 'leaf',
      });
    }
  });
  return fromMarkdown(value, {
    extensions: [gfm(), tinaDirective(patterns)],
    mdastExtensions: [gfmFromMarkdown(), directiveFromMarkdown],
  });
}

/**
 * Parse a markdown string into the TinaCMS Slate/Plate value shape.
 * `field` is a minimal RichTextField (see rich-text-field.js).
 * Returns { type: 'root', children: [...] } — never throws; bad input
 * yields an `invalid_markdown` node with the raw text preserved in .value.
 */
export function parseMDX(value, field, imageCallback) {
  if (!value) return { type: 'root', children: [] };
  const source = toLineFeeds(value);
  let preprocessedString = source;
  const templatesWithMatchers = (field.templates || []).filter(
    (template) => template && template.match,
  );
  templatesWithMatchers.forEach((template) => {
    if (typeof template === 'string') {
      throw new Error('Global templates are not supported');
    }
    if (preprocessedString) {
      preprocessedString = parseShortcode(preprocessedString, template);
    }
  });
  const tree = mdxToAst(preprocessedString);
  if (tree) {
    return sanitizeTree(remarkToSlate(tree, field, imageCallback, source));
  }
  return { type: 'root', children: [] };
}

/** Recursively sanitize URLs on link/image nodes (browser build, no next.js). */
function sanitizeTree(node) {
  if (Array.isArray(node)) {
    return node.map(sanitizeTree);
  }
  if (!node || typeof node !== 'object') return node;
  const next = { ...node };
  if ((next.type === 'a' || next.type === 'img') && typeof next.url === 'string') {
    next.url = sanitizeUrl(next.url);
  }
  return next;
}

export function parseErrorTree(message, rawValue, position) {
  return invalidMarkdown(new RichTextParseError(message, position), rawValue);
}

export const replaceAll = (str, target, value) => String(str).replace(new RegExp(target,'g'), value);
