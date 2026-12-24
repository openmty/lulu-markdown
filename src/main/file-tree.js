import { t } from '../shared/i18n.js';
import electronModule from 'electron';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readDocument, writeDocument } from './document-io.js';

// `electron` is CJS; the namespace import's default is the Electron module
// object. In a bare Node context (tests, docs generation) it is undefined,
// in which case these handlers are no-ops rather than throwing.
const electron = electronModule?.default || electronModule || null;
const ipcMain = electron?.ipcMain;

function childPath(dir, name) {
  if (typeof name !== 'string' || !name.trim() || name === '.' || name === '..' ||
      /[\\/\x00-\x1f]/.test(name) || (process.platform === 'win32' && /[<>:"|?*]|[ .]$/.test(name))) {
    throw new Error(t('请输入有效的名称，不能包含路径或特殊字符'));
  }
  return path.join(dir, name);
}

export async function registerFileTreeHandlers({ getWindow }) {
  if (!ipcMain) {
    // No Electron available: skip registration entirely.
    return;
  }

  ipcMain.handle('lulu:choose-image', async (_event, sourcePath) => {
    const { canceled, filePaths } = await electron.dialog.showOpenDialog(getWindow(), {
      properties: ['openFile'], title: t('选择图片'),
      filters: [{ name: t('图片'), extensions: ['png','jpg','jpeg','gif','webp','svg','bmp'] }],
    });
    if (canceled || !filePaths[0]) return null;
    const file = filePaths[0];
    const relative = path.relative(path.dirname(sourcePath), file).replace(/\\/g, '/').replace(/[%#?]/g,encodeURIComponent);
    return { url: relative, src: pathToFileURL(file).href, label: path.parse(file).name };
  });

  ipcMain.handle('lulu:fs-read-file', async (_event, filePath) => {
    try {
      return {ok:true, ...await readDocument(filePath)};
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('lulu:show-in-folder', async ({sender}, target) => {
    if (sender !== getWindow()?.webContents || typeof target !== 'string' || !path.isAbsolute(target)) return {ok:false};
    const file = path.resolve(target);
    try {
      await fsp.access(file);
      if (path.dirname(file) === file) {
        const error = await electron.shell.openPath(file);
        if (error) throw Error(error);
      } else {
        electron.shell.showItemInFolder(file);
      }
      return {ok:true};
    } catch (error) {
      return {ok:false,error:error.message};
    }
  });

  ipcMain.handle('lulu:fs-write-file', async (_event, filePath, content, expected) => {
    try {
      return await writeDocument(filePath,content,expected);
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('lulu:fs-rename', async (_event, oldPath, name) => {
    try {
      const target = childPath(path.dirname(oldPath), name);
      if (path.relative(oldPath, target)) {
        const existing = await fsp.lstat(target).catch(err => {
          if (err.code !== 'ENOENT') throw err;
        });
        if (existing) return {ok:false, error:t('已存在同名文件或目录，请换一个名称')};
      }
      await fsp.rename(oldPath, target);
      return { ok:true, path:target, name };
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });

  const pendingTargets = new Set();
  async function transfer(source, target, move) {
    const destination = path.resolve(target);
    if (pendingTargets.has(destination)) return {ok:false, error:t('正在处理同一目标，请稍后重试')};
    pendingTargets.add(destination);
    try {
      // A collapsed folder may never have been listed. Check the actual
      // destination too, including moves between overlapping workspaces.
      const from = await fsp.realpath(source);
      const parent = await fsp.realpath(path.dirname(destination));
      const rel = path.relative(from, parent);
      if (!rel || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel))) {
        return {ok:false, error:t('不能放入自身或其子目录')};
      }
      const existing = await fsp.lstat(destination).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (existing) return {ok:false, error:t('目标目录中已存在同名文件或目录')};
      if (move) {
        try {
          await fsp.rename(source, destination);
          return {ok:true};
        } catch (error) {
          if (error.code !== 'EXDEV') throw error;
        }
      }
      await fsp.cp(source, destination, {recursive:true, force:false, errorOnExist:true, verbatimSymlinks:true});
      // On different volumes rename isn't possible. Only remove the source
      // after every entry has been copied successfully.
      if (move) await fsp.rm(source, {recursive:true});
      return {ok:true};
    } catch (error) {
      return {ok:false, error:error.message};
    } finally {
      pendingTargets.delete(destination);
    }
  }
  ipcMain.handle('lulu:fs-copy', (_event, source, target) => transfer(source,target,false));
  ipcMain.handle('lulu:fs-move', (_event, source, target) => transfer(source,target,true));

  ipcMain.handle('lulu:fs-delete', async (_event, filePath) => {
    try {
      await fsp.rm(filePath, { recursive: true, force: false });
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('lulu:fs-create-file', async (_event, dirPath, name) => {
    try {
      const target = childPath(dirPath, name);
      await fsp.writeFile(target, '', { flag:'wx' });
      return { ok: true, path: target, name };
    } catch (error) {
      if (error.code === 'EEXIST') return {ok:false, error:t('已存在同名文件或目录，请换一个名称')};
      return { ok: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('lulu:fs-create-dir', async (_event, dirPath, name) => {
    try {
      const target = childPath(dirPath, name);
      await fsp.mkdir(target);
      return { ok: true, path: target, name };
    } catch (error) {
      if (error.code === 'EEXIST') return {ok:false, error:t('已存在同名文件或目录，请换一个名称')};
      return { ok: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('lulu:fs-list-dir', async (_event, dirPath) => {
    try {
      const entries = await fsp.readdir(dirPath, { withFileTypes: true });
      return {
        ok: true,
        files: entries.filter((e) => e.isFile()).map((e) => e.name),
        directories: entries.filter((e) => e.isDirectory()).map((e) => e.name),
      };
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('lulu:fs-save-as', async (_event, content, openPaths = []) => {
    const result = await electron.dialog.showSaveDialog(getWindow(), {
      title: t('另存为'),
      defaultPath: 'untitled.md',
      filters: [
        { name: 'Markdown', extensions: ['md', 'mdx', 'markdown'] },
        { name: t('所有文件'), extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePath) {
      return { ok: false, canceled: true };
    }
    try {
      const resolve = file => fsp.realpath(file).catch(() => path.resolve(file));
      const target = await resolve(result.filePath);
      const others = await Promise.all(openPaths.map(resolve));
      if (others.some(file => !path.relative(file,target))) {
        return {ok:false,error:t('目标文件已在其他标签页打开，请选择其他位置')};
      }
      return {...await writeDocument(result.filePath,content),path:result.filePath};
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });
}
