/**
 * Ensures the Electron runtime binary is present in node_modules/electron/dist.
 *
 * The offline zip at ../electron-offline/electron-v45.1.0-win32-x64.zip is
 * extracted here when the npm install left dist/ empty (ELECTRON_SKIP_BINARY_DOWNLOAD=1
 * is common in offline environments).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronDir = path.join(root, 'node_modules', 'electron');
const binary =
  process.platform === 'win32'
    ? path.join(electronDir, 'dist', 'electron.exe')
    : process.platform === 'darwin'
      ? path.join(electronDir, 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron')
      : path.join(electronDir, 'dist', 'electron');

if (!fs.existsSync(electronDir)) {
  console.log('[ensure-electron] electron package not installed, skipping');
  process.exit(0);
}
if (fs.existsSync(binary)) {
  process.exit(0);
}

// Try the offline zip first.
const offlineZip = path.resolve(
  root,
  '..',
  'electron-offline',
  `electron-v45.1.0-${process.platform === 'win32' ? 'win32-x64' : process.platform === 'darwin' ? (process.arch === 'arm64' ? 'darwin-arm64' : 'darwin-x64') : 'linux-x64'}.zip`,
);

if (fs.existsSync(offlineZip)) {
  console.log(`[ensure-electron] Extracting offline Electron from ${path.relative(root, offlineZip)}`);
  fs.mkdirSync(path.join(electronDir, 'dist'), { recursive: true });

  // Use PowerShell on Windows, unzip on macOS.
  let result;
  if (process.platform === 'win32') {
    result = spawnSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Expand-Archive -Path '${offlineZip}' -DestinationPath '${path.join(electronDir, 'dist')}' -Force`,
      ],
      { stdio: 'inherit' },
    );
  } else {
    result = spawnSync('unzip', ['-o', offlineZip, '-d', path.join(electronDir, 'dist')], {
      stdio: 'inherit',
    });
  }

  if (result.status === 0 && fs.existsSync(binary)) {
    console.log('[ensure-electron] Electron runtime restored from offline zip.');
    process.exit(0);
  }
}

// Fall back to the npm install script.
console.log('[ensure-electron] Attempting npm electron install…');
const installScript = path.join(electronDir, 'install.js');
const result = spawnSync(process.execPath, [installScript], { cwd: root, stdio: 'inherit' });
if (result.status !== 0 || !fs.existsSync(binary)) {
  console.error('[ensure-electron] Could not restore Electron runtime. Check network or offline zip.');
  process.exit(1);
}
console.log('[ensure-electron] Electron runtime ready.');
