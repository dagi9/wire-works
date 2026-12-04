const { contextBridge, ipcRenderer } = require('electron');

const updateChannel = 'wire-works:update-state';

contextBridge.exposeInMainWorld('wireworks', {
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  installUpdate: () => ipcRenderer.invoke('updates:install'),
  onUpdateState(listener) {
    const handler = (_event, state) => listener(state);
    ipcRenderer.on(updateChannel, handler);
    return () => ipcRenderer.removeListener(updateChannel, handler);
  }
});
