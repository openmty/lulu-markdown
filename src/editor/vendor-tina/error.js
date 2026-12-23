// Minimal error helpers for the Lulu MD parse pipeline.
import { RichTextParseError } from './remarkToPlate.js';

export const MDX_PARSE_ERROR_MSG =
  'TinaCMS supports a stricter version of markdown and a subset of MDX. https://tina.io/docs/r/what-is-markdown';

export { RichTextParseError };

export function invalidMarkdown(e, value) {
  const extra = {};
  if (e.position && Object.keys(e.position).length) extra.position = e.position;
  return {
    type: 'root',
    children: [
      {
        type: 'invalid_markdown',
        value: String(value || ''),
        message: e.message || `Error parsing markdown ${MDX_PARSE_ERROR_MSG}`,
        children: [{ type: 'text', text: '' }],
        ...extra,
      },
    ],
  };
}
