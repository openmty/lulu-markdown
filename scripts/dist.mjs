/**
 * Packaging script.
 *
 * Runs electron-builder to produce the platform installers.
 * Platform is selected with --win or --mac (default: current OS).
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const platforms = args.filter(arg => ['--win', '--mac'].includes(arg));
const archs = args.filter(arg => ['--x64', '--arm64'].includes(arg));
if (platforms.length > 1 || archs.length > 1 || args.length !== platforms.length + archs.length) {
  console.error('Usage: node scripts/dist.mjs [--win|--mac] [--x64|--arm64]');
  process.exit(1);
}
// Keep the existing local defaults. Each CI job explicitly selects one CPU.
if (!archs.length) {
  const platform = platforms[0] ?? ({win32: '--win', darwin: '--mac'})[process.platform];
  if (platform === '--win') archs.push('--x64');
  if (platform === '--mac') archs.push('--x64', '--arm64');
}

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

// electron-builder's .bin shim is a shell script on Windows; invoke the JS
// CLI entry directly so the packaging step works regardless of the shell.
const electronBuilderCli = path.join(
  root,
  'node_modules',
  'electron-builder',
  'cli.js',
);

// GitHub Releases are assembled only after every platform has succeeded.
const builderArgs = [electronBuilderCli, ...platforms, ...archs, '--publish', 'never'];

const result = spawnSync(process.execPath, builderArgs, {
  cwd: root,
  stdio: 'inherit',
});
if (result.status !== 0) {
  console.error(`[dist] electron-builder exited ${result.status}`);
  process.exit(result.status ?? 1);
}
console.log('[dist] Packaging complete. See release/ for artifacts.');
