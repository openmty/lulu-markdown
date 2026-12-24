// Stage only the two deliverables for this job, excluding unpacked apps,
// debug logs, blockmaps and any outputs from other architectures.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractFile } from '@electron/asar';

const [platform, arch] = process.argv.slice(2);
assert.ok(['x64', 'arm64'].includes(arch), 'Expected x64 or arm64');
assert.equal(platform, { win32:'win', darwin:'mac' }[process.platform], 'Incorrect build platform');
const root = fileURLToPath(new URL('../', import.meta.url));
const { productName, version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const release = path.join(root, 'release');
const suffix = arch === 'arm64' ? '-arm64' : '';
const windows = platform === 'win';
const app = windows
  ? path.join(release, 'win' + suffix + '-unpacked')
  : path.join(release, 'mac' + suffix, productName + '.app', 'Contents');

// NSIS launchers need not have the same CPU type as the bundled application.
if (windows) {
  const fd = fs.openSync(path.join(app, productName + '.exe'), 'r');
  try {
    const header = Buffer.alloc(64);
    fs.readSync(fd, header, 0, header.length, 0);
    assert.equal(header.toString('ascii', 0, 2), 'MZ');
    fs.readSync(fd, header, 0, 6, header.readUInt32LE(0x3c));
    assert.equal(header.readUInt32LE(0), 0x4550, 'Invalid PE header');
    assert.equal(header.readUInt16LE(4), arch === 'x64' ? 0x8664 : 0xaa64, 'Incorrect Windows CPU');
  } finally {
    fs.closeSync(fd);
  }
} else {
  const cpu = execFileSync('lipo', ['-archs', path.join(app, 'MacOS', productName)], {encoding:'utf8'});
  assert.equal(cpu.trim(), arch === 'x64' ? 'x86_64' : 'arm64', 'Incorrect macOS CPU');
}

function checkFile(file) {
  const info = fs.statSync(file);
  assert.ok(info.isFile() && info.size > 0, 'Missing or empty file: ' + file);
}

const resources = path.join(app, windows ? 'resources' : 'Resources');
for (const file of ['app.asar', 'app/index.html', 'app/app.js', 'app/editor.js', 'mermaid/mermaid.min.js', 'app/katex/katex.min.css']) {
  checkFile(path.join(resources, file));
}
// A valid launcher alone cannot detect a missing worker or damaged ASAR offsets.
const archive = path.join(resources, 'app.asar');
assert.equal(JSON.parse(extractFile(archive, 'package.json')).version, version, 'Packaged version mismatch');
for (const folder of ['main', 'shared', 'preload']) {
  const dir = path.join('src', folder);
  for (const name of fs.readdirSync(path.join(root, dir))) {
    if (!/\.[cm]?js$/.test(name)) continue;
    const file = path.join(dir, name);
    assert.ok(extractFile(archive, file).equals(fs.readFileSync(path.join(root, file))), 'Packaged source differs: ' + file);
  }
}

const target = platform + '-' + arch;
const dir = path.join(root, 'build-output', 'packages', target);
fs.mkdirSync(dir, {recursive:true});
for (const ending of windows ? ['-installer.exe','-portable.exe'] : ['.dmg','.zip']) {
  const name = productName + '-' + version + '-' + target + ending;
  const file = path.join(release, name);
  checkFile(file);
  const asset = name.replaceAll(' ', '-');
  fs.copyFileSync(file, path.join(dir, asset));
  console.log('Verified', asset);
}
