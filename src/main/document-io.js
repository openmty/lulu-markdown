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

export function decodeDocument(bytes) {
  if (!isUtf8(bytes) || bytes.includes(0)) throw Error(t('仅支持打开 UTF-8 文本文件'));
  return bytes.toString('utf8');
}

export async function readDocument(file) {
  const bytes = await fs.readFile(file);
  return {text:decodeDocument(bytes), revision:revision(bytes)};
}

// Resolve parent junctions for new files too. Never replace a dangling link.
export async function documentTarget(file) {
  const real=await fs.realpath(file).catch(missing);
  if (real) return real;
  if ((await fs.lstat(file).catch(missing))?.isSymbolicLink()) throw Error(t('请选择文件'));
  return path.join(await fs.realpath(path.dirname(file)),path.basename(file));
}

// Stage a complete file beside the destination. Never truncate the original
// while the new bytes are still being written. Follow existing symlinks.
export async function replaceFile(file, bytes, expected) {
  const target = await documentTarget(file);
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
    if (expected === null) {
      // The destination can appear between the revision check and publication.
      try {
        try { await fs.link(temp,target); }
        catch (error) {
          if (!['ENOSYS','ENOTSUP','EOPNOTSUPP','EPERM','EXDEV'].includes(error.code)) throw error;
          await fs.copyFile(temp,target,constants.COPYFILE_EXCL);
        }
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        return {ok:false,conflict:true,revision:revision(await fs.readFile(target))};
      }
      return {ok:true};
    }
    await fs.rename(temp,target);
    published = true;
    return {ok:true};
  } finally {
    if (!published) await fs.unlink(temp).catch(missing);
  }
}

// Serialize competing saves to the same path, including rapid keyboard saves.
class WriteQueue {
  #writes = new Map();

  enqueue(file, task) {
    const key = process.platform === 'win32' ? file.toLowerCase() : file;
    const previous = this.#writes.get(key) ?? Promise.resolve();
    const write = previous.catch(()=>{}).then(task).finally(() => {
      if (this.#writes.get(key) === write) this.#writes.delete(key);
    });
    this.#writes.set(key,write);
    return write;
  }
}

// Preserve request order before async resolution and serialize aliases afterwards.
const requests = new WriteQueue(), targets = new WriteQueue();
export function writeDocument(file, text, expected) {
  const absolute = path.resolve(file);
  return requests.enqueue(absolute,async () => {
    const target = await documentTarget(absolute);
    return targets.enqueue(target,async () => {
      const bytes = Buffer.from(text,'utf8');
      const result = await replaceFile(target,bytes,expected);
      return result.ok ? {...result,revision:revision(bytes)} : result;
    });
  });
}
