'use strict';
const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('electronAPI', {
  getAppInfo: () => ipcRenderer.invoke('app:get-info'),
  getOsUser: () => ipcRenderer.invoke('get-os-user'),
  extractTaskZip: (arrayBuffer, folderLabel) => ipcRenderer.invoke('extract-task-zip', arrayBuffer, folderLabel),
  extractSolutionZip: (arrayBuffer, predajaId) => ipcRenderer.invoke('extract-solution-zip', arrayBuffer, predajaId),
  createZipFromDir: (dirPath, excludePaths) => ipcRenderer.invoke('workspace:create-zip', dirPath, excludePaths || []),
  saveFileBytes: (suggestedName, bytes) => ipcRenderer.invoke('fs:save-bytes', suggestedName, bytes),

  openFileDialog: () => ipcRenderer.invoke('dialog:open-file'),
  openFolderDialog: () => ipcRenderer.invoke('dialog:open-folder'),
  saveFileAs: (suggestedName, content) => ipcRenderer.invoke('dialog:save-as', suggestedName, content),

  readDirectory: (dirPath) => ipcRenderer.invoke('fs:read-directory', dirPath),
  readFile: (filePath) => ipcRenderer.invoke('fs:read-file', filePath),
  writeFile: (filePath, content) => ipcRenderer.invoke('fs:write-file', filePath, content),
  makeDirectory: (dirPath) => ipcRenderer.invoke('fs:make-dir', dirPath),
  deletePath: (target) => ipcRenderer.invoke('fs:delete', target),
  renamePath: (target, newName) => ipcRenderer.invoke('fs:rename', target, newName),
  allowDirectory: (dirPath) => ipcRenderer.invoke('fs:allow-directory', dirPath),
  watchDirectory: (dirPath) => ipcRenderer.send('fs:watch', dirPath),
  onFsChanged: (callback) => subscribe('fs:changed', callback),

  detectJava: (refresh) => ipcRenderer.invoke('java:detect', !!refresh),
  checkJava: (filePath) => ipcRenderer.invoke('java:check', filePath),
  runJava: (filePath) => ipcRenderer.invoke('java:run', filePath),
  stopJava: () => ipcRenderer.send('java:stop'),
  sendStdin: (text) => ipcRenderer.send('java:stdin', String(text)),
  closeStdin: () => ipcRenderer.send('java:stdin-close'),
  onRunEvent: (callback) => subscribe('java:run-event', callback),

  onMenuCommand: (callback) => subscribe('menu:command', callback),
  startAutoSubmit: () => ipcRenderer.send('auto-submit:start'),
  stopAutoSubmit: () => ipcRenderer.send('auto-submit:stop'),
  onAutoSubmit: (callback) => subscribe('app:auto-submit', callback),
  setDirty: (dirty) => ipcRenderer.send('app:set-dirty', !!dirty),
  reportSmoke: (report) => ipcRenderer.send('smoke:report', report),
});
