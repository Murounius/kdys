// KDYS Windows Masaüstü Uygulaması — Ana Süreç (Electron)
// Web tarayıcı gerektirmeden tam ekran veya pencere modunda çalışır.
// Özellikler: Otomatik Sunucu IP Keşfi, Gerçek MAC Okuma, Pencere/Tam Ekran Geçişi (F11),
// Uyku Önleyici, OBS Mantığı Ekran/Pencere Yakalama Köprüsü, Yönetim Paneli ve Ekran Modu.

const { app, BrowserWindow, Menu, ipcMain, desktopCapturer, powerSaveBlocker, dialog, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');

const CONFIG_PATH = path.join(app.getPath('userData'), 'kdys-config.json');

let mainWindow = null;
let powerBlockerId = null;
let appConfig = loadConfig();

function loadConfig() {
  const defaults = {
    serverIp: '10.100.1.49',
    appMode: 'player',         // 'player' | 'admin'
    windowMode: 'fullscreen',  // 'fullscreen' | 'windowed'
    connectionMode: 'AUTO_MAC',// 'AUTO_MAC' | 'FIXED_DEVICE'
    fixedDeviceCode: 'KDYS-DINE-01',
    autoLaunch: false
  };
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return { ...defaults, ...JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) };
    }
  } catch (e) {}
  return defaults;
}

function saveConfig() {
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(appConfig, null, 2), 'utf8');
  } catch (e) {}
}

function getHardwareMacAddress() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (!net.internal && net.family === 'IPv4' && net.mac && net.mac !== '00:00:00:00:00:00') {
        return net.mac.toUpperCase();
      }
    }
  }
  return 'E4:5F:01:W1:00:01';
}

