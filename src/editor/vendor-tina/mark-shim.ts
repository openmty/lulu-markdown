// Shim for `stringify/index.ts`'s `Marks` / `getMarks` (from @tinacms/mdx).
// Copied verbatim from the upstream source, stripped of the type imports.

export type Marks =
  | 'strong'
  | 'emphasis'
  | 'inlineCode'
  | 'delete'
  | 'highlight';

export const getMarks = (content: any): Marks[] => {
  const marks: Marks[] = [];
  const isText =
    content.type === 'text' ||
    (!content.type && typeof content.text === 'string');
  if (!isText) {
    return [];
  }
  if (content.bold) {
    marks.push('strong');
  }
  if (content.italic) {
    marks.push('emphasis');
  }
  if (content.code) {
    marks.push('inlineCode');
  }
  if (content.strikethrough) {
    marks.push('delete');
  }
  if (content.highlight) {
    marks.push('highlight');
  }
  return marks;
};
