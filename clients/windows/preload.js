const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kdysDesktop', {
  isDesktopApp: true,
  getInfo: () => ipcRenderer.invoke('kdys-get-info'),
  discoverIp: () => ipcRenderer.invoke('kdys-discover-ip'),
  launchTarget: (opts) => ipcRenderer.invoke('kdys-launch-target', opts),
  toggleFullscreen: () => ipcRenderer.invoke('kdys-toggle-fullscreen'),
  pickDesktopSource: () => ipcRenderer.invoke('kdys-pick-desktop-source'),
  onServerReady: (cb) => ipcRenderer.on('kdys-server-ready', (_e, data) => cb(data))
});
