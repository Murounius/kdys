// KDYS Yönetim Paneli — Çekirdek Modül (Tema, Oturum, Navigasyon, Tarih & İmla Yardımcıları)
const apiBase = window.location.origin;

const AppState = {
  user: null,
  screens: [],
  screenGroups: [],
  diningConfig: null,
  slides: [],
  seminarPrograms: [],
  embeds: [],
  plannedWeeks: [],
  knownDishes: []
};

const PAGE_TITLES = {
  'page-overview': 'Ana Sayfa',
  'page-screens': 'Cihaz Listesi ve Eşleştirme',
  'page-device-groups': 'Ekran Grupları',
  'page-device-detail': 'Ekran Davranışı ve Ayarları',
  'page-slides': 'Slayt Akışı',
  'page-seminars': 'Seminer Programları',
  'page-menu': 'Yemek Menüsü',
  'page-broadcast-wizard': 'Program Yayını Sihirbazı',
  'page-livestream': 'Canlı Yayın Stüdyosu',
  'page-studio': 'Görsel Düzenleyici',
  'page-media': 'Materyal ve Klasörler',
  'page-conference': 'Salonlar',
  'page-preview': 'Canlı İzleme',
  'page-dining-settings': 'Kurum Kimliği',
  'page-monitoring': 'İzleme ve Ekran Uyarıları',
  'page-settings': 'Hesap ve Şifre'
};

const MODULE_GROUPS = {
  overview: {
    pages: ['page-overview'],
    tabs: []
  },
  content: {
    pages: ['page-slides', 'page-seminars', 'page-menu', 'page-media', 'page-studio'],
    tabs: [
      { page: 'page-slides', label: 'Slaytlar' },
      { page: 'page-seminars', label: 'Seminerler' },
      { page: 'page-menu', label: 'Yemek Menüsü' },
      { page: 'page-media', label: 'Medya Klasörleri' }
    ]
  },
  broadcast: {
    pages: ['page-broadcast-wizard', 'page-livestream'],
    tabs: [
      { page: 'page-livestream', label: 'Canlı Yayın Stüdyosu' },
      { page: 'page-broadcast-wizard', label: 'Saat Dilimi Planla' }
    ]
  },
  devices: {
    pages: ['page-screens', 'page-device-groups', 'page-conference', 'page-preview', 'page-device-detail'],
    tabs: [
      { page: 'page-screens', label: 'Ekran Listesi' },
      { page: 'page-device-groups', label: 'Ekran Grupları' },
      { page: 'page-conference', label: 'Salonlar' },
      { page: 'page-preview', label: 'Canlı İzleme' }
    ]
  },
  system: {
    pages: ['page-dining-settings', 'page-monitoring', 'page-settings'],
    tabs: [
      { page: 'page-dining-settings', label: 'Kurum Kimliği' },
      { page: 'page-settings', label: 'Sistem ve Güncelleme' }
    ]
  }
};

function getModuleForPage(pageId) {
  for (const [mod, def] of Object.entries(MODULE_GROUPS)) {
    if (def.pages.includes(pageId)) return mod;
  }
  return 'overview';
}

function renderModuleSubtabs(pageId) {
  const bar = document.getElementById('moduleSubtabsBar');
  if (!bar) return;
  const mod = getModuleForPage(pageId);
  const def = MODULE_GROUPS[mod];
  if (!def || !def.tabs || def.tabs.length === 0) {
    bar.classList.remove('visible');
    bar.innerHTML = '';
    return;
  }
  bar.classList.add('visible');
  bar.innerHTML = def.tabs.map(t => `
    <button type="button" class="module-subtab-btn ${t.page === pageId ? 'active' : ''}" onclick="navigateTo('${t.page}')">
      ${escapeHtml(t.label)}
    </button>
  `).join('');
}

