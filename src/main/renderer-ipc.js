import {pathToFileURL} from 'node:url';

// Only the main frame of the current editor window owns the desktop bridge.
// getWindow must be evaluated per event because the window can be recreated.
export class RendererIpc {
  constructor(ipcMain, getWindow, renderer) {
    this.ipc = ipcMain;
    this.getWindow = getWindow;
    this.url = pathToFileURL(renderer).href;
  }

  accepts(event) {
    const window = this.getWindow();
    if (!window || window.isDestroyed()) return false;
    const sender = event.sender;
    if (!sender || sender !== window.webContents || sender.isDestroyed()) return false;
    const frame = event.senderFrame;
    return !!frame && frame === sender.mainFrame && frame.url === this.url;
  }

  handle(channel, handler) {
    this.ipc.handle(channel, (event, ...args) =>
      this.accepts(event) ? handler(event, ...args) : {ok:false});
  }

  on(channel, listener) {
    this.ipc.on(channel, (event, ...args) => {
      if (this.accepts(event)) listener(event, ...args);
    });
  }
}
