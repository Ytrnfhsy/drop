import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { Bridge } from '../shared.ts';

const bridge: Bridge = {
  onSettings: (cb) => { ipcRenderer.on('settings', (_e, settings) => cb(settings)); },
  changeSettings: (settings) => ipcRenderer.send('change-settings', settings),
  onAutostart: (cb) => { ipcRenderer.on('autostart', (_e, on) => cb(on)); },
  setAutostart: (on) => ipcRenderer.send('set-autostart', on),
  shareLook: (look) => ipcRenderer.send('look', look),
  onLook: (cb) => { ipcRenderer.on('look', (_e, look) => cb(look)); },
  openSettings: () => ipcRenderer.send('open-settings'),
  pageReady: () => ipcRenderer.send('page-ready'),
  onMenu: (cb) => { ipcRenderer.on('menu-open', (_e, state) => cb(state)); },
  onUpdate: (cb) => { ipcRenderer.on('update', (_e, update) => cb(update)); },
  menuReady: () => ipcRenderer.send('menu-ready'),
  pick: (pick) => ipcRenderer.send('menu-pick', pick),
  onTrack: (cb) => { ipcRenderer.on('track', (_e, track) => cb(track)); },
  onToggle: (cb) => { ipcRenderer.on('toggle', () => cb()); },
  onQueueEnd: (cb) => { ipcRenderer.on('queue-end', () => cb()); },
  ready: () => ipcRenderer.send('ready'),
  // Без UTF-8 у системі Electron псує шляхи з кирилицею аж до «/»; такі відкидаємо.
  openFiles: (files) => ipcRenderer.send('open', files
    .map((f) => ({ name: f.name, path: webUtils.getPathForFile(f) }))
    .filter(({ name, path }) => name && (path.endsWith(`/${name}`) || path.endsWith(`\\${name}`)))
    .map(({ path }) => path)),
  onQueue: (cb) => { ipcRenderer.on('queue', (_e, queue) => cb(queue)); },
  jump: (index) => ipcRenderer.send('jump', index),
  setBig: (big) => ipcRenderer.send('big', big),
  onPinned: (cb) => { ipcRenderer.on('pinned', (_e, pinned) => cb(pinned)); },
  setPinned: (pinned) => ipcRenderer.send('pin', pinned),
  step: (delta, auto) => ipcRenderer.send('step', delta, auto),
  setReach: (reach) => ipcRenderer.send('reach', reach),
  onLeft: (cb) => { ipcRenderer.on('left', () => cb()); },
  onPlace: (cb) => { ipcRenderer.on('place', (_e, place) => cb(place)); },
  moveStart: () => ipcRenderer.send('move-start'),
  moveBy: (dx, dy) => ipcRenderer.send('move-by', dx, dy),
  onVolume: (cb) => { ipcRenderer.on('volume', (_e, volume) => cb(volume)); },
  rememberPlace: (id, seconds) => ipcRenderer.send('remember-place', id, seconds),
  rememberVolume: (volume) => ipcRenderer.send('remember-volume', volume),
  setState: (state) => ipcRenderer.send('state', state),
  menu: () => ipcRenderer.send('menu'),
};
contextBridge.exposeInMainWorld('nx', bridge);