// ============================================================================
// TEMA YÖNETİMİ (Varsayılan: Koyu Lacivert Tema, İsteğe Bağlı: Açık Tema)
// ============================================================================
function applyTheme(theme) {
  const mode = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', mode);
  localStorage.setItem('kdys_panel_theme', mode);
  const btn = document.getElementById('themeToggleBtn');
  if (btn) btn.textContent = mode === 'dark' ? 'Açık Tema' : 'Koyu Tema';
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

// ============================================================================
// BİLDİRİM (TOAST) & MODALLAR
// ============================================================================
function showToast(message, type = 'info') {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'success' ? ' success' : type === 'error' ? ' error' : '');
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, 3400);
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('open');
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('open');
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildTargetScreenOptionsHtml(selectedVal, opts = {}) {
  const sel = String(selectedVal || 'ALL');
  const options = [];
  if (opts.allowNone || sel === 'NONE') {
    options.push(`<option value="NONE" ${sel === 'NONE' ? 'selected' : ''}>Hiçbir Ekrana Atanmadı (Hazır Bekliyor)</option>`);
  }
  options.push(`<option value="ALL" ${sel === 'ALL' ? 'selected' : ''}>Tüm Yayın Ekranları</option>`);
  if (!opts.forOverride) {
    options.push(`<option value="GENERAL_ONLY" ${sel === 'GENERAL_ONLY' ? 'selected' : ''}>Yalnızca Genel / Seminer Ekranları</option>`);
    options.push(`<option value="DINING_ONLY" ${sel === 'DINING_ONLY' ? 'selected' : ''}>Yalnızca Yemekhane Ekranları</option>`);
  }

  // Ekran Grupları (GROUP:<GrupAdı>)
  const groupSet = new Set();
  (AppState.screenGroups || []).forEach(g => {
    if (g && g.name && g.name.trim()) groupSet.add(g.name.trim());
  });
  (AppState.screens || []).forEach(sc => {
    const t = String(sc.type || '').toLowerCase();
    if (!opts.forOverride && (t === 'conferencedesk' || t === 'conferencelectern')) return;
    const g = (sc.groupName || '').trim();
    if (g) groupSet.add(g);
  });
  Array.from(groupSet).sort((a, b) => a.localeCompare(b, 'tr')).forEach(g => {
    const val = `GROUP:${g}`;
    options.push(`<option value="${escapeHtml(val)}" ${sel === val ? 'selected' : ''}>Grup: ${escapeHtml(g)}</option>`);
  });

  // Tekil Ekranlar
  (AppState.screens || []).forEach(sc => {
    const t = String(sc.type || '').toLowerCase();
    if (!opts.forOverride && (t === 'conferencedesk' || t === 'conferencelectern')) return;
    options.push(`<option value="${escapeHtml(sc.deviceCode)}" ${sel === sc.deviceCode ? 'selected' : ''}>Ekran: ${escapeHtml(sc.name)} (${escapeHtml(sc.deviceCode)})</option>`);
  });
  return options.join('');
}

