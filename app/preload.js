'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('timerHost', {
  init: () => ipcRenderer.invoke('init'),
  state: (state, typed) => ipcRenderer.send('state', state, typed),
  timer: () => ipcRenderer.invoke('timer'),
  onTimer: (fn) => ipcRenderer.on('timer', (_e, timer) => fn(timer)),
  full: () => ipcRenderer.send('full'),
  uncover: () => ipcRenderer.send('uncover'),
  saver: (minutes) => ipcRenderer.send('saver', minutes),
  onChoices: (fn) => ipcRenderer.on('choices', (_e, choices) => fn(choices)),
  dim: (on, strength) => ipcRenderer.send('dim', on, strength),
  close: () => ipcRenderer.send('close'),
  onShortcut: (fn) => ipcRenderer.on('shortcut', (_e, action) => fn(action))
});
