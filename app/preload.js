'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('timerHost', {
  init: () => ipcRenderer.invoke('init'),
  state: (state, typed) => ipcRenderer.send('state', state, typed),
  close: () => ipcRenderer.send('close'),
  onShortcut: (fn) => ipcRenderer.on('shortcut', (_e, action) => fn(action))
});
