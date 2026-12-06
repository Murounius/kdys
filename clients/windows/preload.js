const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kdysDesktop', {
  isDesktopApp: true,
  getInfo: () => ipcRenderer.invoke('kdys-get-info'),
  discoverIp: () => ipcRenderer.invoke('kdys-discover-ip'),
  launchTarget: (opts) => ipcRenderer.invoke('kdys-launch-target', opts),
  toggleFullscreen: () => ipcRenderer.invoke('kdys-toggle-fullscreen'),
  setKioskLock: (locked) => ipcRenderer.invoke('kdys-set-kiosk-lock', locked),
  getKioskLockState: () => ipcRenderer.invoke('kdys-get-kiosk-lock-state'),
  openLauncher: () => ipcRenderer.invoke('kdys-open-launcher'),
  pickDesktopSource: () => ipcRenderer.invoke('kdys-pick-desktop-source'),
  checkForUpdates: () => ipcRenderer.invoke('kdys-check-updates'),
  getAppVersion: () => ipcRenderer.invoke('kdys-get-version'),
  onServerReady: (cb) => ipcRenderer.on('kdys-server-ready', (_e, data) => cb(data)),
  onRequestPinUnlock: (cb) => ipcRenderer.on('kdys-request-pin-unlock', () => cb())
});

