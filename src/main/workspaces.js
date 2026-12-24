import { t } from '../shared/i18n.js';
import electronModule from 'electron';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {replaceFile} from './document-io.js';

const electron = electronModule?.default || electronModule || null;
const { app, dialog, ipcMain } = electron || { app: null, dialog: null, ipcMain: null };

export async function registerWorkspaceHandlers({ getWindow }) {
  if (!ipcMain) {
    // No Electron available: skip registration entirely.
    return;
  }

  const statePath = path.join(app.getPath('userData'), 'workspaces.json');
  async function loadState() {
    const raw = await fsp.readFile(statePath, 'utf8').catch(error => {
      if (error.code === 'ENOENT') return '[]';
      throw error;
    });
    let list;
    try { list = JSON.parse(raw.replace(/^\uFEFF/,'')); }
    catch { return {entries:[],damaged:true}; }
    if (!Array.isArray(list)) return {entries:[],damaged:true};
    const entries = [], seen = new Set();
    for (const entry of list) {
      const rootPath = entry?.rootPath;
      if (typeof rootPath !== 'string' || !path.isAbsolute(rootPath) || rootPath.includes('\0')) continue;
      const key = process.platform === 'win32' ? path.resolve(rootPath).toLowerCase() : path.resolve(rootPath);
      if (seen.has(key)) continue;
      seen.add(key);
      const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name : path.basename(rootPath) || rootPath;
      entries.push({rootPath,name});
    }
    return {entries,damaged:entries.length !== list.length};
  }
  async function readEntries() {
    const {entries,damaged} = await loadState();
    if (!entries.length && damaged) throw Error(t('工作区列表格式不正确'));
    return entries;
  }

  // Serialize changes so two quick menu actions cannot discard each other.
  let writing = Promise.resolve();
  function updateEntries(change) {
    writing = writing.then(async () => {
      const {entries,damaged} = await loadState();
      const result = change(entries);
      if (!result.ok || result.duplicate) return result;
      await fsp.mkdir(path.dirname(statePath), { recursive: true });
      // Recover only when a user action actually changes the workspace list.
      if (damaged) await fsp.copyFile(statePath,statePath+'.bak-'+randomUUID());
      await replaceFile(statePath,JSON.stringify(entries,null,2));
      return result;
    }).catch(error => ({ ok:false, error:error.message }));
    return writing;
  }

  ipcMain.handle('lulu:workspace-add', async () => {
    const result = await dialog.showOpenDialog(getWindow() || undefined, {
      title: t('选择工作区目录'),
      buttonLabel: t('使用此目录'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    return mountWorkspace(result.filePaths[0]);
  });

  ipcMain.handle('lulu:workspace-list', () => readEntries());

  // Classify the actual disk entries, including folders named e.g. "docs.md".
  // Mount parents first when a drop contains both a parent and a descendant.
  ipcMain.handle('lulu:workspace-drop', async ({sender}, paths) => {
    if (sender !== getWindow()?.webContents) throw Error(t('无法读取目录'));
    const files = [], folders = [], targets = [], errors = [];
    for (const file of new Set(paths)) {
      if (typeof file !== 'string' || !path.isAbsolute(file)) continue;
      try {
        const stat = await fsp.stat(file);
        if (stat.isDirectory()) folders.push(path.resolve(file));
        else if (stat.isFile()) files.push(file);
      } catch (error) {
        errors.push(error.message);
      }
    }
    for (const dir of folders.sort((a,b) => a.length-b.length)) {
      const result = await mountWorkspace(dir,true);
      if (result.ok) targets.push(result);
      else errors.push(result.error);
    }
    return {files,targets,errors};
  });

  ipcMain.handle('lulu:workspace-rename', (_event, rootPath, value) => updateEntries(entries => {
    const name = typeof value === 'string' ? value.trim() : '';
    if (!name) return { ok:false, error:t('请输入工作区名称') };
    const entry = entries.find(ws => ws.rootPath === rootPath);
    if (!entry) return { ok:false, error:t('工作区不存在，请重新添加') };
    // A workspace name is an alias. The directory and open files stay in place.
    entry.name = name;
    return { ok:true, name };
  }));

  ipcMain.handle('lulu:workspace-remove', (_event, rootPath) => updateEntries(entries => {
    const index = entries.findIndex(ws => ws.rootPath === rootPath);
    if (index !== -1) entries.splice(index, 1);
    return { ok:true };
  }));

  async function mountWorkspace(dir, locateNested = false) {
    try {
      const stat = await fsp.stat(dir);
      if (!stat.isDirectory()) {
        return { ok: false, error: t('所选路径不是文件夹') };
      }
      // The tree fetches its own listing. Verify access without scanning it twice.
      const handle = await fsp.opendir(dir);
      await handle.close();
      return await updateEntries(list => {
        const existing = list.filter(ws => {
          const rel = path.relative(ws.rootPath,dir);
          return !rel || (locateNested && !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep));
        }).sort((a,b) => b.rootPath.length-a.rootPath.length)[0];
        if (existing) {
          const segments = path.relative(existing.rootPath,dir).split(path.sep).filter(Boolean);
          return { ok:true, ...existing, duplicate:true, segments };
        }
        const entry = { name:path.basename(dir) || dir, rootPath:dir };
        list.push(entry);
        return { ok:true, ...entry };
      });
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  }

  // Search validates requested roots against this same list at query time.
  return readEntries;
}
