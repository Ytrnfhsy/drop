import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { Bridge } from '../shared.ts';

const bridge: Bridge = {
  onTrack: (cb) => { ipcRenderer.on('track', (_e, track) => cb(track)); },
  onToggle: (cb) => { ipcRenderer.on('toggle', () => cb()); },
  onQueueEnd: (cb) => { ipcRenderer.on('queue-end', () => cb()); },
  ready: () => ipcRenderer.send('ready'),
  // Без UTF-8 у системі Electron псує шляхи з кирилицею аж до «/»; такі відкидаємо.
  openFiles: (files) => ipcRenderer.send('open', files
    .map((f) => ({ name: f.name, path: webUtils.getPathForFile(f) }))
    .filter(({ name, path }) => name && path.endsWith(`/${name}`))
    .map(({ path }) => path)),
  step: (delta, auto) => ipcRenderer.send('step', delta, auto),
  setReach: (reach) => ipcRenderer.send('reach', reach),
  onRoom: (cb) => { ipcRenderer.on('room', (_e, room) => cb(room)); },
  moveStart: () => ipcRenderer.send('move-start'),
  moveBy: (dx, dy) => ipcRenderer.send('move-by', dx, dy),
  setState: (state) => ipcRenderer.send('state', state),
  menu: () => ipcRenderer.send('menu'),
};
contextBridge.exposeInMainWorld('nx', bridge);
