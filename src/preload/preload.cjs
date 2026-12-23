const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lulu', {
  // Workspaces
  workspaceAdd: (knownRoots) => ipcRenderer.invoke('lulu:workspace-add', knownRoots),
  workspaceList: () => ipcRenderer.invoke('lulu:workspace-list'),
  workspaceRename: (rootPath, name) => ipcRenderer.invoke('lulu:workspace-rename', rootPath, name),
  workspaceRemove: (rootPath) => ipcRenderer.invoke('lulu:workspace-remove', rootPath),

  // File tree
  fsReadFile: (filePath) => ipcRenderer.invoke('lulu:fs-read-file', filePath),
  chooseImage: (sourcePath) => ipcRenderer.invoke('lulu:choose-image', sourcePath),
  fsWriteFile: (filePath, content) => ipcRenderer.invoke('lulu:fs-write-file', filePath, content),
  fsSaveAs: (content) => ipcRenderer.invoke('lulu:fs-save-as', content),
  fsRename: (oldPath, name) => ipcRenderer.invoke('lulu:fs-rename', oldPath, name),
  fsCopy: (source, target) => ipcRenderer.invoke('lulu:fs-copy', source, target),
  fsMove: (source, target) => ipcRenderer.invoke('lulu:fs-move', source, target),
  fsDelete: (filePath) => ipcRenderer.invoke('lulu:fs-delete', filePath),
  fsCreateFile: (dirPath, name) => ipcRenderer.invoke('lulu:fs-create-file', dirPath, name),
  fsCreateDir: (dirPath, name) => ipcRenderer.invoke('lulu:fs-create-dir', dirPath, name),
  fsListDir: (dirPath) => ipcRenderer.invoke('lulu:fs-list-dir', dirPath),

  // Search
  search: (params) => ipcRenderer.invoke('lulu:search-run', params),

  // Export
  exportDocument: (params) => ipcRenderer.invoke('lulu:export-run', params),
  onExportProgress: (callback) => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on('lulu:export-progress', listener);
    return () => ipcRenderer.removeListener('lulu:export-progress', listener);
  },

  // Close-guard
  isCloseAllowed: () => ipcRenderer.invoke('lulu:is-close-allowed'),
  setDirtyTabs: (count) => ipcRenderer.send('lulu:set-dirty-tabs', count),
  onWindowClosing: (callback) => {
    ipcRenderer.on('lulu:window-closing', callback);
  },
  setAppearance: (locale, dark) => ipcRenderer.send('lulu:appearance', locale, dark),
  onMenuAction: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('lulu:menu-action', listener);
    return () => ipcRenderer.removeListener('lulu:menu-action', listener);
  },

  // Menu dismiss: main forwards this when the native title bar is clicked
  // or the window loses focus, so open menus close even on frame clicks.
  onMenuDismiss: (callback) => {
    ipcRenderer.on('lulu:menu-dismiss', callback);
  },
});