// ============================================================================
// TARİH VE TÜRKÇE İMLA YARDIMCILARI
// ============================================================================
function getLocalTodayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysToIso(isoStr, days) {
  const [y, m, d] = isoStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function getMondayOfIso(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay(); // 0=Paz, 1=Pzt
  const diff = dow === 0 ? -6 : (1 - dow);
  dt.setDate(dt.getDate() + diff);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatIsoTr(isoStr, withWeekday = false) {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr || '';
  const [y, m, d] = isoStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const opts = withWeekday
    ? { day: '2-digit', month: 'long', year: 'numeric', weekday: 'long' }
    : { day: '2-digit', month: 'short', year: 'numeric' };
  return dt.toLocaleDateString('tr-TR', opts);
}

const TR_FOOD_FIX_MAP = {
  'simit': 'Simit', 'pogaca': 'Poğaça', 'borek': 'Börek', 'corek': 'Çörek',
  'haslanmis': 'Haşlanmış', 'kizartma': 'Kızartma', 'kizartmasi': 'Kızartması',
  'corba': 'Çorba', 'corbasi': 'Çorbası', 'ezogelin': 'Ezogelin', 'tarhana': 'Tarhana',
  'yayla': 'Yayla', 'mercimek': 'Mercimek', 'sehriye': 'Şehriye', 'sehriyeli': 'Şehriyeli',
  'domates': 'Domates', 'salatalik': 'Salatalık', 'sogus': 'Söğüş', 'peynir': 'Peynir',
  'kasar': 'Kaşar', 'kasarli': 'Kaşarlı', 'beyaz': 'Beyaz', 'zeytin': 'Zeytin',
  'yesil': 'Yeşil', 'siyah': 'Siyah', 'tereyagi': 'Tereyağı', 'recel': 'Reçel',
  'bal': 'Bal', 'yumurta': 'Yumurta', 'omlet': 'Omlet', 'menemen': 'Menemen',
  'sucuk': 'Sucuk', 'sucuklu': 'Sucuklu', 'sosis': 'Sosis', 'patates': 'Patates',
  'pilav': 'Pilav', 'pilavi': 'Pilavı', 'pirinc': 'Pirinç', 'bulgur': 'Bulgur',
  'makarna': 'Makarna', 'eriste': 'Erişte', 'manti': 'Mantı', 'kofte': 'Köfte',
  'koftesi': 'Köftesi', 'izgara': 'Izgara', 'doner': 'Döner', 'tavuk': 'Tavuk',
  'pilic': 'Piliç', 'kebap': 'Kebap', 'kebabi': 'Kebabı', 'tas': 'Tas',
  'orman': 'Orman', 'turlu': 'Türlü', 'fasulye': 'Fasulye', 'nohut': 'Nohut',
  'bezelye': 'Bezelye', 'ispanak': 'Ispanak', 'karnabahar': 'Karnabahar',
  'brokoli': 'Brokoli', 'kabak': 'Kabak', 'patlican': 'Patlıcan', 'musakka': 'Musakka',
  'karniyarik': 'Karnıyarık', 'dolma': 'Dolma', 'sarma': 'Sarma', 'yogurt': 'Yoğurt',
  'cacik': 'Cacık', 'ayran': 'Ayran', 'salata': 'Salata', 'salatasi': 'Salatası',
  'coban': 'Çoban', 'mevsim': 'Mevsim', 'komposto': 'Komposto', 'hosaf': 'Hoşaf',
  'sutlac': 'Sütlaç', 'revani': 'Revani', 'baklava': 'Baklava', 'kadayif': 'Kadayıf',
  'kemalpasa': 'Kemalpaşa', 'sekerpare': 'Şekerpare', 'asure': 'Aşure',
  'meyve': 'Meyve', 'elma': 'Elma', 'portakal': 'Portakal', 'mandalina': 'Mandalina',
  'muz': 'Muz', 'uzum': 'Üzüm', 'cilek': 'Çilek', 'cay': 'Çay', 'sut': 'Süt',
  'ekmek': 'Ekmek', 'pide': 'Pide', 'lavas': 'Lavaş', 'gozleme': 'Gözleme',
  'acma': 'Açma', 'krem': 'Krem', 'cikolata': 'Çikolata', 'helva': 'Helva',
  'tahini': 'Tahinli', 'pekmez': 'Pekmez', 'soslu': 'Soslu', 'firin': 'Fırın',
  'firinda': 'Fırında', 'guvec': 'Güveç', 'sote': 'Sote', 'haslama': 'Haşlama',
  'kavurma': 'Kavurma', 'tava': 'Tava', 'balik': 'Balık', 'hamsi': 'Hamsi',
  'cig': 'Çiğ', 'cigkofte': 'Çiğköfte', 'icli': 'İçli', 'ekşili': 'Ekşili',
  'eksili': 'Ekşili', 'taze': 'Taze', 'kuru': 'Kuru', 'barbunya': 'Barbunya',
  'mercimekli': 'Mercimekli', 'ispanakli': 'Ispanaklı', 'peynirli': 'Peynirli',
  'kiymali': 'Kıymalı', 'patatesli': 'Patatesli', 'sebzeli': 'Sebzeli',
  'mantarli': 'Mantarlı', 'biber': 'Biber', 'dolmasi': 'Dolması'
};

function normalizeTurkishDishName(raw) {
  if (!raw) return '';
  let text = String(raw).replace(/\s+/g, ' ').trim();
  const isAllUpper = text === text.toLocaleUpperCase('tr-TR') && /[A-ZÇĞİÖŞÜ]/.test(text);
  return text.split(' ').map(word => {
    const cleanAscii = word
      .toLocaleLowerCase('tr-TR')
      .replace(/ı/g, 'i').replace(/İ/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g')
      .replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
      .replace(/[^a-z0-9]/g, '');
    if (TR_FOOD_FIX_MAP[cleanAscii]) {
      const punct = word.match(/[^a-zA-ZçğıöşüÇĞİÖŞÜ0-9]+$/)?.[0] || '';
      return TR_FOOD_FIX_MAP[cleanAscii] + punct;
    }
    if (isAllUpper) {
      const lower = word.toLocaleLowerCase('tr-TR');
      return lower.charAt(0).toLocaleUpperCase('tr-TR') + lower.slice(1);
    }
    return word;
  }).join(' ');
}

// ============================================================================
// NAVİGASYON
// ============================================================================
function navigateTo(pageId, btnEl) {
  document.querySelectorAll('.page-section').forEach(sec => sec.classList.remove('active'));
  const target = document.getElementById(pageId);
  if (target) target.classList.add('active');

  const mod = getModuleForPage(pageId);
  document.querySelectorAll('.sidebar-nav .nav-item').forEach(b => b.classList.remove('active'));
  const activeBtn = btnEl || document.querySelector(`.sidebar-nav .nav-item[data-module="${mod}"]`) || document.querySelector(`.sidebar-nav .nav-item[data-page="${pageId}"]`);
  if (activeBtn) activeBtn.classList.add('active');

  renderModuleSubtabs(pageId);

  const titleEl = document.getElementById('topbarPageTitle');
  if (titleEl) titleEl.textContent = PAGE_TITLES[pageId] || 'Yönetim Paneli';

  // Sayfaya özel yenileme
  if (typeof renderSidebarDevicesTree === 'function') renderSidebarDevicesTree();
  if (pageId === 'page-overview') refreshOverviewStats();
  if (pageId === 'page-menu') { renderCalendar(); loadPlannedWeeks(); }
  if (pageId === 'page-seminars' && typeof renderSeminarProgramsList === 'function') renderSeminarProgramsList();
  if (pageId === 'page-slides') {
    renderSlidesList();
    if (typeof renderSlidesSeminarBanner === 'function') renderSlidesSeminarBanner();
    if (typeof renderSlideCalendar === 'function') renderSlideCalendar();
  }
  if (pageId === 'page-media') loadMediaCenterFiles();
  if (pageId === 'page-conference') loadConferenceData();
  if (pageId === 'page-screens') { loadScreensList(); loadPendingDevices(); }
  if (pageId === 'page-device-groups' && typeof renderDeviceGroupsPage === 'function') renderDeviceGroupsPage();
  if (pageId === 'page-preview') renderPreviewCards();
  if (pageId === 'page-studio' && typeof renderStudioCanvas === 'function') renderStudioCanvas();
  if (pageId === 'page-livestream' && typeof refreshLiveStreamPage === 'function') refreshLiveStreamPage();
  if (pageId === 'page-broadcast-wizard' && typeof initBroadcastWizardPage === 'function') initBroadcastWizardPage();
  if (pageId === 'page-monitoring' && typeof renderMonitoringPage === 'function') renderMonitoringPage();
  if (pageId === 'page-settings') {
    if (typeof loadClientUpdateInfo === 'function') loadClientUpdateInfo();
    if (typeof loadAndroidUpdateInfo === 'function') loadAndroidUpdateInfo();
  }
}

// ============================================================================
// OTURUM YÖNETİMİ
// ============================================================================
async function handleLoginSubmit(e) {
  e.preventDefault();
  const username = document.getElementById('loginUsername').value.trim();
  const password = document.getElementById('loginPassword').value;
  const errBox = document.getElementById('loginErrorBox');
  const btn = document.getElementById('loginSubmitBtn');

  errBox.style.display = 'none';
  btn.disabled = true;
  btn.textContent = 'Giriş yapılıyor...';

  try {
    const res = await fetch(`${apiBase}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      localStorage.setItem('kdys_auth_token', data.token);
      localStorage.setItem('kdys_auth_user', JSON.stringify(data.user));
      AppState.user = data.user;
      onAuthenticated();
    } else {
      errBox.textContent = data.message || 'Kullanıcı adı veya şifre hatalı.';
      errBox.style.display = 'block';
    }
  } catch (err) {
    errBox.textContent = 'Sunucuya bağlanılamadı. Ağ bağlantısını kontrol edin.';
    errBox.style.display = 'block';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Giriş Yap';
  }
}

function logoutUser() {
  localStorage.removeItem('kdys_auth_token');
  localStorage.removeItem('kdys_auth_user');
  location.reload();
}

async function submitPasswordChange() {
  if (!AppState.user) return;
  const currentPassword = document.getElementById('curPassInput').value;
  const newPassword = document.getElementById('newPassInput').value;
  if (!currentPassword || newPassword.length < 6) {
    showToast('Mevcut şifreyi ve en az 6 karakterli yeni şifreyi girin.', 'error');
    return;
  }
  try {
    const res = await fetch(`${apiBase}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: AppState.user.username, currentPassword, newPassword })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      document.getElementById('curPassInput').value = '';
      document.getElementById('newPassInput').value = '';
      showToast('Şifreniz güncellendi.', 'success');
    } else {
      showToast(data.message || 'Şifre değiştirilemedi.', 'error');
    }
  } catch (e) {
    showToast('Sunucu hatası oluştu.', 'error');
  }
}

function onAuthenticated() {
  document.getElementById('loginOverlay').style.display = 'none';
  const u = AppState.user || { fullName: 'Yönetici', role: 'Admin' };
  document.getElementById('sidebarUserName').textContent = u.fullName || u.username || 'Yönetici';
  const roleNames = {
    Admin: 'Sistem Yöneticisi',
    DiningOperator: 'Yemekhane Sorumlusu',
    ConferenceOperator: 'Konferans Operatörü'
  };
  document.getElementById('sidebarUserRole').textContent = roleNames[u.role] || u.role;

  // Rol bazlı sade menü
  if (u.role === 'DiningOperator') {
    const cg = document.getElementById('navBtnConference');
    if (cg) cg.style.display = 'none';
  } else if (u.role === 'ConferenceOperator') {
    const ig = document.getElementById('navBtnContent');
    if (ig) ig.style.display = 'none';
  }

  // Başlangıç verilerini yükle
  initDashboardData();
}

async function initDashboardData() {
  await Promise.allSettled([
    loadDiningConfig(),
    typeof loadScreenGroups === 'function' ? loadScreenGroups() : Promise.resolve(),
    loadScreensList(),
    loadPendingDevices(),
    loadPlannedWeeks(),
    loadConferenceData(),
    loadMediaCenterFiles(),
    typeof loadClientUpdateInfo === 'function' ? loadClientUpdateInfo() : Promise.resolve()
  ]);

  if (typeof selectMenuDate === 'function') {
    selectMenuDate(getLocalTodayIso());
  }
  refreshOverviewStats();

  // Periyodik durum yenileme
  setInterval(() => {
    loadPendingDevices();
    loadScreensList();
  }, 15000);
}

// ============================================================================
// SAYFA BAŞLANGICI
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  applyTheme(localStorage.getItem('kdys_panel_theme') || 'dark');
  renderModuleSubtabs('page-overview');

  const savedToken = localStorage.getItem('kdys_auth_token');
  const savedUser = localStorage.getItem('kdys_auth_user');
  if (savedToken && savedUser) {
    try {
      AppState.user = JSON.parse(savedUser);
      onAuthenticated();
      return;
    } catch (e) {}
  }
  document.getElementById('loginOverlay').style.display = 'flex';
});
