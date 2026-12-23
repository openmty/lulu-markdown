// Shared esbuild alias map for bundling the @lulu/markdown-editor module.
// Exported so build-app.mjs, build-editor.mjs, and test harnesses all use
// the same path mappings.
import path from 'node:path';

export function editorAlias(rootDir) {
  const nm = path.resolve(rootDir, 'node_modules');
  return {
    'micromark-util-symbol/codes': nm + '/micromark-util-symbol/lib/codes.js',
    'micromark-util-symbol/types': nm + '/micromark-util-symbol/lib/types.js',
    'micromark-util-symbol/constants': nm + '/micromark-util-symbol/lib/constants.js',
    'micromark-util-symbol/values': nm + '/micromark-util-symbol/lib/values.js',
    'mdast-util-to-markdown/lib/util/check-quote': nm + '/mdast-util-to-markdown/lib/util/check-quote.js',
    'mdast-util-to-markdown/lib/util/container-flow': nm + '/mdast-util-to-markdown/lib/util/container-flow.js',
    'mdast-util-to-markdown/lib/util/container-phrasing': nm + '/mdast-util-to-markdown/lib/util/container-phrasing.js',
    'mdast-util-to-markdown/lib/util/track': nm + '/mdast-util-to-markdown/lib/util/track.js',
    'mdast-util-to-markdown/lib/handle/text': nm + '/mdast-util-to-markdown/lib/handle/text.js',
    'mdast-util-directive/lib': nm + '/mdast-util-directive/lib/index.js',
    '@tinacms/schema-tools': nm + '/@tinacms/schema-tools/src/index.ts',
  };
}
