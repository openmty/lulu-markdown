import path from 'node:path';
import electron from 'electron';
import { t } from '../shared/i18n.js';

const { app, ipcMain, dialog } = electron;
const extensions = ['md', 'mdx', 'markdown'];

export function markdownArguments(args, cwd) {
  return args.filter(arg => typeof arg === 'string' && !arg.startsWith('-') &&
    extensions.includes(path.extname(arg).slice(1).toLowerCase()))
    .map(file => path.resolve(cwd || process.cwd(),file));
}

// File associations can launch the process before Chromium or React exists.
// Only deliver paths once the current renderer has subscribed.
export function registerOpenFiles(getWindow) {
  const pending = new Set();
  let ready = null;
  function flush() {
    if (!pending.size || !ready || ready !== getWindow()?.webContents || ready.isDestroyed()) return;
    ready.send('lulu:open-files',[...pending]);
    pending.clear();
  }
  function receive(args,cwd) {
    for (const file of markdownArguments(args,cwd)) pending.add(file);
    const win = getWindow();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
    flush();
  }

  const argv = args => args.slice(process.defaultApp ? 2 : 1);
  receive(argv(process.argv));
  app.on('second-instance', (_event,args,cwd) => receive(argv(args),cwd));
  app.on('open-file', (event,file) => {
    event.preventDefault();
    receive([file]);
  });
  ipcMain.on('lulu:open-files-ready', ({sender}) => {
    if (sender !== getWindow()?.webContents || ready === sender) return;
    ready = sender;
    sender.once('did-start-loading', () => { if (ready === sender) ready = null; });
    flush();
  });
  ipcMain.handle('lulu:choose-markdown', async ({sender}) => {
    if (sender !== getWindow()?.webContents) return [];
    const result = await dialog.showOpenDialog(getWindow(), {
      title:t('打开文件'),
      properties:['openFile','multiSelections'],
      filters:[{name:'Markdown',extensions}],
    });
    return result.canceled ? [] : result.filePaths;
  });
}
