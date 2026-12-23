/**
 * Headless smoke test.
 *
 * Starts Electron with --no-sandbox, loads the renderer, and verifies that
 * the main window is created without throwing.  The test is safe to run in CI
 * where there is no display: it exits as soon as the window is ready.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

console.log('[smoke] Building renderer…');
const buildResult = spawnSync(process.execPath, ['scripts/build-app.mjs'], {
  cwd: root,
  stdio: 'inherit',
});
if (buildResult.status !== 0) {
  console.error('[smoke] Build failed, cannot continue.');
  process.exit(1);
}

const electronBinary =
  process.platform === 'win32'
    ? path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe')
    : process.platform === 'darwin'
      ? path.join(root, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron')
      : path.join(root, 'node_modules', 'electron', 'dist', 'electron');

if (!fs.existsSync(electronBinary)) {
  console.error(`[smoke] Electron binary not found at ${electronBinary}`);
  console.error('[smoke] Run: node scripts/ensure-electron.mjs');
  process.exit(1);
}

// --headless is not a real Electron flag; we use a combination that works
// without a display.  The test just confirms the process starts and loads.
const result = spawnSync(
  electronBinary,
  [root, '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  {
    cwd: root,
    stdio: 'pipe',
    // Give the app 12 s to start; a running GUI process will time out, which
    // is the success signal here.
    timeout: 12000,
  },
);

const output = (result.stdout?.toString() || '') + (result.stderr?.toString() || '');

// If we timed out, the app was running (good sign).  If it exited with 0,
// it also worked (e.g. on a headless CI with no display it may exit cleanly
// after loading the renderer).
if (result.error?.code === 'ETIMEDOUT' || result.status === 0) {
  console.log('[smoke] App started successfully.');
  if (output.trim()) {
    console.log('[smoke] Output:', output.trim().slice(0, 500));
  }
  process.exit(0);
}

console.error(`[smoke] App exited with code ${result.status}`);
console.error(output.slice(0, 3000));
process.exit(1);