function probeKdysIp(ip, timeoutMs = 1100) {
  return new Promise((resolve) => {
    if (!ip) return resolve(null);
    const req = http.get(`http://${ip}/api/screens/discover`, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        if (res.statusCode === 200 && body.includes('"KDYS"')) {
          resolve(ip);
        } else {
          resolve(null);
        }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

async function discoverKdysServerIp(forceScan = false) {
  if (!forceScan) {
    const ok = await probeKdysIp(appConfig.serverIp, 1200);
    if (ok) return ok;
  }

  const prefixes = new Set();
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (!net.internal && net.family === 'IPv4' && net.address && !net.address.startsWith('169.254.')) {
        const parts = net.address.split('.');
        if (parts.length === 4) prefixes.add(parts.slice(0, 3).join('.'));
      }
    }
  }
  if (appConfig.serverIp && appConfig.serverIp.split('.').length === 4) {
    prefixes.add(appConfig.serverIp.split('.').slice(0, 3).join('.'));
  }

  for (const prefix of prefixes) {
    const probes = [];
    for (let i = 1; i <= 254; i++) {
      probes.push(probeKdysIp(`${prefix}.${i}`, 1100));
    }
    const results = await Promise.all(probes);
    const found = results.find(Boolean);
    if (found) {
      appConfig.serverIp = found;
      saveConfig();
      return found;
    }
  }
  return appConfig.serverIp;
}

function buildTargetUrl() {
  const ip = appConfig.serverIp || '10.100.1.49';
  if (appConfig.appMode === 'admin') {
    return `http://${ip}/admin/`;
  }
  const mac = getHardwareMacAddress();
  if (appConfig.connectionMode === 'FIXED_DEVICE') {
    return `http://${ip}/player/?device=${encodeURIComponent(appConfig.fixedDeviceCode || 'KDYS-DINE-01')}&mac=${encodeURIComponent(mac)}`;
  }
  return `http://${ip}/player/?mac=${encodeURIComponent(mac)}`;
}

function buildAppMenu() {
  const isFull = mainWindow ? mainWindow.isFullScreen() : (appConfig.windowMode === 'fullscreen');
  const template = [
    {
      label: 'Görünüm',
      submenu: [
        {
          label: isFull ? 'Pencere Moduna Geç (F11)' : 'Tam Ekran Moduna Geç (F11)',
          accelerator: 'F11',
          click: () => toggleWindowFullscreen()
        },
        {
          label: 'Yeniden Yükle',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow && mainWindow.loadURL(buildTargetUrl())
        },
        { type: 'separator' },
        {
          label: 'Yayın Ekranı (Player) Modu',
          type: 'radio',
          checked: appConfig.appMode === 'player',
          click: () => switchAppMode('player')
        },
        {
          label: 'Yönetim Paneli Modu',
          type: 'radio',
          checked: appConfig.appMode === 'admin',
          click: () => switchAppMode('admin')
        },
        { type: 'separator' },
        { role: 'quit', label: 'Çıkış' }
      ]
    },
    {
      label: 'Bağlantı ve Ayarlar',
      submenu: [
        {
          label: 'Sunucu IP\'sini Ağda Otomatik Bul',
          click: async () => {
            const found = await discoverKdysServerIp(true);
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Sunucu Keşfi',
              message: `Kullanılan KDYS Sunucu IP: ${found}\nCihaz MAC: ${getHardwareMacAddress()}`
            });
            mainWindow.loadURL(buildTargetUrl());
          }
        },
        {
          label: 'Bağlantı: Otomatik MAC Eşleştirme',
          type: 'radio',
          checked: appConfig.connectionMode === 'AUTO_MAC',
          click: () => {
            appConfig.connectionMode = 'AUTO_MAC';
            saveConfig();
            if (appConfig.appMode === 'player') mainWindow.loadURL(buildTargetUrl());
            buildAppMenu();
          }
        },
        {
          label: 'Bağlantı: Acil Sabit Yemekhane (KDYS-DINE-01)',
          type: 'radio',
          checked: appConfig.connectionMode === 'FIXED_DEVICE',
          click: () => {
            appConfig.connectionMode = 'FIXED_DEVICE';
            appConfig.fixedDeviceCode = 'KDYS-DINE-01';
            saveConfig();
            if (appConfig.appMode === 'player') mainWindow.loadURL(buildTargetUrl());
            buildAppMenu();
          }
        },
        { type: 'separator' },
        {
          label: 'Windows Açılışında Otomatik Başlat',
          type: 'checkbox',
          checked: !!appConfig.autoLaunch,
          click: (item) => {
            appConfig.autoLaunch = item.checked;
            app.setLoginItemSettings({ openAtLogin: item.checked });
            saveConfig();
          }
        },
        {
          label: 'Başlangıç Ayar Penceresini Aç',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => mainWindow && mainWindow.loadFile(path.join(__dirname, 'launcher.html'))
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function toggleWindowFullscreen() {
  if (!mainWindow) return;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  mainWindow.setMenuBarVisibility(!next);
  appConfig.windowMode = next ? 'fullscreen' : 'windowed';
  saveConfig();
  buildAppMenu();
}

function switchAppMode(mode) {
  appConfig.appMode = mode;
  saveConfig();
  if (mainWindow) {
    if (mode === 'admin' && mainWindow.isFullScreen()) {
      mainWindow.setFullScreen(false);
      mainWindow.setMenuBarVisibility(true);
    }
    mainWindow.loadURL(buildTargetUrl());
  }
  buildAppMenu();
}

async function createMainWindow() {
  powerBlockerId = powerSaveBlocker.start('prevent-display-sleep');

  const startFull = appConfig.windowMode === 'fullscreen' && appConfig.appMode === 'player';
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 840,
    minWidth: 960,
    minHeight: 600,
    title: 'KDYS Ekran',
    fullscreen: startFull,
    autoHideMenuBar: startFull,
    backgroundColor: '#f4f6f8',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false
    }
  });

  buildAppMenu();

  // Başlangıç argüman kontrolü (--launcher, --admin, --windowed, --fullscreen)
  const args = process.argv.slice(1);
  if (args.includes('--admin')) appConfig.appMode = 'admin';
  if (args.includes('--windowed')) {
    mainWindow.setFullScreen(false);
    mainWindow.setMenuBarVisibility(true);
  }
  if (args.includes('--launcher')) {
    await mainWindow.loadFile(path.join(__dirname, 'launcher.html'));
  } else {
    await mainWindow.loadFile(path.join(__dirname, 'launcher.html'));
    const ip = await discoverKdysServerIp(false);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('kdys-server-ready', {
        serverIp: ip,
        mac: getHardwareMacAddress(),
        config: appConfig
      });
    }
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ============================================================================
// IPC KÖPRÜSÜ (Başlatıcı & OBS Mantığı Canlı Pencere Yakalama)
// ============================================================================
ipcMain.handle('kdys-get-info', async () => ({
  config: appConfig,
  mac: getHardwareMacAddress()
}));

ipcMain.handle('kdys-discover-ip', async () => {
  const ip = await discoverKdysServerIp(true);
  return { serverIp: ip, mac: getHardwareMacAddress() };
});

ipcMain.handle('kdys-launch-target', async (_e, opts) => {
  appConfig = { ...appConfig, ...opts };
  saveConfig();
  if (mainWindow) {
    const wantFull = appConfig.windowMode === 'fullscreen';
    mainWindow.setFullScreen(wantFull);
    mainWindow.setMenuBarVisibility(!wantFull);
    buildAppMenu();
    await mainWindow.loadURL(buildTargetUrl());
  }
  return true;
});

ipcMain.handle('kdys-toggle-fullscreen', () => {
  toggleWindowFullscreen();
  return mainWindow ? mainWindow.isFullScreen() : false;
});

// OBS Mantığı: Bilgisayardaki açık pencereleri ve ekranları listele ve seçtir
ipcMain.handle('kdys-pick-desktop-source', async () => {
  const sources = await desktopCapturer.getSources({
    types: ['window', 'screen'],
    thumbnailSize: { width: 320, height: 180 }
  });

  if (!sources || sources.length === 0) return null;

  const pickerWin = new BrowserWindow({
    width: 740,
    height: 540,
    parent: mainWindow,
    modal: true,
    title: 'Yayınlanacak Ekran veya Pencereyi Seçin',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  const payload = sources.map(s => ({
    id: s.id,
    name: s.name,
    thumb: s.thumbnail.toDataURL()
  }));

  const html = `<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><style>
    body{font-family:'Segoe UI',sans-serif;background:#f4f6f8;color:#1d242b;margin:0;padding:18px;}
    h3{margin:0 0 12px;font-size:16px;}
    .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;}
    .item{background:#fff;border:1px solid #d5dce4;border-radius:8px;padding:10px;cursor:pointer;transition:border-color .15s;}
    .item:hover{border-color:#1f6e6c;box-shadow:0 2px 10px rgba(0,0,0,.08);}
    .item img{width:100%;height:130px;object-fit:contain;background:#14181e;border-radius:5px;}
    .name{margin-top:7px;font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  </style></head><body>
    <h3>Yayınlanacak Pencere veya Ekranı Seçin</h3>
    <div class="grid" id="grid"></div>
    <script>
      const { ipcRenderer } = require('electron');
      const items = ${JSON.stringify(payload)};
      document.getElementById('grid').innerHTML = items.map(it =>
        '<div class="item" onclick="pick(\\''+it.id+'\\')"><img src="'+it.thumb+'"><div class="name">'+it.name.replace(/</g,'&lt;')+'</div></div>'
      ).join('');
      function pick(id){ ipcRenderer.send('kdys-picker-selected', id); }
    </script>
  </body></html>`;

  return await new Promise((resolve) => {
    let resolved = false;
    const onSelect = (_e, id) => {
      if (!resolved) {
        resolved = true;
        resolve(id);
        if (!pickerWin.isDestroyed()) pickerWin.close();
      }
    };
    ipcMain.once('kdys-picker-selected', onSelect);
    pickerWin.on('closed', () => {
      ipcMain.removeListener('kdys-picker-selected', onSelect);
      if (!resolved) { resolved = true; resolve(null); }
    });
    pickerWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  });
});

app.whenReady().then(() => {
  createMainWindow();
  globalShortcut.register('F11', () => toggleWindowFullscreen());
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (powerBlockerId && powerSaveBlocker.isStarted(powerBlockerId)) {
    powerSaveBlocker.stop(powerBlockerId);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
