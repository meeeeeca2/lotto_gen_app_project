'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Renderer never touches fs/net directly; everything goes through IPC.
contextBridge.exposeInMainWorld('api', {
  loadStore: () => ipcRenderer.invoke('store:load'),
  saveStore: (data) => ipcRenderer.invoke('store:save', data),
  // Only ever called from an explicit user click in the renderer.
  fetchOnline: (round) => ipcRenderer.invoke('lotto:fetchOnline', round),
});
