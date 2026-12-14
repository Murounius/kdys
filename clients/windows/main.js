// KDYS Windows Masaüstü Uygulaması — Ana Süreç (Electron)
// Web tarayıcı gerektirmeden tam ekran veya pencere modunda çalışır.
// Özellikler: Otomatik Sunucu IP Keşfi, Gerçek MAC Okuma, Pencere/Tam Ekran Geçişi (F11),
// Uyku Önleyici, OBS Mantığı Ekran/Pencere Yakalama Köprüsü, Yönetim Paneli ve Ekran Modu.

const { app, BrowserWindow, Menu, ipcMain, desktopCapturer, powerSaveBlocker, dialog, globalShortcut, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');

const CONFIG_PATH = path.join(app.getPath('userData'), 'kdys-config.json');

let mainWindow = null;
let powerBlockerId = null;
let appConfig = loadConfig();

const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
app.userAgentFallback = CHROME_UA;

// Yerel ağdaki HTTP sunucularında (örn. http://10.100.1.49) ekran yakalama (mediaDevices) API'sinin
// sorunsuz açılması için kayıtlı sunucu origin'ini güvenli olarak işaretle
(function registerSecureOrigins() {
  const origins = new Set(['http://localhost', 'http://127.0.0.1']);
  if (appConfig && appConfig.serverIp) {
    origins.add(`http://${appConfig.serverIp}`);
  }
  origins.add('http://10.100.1.49');
  app.commandLine.appendSwitch('unsafely-treat-insecure-origin-as-secure', Array.from(origins).join(','));
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  // 30-40 sn hareketsizlik veya arka plan slayt geçişinde video/WebRTC/YouTube donmasını önle
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
})();

function loadConfig() {
  const defaults = {
    serverIp: '10.100.1.49',
    appMode: 'player',         // 'player' | 'admin'
    windowMode: 'windowed',    // 'fullscreen' | 'windowed'
    kioskLock: true,           // Yayın ekranı tam ekrandayken Alt+F4 / görev çubuğu / dokunmatik kilidi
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
        },
        { type: 'separator' },
        {
          label: `Güncellemeleri Şimdi Denetle (v${app.getVersion()})`,
          click: () => checkAndInstallServerUpdate({ interactive: true })
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

let isKioskLockedNow = false;

function applyKioskLockState(locked) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const shouldLock = !!locked && appConfig.appMode === 'player';
  isKioskLockedNow = shouldLock;
  if (shouldLock) {
    mainWindow.setMenuBarVisibility(false);
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    mainWindow.setKiosk(true);
  } else {
    mainWindow.setKiosk(false);
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setFullScreen(false);
    mainWindow.setMenuBarVisibility(true);
  }
  buildAppMenu();
}

function toggleWindowFullscreen() {
  if (!mainWindow) return;
  // Ekran kilidi aktifken F11 ile yetkisiz çıkışı engelle -> PIN sor!
  if (isKioskLockedNow) {
    mainWindow.webContents.send('kdys-request-pin-unlock');
    return;
  }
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
    if (mode === 'admin') {
      applyKioskLockState(false);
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
      webSecurity: false,
      webviewTag: true,
      backgroundThrottling: false
    }
  });

  // Panel içinden "Yemekhane Ekranını Aç" (target="_blank") ile açılan pencerelere de preload + webviewTag + Chrome UA aktar!
  mainWindow.webContents.setWindowOpenHandler(() => ({
    action: 'allow',
    overrideBrowserWindowOptions: {
      width: 1280,
      height: 760,
      autoHideMenuBar: true,
      backgroundColor: '#070b14',
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: false,
        webviewTag: true,
        backgroundThrottling: false
      }
    }
  }));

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

  // Kiosk ekran kilidi aktifken Alt+F4 veya pencere kapatmayı engelle (PIN ile açılır)
  mainWindow.on('close', (e) => {
    if (isKioskLockedNow) {
      e.preventDefault();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('kdys-request-pin-unlock');
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ============================================================================
// IPC KÖPRÜSÜ (Başlatıcı & OBS Mantığı Canlı Pencere Yakalama)
// ============================================================================
ipcMain.handle('kdys-get-info', async () => ({
  config: appConfig,
  mac: getHardwareMacAddress(),
  version: app.getVersion(),
  isPortable: !!process.env.PORTABLE_EXECUTABLE_FILE
}));

ipcMain.handle('kdys-get-version', () => app.getVersion());

ipcMain.handle('kdys-check-updates', async () => {
  return await checkAndInstallServerUpdate({ interactive: false });
});

ipcMain.handle('kdys-discover-ip', async () => {
  const ip = await discoverKdysServerIp(true);
  return { serverIp: ip, mac: getHardwareMacAddress() };
});

ipcMain.handle('kdys-launch-target', async (_e, opts) => {
  appConfig = { ...appConfig, ...opts };
  if (typeof opts.autoLaunch === 'boolean') {
    try { app.setLoginItemSettings({ openAtLogin: opts.autoLaunch }); } catch (e) {}
  }
  saveConfig();
  if (mainWindow) {
    const wantFull = appConfig.windowMode === 'fullscreen';
    if (appConfig.appMode === 'player' && wantFull && appConfig.kioskLock !== false) {
      applyKioskLockState(true);
    } else {
      isKioskLockedNow = false;
      mainWindow.setKiosk(false);
      mainWindow.setAlwaysOnTop(false);
      mainWindow.setFullScreen(wantFull);
      mainWindow.setMenuBarVisibility(!wantFull);
      buildAppMenu();
    }
    await mainWindow.loadURL(buildTargetUrl());
  }
  return true;
});

ipcMain.handle('kdys-open-launcher', async () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    applyKioskLockState(false);
    await mainWindow.loadFile(path.join(__dirname, 'launcher.html'));
  }
  return true;
});

ipcMain.handle('kdys-set-kiosk-lock', (_e, locked) => {
  appConfig.kioskLock = !!locked;
  saveConfig();
  applyKioskLockState(!!locked);
  return isKioskLockedNow;
});

ipcMain.handle('kdys-get-kiosk-lock-state', () => isKioskLockedNow);

ipcMain.handle('kdys-toggle-fullscreen', () => {
  toggleWindowFullscreen();
  return mainWindow ? mainWindow.isFullScreen() : false;
});

// OBS Mantığı: Bilgisayardaki açık pencereleri ve ekranları listele ve seçtir
ipcMain.handle('kdys-pick-desktop-source', async () => {
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: { width: 280, height: 158 },
    fetchWindowIcons: false
  });

  if (!sources || sources.length === 0) return null;

  const pickerWin = new BrowserWindow({
    width: 760,
    height: 560,
    parent: mainWindow,
    modal: true,
    title: 'Yayınlanacak Ekran veya Pencereyi Seçin',
    autoHideMenuBar: true,
    backgroundColor: '#f4f6f8',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  const payload = sources
    .filter(s => s.name && s.name.trim().length > 0)
    .map(s => ({
      id: s.id,
      name: s.name,
      thumb: s.thumbnail ? s.thumbnail.toDataURL() : ''
    }));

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
    pickerWin.webContents.once('did-finish-load', () => {
      if (!pickerWin.isDestroyed()) {
        pickerWin.webContents.send('kdys-sources-list', payload);
      }
    });
    pickerWin.loadFile(path.join(__dirname, 'picker.html'));
  });
});

