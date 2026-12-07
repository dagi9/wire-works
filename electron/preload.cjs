const { contextBridge, ipcRenderer } = require('electron');

const updateChannel = 'wire-works:update-state';
const startupProgressChannel = 'wireworks:startup-progress';
const startupReadyChannel = 'wireworks:startup-ready';

contextBridge.exposeInMainWorld('wireworks', {
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  installUpdate: () => ipcRenderer.invoke('updates:install'),
  onUpdateState(listener) {
    const handler = (_event, state) => listener(state);
    ipcRenderer.on(updateChannel, handler);
    return () => ipcRenderer.removeListener(updateChannel, handler);
  },
  /**
   * E26: the library of the maker — their own parts and techniques.
   * The browser build has no bridge and falls back to localStorage.
   */
  library: {
    load: () => ipcRenderer.invoke('wireworks:library-load'),
    save: (payload) => ipcRenderer.invoke('wireworks:library-save', payload)
  },
  /**
   * E29: the bench assistant (NVIDIA).
   * The API key stays in the main process: the renderer only ever learns
   * whether a key is saved, and the model call is proxied through here.
   */
  ai: {
    loadSettings: () => ipcRenderer.invoke('wireworks:ai-settings-load'),
    saveSettings: (payload) => ipcRenderer.invoke('wireworks:ai-settings-save', payload),
    chat: (payload) => ipcRenderer.invoke('wireworks:ai-chat', payload),
    models: (payload) => ipcRenderer.invoke('wireworks:ai-models', payload)
  },
  /**
   * koko: the launch bridge. While the native splash is up, the renderer
   * reports each warm-up stage and then says it is ready.
   */
  startup: {
    reportProgress: (progress) => ipcRenderer.send('wireworks:startup-progress', progress),
    reportReady: () => ipcRenderer.send('wireworks:startup-ready')
  }
});
