import {createHash, randomUUID} from 'node:crypto';
import {isUtf8} from 'node:buffer';
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {t} from '../shared/i18n.js';

const revision = bytes => createHash('sha256').update(bytes).digest('hex');
const missing = error => {
  if (error.code !== 'ENOENT') throw error;
  return null;
};

export async function readDocument(file) {
  const bytes = await fs.readFile(file);
  if (!isUtf8(bytes) || bytes.includes(0)) throw Error(t('仅支持打开 UTF-8 文本文件'));
  return {text:bytes.toString('utf8'), revision:revision(bytes)};
}

// Stage a complete file beside the destination. Never truncate the original
// while the new bytes are still being written. Follow existing symlinks.
export async function replaceFile(file, bytes, expected) {
  const target = (await fs.realpath(file).catch(missing)) ?? file;
  const info = await fs.stat(target).catch(missing);
  if (info) {
    if (!info.isFile()) throw Error(t('请选择文件'));
    await fs.access(target,constants.W_OK);
  }
  const temp = path.join(path.dirname(target), '.lulu-' + randomUUID() + '.tmp');
  const handle = await fs.open(temp,'wx',info ? info.mode & 0o777 : 0o666);
  let published = false;
  try {
    try {
      await handle.writeFile(bytes);
      if (info && process.platform !== 'win32') await handle.chmod(info.mode & 0o777);
      await handle.sync();
    } finally {
      await handle.close();
    }
    if (expected !== undefined) {
      const disk = await fs.readFile(target).catch(missing);
      const current = disk === null ? null : revision(disk);
      if (expected !== current) return {ok:false, conflict:true, revision:current};
    }
    await fs.rename(temp,target);
    published = true;
    return {ok:true};
  } finally {
    if (!published) await fs.unlink(temp).catch(missing);
  }
}

// Serialize competing saves to the same path, including rapid keyboard saves.
const writes = new Map();
export function writeDocument(file, text, expected) {
  const absolute = path.resolve(file);
  const key = process.platform === 'win32' ? absolute.toLowerCase() : absolute;
  const previous = writes.get(key) ?? Promise.resolve();
  const write = previous.catch(()=>{}).then(async () => {
    const bytes = Buffer.from(text,'utf8');
    const result = await replaceFile(absolute, bytes, expected);
    return result.ok ? {...result,revision:revision(bytes)} : result;
  }).finally(() => {
    if (writes.get(key) === write) writes.delete(key);
  });
  writes.set(key,write);
  return write;
}
