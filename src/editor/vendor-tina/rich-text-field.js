// Minimal TinaCMS RichTextField for Lulu MD.
//
// The TinaCMS admin app passes a field object with `parser` and `templates`.
// Lulu MD only needs the markdown pipeline, so the default field uses the
// legacy mdast path (no `parser: { type: 'markdown' }`).
//
// See @tinacms/mdx parse/index.ts for the full field shape.
export const LULU_FIELD = {
  name: 'body',
  type: 'rich-text',
  // `templates: []` keeps the shortcode / tinaDirective path dormant.
  templates: [],
};

export function richTextField(overrides = {}) {
  return { ...LULU_FIELD, ...overrides };
}
