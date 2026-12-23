/**
 * Packaging script.
 *
 * Runs electron-builder to produce the platform installers.
 * Platform is selected with --win or --mac (default: current OS).
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Build the renderer first so build-output/ is fresh.
console.log('[dist] Building renderer…');
const buildResult = spawnSync(process.execPath, ['scripts/build-app.mjs'], {
  cwd: root,
  stdio: 'inherit',
});
if (buildResult.status !== 0) {
  console.error('[dist] Renderer build failed');
  process.exit(1);
}

const args = process.argv.slice(2);
const flag = args.find((a) => a.startsWith('--'));

// electron-builder's .bin shim is a shell script on Windows; invoke the JS
// CLI entry directly so the packaging step works regardless of the shell.
const electronBuilderCli = path.join(
  root,
  'node_modules',
  'electron-builder',
  'cli.js',
);

const builderArgs = [electronBuilderCli];
if (flag === '--win') builderArgs.push('--win');
else if (flag === '--mac') builderArgs.push('--mac');

const result = spawnSync(process.execPath, builderArgs, {
  cwd: root,
  stdio: 'inherit',
});
if (result.status !== 0) {
  console.error(`[dist] electron-builder exited ${result.status}`);
  process.exit(result.status ?? 1);
}
console.log('[dist] Packaging complete. See release/ for artifacts.');
