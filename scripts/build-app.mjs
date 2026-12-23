/**
 * Bundles the React renderer and the standalone editor module with esbuild
 * into build-output/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { editorAlias } from './editor-alias.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'build-output', 'renderer');
const editorOutDir = path.join(root, 'build-output', 'editor');

fs.rmSync(outDir, { recursive: true, force: true });
fs.rmSync(editorOutDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(editorOutDir, { recursive: true });

console.log('[build-app] Bundling editor module (@lulu/markdown-editor)');

const esbuild = createRequire(import.meta.url)('esbuild');
const alias = editorAlias(root);
try {
  await esbuild.build({
    entryPoints: ['src/editor/index.js'],
    bundle: true,
    format: 'iife',
    globalName: 'LULU_EDITOR',
    minify: false,
    outfile: path.join(editorOutDir, 'editor.js'),
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    loader: { '.js': 'jsx', '.ts': 'ts', '.tsx': 'tsx' },
    absWorkingDir: root,
    alias,
    logLevel: 'info',
  });
} catch (error) {
  console.error('[build-app] editor esbuild failed:', error.message);
  process.exit(1);
}

// The editor IIFE publishes everything on window.LULU_EDITOR
// (publishLuluEditorGlobal runs at load time). In the renderer bundle we
// alias the editor entry back to that global accessor so app.js never
// inlines a second copy of React / CodeMirror. esbuild's `alias` option
// rejects absolute keys, so we use a small onResolve plugin instead.
const editorEntryAbs = path.resolve(root, 'src/editor/index.js');
const editorAccessorAbs = path.resolve(root, 'src/renderer/lulu-editor-global.js');
const redirectEditorEntryPlugin = {
  name: 'redirect-editor-entry',
  setup(build) {
    build.onResolve({ filter: /src[\\/]editor[\\/]index\.js/ }, (args) => {
      const target = path.resolve(
        args.importer ? path.dirname(args.importer) : root,
        args.path,
      );
      if (target === editorEntryAbs && args.kind !== 'entry-point') {
        return { path: editorAccessorAbs, external: false };
      }
      return null;
    });
  },
};

console.log('[build-app] Bundling renderer (React)');
try {
  await esbuild.build({
    entryPoints: ['src/renderer/app.js'],
    bundle: true,
    format: 'iife',
    minify: true,
    outfile: path.join(outDir, 'app.js'),
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    loader: { '.js': 'jsx', '.ts': 'ts', '.tsx': 'tsx' },
    absWorkingDir: root,
    alias,
    nodePaths: [path.join(root, 'node_modules')],
    logLevel: 'info',
  });
} catch (error) {
  console.error('[build-app] renderer esbuild failed:', error.message);
  process.exit(1);
}

console.log('[build-app] Copying renderer shell');
fs.copyFileSync(
  path.join(root, 'src', 'renderer', 'index.html'),
  path.join(outDir, 'index.html'),
);
// Keep the native window icon and header artwork alongside the renderer in
// both development and packaged builds, outside the application ASAR.
fs.mkdirSync(path.join(outDir, 'icons'), { recursive: true });
for (const name of ['icon.ico', 'icon.png', 'icon@2x.png']) {
  fs.copyFileSync(path.join(root, 'icons', name), path.join(outDir, 'icons', name));
}

// Ship the math fonts locally so preview works without a network connection.
const mathDist = path.join(root, 'node_modules', 'katex', 'dist');
const mathOut = path.join(outDir, 'katex');
fs.mkdirSync(mathOut, { recursive:true });
fs.copyFileSync(path.join(mathDist, 'katex.min.css'), path.join(mathOut, 'katex.min.css'));
fs.cpSync(path.join(mathDist, 'fonts'), path.join(mathOut, 'fonts'), {recursive:true});

console.log('[build-app] Copying editor into renderer dir');
fs.copyFileSync(
  path.join(editorOutDir, 'editor.js'),
  path.join(outDir, 'editor.js'),
);

console.log('[build-app] Copying mermaid bundle into renderer dir');
const mermaidSrc = path.join(root, 'build', 'mermaid', 'mermaid.min.js');
if (fs.existsSync(mermaidSrc)) {
  fs.mkdirSync(path.join(outDir, 'mermaid'), { recursive: true });
  fs.copyFileSync(mermaidSrc, path.join(outDir, 'mermaid', 'mermaid.min.js'));
} else {
  console.log('[build-app] WARNING: build/mermaid/mermaid.min.js not found; preview diagrams will show source only');
}

const rendererFiles = fs.readdirSync(outDir);
console.log(`[build-app] Done: ${rendererFiles.length} file(s) in build-output/renderer`);
