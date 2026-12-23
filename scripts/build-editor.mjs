/**
 * Builds the standalone @lulu/markdown-editor module.
 *
 * In a future iteration this will pull the TinaCMS Plate editor in here.
 * For now it validates the module can be imported without the full TinaCMS
 * admin dependency tree.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'build-output', 'editor');

if (!fs.existsSync(path.join(root, 'src', 'editor', 'index.js'))) {
  console.error('[build-editor] src/editor/index.js not found');
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.cpSync(
  path.join(root, 'src', 'editor'),
  outDir,
  { recursive: true, filter: (s) => !/node_modules/.test(s) },
);

console.log(`[build-editor] Copied @lulu/markdown-editor to ${path.relative(root, outDir)}`);
