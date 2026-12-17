const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('orchestrator', {
  pickProjectDir: () => ipcRenderer.invoke('pick-project-dir'),
  getMemory: (projectDir) => ipcRenderer.invoke('memory:load', projectDir),
  start: (params) => ipcRenderer.invoke('orchestrator:start', params),
  cancel: () => ipcRenderer.invoke('orchestrator:cancel'),
  approve: (approved) => ipcRenderer.invoke('orchestrator:approve', approved),
  onEvent: (callback) => {
    ipcRenderer.on('orchestrator:event', (_event, payload) => callback(payload));
  },
});