process.on('uncaughtException', (err) => {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'kdys-error.log'), `[${new Date().toISOString()}] ${err.stack || err}\n`);
  } catch (e) {}
});

function configureSessionForYoutubeAndMedia() {
  const targets = [session.defaultSession, session.fromPartition('persist:kdys-yt')];

  targets.forEach((ses) => {
    ses.setUserAgent(CHROME_UA);

    // Medya / ekran yakalama izinlerini otomatik onayla
    ses.setPermissionRequestHandler((_webContents, permission, callback) => {
      const allowed = ['media', 'display-capture', 'fullscreen', 'clipboard-read', 'notifications', 'mediaKeySystem'];
      callback(allowed.includes(permission));
    });

    // Yalnızca YouTube /embed/ isteklerine Referer ekle (googlevideo.com video segment CDN'ine dokunma!)
    ses.webRequest.onBeforeSendHeaders(
      { urls: ['*://*.youtube.com/embed/*', '*://*.youtube-nocookie.com/embed/*'] },
      (details, callback) => {
        const headers = { ...details.requestHeaders };
        headers['User-Agent'] = CHROME_UA;
        headers['Referer'] = 'https://kdys.kurum.local/';
        headers['Origin'] = 'https://kdys.kurum.local';
        callback({ requestHeaders: headers });
      }
    );
  });
}

// ============================================================================
// YEREL SUNUCUDAN SESSİZ OTOMATİK GÜNCELLEYİCİ (Windows Setup Kurulumu İçin)
// ============================================================================
let isUpdateCheckRunning = false;

function compareVersions(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function logUpdate(msg) {
  try {
    fs.appendFileSync(
      path.join(app.getPath('userData'), 'kdys-updater.log'),
      `[${new Date().toISOString()}] ${msg}\n`
    );
  } catch (e) {}
}

function httpGetJson(url, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
  });
}

function downloadFileToPath(url, destPath, timeoutMs = 180000) {
  return new Promise((resolve, reject) => {
    const partPath = destPath + '.part';
    try { if (fs.existsSync(partPath)) fs.unlinkSync(partPath); } catch (e) {}

    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`İndirme hatası: HTTP ${res.statusCode}`));
      }
      const ws = fs.createWriteStream(partPath);
      res.pipe(ws);
      ws.on('finish', () => {
        ws.close(() => {
          try {
            if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
            fs.renameSync(partPath, destPath);
            resolve(destPath);
          } catch (e) {
            reject(e);
          }
        });
      });
      ws.on('error', (err) => {
        try { fs.unlinkSync(partPath); } catch (e) {}
        reject(err);
      });
    });
    req.on('error', (err) => {
      try { fs.unlinkSync(partPath); } catch (e) {}
      reject(err);
    });
    req.on('timeout', () => {
      req.destroy();
      try { fs.unlinkSync(partPath); } catch (e) {}
      reject(new Error('İndirme zaman aşımına uğradı'));
    });
  });
}

