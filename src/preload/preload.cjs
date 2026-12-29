const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('lulu', {
  backup: (kind,action,input) => ipcRenderer.invoke('lulu:backup',kind,action,input),
  network: data => ipcRenderer.invoke('lulu:network',data),
  knowledge: (action,input) => ipcRenderer.invoke('lulu:knowledge',action,input),
  models: (action,input) => action==='drop'?Promise.resolve({ok:false}):ipcRenderer.invoke('lulu:models',action,input),
  dropModel: file => ipcRenderer.invoke('lulu:models','drop',{path:webUtils.getPathForFile(file)}),
  history: (action,input) => ipcRenderer.invoke('lulu:history',action,input),
  onKnowledgeState: callback => {
    const listener = (_event,state) => callback(state);
    ipcRenderer.on('lulu:knowledge-state',listener);
    return () => ipcRenderer.removeListener('lulu:knowledge-state',listener);
  },
  ai: (action,input) => ipcRenderer.invoke('lulu:ai',action,input),
  stopAI: id => ipcRenderer.send('lulu:ai-stop',id),
  onAIText: callback => {
    const listener = (_event,id,text,part) => callback(id,text,part);
    ipcRenderer.on('lulu:ai-text',listener);
    return () => ipcRenderer.removeListener('lulu:ai-text',listener);
  },

  chooseMarkdown: () => ipcRenderer.invoke('lulu:choose-markdown'),
  pathForFile: file => webUtils.getPathForFile(file),
  onOpenFiles: callback => {
    const listener = (_event, paths) => callback(paths);
    ipcRenderer.on('lulu:open-files', listener);
    ipcRenderer.send('lulu:open-files-ready');
    return () => ipcRenderer.removeListener('lulu:open-files', listener);
  },

  // Workspaces
  workspaceAdd: () => ipcRenderer.invoke('lulu:workspace-add'),
  workspaceList: () => ipcRenderer.invoke('lulu:workspace-list'),
  workspaceDrop: paths => ipcRenderer.invoke('lulu:workspace-drop', paths),
  showInFolder: target => ipcRenderer.invoke('lulu:show-in-folder', target),
  workspaceRename: (rootPath, name) => ipcRenderer.invoke('lulu:workspace-rename', rootPath, name),
  workspaceRemove: (rootPath) => ipcRenderer.invoke('lulu:workspace-remove', rootPath),

  // File tree
  fsReadFile: (filePath) => ipcRenderer.invoke('lulu:fs-read-file', filePath),
  chooseImage: (sourcePath) => ipcRenderer.invoke('lulu:choose-image', sourcePath),
  fsWriteFile: (filePath, content, expected) => ipcRenderer.invoke('lulu:fs-write-file', filePath, content, expected),
  fsSaveAs: (content, openPaths, source) => ipcRenderer.invoke('lulu:fs-save-as', content, openPaths, source),
  fsRename: (oldPath, name) => ipcRenderer.invoke('lulu:fs-rename', oldPath, name),
  fsCopy: (source, target) => ipcRenderer.invoke('lulu:fs-copy', source, target),
  fsMove: (source, target) => ipcRenderer.invoke('lulu:fs-move', source, target),
  fsDelete: (filePath) => ipcRenderer.invoke('lulu:fs-delete', filePath),
  fsCreateFile: (dirPath, name) => ipcRenderer.invoke('lulu:fs-create-file', dirPath, name),
  fsCreateDir: (dirPath, name) => ipcRenderer.invoke('lulu:fs-create-dir', dirPath, name),
  fsListDir: (dirPath) => ipcRenderer.invoke('lulu:fs-list-dir', dirPath),

  // Search
  search: (params) => ipcRenderer.invoke('lulu:search-run', params),
  cancelSearch: () => ipcRenderer.send('lulu:search-cancel'),
  chooseSearchFolder: () => ipcRenderer.invoke('lulu:search-folder'),

  // Export
  exportDocument: (params) => ipcRenderer.invoke('lulu:export-run', params),
  onExportProgress: (callback) => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on('lulu:export-progress', listener);
    return () => ipcRenderer.removeListener('lulu:export-progress', listener);
  },

  // Close-guard
  isCloseAllowed: action => ipcRenderer.invoke('lulu:is-close-allowed', action),
  setDirtyTabs: (count) => ipcRenderer.send('lulu:set-dirty-tabs', count),
  onWindowClosing: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('lulu:window-closing', listener);
    return () => ipcRenderer.removeListener('lulu:window-closing', listener);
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
