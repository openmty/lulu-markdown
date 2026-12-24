import electron from 'electron';
import { t } from '../shared/i18n.js';
import { pathKey, searchFiles } from './search-files.js';

const { ipcMain, dialog } = electron;

export function registerSearchHandlers({ getWindow, getWorkspaces }) {
  const isOwner = event => event.sender === getWindow()?.webContents;
  let folder, active;
  ipcMain.handle('lulu:search-folder', async event => {
    if (!isOwner(event)) return null;
    const {canceled,filePaths} = await dialog.showOpenDialog(getWindow(), {
      properties:['openDirectory'], title:t('选择搜索目录'),
    });
    if (canceled || !filePaths[0]) return null;
    folder = filePaths[0];
    return folder;
  });
  ipcMain.on('lulu:search-cancel', event => {
    if (isOwner(event)) active?.abort();
  });
  ipcMain.handle('lulu:search-run', async (event, params) => {
    if (!isOwner(event)) return {ok:false};
    active?.abort();
    const controller = new AbortController();
    active = controller;
    try {
      const {roots = [], tabsOnly = false, inFolder = false} = params;
      if (!tabsOnly) {
        const allowed = inFolder ? [folder].filter(Boolean) : (await getWorkspaces()).map(ws => ws.rootPath);
        const keys = new Set(allowed.map(pathKey));
        if (!roots.length || roots.some(root => !keys.has(pathKey(root)))) {
          throw Error(t('搜索范围不可用，请重新选择。'));
        }
      }
      const page = await searchFiles(params,controller.signal);
      return {ok:true,...page};
    } catch (error) {
      if (controller.signal.aborted) return {ok:false,canceled:true};
      return {ok:false,error:error.message};
    } finally {
      if (active === controller) active = null;
    }
  });
}
