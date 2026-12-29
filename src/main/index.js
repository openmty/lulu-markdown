import { t, setLocale, locales } from '../shared/i18n.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerExportHandlers } from './export.js';
import { registerFileTreeHandlers } from './file-tree.js';
import { registerSearchHandlers } from './search.js';
import { registerWorkspaceHandlers } from './workspaces.js';
import { registerOpenFiles } from './open-files.js';
import { registerAI } from './ai.js';
import { registerKnowledge } from './knowledge.js';
import { registerHistory } from './history.js';
import { registerBackup } from './backup.js';
import { registerNetwork } from './network.js';
import { allowed } from './network-policy.js';

// Electron exposes a CJS module; destructuring the default import is the
// portable way to reach every API from an ESM main process file.
const electron = await import('electron').then((m) => m.default || m);
const { BrowserWindow, Menu, app, nativeTheme, shell } = electron;

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..', '..');
const isPackaged = app.isPackaged;

const RENDERER_INDEX = isPackaged
  ? path.join(process.resourcesPath, 'app', 'index.html')
  : path.join(appRoot, 'build-output', 'renderer', 'index.html');

const ICON_DIR = path.join(path.dirname(RENDERER_INDEX), 'icons');
const WINDOW_ICON = path.join(ICON_DIR, process.platform === 'win32' ? 'icon.ico' : 'icon.png');

const APP_NAME = 'Lulu MD';

let mainWindow = null;
let dirtyTabCount = 0;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    title: APP_NAME,
    icon: WINDOW_ICON,
    show: false,
    backgroundColor: '#f6f7f9',
    autoHideMenuBar: process.platform !== 'darwin',
    webPreferences: {
      preload: path.join(appRoot, 'src', 'preload', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());

  // Intercept window close so the renderer can confirm when tabs are dirty.
  mainWindow.on('close', (event) => {
    if (dirtyTabCount > 0) {
      event.preventDefault();
      mainWindow.webContents.send('lulu:window-closing','close');
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url) && allowed(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  void mainWindow.loadFile(RENDERER_INDEX);
}

function registerMenuDismissIpc() {
  // The native title bar lives outside the renderer, so clicks on it never
  // reach the renderer's document listeners. Two signals are forwarded:
  //   1. window blur          - user clicked the title bar / another app
  //   2. 'lulu:menu-dismiss' - an in-renderer Escape / outside click event
  // Main mirrors any in-renderer dismiss back out, and also reacts to
  // blur so that clicking the frame itself closes open menus.
  const sendDismiss = () => {
    const win = mainWindow;
    if (win && !win.isDestroyed()) win.webContents.send('lulu:menu-dismiss');
  };
  electron.ipcMain.handle('lulu:menu-dismiss', sendDismiss);
  app.on('browser-window-blur', (event, win) => {
    if (win === mainWindow) sendDismiss();
  });
}

function reloadWindow(action) {
  const contents = mainWindow?.webContents;
  if (!contents || contents.isDestroyed()) return;
  if (dirtyTabCount > 0) contents.send('lulu:window-closing',action);
  else if (action === 'forceReload') contents.reloadIgnoringCache();
  else contents.reload();
}

function registerCloseGuardIpc() {
  const { ipcMain } = electron;
  ipcMain.handle('lulu:is-close-allowed', ({sender},action) => {
    if (sender !== mainWindow?.webContents) return false;
    dirtyTabCount = 0;
    if (action === 'reload' || action === 'forceReload') reloadWindow(action);
    else mainWindow.close();
    return true;
  });
  ipcMain.on('lulu:set-dirty-tabs', ({sender}, count) => {
    if (sender === mainWindow?.webContents && Number.isInteger(count)) dirtyTabCount = count;
  });
}

function buildMenu() {
  const action = (label, id, accelerator) => ({
    label:t(label), accelerator,
    click:() => mainWindow?.webContents.send('lulu:menu-action', id),
  });
  const role = (id, label) => ({role:id, label:t(label)});
  const separator = {type:'separator'};
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{role:'appMenu'}] : []),
    {label:t('文件'), submenu:[
      action('打开文件','open-file','CmdOrCtrl+O'),
      action('添加工作区','workspace','CmdOrCtrl+Shift+O'), separator,
      action('保存','save','CmdOrCtrl+S'), action('另存为','save-as','CmdOrCtrl+Shift+S'),
      separator, action('设置','appearance','CmdOrCtrl+,'), role('quit','退出'),
    ]},
    {label:t('编辑'), submenu:[
      role('undo','撤销'),role('redo','重做'),separator,role('cut','剪切'),role('copy','复制'),
      role('paste','粘贴'),role('delete','删除'),role('selectAll','全选'),
    ]},
    {label:t('视图'), submenu:[
      {label:t('重新加载'),accelerator:'CmdOrCtrl+R',click:()=>reloadWindow('reload')},
      {label:t('强制重新加载'),accelerator:'CmdOrCtrl+Shift+R',click:()=>reloadWindow('forceReload')},separator,
      role('togglefullscreen','切换全屏'),role('toggleDevTools','开发者工具'),
    ]},
    {label:t('帮助'), submenu:[
      action('使用手册','guide','F1'), action('使用引导','tour'), separator, action('关于','about'),
    ]},
  ]));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  registerOpenFiles(() => mainWindow);

  void app.whenReady().then(async () => {
    app.setAppUserModelId('com.lulu.md');
    app.setName(APP_NAME);
    const context={getWindow:()=>mainWindow,renderer:RENDERER_INDEX};
    const network=await registerNetwork(context,()=>knowledge.networkChanged());
    if (process.platform === 'darwin' && !isPackaged) {
      app.dock.setIcon(path.join(ICON_DIR, 'icon@2x.png'));
    }
    const getWorkspaces = await registerWorkspaceHandlers({ getWindow: () => mainWindow });
    const knowledge=registerKnowledge({...context,getWorkspaces});
    const history=registerHistory(context);
    registerFileTreeHandlers({ getWindow: () => mainWindow });
    registerSearchHandlers({ getWindow: () => mainWindow, getWorkspaces });
    registerExportHandlers({ getWindow: () => mainWindow });
    const ai=registerAI(context);
    registerBackup({...context,ai,network,history,knowledge,getWorkspaces});
    registerCloseGuardIpc();
    registerMenuDismissIpc();
    let language = 'zh-CN';
    electron.ipcMain.on('lulu:appearance', ({sender}, locale, dark) => {
      if (sender !== mainWindow?.webContents || typeof locale !== 'string' || !Object.hasOwn(locales, locale)) return;
      nativeTheme.themeSource = dark === true ? 'dark' : 'light';
      if (language === locale) return;
      language = locale;
      setLocale(locale);
      buildMenu();
    });
    buildMenu();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