async function checkAndInstallServerUpdate({ interactive = false } = {}) {
  if (isUpdateCheckRunning) return { status: 'busy' };
  const serverIp = appConfig.serverIp || '10.100.1.49';
  const currentVersion = app.getVersion();
  const isPortable = !!process.env.PORTABLE_EXECUTABLE_FILE;
  isUpdateCheckRunning = true;

  try {
    const info = await httpGetJson(`http://${serverIp}/api/screens/client-update?t=${Date.now()}`, 8000);
    if (!info || !info.available || !info.version || !info.downloadUrl) {
      if (interactive && mainWindow && !mainWindow.isDestroyed()) {
        dialog.showMessageBox(mainWindow, {
          type: 'info',
          title: 'Güncelleme Kontrolü',
          message: `KDYS Ekran güncel (v${currentVersion}). Sunucuda yeni kurulum paketi bulunmuyor.`
        });
      }
      return { status: 'up-to-date', currentVersion };
    }

    if (compareVersions(info.version, currentVersion) <= 0) {
      if (interactive && mainWindow && !mainWindow.isDestroyed()) {
        dialog.showMessageBox(mainWindow, {
          type: 'info',
          title: 'Güncelleme Kontrolü',
          message: `Uygulama zaten en güncel sürümde (v${currentVersion}).`
        });
      }
      return { status: 'up-to-date', currentVersion, serverVersion: info.version };
    }

    logUpdate(`Yeni sürüm bulundu: v${currentVersion} -> v${info.version} (portable=${isPortable})`);

    if (isPortable) {
      if (interactive && mainWindow && !mainWindow.isDestroyed()) {
        dialog.showMessageBox(mainWindow, {
          type: 'info',
          title: 'Yeni Sürüm Hazır',
          message: `Sunucuda yeni sürüm (v${info.version}) mevcut.\n\nBu ekran şu an kurulumsuz (taşınabilir) .exe ile çalışıyor. Otomatik sessiz güncelleme için bir kez "KDYS Ekran Setup" ile kurulum yapmanız gerekir.`
        });
      }
      return { status: 'portable-skip', currentVersion, serverVersion: info.version };
    }

    if (!app.isPackaged) {
      logUpdate('Geliştirme modunda çalışıyor, otomatik kurulum atlandı.');
      return { status: 'dev-skip', currentVersion, serverVersion: info.version };
    }

    const downloadUrl = info.downloadUrl.startsWith('http')
      ? info.downloadUrl
      : `http://${serverIp}${info.downloadUrl}`;
    const installerPath = path.join(os.tmpdir(), `kdys-setup-v${info.version}.exe`);

    logUpdate(`İndiriliyor: ${downloadUrl} -> ${installerPath}`);
    await downloadFileToPath(downloadUrl, installerPath);

    const stat = fs.statSync(installerPath);
    if (stat.size < 10 * 1024 * 1024 || (info.fileSizeBytes && Math.abs(stat.size - info.fileSizeBytes) > 4096)) {
      logUpdate(`İndirilen dosya boyutu geçersiz (${stat.size} bayt), kurulum iptal edildi.`);
      try { fs.unlinkSync(installerPath); } catch (e) {}
      return { status: 'invalid-size' };
    }

    logUpdate(`Kurulum başlatılıyor (sessiz /S): ${installerPath}`);
    isKioskLockedNow = false;
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setKiosk(false);
        mainWindow.setAlwaysOnTop(false);
      }
    } catch (e) {}

    const child = spawn(installerPath, ['/S'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    child.unref();

    setTimeout(() => {
      app.exit(0);
    }, 1200);

    return { status: 'installing', serverVersion: info.version };
  } catch (err) {
    logUpdate(`Güncelleme kontrol hatası: ${err.message}`);
    if (interactive && mainWindow && !mainWindow.isDestroyed()) {
      dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: 'Güncelleme Kontrolü',
        message: `Sunucuya ulaşılamadı veya kontrol yapılamadı:\n${err.message}`
      });
    }
    return { status: 'error', error: err.message };
  } finally {
    isUpdateCheckRunning = false;
  }
}

app.whenReady().then(() => {
  configureSessionForYoutubeAndMedia();
  createMainWindow();
  try {
    globalShortcut.register('F11', () => toggleWindowFullscreen());
    globalShortcut.register('CommandOrControl+Shift+A', () => {
      if (mainWindow) {
        applyKioskLockState(false);
        mainWindow.setFullScreen(false);
        mainWindow.loadFile(path.join(__dirname, 'launcher.html'));
        mainWindow.focus();
      }
    });
  } catch (e) {}

  // Yerel sunucudan otomatik istemci güncelleme kontrolü (açılıştan 20 sn sonra ve her 15 dk'da bir)
  setTimeout(() => checkAndInstallServerUpdate({ interactive: false }), 20000);
  setInterval(() => checkAndInstallServerUpdate({ interactive: false }), 15 * 60 * 1000);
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
