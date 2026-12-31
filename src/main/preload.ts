import { contextBridge, ipcRenderer } from 'electron';
import type { Bridge } from '../shared.ts';

const bridge: Bridge = {
  onTrack: (cb) => { ipcRenderer.on('track', (_e, track) => cb(track)); },
  onToggle: (cb) => { ipcRenderer.on('toggle', () => cb()); },
  ready: () => ipcRenderer.send('ready'),
  setRadius: (radius) => ipcRenderer.send('radius', radius),
  setState: (state) => ipcRenderer.send('state', state),
  menu: () => ipcRenderer.send('menu'),
};
contextBridge.exposeInMainWorld('nx', bridge);
