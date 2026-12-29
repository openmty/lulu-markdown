import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractFile } from '@electron/asar';

// Reject shifted ASAR offsets before creating an installer or staging a release.
export function verifyArchive(resources) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const archive = path.join(resources, 'app.asar');
  assert.equal(JSON.parse(extractFile(archive, 'package.json')).version, version, 'Packaged version mismatch');
  for (const folder of ['main', 'shared', 'preload', 'renderer']) {
    const dir = path.join('src', folder);
    for (const name of fs.readdirSync(path.join(root, dir))) {
      if (!/\.(?:[cm]?js|json|css)$/.test(name)) continue;
      const file = path.join(dir, name);
      assert.ok(extractFile(archive, file).equals(fs.readFileSync(path.join(root, file))), 'Packaged source differs: ' + file);
    }
  }
}
