'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('store', {
  load: () => ipcRenderer.invoke('data:load'),
  save: (data) => ipcRenderer.invoke('data:save', data),
  path: () => ipcRenderer.invoke('data:path'),
  openFolder: () => ipcRenderer.invoke('data:openFolder'),
  minimize: () => ipcRenderer.invoke('win:minimize'),
  close: () => ipcRenderer.invoke('win:close'),
  isPinned: () => ipcRenderer.invoke('win:isPinned'),
  togglePin: () => ipcRenderer.invoke('win:togglePin'),
});
