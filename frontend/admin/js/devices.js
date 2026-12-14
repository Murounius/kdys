// KDYS Yönetim Paneli — Cihazlar Ağaç Menüsü, Tekil Ekran Davranışı & Ekran Grupları Yönetimi
// Her ekranın bağımsız yayın davranışı (karma döngü, slayt, seminer, yemek, canlı yayın, özel duyuru),
// her ekranın kendi bağımsız alt kayan yazısı (ticker) ve gruplara tek seferde toplu aktarım sağlar.

let selectedDeviceCodeForDetail = null;
let currentDeviceDraftConfig = null;
let isDevicesTreeCollapsed = false;
let isConfSubtreeOpen = false;
let activeBulkTargetGroup = '';

async function loadScreenGroups() {
  try {
    const res = await fetch(`${apiBase}/api/screens/groups`);
    if (res.ok) {
      AppState.screenGroups = await res.json();
    }
  } catch (e) {}
  refreshGroupTargetDropdowns();
  if (document.getElementById('page-device-groups')?.classList.contains('active')) {
    renderDeviceGroupsPage();
  }
}

function getKnownGroupNames() {
  const set = new Set(['Genel', 'Yemekhane']);
  (AppState.screenGroups || []).forEach(g => {
    if (g && g.name && g.name.trim()) set.add(g.name.trim());
  });
  (AppState.screens || []).forEach(s => {
    if (s.groupName && s.groupName.trim()) set.add(s.groupName.trim());
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
}

function populateGroupSelectElement(selectId, selectedName) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  const groups = getKnownGroupNames();
  const target = (selectedName || 'Genel').trim() || 'Genel';
  if (!groups.includes(target)) groups.push(target);

  const syncMap = new Map();
  (AppState.screenGroups || []).forEach(g => {
    if (g && g.name) syncMap.set(g.name.trim().toLowerCase(), !!g.isSynchronized);
  });

  sel.innerHTML = groups.map(g => {
    const isSync = syncMap.get(g.toLowerCase());
    const suffix = isSync ? ' (Senkron)' : '';
    return `<option value="${escapeHtml(g)}" ${g === target ? 'selected' : ''}>${escapeHtml(g)}${suffix}</option>`;
  }).join('');
  sel.value = target;
}

async function quickCreateGroupForSelect(selectId) {
  const name = prompt('Yeni ekran grubu adını girin (örn: Resepsiyon, 1. Kat Koridor):');
  if (!name || !name.trim()) return;
  const cleanName = name.trim();
  const isSync = confirm(`"${cleanName}" grubundaki ekranlar birbirleriyle senkronize oynasın mı?\n\nTamam = Evet (Aynı saniyede aynı slayt)\nİptal = Hayır (Bağımsız)`);
  try {
    const res = await fetch(`${apiBase}/api/screens/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: cleanName, description: '', isSynchronized: isSync })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      showToast(data.message || 'Grup oluşturuldu.', 'success');
      await loadScreenGroups();
      populateGroupSelectElement(selectId, cleanName);
    } else if (res.status === 409) {
      await loadScreenGroups();
      populateGroupSelectElement(selectId, cleanName);
      showToast(`"${cleanName}" grubu seçildi.`, 'info');
    } else {
      showToast(data.message || 'Grup oluşturulamadı.', 'error');
    }
  } catch (e) {
    showToast('Sunucu bağlantı hatası.', 'error');
  }
}

function isConferenceScreenObj(s) {
  const t = String(s?.type || '').toLowerCase();
  const c = String(s?.deviceCode || '').toUpperCase();
  return t === 'conferencedesk' || t === 'conferencelectern' || c.includes('DESK') || c.includes('LECTERN');
}

function getDefaultScreenBehaviorProfile(screen) {
  const isDining = String(screen?.type || '').toLowerCase() === 'dininghall'
    || String(screen?.deviceCode || '').toUpperCase().includes('DINE');

  const defaults = {
    behaviorMode: 'custom_mix', // custom_mix | only_dining | only_seminar | only_slides | only_livestream | only_announcement
    showDiningMenu: isDining,
    diningSlideDuration: Number(AppState.diningConfig?.sideZoneSlideIntervalSeconds) || 15,
    showSeminars: true,
    showSlides: true,
    liveStreamChannel: 'canli-1',
    liveStreamYoutubeUrl: '',
    announcementTitle: 'KURUMSAL DUYURU',
    announcementBody: '',
    announcementBgColor: '#0f172a',
    showTicker: isDining, // Yemekhane ekranında varsayılan açık, diğer ekranlarda varsayılan kapalı
    tickerText: '',       // Boşsa kurum genel metni kullanılır, doluysa bu ekrana özel metin kayar
    headerSubtitle: isDining ? 'Yemekhane Bilgi Sistemi' : 'Kurumsal Bilgi Ekranı',
    safePadX: 0,
    safePadY: 0,
    // Bu ekrana özel canlı yayın
    liveEnabled: false,
    liveSourceType: 'youtube', // youtube | channel
    liveShowMode: 'in_loop', // in_loop | fullscreen
    liveLoopDuration: 60,
    liveFrameless: true, // Canlı yayın varsayılan olarak çerçevesiz tam ekran başlar
    liveTitle: 'Canlı Yayın',
    liveStreams: [],     // Birden fazla canlı yayını döngüde döndürmek için liste
    playlistOrder: [],   // Bu ekranda döngüye giren tüm öğelerin özel sırası (orderKey dizisi)
    hiddenPlaylistKeys: [], // Bu ekranda geçici olarak gizlenen öğeler (diğer ekranları etkilemez)
    removedPlaylistKeys: [], // Bu ekrandan tamamen kaldırılan ortak öğeler (listede görünmez, gruba da uygulanır)
    muteAudio: false,    // Sessiz oynatma (tüm video/YouTube seslerini kapatır)
    scheduledPrograms: [] // Saat dilimli zamanlanmış programlar
  };

  let merged = defaults;
  if (screen && screen.currentConfigJson) {
    try {
      const parsed = typeof screen.currentConfigJson === 'string'
        ? JSON.parse(screen.currentConfigJson)
        : screen.currentConfigJson;
      if (parsed && typeof parsed === 'object') {
        merged = { ...defaults, ...parsed };
      }
    } catch (e) {}
  }
  // Eski "Sadece Canlı Yayın" davranışını yeni ekran bazlı canlı yayın yapısına çevir
  if (merged.behaviorMode === 'only_livestream') {
    merged = {
      ...merged,
      behaviorMode: 'custom_mix',
      liveEnabled: true,
      liveShowMode: 'fullscreen',
      liveSourceType: merged.liveStreamYoutubeUrl ? 'youtube' : 'channel'
    };
  }
  return merged;
}

function getNormalizedLiveStreams(cfg) {
  if (!cfg) return [];
  if (Array.isArray(cfg.liveStreams) && cfg.liveStreams.length > 0) {
    return cfg.liveStreams.map((item, idx) => ({
      id: item.id || ('ls_' + idx),
      title: item.title || 'Canlı Yayın',
      sourceType: item.sourceType === 'channel' ? 'channel' : 'youtube',
      url: (item.url || '').trim(),
      channel: (item.channel || 'canli-1').trim(),
      durationSeconds: Math.max(10, parseInt(item.durationSeconds, 10) || 60),
      frameless: item.frameless !== false
    }));
  }
  const yt = (cfg.liveStreamYoutubeUrl || '').trim();
  const ch = (cfg.liveStreamChannel || '').trim();
  if (cfg.liveEnabled && ((cfg.liveSourceType !== 'channel' && yt) || (cfg.liveSourceType === 'channel' && ch))) {
    return [{
      id: 'ls_primary',
      title: cfg.liveTitle || 'Canlı Yayın',
      sourceType: cfg.liveSourceType === 'channel' ? 'channel' : 'youtube',
      url: yt,
      channel: ch || 'canli-1',
      durationSeconds: Math.max(10, parseInt(cfg.liveLoopDuration, 10) || 60),
      frameless: cfg.liveFrameless !== false
    }];
  }
  return [];
}

function getLiveSummaryText(cfg) {
  if (!cfg || !cfg.liveEnabled) return '';
  const streams = getNormalizedLiveStreams(cfg);
  if (streams.length > 1) {
    return `${streams.length} Canlı Yayın Döngüsü`;
  }
  const src = cfg.liveSourceType === 'channel'
    ? `Kanal: ${cfg.liveStreamChannel || 'canli-1'}`
    : 'YouTube / Web';
  return `${cfg.liveShowMode === 'in_loop' ? 'Döngüde' : 'Tam Ekran'} • ${src}`;
}

// Seçilen ekranların profillerine yama uygular (her ekran kendi ayarını korur, sadece verilen alanlar değişir)
async function patchScreenProfiles(deviceCodes, patch) {
  const codes = Array.from(new Set(deviceCodes || [])).filter(Boolean);
  let ok = 0, fail = 0;
  for (const code of codes) {
    const screen = (AppState.screens || []).find(s => s.deviceCode === code);
    if (!screen) { fail++; continue; }
    const current = getDefaultScreenBehaviorProfile(screen);
    const next = { ...current, ...patch };
    try {
      const res = await fetch(`${apiBase}/api/screens/by-code/${encodeURIComponent(code)}/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentConfigJson: JSON.stringify(next) })
      });
      if (res.ok) {
        ok++;
        screen.currentConfigJson = JSON.stringify(next);
      } else {
        fail++;
      }
    } catch (e) {
      fail++;
    }
  }
  return { ok, fail };
}

function parseDeviceBehaviorProfile(screen) {
  return getDefaultScreenBehaviorProfile(screen);
}

function getBehaviorSummaryLabel(screen) {
  if (isConferenceScreenObj(screen)) return 'Konferans Masa/Kürsü';
  const cfg = getDefaultScreenBehaviorProfile(screen);
  const map = {
    only_dining: 'Sadece Yemek Menüsü',
    only_seminar: 'Sadece Seminer Programı',
    only_slides: 'Sadece Slayt Akışı',
    only_announcement: 'Özel Duyuru Panosu'
  };
  if (cfg.liveEnabled && cfg.liveShowMode !== 'in_loop') {
    return `Canlı Yayın (${cfg.liveSourceType === 'channel' ? (cfg.liveStreamChannel || 'canli-1') : 'YouTube'})`;
  }
  if (map[cfg.behaviorMode]) return map[cfg.behaviorMode] + (cfg.liveEnabled ? ' + Canlı' : '');
  const parts = [];
  if (cfg.liveEnabled) parts.push('Canlı');
  if (cfg.showDiningMenu) parts.push('Yemek');
  if (cfg.showSeminars) parts.push('Seminer');
  if (cfg.showSlides) parts.push('Slayt');
  return parts.length > 0 ? parts.join(' + ') : 'Bekleme Ekranı';
}

// ============================================================================
// 1. SOL AĞAÇ MENÜ: CİHAZLAR VE EKRAN LİSTESİ
// ============================================================================
function toggleDevicesNavTree() {
  isDevicesTreeCollapsed = !isDevicesTreeCollapsed;
  const wrap = document.getElementById('navDevicesTreeBody');
  const arrow = document.getElementById('navDevicesTreeArrow');
  if (wrap) wrap.style.display = isDevicesTreeCollapsed ? 'none' : 'block';
  if (arrow) arrow.textContent = isDevicesTreeCollapsed ? '▸' : '▾';
}

function toggleConfScreensSubtree() {
  isConfSubtreeOpen = !isConfSubtreeOpen;
  renderSidebarDevicesTree();
}

function renderSidebarDevicesTree() {
  const container = document.getElementById('navDevicesTreeList');
  if (!container) return;

  const allScreens = AppState.screens || [];
  const mainScreens = allScreens.filter(s => !isConferenceScreenObj(s));
  const confScreens = allScreens.filter(s => isConferenceScreenObj(s));

  if (allScreens.length === 0) {
    container.innerHTML = `<div style="font-size:11.5px; color:var(--text-muted); padding:4px 8px;">Henüz kayıtlı ekran yok</div>`;
    return;
  }

  const isDetailPageActive = document.getElementById('page-device-detail')?.classList.contains('active');

  const buildLeafHtml = (s) => {
    const isSel = isDetailPageActive && selectedDeviceCodeForDetail === s.deviceCode;
    return `
      <button type="button" class="nav-tree-leaf ${isSel ? 'active' : ''}"
              onclick="openDeviceBehaviorPage('${escapeHtml(s.deviceCode)}')"
              title="${escapeHtml(s.name)} (${escapeHtml(s.deviceCode)}) — Grup: ${escapeHtml(s.groupName || 'Genel')}">
        <span class="nav-leaf-dot ${s.isOnline ? 'online' : ''}"></span>
        <span class="nav-leaf-name">${escapeHtml(s.name || s.deviceCode)}</span>
        <span class="nav-leaf-group">${escapeHtml(s.groupName || 'Genel')}</span>
      </button>
    `;
  };

  let html = mainScreens.map(buildLeafHtml).join('');

  if (confScreens.length > 0) {
    html += `
      <button type="button" class="nav-tree-leaf" style="color:var(--text-muted); font-size:11.5px; margin-top:2px;"
              onclick="toggleConfScreensSubtree()">
        <span>${isConfSubtreeOpen ? '▾' : '▸'}</span>
        <span class="nav-leaf-name">Konferans Ekranları (${confScreens.length})</span>
      </button>
      ${isConfSubtreeOpen ? `<div style="padding-left:10px;">${confScreens.map(buildLeafHtml).join('')}</div>` : ''}
    `;
  }

  container.innerHTML = html;
  refreshGroupTargetDropdowns();
}

function refreshGroupTargetDropdowns() {
  const groups = getKnownGroupNames();
  const datalist = document.getElementById('knownGroupsDatalist');
  if (datalist) {
    datalist.innerHTML = groups.map(g => `<option value="${escapeHtml(g)}"></option>`).join('');
  }
  if (selectedDeviceCodeForDetail && document.getElementById('page-device-detail')?.classList.contains('active')) {
    const selVal = document.getElementById('devDetGroupSel')?.value;
    if (selVal) populateGroupSelectElement('devDetGroupSel', selVal);
  }
  const bcastSel = document.getElementById('bcastTarget');
  if (bcastSel && typeof buildTargetScreenOptionsHtml === 'function') {
    const cur = bcastSel.value;
    bcastSel.innerHTML = buildTargetScreenOptionsHtml(cur, { forOverride: true });
  }
}

// ============================================================================
// 2. TEKİL EKRAN DAVRANIŞ VE KAYAN YAZI YÖNETİM SAYFASI
// ============================================================================
function openDeviceBehaviorPage(deviceCode) {
  const screen = (AppState.screens || []).find(s => s.deviceCode === deviceCode);
  if (!screen) {
    showToast('Ekran bilgisi bulunamadı.', 'error');
    return;
  }

  selectedDeviceCodeForDetail = deviceCode;
  currentDeviceDraftConfig = getDefaultScreenBehaviorProfile(screen);

  // Navigasyon sayfasını aç
  document.querySelectorAll('.page-section').forEach(sec => sec.classList.remove('active'));
  document.getElementById('page-device-detail')?.classList.add('active');
  document.querySelectorAll('.sidebar-nav .nav-item').forEach(b => b.classList.remove('active'));
  const topTitle = document.getElementById('topbarPageTitle');
  if (topTitle) topTitle.textContent = `Cihaz Ayarları — ${screen.name}`;
  if (typeof renderModuleSubtabs === 'function') renderModuleSubtabs('page-device-detail');
  renderSidebarDevicesTree();

  // Başlık ve meta bilgileri doldur
  document.getElementById('devDetTitle').textContent = screen.name || screen.deviceCode;
  document.getElementById('devDetMeta').innerHTML = `
    Kod: <strong>${escapeHtml(screen.deviceCode)}</strong> •
    MAC: <code>${escapeHtml(screen.macAddress || 'Atanmadı')}</code> •
    Grup: <strong>${escapeHtml(screen.groupName || 'Genel')}</strong> •
    <span class="badge ${screen.isOnline ? 'badge-success' : 'badge-danger'}">${screen.isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}</span>
    ${screen.isOnline && screen.liveStatus ? `<span style="margin-left:8px; font-size:12px; color:${screen.liveStatus.lastError ? 'var(--danger)' : '#38bdf8'}; font-weight:600;">${screen.liveStatus.lastError ? '⚠ ' + escapeHtml(screen.liveStatus.lastError) : '▶ ' + escapeHtml(screen.liveStatus.currentSlide || 'Yayında') + (screen.liveStatus.playbackEngine ? ' (' + escapeHtml(screen.liveStatus.playbackEngine) + ')' : '')}</span>` : ''}
  `;
  const openLink = document.getElementById('devDetOpenPlayerLink');
  if (openLink) openLink.href = `../player/index.html?device=${encodeURIComponent(screen.deviceCode)}&preview=1`;

  // Form alanlarını doldur
  document.getElementById('devDetNameInp').value = screen.name || '';
  populateGroupSelectElement('devDetGroupSel', screen.groupName || 'Genel');
  document.getElementById('devDetTypeSel').value = screen.type || 'General';
  document.getElementById('devDetSubtitleInp').value = currentDeviceDraftConfig.headerSubtitle || '';

  // Kayan yazı (bu ekrana özel)
  document.getElementById('devDetShowTickerChk').checked = !!currentDeviceDraftConfig.showTicker;
  document.getElementById('devDetTickerTextInp').value = currentDeviceDraftConfig.tickerText || '';

  // Kenar sığdırma (bu ekrana özel)
  document.getElementById('devDetSafePadX').value = Number(currentDeviceDraftConfig.safePadX) || 0;
  document.getElementById('devDetSafePadY').value = Number(currentDeviceDraftConfig.safePadY) || 0;

  // Modül kutucukları (varsa doldur)
  if (document.getElementById('devDetModDiningChk')) document.getElementById('devDetModDiningChk').checked = !!currentDeviceDraftConfig.showDiningMenu;
  if (document.getElementById('devDetDiningDurInp')) document.getElementById('devDetDiningDurInp').value = Number(currentDeviceDraftConfig.diningSlideDuration) || 15;
  if (document.getElementById('devDetModSeminarsChk')) document.getElementById('devDetModSeminarsChk').checked = currentDeviceDraftConfig.showSeminars !== false;
  if (document.getElementById('devDetModSlidesChk')) document.getElementById('devDetModSlidesChk').checked = currentDeviceDraftConfig.showSlides !== false;

  if (document.getElementById('devDetLiveChannelInp')) document.getElementById('devDetLiveChannelInp').value = currentDeviceDraftConfig.liveStreamChannel || 'canli-1';
  if (document.getElementById('devDetLiveYoutubeInp')) document.getElementById('devDetLiveYoutubeInp').value = currentDeviceDraftConfig.liveStreamYoutubeUrl || '';
  if (document.getElementById('devDetLiveSourceSel')) document.getElementById('devDetLiveSourceSel').value = currentDeviceDraftConfig.liveSourceType === 'channel' ? 'channel' : 'youtube';
  if (document.getElementById('devDetLiveShowModeSel')) document.getElementById('devDetLiveShowModeSel').value = currentDeviceDraftConfig.liveShowMode === 'in_loop' ? 'in_loop' : 'fullscreen';
  if (document.getElementById('devDetLiveFramelessSel')) document.getElementById('devDetLiveFramelessSel').value = currentDeviceDraftConfig.liveFrameless === false ? 'false' : 'true';
  if (document.getElementById('devDetLiveLoopDurInp')) document.getElementById('devDetLiveLoopDurInp').value = Number(currentDeviceDraftConfig.liveLoopDuration) || 60;
  if (document.getElementById('devDetLiveTitleInp')) document.getElementById('devDetLiveTitleInp').value = currentDeviceDraftConfig.liveTitle || 'Canlı Yayın';
  updateDevLiveStatusBadge(currentDeviceDraftConfig);
  onDevLiveSourceChange();
  renderDeviceLiveStreamsList();

  if (document.getElementById('devDetAnnTitleInp')) document.getElementById('devDetAnnTitleInp').value = currentDeviceDraftConfig.announcementTitle || 'KURUMSAL DUYURU';
  if (document.getElementById('devDetAnnBodyInp')) document.getElementById('devDetAnnBodyInp').value = currentDeviceDraftConfig.announcementBody || '';
  if (document.getElementById('devDetAnnColorInp')) document.getElementById('devDetAnnColorInp').value = currentDeviceDraftConfig.announcementBgColor || '#0f172a';

  const muteChk = document.getElementById('devDetMuteAudioChk');
  if (muteChk) muteChk.checked = !!currentDeviceDraftConfig.muteAudio;
  const transSel = document.getElementById('devDetTransitionSel');
  if (transSel) transSel.value = currentDeviceDraftConfig.transitionEffect || 'fade';

  // Parlaklık ve Gündüz / Akşam Modu
  const brRange = document.getElementById('devDetBrightnessRange');
  const autoNightChk = document.getElementById('devDetAutoNightChk');
  const nightStartInp = document.getElementById('devDetNightStartInp');
  const nightEndInp = document.getElementById('devDetNightEndInp');
  const dayBrRange = document.getElementById('devDetDayBrightnessRange');
  const nightBrRange = document.getElementById('devDetNightBrightnessRange');
  if (brRange) brRange.value = Math.max(10, Math.min(100, Number(currentDeviceDraftConfig.brightness) || 100));
  if (autoNightChk) autoNightChk.checked = !!currentDeviceDraftConfig.autoNightMode;
  if (nightStartInp) nightStartInp.value = currentDeviceDraftConfig.nightStartTime || '18:30';
  if (nightEndInp) nightEndInp.value = currentDeviceDraftConfig.nightEndTime || '07:00';
  if (dayBrRange) dayBrRange.value = Math.max(15, Math.min(100, Number(currentDeviceDraftConfig.dayBrightness) || 100));
  if (nightBrRange) nightBrRange.value = Math.max(10, Math.min(100, Number(currentDeviceDraftConfig.nightBrightness) || 35));
  onDevBrightnessControlChange();

  renderDeviceScheduledProgramsList();

  selectDeviceBehaviorMode(currentDeviceDraftConfig.behaviorMode || 'custom_mix');
  renderDevicePlaylistOrderList();
  collapseAllDeviceSectionCards();
}

function onDevBrightnessControlChange() {
  const br = parseInt(document.getElementById('devDetBrightnessRange')?.value, 10) || 100;
  const autoN = !!document.getElementById('devDetAutoNightChk')?.checked;
  const dayBr = parseInt(document.getElementById('devDetDayBrightnessRange')?.value, 10) || 100;
  const nightBr = parseInt(document.getElementById('devDetNightBrightnessRange')?.value, 10) || 35;

  const brVal = document.getElementById('devDetBrightnessVal');
  const dayVal = document.getElementById('devDetDayBrightnessVal');
  const nightVal = document.getElementById('devDetNightBrightnessVal');
  const badge = document.getElementById('devDetBrightnessBadge');
  const fields = document.getElementById('devDetAutoNightFields');
  if (brVal) brVal.textContent = `%${br}`;
  if (dayVal) dayVal.textContent = `%${dayBr}`;
  if (nightVal) nightVal.textContent = `%${nightBr}`;
  if (fields) fields.style.display = autoN ? 'grid' : 'none';
  if (badge) {
    badge.textContent = autoN ? `Otomatik (Gündüz %${dayBr} / Akşam %${nightBr})` : `Sabit %${br}`;
  }
}

function collapseAllDeviceSectionCards() {
  ['devSecBehavior', 'devSecLive', 'devSecSchedule', 'devSecVisualExtra'].forEach(id => {
    const body = document.getElementById(id);
    const btn = document.getElementById('btnToggle_' + id);
    if (body) body.style.display = 'none';
    if (btn) btn.textContent = '+';
  });
}

function toggleDeviceSectionCard(sectionId) {
  const body = document.getElementById(sectionId);
  const btn = document.getElementById('btnToggle_' + sectionId);
  if (!body) return;
  const isClosed = body.style.display === 'none' || !body.style.display;
  body.style.display = isClosed ? 'block' : 'none';
  if (btn) btn.textContent = isClosed ? '−' : '+';
}

function openDeviceAssignContentModal() {
  const sc = (AppState.screens || []).find(s => s.deviceCode === selectedDeviceCodeForDetail);
  const titleEl = document.getElementById('devAssignModalTitle');
  if (titleEl) titleEl.textContent = `${sc ? sc.name : selectedDeviceCodeForDetail} — Mevcut İçerikten Ekle`;
  switchDeviceAssignTab('seminars');
  renderDeviceAssignSeminars();
  renderDeviceAssignSlides();
  const durInp = document.getElementById('devAssignDiningDurInp');
  if (durInp) durInp.value = Number(document.getElementById('devDetDiningDurInp')?.value) || 15;
  openModal('deviceAssignContentModal');
}

function switchDeviceAssignTab(tab) {
  const map = {
    seminars: ['devAssignTabSeminars', 'devAssignPaneSeminars', 'flex'],
    slides: ['devAssignTabSlides', 'devAssignPaneSlides', 'flex'],
    live: ['devAssignTabLive', 'devAssignPaneLive', 'block'],
    dining: ['devAssignTabDining', 'devAssignPaneDining', 'block'],
    new: ['devAssignTabNew', 'devAssignPaneNew', 'block']
  };
  Object.entries(map).forEach(([k, [btnId, paneId, disp]]) => {
    const btn = document.getElementById(btnId);
    const pane = document.getElementById(paneId);
    if (btn) btn.classList.toggle('active', k === tab);
    if (pane) pane.style.display = k === tab ? disp : 'none';
  });
}

async function assignLiveStreamToCurrentDevice() {
  if (!selectedDeviceCodeForDetail) return;
  const title = document.getElementById('devAssignLiveTitleInp')?.value.trim() || 'Canlı Yayın';
  const url = document.getElementById('devAssignLiveUrlInp')?.value.trim() || '';
  const durationSeconds = Math.max(10, parseInt(document.getElementById('devAssignLiveDurInp')?.value, 10) || 60);
  const showMode = document.getElementById('devAssignLiveModeSel')?.value || 'in_loop';
  const frameless = (document.getElementById('devAssignLiveFramelessSel')?.value || 'true') === 'true';

  if (!url) {
    showToast('Lütfen bir YouTube veya .m3u8 canlı yayın linki girin.', 'error');
    return;
  }

  if (!currentDeviceDraftConfig) currentDeviceDraftConfig = {};
  const list = Array.isArray(currentDeviceDraftConfig.liveStreams) ? [...currentDeviceDraftConfig.liveStreams] : [];
  const item = {
    id: 'live_' + Date.now(),
    sourceType: 'youtube',
    url,
    channel: '',
    title,
    durationSeconds,
    frameless
  };
  list.push(item);

  currentDeviceDraftConfig.liveEnabled = true;
  currentDeviceDraftConfig.liveSourceType = 'youtube';
  currentDeviceDraftConfig.liveStreamYoutubeUrl = url;
  currentDeviceDraftConfig.liveTitle = title;
  currentDeviceDraftConfig.liveShowMode = showMode;
  currentDeviceDraftConfig.liveLoopDuration = durationSeconds;
  currentDeviceDraftConfig.liveFrameless = frameless;
  currentDeviceDraftConfig.liveStreams = list;

  // Alt form alanlarini da senkronla
  if (document.getElementById('devDetLiveYoutubeInp')) document.getElementById('devDetLiveYoutubeInp').value = url;
  if (document.getElementById('devDetLiveTitleInp')) document.getElementById('devDetLiveTitleInp').value = title;
  if (document.getElementById('devDetLiveShowModeSel')) document.getElementById('devDetLiveShowModeSel').value = showMode;
  if (document.getElementById('devDetLiveFramelessSel')) document.getElementById('devDetLiveFramelessSel').value = frameless ? 'true' : 'false';
  if (document.getElementById('devDetLiveLoopDurInp')) document.getElementById('devDetLiveLoopDurInp').value = durationSeconds;

  await patchScreenProfiles([selectedDeviceCodeForDetail], {
    liveEnabled: true,
    liveSourceType: 'youtube',
    liveStreamYoutubeUrl: url,
    liveTitle: title,
    liveShowMode: showMode,
    liveLoopDuration: durationSeconds,
    liveFrameless: frameless,
    liveStreams: list
  });

  if (document.getElementById('devAssignLiveUrlInp')) document.getElementById('devAssignLiveUrlInp').value = '';
  closeModal('deviceAssignContentModal');
  updateDevLiveStatusBadge(currentDeviceDraftConfig);
  renderDeviceLiveStreamsList();
  renderDevicePlaylistOrderList();
  showToast(`"${title}" canlı yayını bu ekrana eklendi.`, 'success');
}

function renderDeviceAssignSeminars() {
  const box = document.getElementById('devAssignPaneSeminars');
  if (!box) return;
  const list = AppState.seminarPrograms || [];
  if (list.length === 0) {
    box.innerHTML = '<div class="card-sub" style="padding:12px;">Sistemde kayıtlı seminer programı yok. Önce İçerik Merkezi → Seminer Programları sekmesinden ekleyin.</div>';
    return;
  }
  box.innerHTML = list.map(p => {
    const styleLbl = p.displayStyle === 'daily_focus' ? 'Günlük' : (p.displayStyle === 'both_slides' ? 'Haftalık + Günlük' : 'Haftalık');
    return `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border:1px solid var(--border); border-radius:8px; background:var(--bg-subtle); flex-wrap:wrap;">
        <div style="min-width:0; flex:1;">
          <strong style="font-size:13px;">${escapeHtml(p.title || 'Seminer Programı')}</strong>
          <div class="card-sub">Mevcut Mod: ${styleLbl} • Hedef: ${escapeHtml(p.targetScreen || 'ALL')} • ${p.durationSeconds || 20} sn</div>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-sm" onclick="assignSeminarToCurrentDevice('${escapeHtml(p.id)}', 'daily_focus')">+ Günlük Görünüm Ekle</button>
          <button type="button" class="btn btn-soft btn-sm" onclick="assignSeminarToCurrentDevice('${escapeHtml(p.id)}', 'weekly_table')">+ Haftalık Ekle</button>
        </div>
      </div>`;
  }).join('');
}

async function assignSeminarToCurrentDevice(semId, forcedStyle) {
  const src = (AppState.seminarPrograms || []).find(p => p.id === semId);
  if (!src || !selectedDeviceCodeForDetail) return;

  // Kaynak seminerin bu ekrana ozel bir kopyasini olustur (mevcut diger ekranlari bozmadan!)
  const clone = JSON.parse(JSON.stringify(src));
  clone.id = 'sem_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
  clone.displayStyle = forcedStyle || src.displayStyle || 'daily_focus';
  clone.targetScreen = selectedDeviceCodeForDetail;
  clone.isActive = true;
  clone.title = String(clone.title || 'Seminer').replace(/\s*\((Günlük|Haftalık)\)\s*$/i, '').trim();

  AppState.seminarPrograms.push(clone);

  // Bu ekranda seminer modülünü açık hale getir
  const semChk = document.getElementById('devDetModSeminarsChk');
  if (semChk) semChk.checked = true;
  if (currentDeviceDraftConfig) {
    currentDeviceDraftConfig.showSeminars = true;
    if (currentDeviceDraftConfig.behaviorMode !== 'custom_mix' && currentDeviceDraftConfig.behaviorMode !== 'only_seminar') {
      currentDeviceDraftConfig.behaviorMode = 'custom_mix';
    }
  }

  await pushFullDiningConfig(true);
  await saveCurrentDeviceBehavior();
  if (typeof renderSeminarProgramsList === 'function') renderSeminarProgramsList();
  renderDevicePlaylistOrderList();
  showToast(`"${clone.title}" bu ekrana eklendi.`, 'success');
}

function renderDeviceAssignSlides() {
  const box = document.getElementById('devAssignPaneSlides');
  if (!box) return;
  const list = AppState.slides || [];
  if (list.length === 0) {
    box.innerHTML = '<div class="card-sub" style="padding:12px;">Sistemde kayıtlı slayt bulunmuyor.</div>';
    return;
  }
  box.innerHTML = list.map(s => {
    const isAlreadyHere = s.targetScreen === selectedDeviceCodeForDetail || s.targetScreen === 'ALL';
    const typeLbl = s.type === 'split_screen' ? 'Bölünmüş Ekran' : (s.type === 'video' ? 'Video' : (s.type === 'image' ? 'Görsel' : s.type));
    const detailSub = typeof describeSplitSlideSummary === 'function' ? describeSplitSlideSummary(s) : '';
    return `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:9px 12px; border:1px solid var(--border); border-radius:8px; background:var(--bg-subtle); flex-wrap:wrap;">
        <div style="min-width:0; flex:1;">
          <strong style="font-size:13px;">${escapeHtml(s.title || 'Slayt')}</strong>
          <span class="badge" style="margin-left:5px; font-size:10px;">${escapeHtml(typeLbl)}</span>
          <div class="card-sub">Hedef: ${escapeHtml(s.targetScreen || 'ALL')} • ${s.durationSeconds || 15} sn</div>
          ${detailSub ? `<div class="card-sub" style="font-size:11px; color:var(--text-secondary); margin-top:2px;">${escapeHtml(detailSub)}</div>` : ''}
        </div>
        <button type="button" class="btn ${isAlreadyHere ? 'btn-secondary' : 'btn-primary'} btn-sm" onclick="assignSlideToCurrentDevice('${escapeHtml(s.id)}')">
          ${isAlreadyHere ? '+ Kopyasını Ekle' : '+ Bu Ekrana Ekle'}
        </button>
      </div>`;
  }).join('');
}

async function assignSlideToCurrentDevice(slideId) {
  const src = (AppState.slides || []).find(s => s.id === slideId);
  if (!src || !selectedDeviceCodeForDetail) return;

  const clone = JSON.parse(JSON.stringify(src));
  clone.id = (src.type === 'split_screen' ? 'split_' : 'sl_') + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
  clone.targetScreen = selectedDeviceCodeForDetail;
  clone.isActive = true;
  AppState.slides.push(clone);

  const slChk = document.getElementById('devDetModSlidesChk');
  if (slChk) slChk.checked = true;
  if (currentDeviceDraftConfig) {
    currentDeviceDraftConfig.showSlides = true;
    if (currentDeviceDraftConfig.behaviorMode !== 'custom_mix' && currentDeviceDraftConfig.behaviorMode !== 'only_slides') {
      currentDeviceDraftConfig.behaviorMode = 'custom_mix';
    }
  }

  await pushFullDiningConfig(true);
  await saveCurrentDeviceBehavior();
  if (typeof renderSlidesList === 'function') renderSlidesList();
  renderDevicePlaylistOrderList();
  showToast(`"${clone.title}" bu ekrana eklendi.`, 'success');
}

async function assignDiningMenuToCurrentDevice() {
  if (!selectedDeviceCodeForDetail) return;
  const dur = Math.max(5, parseInt(document.getElementById('devAssignDiningDurInp')?.value, 10) || 15);
  const dinChk = document.getElementById('devDetModDiningChk');
  const dinDur = document.getElementById('devDetDiningDurInp');
  if (dinChk) dinChk.checked = true;
  if (dinDur) dinDur.value = dur;
  if (currentDeviceDraftConfig) {
    currentDeviceDraftConfig.showDiningMenu = true;
    currentDeviceDraftConfig.diningSlideDuration = dur;
    currentDeviceDraftConfig.behaviorMode = 'custom_mix';
    if (Array.isArray(currentDeviceDraftConfig.removedPlaylistKeys)) {
      currentDeviceDraftConfig.removedPlaylistKeys = currentDeviceDraftConfig.removedPlaylistKeys.filter(k => k !== 'dining:weekly');
    }
  }
  await saveCurrentDeviceBehavior();
  closeModal('deviceAssignContentModal');
  showToast('Haftalık Yemek Menüsü bu ekranın döngüsüne eklendi.', 'success');
}

function renderDeviceScheduledProgramsList() {
  const box = document.getElementById('devDetScheduledProgramsList');
  if (!box) return;
  const list = Array.isArray(currentDeviceDraftConfig?.scheduledPrograms) ? currentDeviceDraftConfig.scheduledPrograms : [];
  if (list.length === 0) {
    box.innerHTML = '<p class="card-sub">Bu ekrana tanımlı saat dilimli program yok. Normal yayın döngüsü çalışıyor.</p>';
    return;
  }
  const dayMap = { 1: 'Pzt', 2: 'Sal', 3: 'Çar', 4: 'Per', 5: 'Cum', 6: 'Cmt', 0: 'Paz' };
  box.innerHTML = list.map(p => {
    const slotsTxt = (p.timeSlots || []).map(t => `${t.start}-${t.end}`).join(', ');
    const daysTxt = (p.daysOfWeek || []).map(d => dayMap[d] || d).join(' ');
    return `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:8px 10px; border:1px solid var(--border); border-radius:7px; background:var(--bg-subtle); flex-wrap:wrap;">
        <div>
          <strong>${escapeHtml(p.name || 'Program')}</strong>
          ${p.muteAudio ? '<span class="badge" style="margin-left:5px;">Sessiz</span>' : ''}
          <div class="card-sub">Saatler: <strong>${escapeHtml(slotsTxt)}</strong> • Günler: ${escapeHtml(daysTxt)} • ${(p.items || []).length} içerik</div>
        </div>
        <button type="button" class="btn btn-danger btn-sm" onclick="if(typeof deleteScheduledProgramFromDevice==='function') deleteScheduledProgramFromDevice('${escapeHtml(selectedDeviceCodeForDetail)}', '${escapeHtml(p.id)}')">Kaldır</button>
      </div>
    `;
  }).join('');
}

function openWizardForCurrentDetailDevice() {
  if (selectedDeviceCodeForDetail && typeof preloadWizardWithDevices === 'function') {
    preloadWizardWithDevices([selectedDeviceCodeForDetail]);
  }
  navigateTo('page-broadcast-wizard');
}

function openSlideActionForCurrentDevice(kind) {
  const code = selectedDeviceCodeForDetail || 'ALL';
  navigateTo('page-slides');
  if (kind === 'split' && typeof openSplitSlideModal === 'function') {
    openSplitSlideModal('', code);
  } else if (kind === 'folder_series' && typeof openFolderSeriesModal === 'function') {
    openFolderSeriesModal(code);
  } else if (typeof openBulkSlideModal === 'function') {
    openBulkSlideModal(code);
  }
}

function selectDeviceBehaviorMode(mode) {
  if (!currentDeviceDraftConfig) currentDeviceDraftConfig = {};
  currentDeviceDraftConfig.behaviorMode = mode;

  document.querySelectorAll('#devBehaviorCardsGrid .behavior-card').forEach(el => {
    el.classList.toggle('selected', el.getAttribute('data-bmode') === mode);
  });

  const mixBox = document.getElementById('devMixOptionsBox');
  const annBox = document.getElementById('devAnnounceOptionsBox');
  if (mixBox) mixBox.style.display = mode === 'custom_mix' ? 'block' : 'none';
  if (annBox) annBox.style.display = mode === 'only_announcement' ? 'block' : 'none';
  renderDevicePlaylistOrderList();
}

function buildCurrentDeviceProfilePayload() {
  const c = currentDeviceDraftConfig || {};
  const dinChk = document.getElementById('devDetModDiningChk');
  const dinDur = document.getElementById('devDetDiningDurInp');
  const semChk = document.getElementById('devDetModSeminarsChk');
  const slChk = document.getElementById('devDetModSlidesChk');
  return {
    behaviorMode: 'custom_mix',
    showDiningMenu: dinChk ? dinChk.checked : !!c.showDiningMenu,
    diningSlideDuration: Math.max(5, parseInt(dinDur ? dinDur.value : c.diningSlideDuration, 10) || 15),
    showSeminars: semChk ? semChk.checked : (c.showSeminars !== false),
    showSlides: slChk ? slChk.checked : (c.showSlides !== false),
    ...collectDeviceLiveFields(),
    liveStreams: Array.isArray(c.liveStreams) ? c.liveStreams : [],
    playlistOrder: Array.isArray(c.playlistOrder) ? c.playlistOrder : [],
    hiddenPlaylistKeys: Array.isArray(c.hiddenPlaylistKeys) ? c.hiddenPlaylistKeys : [],
    removedPlaylistKeys: Array.isArray(c.removedPlaylistKeys) ? c.removedPlaylistKeys : [],
    muteAudio: !!document.getElementById('devDetMuteAudioChk')?.checked,
    transitionEffect: document.getElementById('devDetTransitionSel')?.value || 'fade',
    brightness: Math.max(10, Math.min(100, parseInt(document.getElementById('devDetBrightnessRange')?.value, 10) || 100)),
    autoNightMode: !!document.getElementById('devDetAutoNightChk')?.checked,
    nightStartTime: document.getElementById('devDetNightStartInp')?.value || '18:30',
    nightEndTime: document.getElementById('devDetNightEndInp')?.value || '07:00',
    dayBrightness: Math.max(15, Math.min(100, parseInt(document.getElementById('devDetDayBrightnessRange')?.value, 10) || 100)),
    nightBrightness: Math.max(10, Math.min(100, parseInt(document.getElementById('devDetNightBrightnessRange')?.value, 10) || 35)),
    scheduledPrograms: Array.isArray(c.scheduledPrograms) ? c.scheduledPrograms : [],
    liveEnabled: !!c.liveEnabled,
    announcementTitle: document.getElementById('devDetAnnTitleInp')?.value.trim() || c.announcementTitle || 'KURUMSAL DUYURU',
    announcementBody: document.getElementById('devDetAnnBodyInp')?.value.trim() || c.announcementBody || '',
    announcementBgColor: document.getElementById('devDetAnnColorInp')?.value || c.announcementBgColor || '#0f172a',
    showTicker: document.getElementById('devDetShowTickerChk')?.checked || false,
    tickerText: document.getElementById('devDetTickerTextInp')?.value.trim() || '',
    headerSubtitle: document.getElementById('devDetSubtitleInp')?.value.trim() || '',
    safePadX: Math.max(0, parseInt(document.getElementById('devDetSafePadX')?.value, 10) || 0),
    safePadY: Math.max(0, parseInt(document.getElementById('devDetSafePadY')?.value, 10) || 0)
  };
}

async function saveCurrentDeviceBehavior() {
  if (!selectedDeviceCodeForDetail) return;

  const name = document.getElementById('devDetNameInp').value.trim();
  const groupName = (document.getElementById('devDetGroupSel')?.value || 'Genel').trim() || 'Genel';
  const type = document.getElementById('devDetTypeSel').value || 'General';

  if (!name) {
    showToast('Lütfen ekran adını girin.', 'error');
    return;
  }

  const profile = buildCurrentDeviceProfilePayload();

  try {
    const res = await fetch(`${apiBase}/api/screens/by-code/${encodeURIComponent(selectedDeviceCodeForDetail)}/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        groupName,
        type,
        currentConfigJson: JSON.stringify(profile)
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      showToast(data.message || 'Ekran davranışı kaydedildi ve cihaza gönderildi.', 'success');
      await Promise.all([loadScreensList(), loadScreenGroups()]);
      openDeviceBehaviorPage(selectedDeviceCodeForDetail);
    } else {
      showToast(data.message || 'Ekran ayarları kaydedilemedi.', 'error');
    }
  } catch (e) {
    showToast('Sunucuya ulaşılamadı.', 'error');
  }
}

async function saveCurrentDeviceBehaviorToGroup() {
  if (!selectedDeviceCodeForDetail) return;
  const name = document.getElementById('devDetNameInp').value.trim();
  const groupName = (document.getElementById('devDetGroupSel')?.value || 'Genel').trim() || 'Genel';
  const type = document.getElementById('devDetTypeSel').value || 'General';

  if (!name) {
    showToast('Lütfen ekran adını girin.', 'error');
    return;
  }

  const siblings = (AppState.screens || []).filter(s =>
    !isConferenceScreenObj(s) &&
    s.deviceCode !== selectedDeviceCodeForDetail &&
    ((s.groupName || 'Genel').trim().toLowerCase() === groupName.toLowerCase())
  );

  if (siblings.length === 0) {
    showToast(`"${groupName}" grubunda başka ekran bulunmuyor. Sadece bu ekran kaydediliyor...`, 'info');
    await saveCurrentDeviceBehavior();
    return;
  }

  if (!confirm(`"${groupName}" grubundaki diğer ${siblings.length} ekrana da (${siblings.map(s => s.name).join(', ')}) bu ekranın tüm ayarları (davranış, canlı yayın, döngü sırası, kayan yazı, ses ve zamanlanmış programlar) uygulansın mı?`)) {
    return;
  }

  const profile = buildCurrentDeviceProfilePayload();
  const profileJson = JSON.stringify(profile);

  // Bu ekrana özel atanmış slayt veya seminerler varsa, gruptaki diğer ekranlarda da görünmeleri için hedefi GROUP:<groupName> yap
  let sharedContentUpdated = false;
  (AppState.slides || []).forEach(sl => {
    if (sl.targetScreen === selectedDeviceCodeForDetail) {
      sl.targetScreen = `GROUP:${groupName}`;
      sharedContentUpdated = true;
    }
  });
  (AppState.seminarPrograms || []).forEach(sp => {
    if (sp.targetScreen === selectedDeviceCodeForDetail) {
      sp.targetScreen = `GROUP:${groupName}`;
      sharedContentUpdated = true;
    }
  });
  if (sharedContentUpdated && typeof pushFullDiningConfig === 'function') {
    await pushFullDiningConfig(true);
  }

  // Önce mevcut ekranı kaydet
  let okCount = 0;
  try {
    const r0 = await fetch(`${apiBase}/api/screens/by-code/${encodeURIComponent(selectedDeviceCodeForDetail)}/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, groupName, type, currentConfigJson: profileJson })
    });
    if (r0.ok) okCount++;
  } catch (e) {}

  // Gruptaki diğer tüm ekranlara kendi ad/kodlarını koruyarak aynı profili uygula
  for (const sib of siblings) {
    try {
      const r = await fetch(`${apiBase}/api/screens/by-code/${encodeURIComponent(sib.deviceCode)}/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: sib.name,
          groupName,
          type,
          currentConfigJson: profileJson
        })
      });
      if (r.ok) okCount++;
    } catch (e) {}
  }

  // Grup senkronizasyonunu tazele
  const grpObj = (AppState.screenGroups || []).find(g => (g.name || '').trim().toLowerCase() === groupName.toLowerCase());
  if (grpObj && grpObj.id) {
    fetch(`${apiBase}/api/screens/groups/${encodeURIComponent(grpObj.id)}/sync-now`, { method: 'POST' }).catch(() => {});
  }

  await Promise.all([loadScreensList(), loadScreenGroups()]);
  openDeviceBehaviorPage(selectedDeviceCodeForDetail);
  showToast(`Ayarlar "${groupName}" grubundaki toplam ${okCount} ekrana başarıyla uygulandı!`, 'success');
}

// ============================================================================
// 2B. BU EKRANA ÖZEL CANLI YAYIN
// ============================================================================
function collectDeviceLiveFields() {
  const c = currentDeviceDraftConfig || {};
  const srcEl = document.getElementById('devDetLiveSourceSel');
  const chEl = document.getElementById('devDetLiveChannelInp');
  const ytEl = document.getElementById('devDetLiveYoutubeInp');
  const modeEl = document.getElementById('devDetLiveShowModeSel');
  const frEl = document.getElementById('devDetLiveFramelessSel');
  const durEl = document.getElementById('devDetLiveLoopDurInp');
  const titleEl = document.getElementById('devDetLiveTitleInp');
  return {
    liveSourceType: srcEl ? (srcEl.value === 'channel' ? 'channel' : 'youtube') : (c.liveSourceType || 'youtube'),
    liveStreamChannel: chEl ? ((chEl.value || 'canli-1').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'canli-1') : (c.liveStreamChannel || 'canli-1'),
    liveStreamYoutubeUrl: ytEl ? ytEl.value.trim() : (c.liveStreamYoutubeUrl || ''),
    liveShowMode: modeEl ? (modeEl.value === 'in_loop' ? 'in_loop' : 'fullscreen') : (c.liveShowMode || 'in_loop'),
    liveFrameless: frEl ? (frEl.value !== 'false') : (c.liveFrameless !== false),
    liveLoopDuration: durEl ? Math.max(10, parseInt(durEl.value, 10) || 60) : (Number(c.liveLoopDuration) || 60),
    liveTitle: titleEl ? (titleEl.value.trim() || 'Canlı Yayın') : (c.liveTitle || 'Canlı Yayın')
  };
}

function onDevLiveSourceChange() {
  const srcEl = document.getElementById('devDetLiveSourceSel');
  if (!srcEl) return;
  const isChannel = srcEl.value === 'channel';
  const ytF = document.getElementById('devDetLiveYoutubeField');
  const chF = document.getElementById('devDetLiveChannelField');
  if (ytF) ytF.style.display = isChannel ? 'none' : 'block';
  if (chF) chF.style.display = isChannel ? 'block' : 'none';
  const modeEl = document.getElementById('devDetLiveShowModeSel');
  const durF = document.getElementById('devDetLiveLoopDurField');
  if (modeEl && durF) durF.style.display = modeEl.value === 'in_loop' ? 'block' : 'none';
}

function updateDevLiveStatusBadge(cfg) {
  const badge = document.getElementById('devLiveStatusBadge');
  if (!badge) return;
  if (cfg && cfg.liveEnabled) {
    badge.className = 'badge badge-success';
    badge.textContent = '● Yayında • ' + getLiveSummaryText(cfg);
  } else {
    badge.className = 'badge';
    badge.textContent = 'Kapalı';
  }
}

function renderDeviceLiveStreamsList() {
  const box = document.getElementById('devDetLiveStreamsList');
  if (!box) return;
  const streams = getNormalizedLiveStreams(currentDeviceDraftConfig);
  if (streams.length === 0) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = `
    <div style="font-size:12px; font-weight:700; color:var(--text-secondary); padding-top:8px; border-top:1px solid var(--border);">
      Bu Ekrandaki Canlı Yayın Akışı (${streams.length} Yayın)
    </div>
    ${streams.map((ls, idx) => `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; padding:8px 10px; border:1px solid var(--border); border-radius:8px; background:var(--bg-subtle);">
        <div style="min-width:180px; flex:1;">
          <div style="font-weight:700; font-size:13px;">#${idx + 1} • ${escapeHtml(ls.title || 'Canlı Yayın')}</div>
          <div class="card-sub" style="font-size:11.5px; word-break:break-all;">
            ${ls.sourceType === 'channel' ? `Kanal: ${escapeHtml(ls.channel)}` : escapeHtml(ls.url)}
          </div>
        </div>
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
          <input type="number" class="input" min="10" max="3600" value="${Number(ls.durationSeconds) || 60}"
                 style="width:72px; padding:4px 6px; font-size:12px; text-align:center;" title="Süre (sn)"
                 onchange="updateDeviceLiveStreamField(${idx}, 'durationSeconds', Math.max(10, parseInt(this.value,10)||60))">
          <span class="card-sub" style="font-size:11.5px;">sn</span>
          <select class="select" style="width:auto; padding:4px 6px; font-size:12px;"
                  onchange="updateDeviceLiveStreamField(${idx}, 'frameless', this.value !== 'false')">
            <option value="true" ${ls.frameless !== false ? 'selected' : ''}>Çerçevesiz Tam Ekran</option>
            <option value="false" ${ls.frameless === false ? 'selected' : ''}>Çerçeveli</option>
          </select>
          <button type="button" class="btn btn-secondary btn-sm" onclick="moveDeviceLiveStream(${idx}, -1)" title="Yukarı">↑</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="moveDeviceLiveStream(${idx}, 1)" title="Aşağı">↓</button>
          <button type="button" class="btn btn-danger btn-sm" onclick="removeDeviceLiveStream(${idx})">Kaldır</button>
        </div>
      </div>
    `).join('')}
  `;
}

async function persistCurrentDeviceLiveStreams(streams, showModeOverride = null) {
  if (!selectedDeviceCodeForDetail) return;
  const first = streams[0] || {};
  const patch = {
    liveEnabled: streams.length > 0,
    liveStreams: streams,
    liveShowMode: showModeOverride || (streams.length > 1 ? 'in_loop' : (currentDeviceDraftConfig?.liveShowMode || 'in_loop')),
    liveSourceType: first.sourceType || 'youtube',
    liveStreamYoutubeUrl: first.sourceType === 'youtube' ? (first.url || '') : '',
    liveStreamChannel: first.channel || 'canli-1',
    liveLoopDuration: first.durationSeconds || 60,
    liveFrameless: first.frameless !== false,
    liveTitle: first.title || 'Canlı Yayın'
  };
  const r = await patchScreenProfiles([selectedDeviceCodeForDetail], patch);
  if (r.ok > 0) {
    await loadScreensList();
    openDeviceBehaviorPage(selectedDeviceCodeForDetail);
  }
  return r;
}

async function addLiveStreamToCurrentDeviceLoop() {
  if (!selectedDeviceCodeForDetail) return;
  const live = collectDeviceLiveFields();
  if (live.liveSourceType === 'youtube' && !live.liveStreamYoutubeUrl) {
    showToast('Lütfen döngüye eklenecek canlı yayın linkini girin.', 'error');
    return;
  }
  const existing = getNormalizedLiveStreams(currentDeviceDraftConfig);
  existing.push({
    id: 'ls_' + Date.now(),
    title: live.liveTitle,
    sourceType: live.liveSourceType,
    url: live.liveSourceType === 'youtube' ? live.liveStreamYoutubeUrl : '',
    channel: live.liveStreamChannel,
    durationSeconds: live.liveLoopDuration,
    frameless: live.liveFrameless
  });
  const r = await persistCurrentDeviceLiveStreams(existing, 'in_loop');
  if (r && r.ok > 0) {
    showToast(`"${live.liveTitle}" canlı yayın döngüsüne eklendi (Toplam ${existing.length} yayın).`, 'success');
  } else {
    showToast('Canlı yayın döngüye eklenemedi.', 'error');
  }
}

async function updateDeviceLiveStreamField(idx, field, val) {
  const list = getNormalizedLiveStreams(currentDeviceDraftConfig);
  if (!list[idx]) return;
  list[idx][field] = val;
  await persistCurrentDeviceLiveStreams(list);
  showToast('Canlı yayın ayarı güncellendi.', 'success');
}

async function moveDeviceLiveStream(idx, delta) {
  const list = getNormalizedLiveStreams(currentDeviceDraftConfig);
  const target = idx + delta;
  if (target < 0 || target >= list.length) return;
  const item = list.splice(idx, 1)[0];
  list.splice(target, 0, item);
  await persistCurrentDeviceLiveStreams(list);
}

async function removeDeviceLiveStream(idx) {
  const list = getNormalizedLiveStreams(currentDeviceDraftConfig);
  list.splice(idx, 1);
  const r = await persistCurrentDeviceLiveStreams(list);
  if (r && r.ok > 0) {
    showToast(list.length > 0 ? 'Yayın listeden kaldırıldı.' : 'Tüm canlı yayınlar kapatıldı.', 'info');
  }
}

async function startLiveOnCurrentDevice() {
  if (!selectedDeviceCodeForDetail) return;
  const live = collectDeviceLiveFields();
  if (live.liveSourceType === 'youtube' && !live.liveStreamYoutubeUrl) {
    showToast('Lütfen bu ekran için bir canlı yayın linki girin.', 'error');
    return;
  }
  const singleEntry = [{
    id: 'ls_' + Date.now(),
    title: live.liveTitle,
    sourceType: live.liveSourceType,
    url: live.liveSourceType === 'youtube' ? live.liveStreamYoutubeUrl : '',
    channel: live.liveStreamChannel,
    durationSeconds: live.liveLoopDuration,
    frameless: live.liveFrameless
  }];
  const r = await patchScreenProfiles([selectedDeviceCodeForDetail], {
    ...live,
    liveStreams: singleEntry,
    liveEnabled: true
  });
  if (r.ok > 0) {
    showToast('Canlı yayın bu ekranda başlatıldı.', 'success');
    await loadScreensList();
    openDeviceBehaviorPage(selectedDeviceCodeForDetail);
  } else {
    showToast('Canlı yayın başlatılamadı.', 'error');
  }
}

async function stopLiveOnCurrentDevice() {
  if (!selectedDeviceCodeForDetail) return;
  const r = await patchScreenProfiles([selectedDeviceCodeForDetail], { liveEnabled: false, liveStreams: [] });
  if (r.ok > 0) {
    showToast('Bu ekrandaki canlı yayın durduruldu, normal akışa dönüldü.', 'info');
    await loadScreensList();
    openDeviceBehaviorPage(selectedDeviceCodeForDetail);
  } else {
    showToast('Yayın durdurulamadı.', 'error');
  }
}

function reloadCurrentDetailDevice() {
  if (selectedDeviceCodeForDetail) {
    triggerRemoteReload(selectedDeviceCodeForDetail);
  }
}

// ============================================================================
// 2C. BU EKRANIN BİRLEŞİK YAYIN DÖNGÜSÜ SIRALAMA MOTORU (playlistOrder)
// ============================================================================
let draggedDevicePlaylistKey = null;

function isItemAllowedOnScreenObj(item, screen, effectiveHideMenu) {
  const target = String(item?.targetScreen || 'ALL').trim();
  if (target === 'NONE') return false;
  if (!target || target === 'ALL') return true;
  if (target === 'DINING_ONLY') return !effectiveHideMenu;
  if (target === 'GENERAL_ONLY') return !!effectiveHideMenu;
  if (target.toUpperCase().startsWith('GROUP:')) {
    const targetGrp = target.slice(6).trim().toLocaleLowerCase('tr-TR');
    const myGrp = String(screen?.groupName || 'Genel').trim().toLocaleLowerCase('tr-TR');
    return targetGrp === myGrp;
  }
  return target.toUpperCase() === String(screen?.deviceCode || '').toUpperCase();
}

function buildExpectedPlaylistItemsForCurrentDevice() {
  if (!selectedDeviceCodeForDetail) return [];
  const screen = (AppState.screens || []).find(s => s.deviceCode === selectedDeviceCodeForDetail);
  if (!screen) return [];

  const cfg = currentDeviceDraftConfig || getDefaultScreenBehaviorProfile(screen);
  const bMode = cfg.behaviorMode || 'custom_mix';
  const liveList = cfg.liveEnabled ? getNormalizedLiveStreams(cfg) : [];
  const liveFullscreen = liveList.length > 0 && cfg.liveShowMode !== 'in_loop' && liveList.length <= 1;

  if (liveFullscreen) {
    return [{
      key: 'live:' + (liveList[0].id || 0),
      kind: 'Canlı Yayın (Sabit)',
      title: liveList[0].title || 'Canlı Yayın',
      duration: 'Sürekli'
    }];
  }
  if (bMode === 'only_announcement') {
    return [{
      key: 'announcement:dedicated',
      kind: 'Özel Duyuru',
      title: cfg.announcementTitle || 'KURUMSAL DUYURU',
      duration: 'Sabit'
    }];
  }

  const showDining = !!cfg.showDiningMenu;
  const showSeminars = cfg.showSeminars !== false;
  const showSlides = cfg.showSlides !== false;
  const hideMenu = !showDining;
  const today = typeof getLocalTodayIso === 'function' ? getLocalTodayIso() : '';
  const defaultInt = Number(AppState.diningConfig?.sideZoneSlideIntervalSeconds) || 15;
  const items = [];

  // 1. Canlı Yayınlar
  liveList.forEach((ls, lIdx) => {
    items.push({
      key: 'live:' + (ls.id || lIdx),
      kind: ls.sourceType === 'channel' ? 'Stüdyo Canlı' : 'Canlı Yayın',
      title: ls.title || 'Canlı Yayın',
      duration: `${ls.durationSeconds || 60} sn`
    });
  });

  // 2. Haftalık Yemek Menüsü
  if (showDining) {
    const wDur = Number(document.getElementById('devDetDiningDurInp')?.value) || cfg.diningSlideDuration || defaultInt;
    items.push({
      key: 'dining:weekly',
      kind: 'Yemek Menüsü',
      title: 'Haftalık Yemek Menüsü',
      duration: `${wDur} sn`
    });
  }

  // 3. Seminer Programları
  if (showSeminars) {
    (AppState.seminarPrograms || []).forEach((prog, pIdx) => {
      const visibleToday = typeof isSeminarProgramActiveOnDate === 'function'
        ? isSeminarProgramActiveOnDate(prog, today)
        : (prog && prog.isActive !== false);
      if (!visibleToday || !isItemAllowedOnScreenObj(prog, screen, hideMenu)) return;
      const semDur = parseInt(prog.durationSeconds, 10) || 20;
      const validDays = (prog.days || []).filter(d => Array.isArray(d.sessions) && d.sessions.length > 0);
      if (prog.displayStyle === 'both_slides' && validDays.length > 1) {
        items.push({
          key: `seminar:${prog.id || pIdx}:week`,
          kind: 'Seminer (Haftalık)',
          title: `${prog.title || 'Seminer'} — Tüm Günler`,
          duration: `${semDur} sn`
        });
        items.push({
          key: `seminar:${prog.id || pIdx}:day`,
          kind: 'Seminer (Günlük)',
          title: `${prog.title || 'Seminer'} — Günün Programı`,
          duration: `${semDur} sn`
        });
      } else {
        items.push({
          key: `seminar:${prog.id || pIdx}`,
          kind: prog.displayStyle === 'daily_focus' ? 'Seminer (Günlük)' : 'Seminer (Haftalık)',
          title: prog.title || 'Seminer Programı',
          duration: `${semDur} sn`
        });
      }
    });
  }

  // 4. Kurumsal Genel Duyuru
  if (bMode === 'custom_mix' && AppState.diningConfig?.showAnnouncementsInSideZone === true) {
    items.push({
      key: 'announcement:global',
      kind: 'Duyuru',
      title: AppState.diningConfig?.announcementSlideTitle || 'Kurumsal Duyuru',
      duration: `${defaultInt} sn`
    });
  }

  // 5. Slayt Takvimi (Görsel / Video / Bölünmüş Ekran / Embed / Canlı Kanal)
  if (showSlides) {
    const typeNames = { image: 'Görsel', video: 'Video', split_screen: 'Bölünmüş Ekran', embed: 'Web / YouTube', livestream: 'Canlı Kanal' };
    (AppState.slides || []).forEach((s, idx) => {
      const visibleToday = typeof isSlideActiveOnDate === 'function'
        ? isSlideActiveOnDate(s, today)
        : (s && s.isActive !== false);
      if (!visibleToday || !isItemAllowedOnScreenObj(s, screen, hideMenu)) return;
      items.push({
        key: 'slide:' + (s.id || idx),
        kind: typeNames[s.type] || 'Slayt',
        title: s.title || 'Slayt',
        subtitle: typeof describeSplitSlideSummary === 'function' ? describeSplitSlideSummary(s) : '',
        isSplit: s.type === 'split_screen',
        slideId: s.id || '',
        duration: `${Number(s.durationSeconds) || defaultInt} sn`
      });
    });

    (AppState.embeds || []).forEach((emb, eIdx) => {
      if (emb.isActive === false || !isItemAllowedOnScreenObj(emb, screen, hideMenu)) return;
      items.push({
        key: 'embed:' + (emb.id || eIdx),
        kind: 'Harici Web',
        title: emb.title || 'Web İçeriği',
        duration: `${Number(emb.durationSeconds) || defaultInt} sn`
      });
    });
  }

  // Bu ekrandan kalıcı olarak kaldırılan (removedPlaylistKeys) öğeleri listeden tamamen çıkar
  const removedSet = new Set(Array.isArray(cfg.removedPlaylistKeys) ? cfg.removedPlaylistKeys : []);
  if (removedSet.size > 0) {
    for (let i = items.length - 1; i >= 0; i--) {
      if (removedSet.has(items[i].key)) items.splice(i, 1);
    }
  }

  // Mevcut playlistOrder sırasına göre diz
  const savedOrder = Array.isArray(cfg.playlistOrder) ? cfg.playlistOrder : [];
  if (savedOrder.length > 0) {
    const orderMap = new Map(savedOrder.map((k, i) => [k, i]));
    items.sort((a, b) => {
      const ia = orderMap.has(a.key) ? orderMap.get(a.key) : 999999;
      const ib = orderMap.has(b.key) ? orderMap.get(b.key) : 999999;
      return ia - ib;
    });
  }
  return items;
}

function renderDevicePlaylistOrderList() {
  const box = document.getElementById('devDetPlaylistOrderList');
  if (!box) return;
  const items = buildExpectedPlaylistItemsForCurrentDevice();

  if (items.length === 0) {
    box.innerHTML = '<div class="card-sub" style="font-size:12.5px;">Bu ekran için bugün döngüye girecek aktif slayt bulunmuyor.</div>';
    return;
  }

  const hiddenSet = new Set(Array.isArray(currentDeviceDraftConfig?.hiddenPlaylistKeys) ? currentDeviceDraftConfig.hiddenPlaylistKeys : []);

  if (items.length === 1) {
    const it = items[0];
    const durNum = parseInt(String(it.duration || '15').replace(/[^\d]/g, ''), 10) || 15;
    const isShown = !hiddenSet.has(it.key);
    box.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:9px 12px; border:1px solid var(--border); border-radius:8px; background:var(--bg-subtle); flex-wrap:wrap; opacity:${isShown ? '1' : '0.55'};">
        <div style="min-width:0; flex:1;">
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <span class="badge badge-primary">#1</span>
            <span class="badge">${escapeHtml(it.kind)}</span>
            <strong style="font-size:13px;">${escapeHtml(it.title)}</strong>
          </div>
          ${it.subtitle ? `<div class="card-sub" style="font-size:11.5px; margin-top:3px;">${escapeHtml(it.subtitle)}</div>` : ''}
        </div>
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <label style="display:inline-flex; align-items:center; gap:5px; font-size:12px; font-weight:600; cursor:pointer;">
            <input type="checkbox" ${isShown ? 'checked' : ''} onchange="toggleDevicePlaylistItemVisible('${escapeHtml(it.key)}', this.checked)"> Göster
          </label>
          <input type="number" class="input" value="${durNum}" min="3" max="3600"
                 style="width:68px; padding:3px 6px; font-size:12px; text-align:center; font-weight:700;"
                 title="Süre (sn)"
                 onchange="updateDevicePlaylistItemDuration('${escapeHtml(it.key)}', this.value)">
          <span class="card-sub" style="font-size:11.5px;">sn</span>
          ${it.isSplit && it.slideId ? `<button type="button" class="btn btn-soft btn-sm" onclick="openSplitSlideModal('${escapeHtml(it.slideId)}')">Düzenle</button>` : ''}
          <button type="button" class="btn btn-danger btn-sm" onclick="removeDevicePlaylistItem('${escapeHtml(it.key)}')">Kaldır</button>
        </div>
      </div>
    `;
    return;
  }

  box.innerHTML = items.map((it, idx) => {
    const durNum = parseInt(String(it.duration || '15').replace(/[^\d]/g, ''), 10) || 15;
    const isShown = !hiddenSet.has(it.key);
    return `
    <div draggable="true"
         ondragstart="onDevPlDragStart(event, '${escapeHtml(it.key)}')"
         ondragover="onDevPlDragOver(event)"
         ondrop="onDevPlDrop(event, '${escapeHtml(it.key)}')"
         style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; padding:8px 10px; border:1px solid var(--border); border-radius:8px; background:var(--bg-card); cursor:grab; opacity:${isShown ? '1' : '0.55'};">
      <div style="display:flex; align-items:flex-start; gap:8px; min-width:0; flex:1;">
        <span style="color:var(--text-muted); font-weight:700; cursor:grab; user-select:none; padding-top:2px;" title="Sürükleyerek taşı">⋮⋮</span>
        <select class="select" style="width:66px; padding:3px 6px; font-size:12px; font-weight:700; flex-shrink:0;"
                title="Sıra Numarası"
                onchange="moveDevicePlaylistItem(${idx}, parseInt(this.value, 10))">
          ${items.map((_, pos) => `<option value="${pos}" ${pos === idx ? 'selected' : ''}>#${pos + 1}</option>`).join('')}
        </select>
        <div style="min-width:0; flex:1;">
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <span class="badge badge-primary">${escapeHtml(it.kind)}</span>
            <strong style="font-size:13px;">${escapeHtml(it.title)}</strong>
          </div>
          ${it.subtitle ? `<div class="card-sub" style="font-size:11.5px; margin-top:3px; line-height:1.35;">${escapeHtml(it.subtitle)}</div>` : ''}
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:6px; flex-shrink:0; flex-wrap:wrap;">
        <label style="display:inline-flex; align-items:center; gap:5px; font-size:12px; font-weight:600; cursor:pointer; margin-right:4px;" onclick="event.stopPropagation()">
          <input type="checkbox" ${isShown ? 'checked' : ''} onchange="toggleDevicePlaylistItemVisible('${escapeHtml(it.key)}', this.checked)"> Göster
        </label>
        <input type="number" class="input" value="${durNum}" min="3" max="3600"
               style="width:68px; padding:3px 6px; font-size:12px; text-align:center; font-weight:700;"
               title="Ekranda kalma süresi (sn)"
               onclick="event.stopPropagation()"
               onchange="updateDevicePlaylistItemDuration('${escapeHtml(it.key)}', this.value)">
        <span class="card-sub" style="font-size:11.5px; margin-right:2px;">sn</span>
        ${it.isSplit && it.slideId ? `<button type="button" class="btn btn-soft btn-sm" onclick="event.stopPropagation(); openSplitSlideModal('${escapeHtml(it.slideId)}')" title="İçeriği gör ve başlığı düzenle">Düzenle</button>` : ''}
        <button type="button" class="btn btn-secondary btn-sm" ${idx === 0 ? 'disabled' : ''} onclick="moveDevicePlaylistItem(${idx}, ${idx - 1})" title="Yukarı Taşı">↑</button>
        <button type="button" class="btn btn-secondary btn-sm" ${idx === items.length - 1 ? 'disabled' : ''} onclick="moveDevicePlaylistItem(${idx}, ${idx + 1})" title="Aşağı Taşı">↓</button>
        <button type="button" class="btn btn-danger btn-sm" onclick="event.stopPropagation(); removeDevicePlaylistItem('${escapeHtml(it.key)}')" title="Bu ekrandan kaldır">Kaldır</button>
      </div>
    </div>
  `;
  }).join('');
}

async function toggleDevicePlaylistItemVisible(orderKey, visible) {
  if (!selectedDeviceCodeForDetail || !orderKey) return;
  if (!currentDeviceDraftConfig) currentDeviceDraftConfig = {};
  const list = Array.isArray(currentDeviceDraftConfig.hiddenPlaylistKeys)
    ? [...currentDeviceDraftConfig.hiddenPlaylistKeys] : [];
  const idx = list.indexOf(orderKey);
  if (!visible && idx < 0) list.push(orderKey);
  if (visible && idx >= 0) list.splice(idx, 1);
  currentDeviceDraftConfig.hiddenPlaylistKeys = list;
  renderDevicePlaylistOrderList();
  await patchScreenProfiles([selectedDeviceCodeForDetail], { hiddenPlaylistKeys: list });
  showToast(visible ? 'Slayt bu ekranda tekrar gösteriliyor.' : 'Slayt bu ekranda gizlendi.', 'info');
}

async function removeDevicePlaylistItem(orderKey) {
  if (!selectedDeviceCodeForDetail || !orderKey) return;

  if (orderKey === 'dining:weekly') {
    const chk = document.getElementById('devDetModDiningChk');
    if (chk) chk.checked = false;
    if (currentDeviceDraftConfig) currentDeviceDraftConfig.showDiningMenu = false;
    await patchScreenProfiles([selectedDeviceCodeForDetail], { showDiningMenu: false });
    renderDevicePlaylistOrderList();
    showToast('Haftalık Yemek Menüsü bu ekrandan kaldırıldı.', 'success');
    return;
  }

  if (orderKey.startsWith('live:')) {
    const liveId = orderKey.slice(5);
    const list = Array.isArray(currentDeviceDraftConfig?.liveStreams) ? currentDeviceDraftConfig.liveStreams : [];
    const nextList = list.filter((x, i) => String(x.id || i) !== liveId);
    if (currentDeviceDraftConfig) {
      currentDeviceDraftConfig.liveStreams = nextList;
      if (nextList.length === 0) currentDeviceDraftConfig.liveEnabled = false;
    }
    await patchScreenProfiles([selectedDeviceCodeForDetail], {
      liveStreams: nextList,
      liveEnabled: nextList.length > 0
    });
    renderDeviceLiveStreamsList();
    renderDevicePlaylistOrderList();
    showToast('Canlı yayın bu ekrandan kaldırıldı.', 'success');
    return;
  }

  if (orderKey.startsWith('seminar:')) {
    const semRaw = orderKey.slice(8).replace(/:(week|day)$/, '');
    const prog = (AppState.seminarPrograms || []).find((p, i) => String(p.id || i) === semRaw);
    if (prog && prog.targetScreen === selectedDeviceCodeForDetail) {
      if (!confirm(`"${prog.title}" bu ekrandan tamamen kaldırılsın mı?`)) return;
      AppState.seminarPrograms = (AppState.seminarPrograms || []).filter(p => p.id !== prog.id);
      await pushFullDiningConfig(true);
      if (typeof renderSeminarProgramsList === 'function') renderSeminarProgramsList();
      if (typeof renderSlidesSeminarBanner === 'function') renderSlidesSeminarBanner();
      renderDevicePlaylistOrderList();
      showToast('Seminer slaytı bu ekrandan kaldırıldı.', 'success');
      return;
    }
    await permanentlyRemoveKeyFromCurrentDevice(orderKey);
    return;
  }

  if (orderKey.startsWith('slide:') || orderKey.startsWith('embed:')) {
    const slId = orderKey.replace(/^(slide|embed):/, '');
    const sl = (AppState.slides || []).find((s, i) => String(s.id || i) === slId);
    if (sl && sl.targetScreen === selectedDeviceCodeForDetail) {
      if (!confirm(`"${sl.title}" bu ekrandan tamamen kaldırılsın mı?`)) return;
      AppState.slides = (AppState.slides || []).filter(s => s.id !== sl.id);
      await pushFullDiningConfig(true);
      if (typeof renderSlidesList === 'function') renderSlidesList();
      renderDevicePlaylistOrderList();
      showToast('Slayt bu ekrandan kaldırıldı.', 'success');
      return;
    }
    await permanentlyRemoveKeyFromCurrentDevice(orderKey);
  }
}

async function permanentlyRemoveKeyFromCurrentDevice(orderKey) {
  if (!selectedDeviceCodeForDetail || !orderKey) return;
  if (!currentDeviceDraftConfig) currentDeviceDraftConfig = {};
  const list = Array.isArray(currentDeviceDraftConfig.removedPlaylistKeys)
    ? [...currentDeviceDraftConfig.removedPlaylistKeys] : [];
  if (!list.includes(orderKey)) list.push(orderKey);
  currentDeviceDraftConfig.removedPlaylistKeys = list;
  renderDevicePlaylistOrderList();
  await patchScreenProfiles([selectedDeviceCodeForDetail], { removedPlaylistKeys: list });
  showToast('Öğe bu ekrandan tamamen kaldırıldı.', 'success');
}

async function updateDevicePlaylistItemDuration(orderKey, rawVal) {
  const sec = Math.max(3, Math.min(3600, parseInt(rawVal, 10) || 15));
  if (!orderKey) return;

  if (orderKey === 'dining:weekly') {
    const inp = document.getElementById('devDetDiningDurInp');
    if (inp) inp.value = sec;
    if (currentDeviceDraftConfig) currentDeviceDraftConfig.diningSlideDuration = sec;
    if (selectedDeviceCodeForDetail) {
      await patchScreenProfiles([selectedDeviceCodeForDetail], { diningSlideDuration: sec });
      showToast(`Yemek Menüsü süresi ${sec} sn olarak güncellendi.`, 'success');
    }
    return;
  }

  if (orderKey.startsWith('live:')) {
    const liveId = orderKey.slice(5);
    const list = Array.isArray(currentDeviceDraftConfig?.liveStreams) ? currentDeviceDraftConfig.liveStreams : [];
    const hit = list.find((x, i) => String(x.id || i) === liveId);
    if (hit) {
      hit.durationSeconds = sec;
      if (selectedDeviceCodeForDetail) {
        await patchScreenProfiles([selectedDeviceCodeForDetail], { liveStreams: list });
        renderDeviceLiveStreamsList();
        showToast(`Canlı yayın süresi ${sec} sn olarak güncellendi.`, 'success');
      }
    } else {
      const inp = document.getElementById('devDetLiveLoopDurInp');
      if (inp) inp.value = sec;
      if (currentDeviceDraftConfig) currentDeviceDraftConfig.liveLoopDuration = sec;
      if (selectedDeviceCodeForDetail) {
        await patchScreenProfiles([selectedDeviceCodeForDetail], { liveLoopDuration: sec });
        showToast(`Canlı yayın süresi ${sec} sn olarak güncellendi.`, 'success');
      }
    }
    return;
  }

  if (orderKey.startsWith('seminar:')) {
    const semRaw = orderKey.slice(8).replace(/:(week|day)$/, '');
    const prog = (AppState.seminarPrograms || []).find((p, i) => String(p.id || i) === semRaw);
    if (prog) {
      prog.durationSeconds = sec;
      await pushFullDiningConfig(true);
      if (typeof renderSeminarProgramsList === 'function') renderSeminarProgramsList();
      if (typeof renderSlidesSeminarBanner === 'function') renderSlidesSeminarBanner();
      showToast(`"${prog.title || 'Seminer'}" süresi ${sec} sn olarak güncellendi.`, 'success');
    }
    return;
  }

  if (orderKey.startsWith('slide:') || orderKey.startsWith('embed:')) {
    const slId = orderKey.replace(/^(slide|embed):/, '');
    const sl = (AppState.slides || []).find((s, i) => String(s.id || i) === slId);
    if (sl) {
      sl.durationSeconds = sec;
      await pushFullDiningConfig(true);
      if (typeof renderSlidesList === 'function') renderSlidesList();
      showToast(`"${sl.title || 'Slayt'}" süresi ${sec} sn olarak güncellendi.`, 'success');
    }
  }
}

function moveDevicePlaylistItem(fromIdx, toIdx) {
  const items = buildExpectedPlaylistItemsForCurrentDevice();
  if (fromIdx < 0 || fromIdx >= items.length || toIdx < 0 || toIdx >= items.length || fromIdx === toIdx) return;
  const keys = items.map(x => x.key);
  const [moved] = keys.splice(fromIdx, 1);
  keys.splice(toIdx, 0, moved);
  if (!currentDeviceDraftConfig) currentDeviceDraftConfig = {};
  currentDeviceDraftConfig.playlistOrder = keys;
  renderDevicePlaylistOrderList();
}

function onDevPlDragStart(e, key) {
  draggedDevicePlaylistKey = key;
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
}

function onDevPlDragOver(e) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
}

function onDevPlDrop(e, targetKey) {
  e.preventDefault();
  if (!draggedDevicePlaylistKey || draggedDevicePlaylistKey === targetKey) return;
  const items = buildExpectedPlaylistItemsForCurrentDevice();
  const keys = items.map(x => x.key);
  const fromIdx = keys.indexOf(draggedDevicePlaylistKey);
  const toIdx = keys.indexOf(targetKey);
  draggedDevicePlaylistKey = null;
  if (fromIdx >= 0 && toIdx >= 0) {
    moveDevicePlaylistItem(fromIdx, toIdx);
  }
}

async function resetDevicePlaylistOrder() {
  if (!selectedDeviceCodeForDetail) return;
  if (!currentDeviceDraftConfig) currentDeviceDraftConfig = {};
  currentDeviceDraftConfig.playlistOrder = [];
  renderDevicePlaylistOrderList();
  const r = await patchScreenProfiles([selectedDeviceCodeForDetail], { playlistOrder: [] });
  if (r && r.ok > 0) {
    showToast('Döngü sırası varsayılan düzene sıfırlandı.', 'info');
  }
}

async function saveDevicePlaylistOrderNow() {
  if (!selectedDeviceCodeForDetail) return;
  const items = buildExpectedPlaylistItemsForCurrentDevice();
  const keys = items.map(x => x.key);
  if (!currentDeviceDraftConfig) currentDeviceDraftConfig = {};
  currentDeviceDraftConfig.playlistOrder = keys;
  const r = await patchScreenProfiles([selectedDeviceCodeForDetail], { playlistOrder: keys });
  if (r && r.ok > 0) {
    showToast('Ekranın yayın döngüsü sırası kaydedildi ve cihaza gönderildi.', 'success');
  } else {
    showToast('Döngü sırası kaydedilemedi.', 'error');
  }
}

// ============================================================================
// 3. EKRAN GRUPLARI VE GRUBA TEK SEFERDE TOPLU AKTARIM
// ============================================================================
function renderDeviceGroupsPage() {
  const container = document.getElementById('deviceGroupsGrid');
  if (!container) return;

  const screens = (AppState.screens || []).filter(s => !isConferenceScreenObj(s));
  const dbGroups = Array.isArray(AppState.screenGroups) && AppState.screenGroups.length > 0
    ? AppState.screenGroups
    : getKnownGroupNames().map(name => ({ id: '', name, isSynchronized: true }));

  if (dbGroups.length === 0) {
    container.innerHTML = `
      <div class="card" style="grid-column:1/-1; text-align:center; padding:34px;">
        <p style="font-weight:600; margin-bottom:6px;">Henüz kayıtlı ekran grubu bulunmuyor</p>
        <p class="card-sub">Yukarıdaki "+ Yeni Ekran Grubu Oluştur" butonunu kullanarak grup ekleyebilirsiniz.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = dbGroups.map(grpObj => {
    const groupName = grpObj.name || 'Genel';
    const list = screens.filter(s => ((s.groupName || 'Genel').trim() || 'Genel').toLowerCase() === groupName.trim().toLowerCase());
    const onlineCnt = list.filter(x => x.isOnline).length;
    const isSync = grpObj.isSynchronized !== false;
    const hasDbId = !!grpObj.id;

    return `
      <div class="card" style="display:flex; flex-direction:column; justify-content:space-between; gap:14px;">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:10px;">
            <div>
              <strong style="font-size:16px;">${escapeHtml(groupName)}</strong>
              <div class="card-sub">${list.length} Ekran • ${onlineCnt} Çevrimiçi</div>
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
              <span class="badge ${isSync ? 'badge-success' : ''}">${isSync ? 'Senkron Açık' : 'Bağımsız'}</span>
              ${hasDbId && groupName !== 'Genel'
                ? `<button class="btn btn-danger btn-sm" onclick="deleteScreenGroupById('${escapeHtml(grpObj.id)}', '${escapeHtml(groupName)}')" title="Grubu Sil">Sil</button>`
                : ''}
            </div>
          </div>

          ${hasDbId ? `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 10px; margin-bottom:10px; border:1px solid var(--border); border-radius:7px; background:var(--bg-subtle);">
              <label style="display:flex; align-items:center; gap:7px; font-size:12.5px; font-weight:600; cursor:pointer; margin:0;">
                <input type="checkbox" ${isSync ? 'checked' : ''} onchange="toggleGroupSynchronized('${escapeHtml(grpObj.id)}', '${escapeHtml(groupName)}', this.checked)">
                Ekranlar Senkronize Oynasın
              </label>
              <button class="btn btn-soft btn-sm" onclick="syncGroupPlaybackNow('${escapeHtml(grpObj.id)}')">Şimdi Birlikte Başlat</button>
            </div>
          ` : ''}

          <div style="display:flex; flex-direction:column; gap:6px;">
            ${list.length > 0 ? list.map(s => {
              const cfg = getDefaultScreenBehaviorProfile(s);
              return `
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 10px; border:1px solid var(--border); border-radius:7px; background:var(--bg-subtle); cursor:pointer;"
                     onclick="openDeviceBehaviorPage('${escapeHtml(s.deviceCode)}')">
                  <div style="min-width:0;">
                    <div style="display:flex; align-items:center; gap:6px;">
                      <span class="nav-leaf-dot ${s.isOnline ? 'online' : ''}"></span>
                      <strong style="font-size:12.5px;">${escapeHtml(s.name)}</strong>
                    </div>
                    <div class="card-sub" style="font-size:11px;">${escapeHtml(getBehaviorSummaryLabel(s))} • Kayan Yazı: ${cfg.showTicker ? 'Açık' : 'Kapalı'}</div>
                  </div>
                  <span style="font-size:11.5px; color:var(--primary); font-weight:600;">Ayarla ›</span>
                </div>
              `;
            }).join('') : '<div class="card-sub" style="font-size:12px; padding:6px 0;">Bu gruba henüz ekran atanmadı.</div>'}
          </div>
        </div>

        <div style="display:flex; gap:6px; flex-wrap:wrap; padding-top:10px; border-top:1px solid var(--border);">
          <button class="btn btn-primary btn-sm" style="flex:1;" onclick="openGroupBulkActionModal('${escapeHtml(groupName)}')">Gruba Tek Seferde Aktar</button>
          <button class="btn btn-secondary btn-sm" onclick="openGroupAssignModal('${escapeHtml(groupName)}')">Ekranları Seç</button>
          <button class="btn btn-soft btn-sm" onclick="triggerRemoteReload('GROUP:${escapeHtml(groupName)}')">Yenile (F5)</button>
        </div>
      </div>
    `;
  }).join('');
}

async function toggleGroupSynchronized(groupId, groupName, isSynchronized) {
  try {
    const res = await fetch(`${apiBase}/api/screens/groups/${encodeURIComponent(groupId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: groupName, description: '', isSynchronized })
    });
    if (res.ok) {
      showToast(isSynchronized ? `"${groupName}" ekranları senkronize moda alındı.` : `"${groupName}" ekranları bağımsız moda alındı.`, 'success');
      await loadScreenGroups();
      if (isSynchronized) await syncGroupPlaybackNow(groupId, true);
    }
  } catch (e) {
    showToast('Grup güncellenemedi.', 'error');
  }
}

async function syncGroupPlaybackNow(groupId, silent = false) {
  try {
    const res = await fetch(`${apiBase}/api/screens/groups/${encodeURIComponent(groupId)}/sync-now`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      if (!silent) showToast(data.message || 'Grup ekranları aynı anda sıfırdan başlatıldı.', 'success');
      await loadScreenGroups();
    } else if (!silent) {
      showToast(data.message || 'Senkronize başlatılamadı.', 'error');
    }
  } catch (e) {
    if (!silent) showToast('Sunucu bağlantı hatası.', 'error');
  }
}

async function deleteScreenGroupById(groupId, groupName) {
  if (!confirm(`"${groupName}" grubunu silmek istediğinize emin misiniz?\nİçindeki ekranlar "Genel" grubuna taşınacaktır.`)) return;
  try {
    const res = await fetch(`${apiBase}/api/screens/groups/${encodeURIComponent(groupId)}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      showToast(data.message || 'Grup silindi.', 'info');
      await Promise.all([loadScreensList(), loadScreenGroups()]);
      renderDeviceGroupsPage();
    } else {
      showToast(data.message || 'Grup silinemedi.', 'error');
    }
  } catch (e) {
    showToast('Sunucu bağlantı hatası.', 'error');
  }
}

function openGroupAssignModal(existingGroupName = '') {
  document.getElementById('grpAssignNameInp').value = existingGroupName || '';
  const grpObj = (AppState.screenGroups || []).find(g => g.name.toLowerCase() === (existingGroupName || '').toLowerCase());
  const syncChk = document.getElementById('grpAssignSyncChk');
  if (syncChk) syncChk.checked = grpObj ? (grpObj.isSynchronized !== false) : true;

  const listBox = document.getElementById('grpAssignScreensCheckboxes');
  const screens = (AppState.screens || []).filter(s => !isConferenceScreenObj(s));

  listBox.innerHTML = screens.map(s => {
    const checked = existingGroupName && (s.groupName || 'Genel').toLowerCase() === existingGroupName.toLowerCase();
    return `
      <label style="display:flex; align-items:center; justify-content:space-between; padding:8px 10px; border:1px solid var(--border); border-radius:7px; cursor:pointer;">
        <span style="display:flex; align-items:center; gap:8px;">
          <input type="checkbox" class="grp-assign-chk" value="${escapeHtml(s.deviceCode)}" ${checked ? 'checked' : ''}>
          <strong>${escapeHtml(s.name)}</strong>
          <span class="card-sub">(${escapeHtml(s.deviceCode)})</span>
        </span>
        <span class="badge">${escapeHtml(s.groupName || 'Genel')}</span>
      </label>
    `;
  }).join('');

  openModal('groupAssignModal');
}

async function submitGroupAssignModal() {
  const groupName = document.getElementById('grpAssignNameInp').value.trim();
  if (!groupName) {
    showToast('Lütfen grup adını yazın (ör. Resepsiyon, Eğitim Katı).', 'error');
    return;
  }
  const isSynchronized = document.getElementById('grpAssignSyncChk')?.checked !== false;
  const codes = Array.from(document.querySelectorAll('#grpAssignScreensCheckboxes .grp-assign-chk:checked')).map(el => el.value);

  try {
    const existingGrp = (AppState.screenGroups || []).find(g => g.name.toLowerCase() === groupName.toLowerCase());
    if (existingGrp && existingGrp.id) {
      await fetch(`${apiBase}/api/screens/groups/${encodeURIComponent(existingGrp.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: groupName, description: '', isSynchronized })
      });
    } else {
      await fetch(`${apiBase}/api/screens/groups`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: groupName, description: '', isSynchronized })
      });
    }

    const res = await fetch(`${apiBase}/api/screens/groups/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupName, deviceCodes: codes })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      closeModal('groupAssignModal');
      showToast(data.message || 'Grup kaydedildi.', 'success');
      await Promise.all([loadScreensList(), loadScreenGroups()]);
      renderDeviceGroupsPage();
    } else {
      showToast(data.message || 'Grup kaydedilemedi.', 'error');
    }
  } catch (e) {
    showToast('Sunucu bağlantı hatası.', 'error');
  }
}

function openGroupBulkActionModal(groupName) {
  activeBulkTargetGroup = groupName;
  document.getElementById('grpBulkModalTitle').textContent = `"${groupName}" Grubuna Tek Seferde Aktar`;
  document.getElementById('grpBulkBehaviorSel').value = 'NO_CHANGE';
  document.getElementById('grpBulkTickerSel').value = 'NO_CHANGE';
  document.getElementById('grpBulkTickerTextInp').value = '';
  document.getElementById('grpBulkLiveChannelInp').value = 'canli-1';
  document.getElementById('grpBulkLiveYoutubeInp').value = '';
  document.getElementById('grpBulkAnnTitleInp').value = 'KURUMSAL DUYURU';
  document.getElementById('grpBulkAnnBodyInp').value = '';
  onGroupBulkBehaviorChange();
  openModal('groupBulkActionModal');
}

function onGroupBulkBehaviorChange() {
  const val = document.getElementById('grpBulkBehaviorSel').value;
  document.getElementById('grpBulkMixBox').style.display = val === 'custom_mix' ? 'block' : 'none';
  document.getElementById('grpBulkLiveBox').style.display = val === 'only_livestream' ? 'block' : 'none';
  document.getElementById('grpBulkAnnBox').style.display = val === 'only_announcement' ? 'block' : 'none';
}

async function submitGroupBulkActionModal() {
  if (!activeBulkTargetGroup) return;
  const bMode = document.getElementById('grpBulkBehaviorSel').value;
  const tMode = document.getElementById('grpBulkTickerSel').value;
  const patch = {};

  if (bMode !== 'NO_CHANGE') {
    patch.behaviorMode = bMode;
    if (bMode === 'custom_mix') {
      patch.showDiningMenu = document.getElementById('grpBulkModDiningChk').checked;
      patch.showSeminars = document.getElementById('grpBulkModSeminarsChk').checked;
      patch.showSlides = document.getElementById('grpBulkModSlidesChk').checked;
    } else if (bMode === 'only_livestream') {
      delete patch.behaviorMode; // Ekranların kendi davranışı korunur, canlı yayın üstte tam ekran açılır
      patch.liveEnabled = true;
      patch.liveShowMode = 'fullscreen';
      patch.liveStreamChannel = document.getElementById('grpBulkLiveChannelInp').value.trim() || 'canli-1';
      patch.liveStreamYoutubeUrl = document.getElementById('grpBulkLiveYoutubeInp').value.trim();
      patch.liveSourceType = patch.liveStreamYoutubeUrl ? 'youtube' : 'channel';
      patch.liveFrameless = true;
      patch.liveStreams = [{
        id: 'ls_grp_' + Date.now(),
        title: 'Grup Canlı Yayını',
        sourceType: patch.liveSourceType,
        url: patch.liveStreamYoutubeUrl,
        channel: patch.liveStreamChannel,
        durationSeconds: 60,
        frameless: true
      }];
    } else if (bMode === 'only_announcement') {
      patch.announcementTitle = document.getElementById('grpBulkAnnTitleInp').value.trim() || 'KURUMSAL DUYURU';
      patch.announcementBody = document.getElementById('grpBulkAnnBodyInp').value.trim();
    }
  }

  if (tMode === 'ON') {
    patch.showTicker = true;
    const txt = document.getElementById('grpBulkTickerTextInp').value.trim();
    if (txt) patch.tickerText = txt;
  } else if (tMode === 'OFF') {
    patch.showTicker = false;
  }

  if (Object.keys(patch).length === 0) {
    showToast('Lütfen gruba uygulanacak en az bir davranış veya kayan yazı değişikliği seçin.', 'error');
    return;
  }

  try {
    const res = await fetch(`${apiBase}/api/screens/groups/apply-config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        groupName: activeBulkTargetGroup,
        configPatchJson: JSON.stringify(patch)
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      closeModal('groupBulkActionModal');
      showToast(data.message || 'Grup ayarları tüm ekranlara aktarıldı.', 'success');
      await loadScreensList();
      renderDeviceGroupsPage();
    } else {
      showToast(data.message || 'Aktarım başarısız oldu.', 'error');
    }
  } catch (e) {
    showToast('Sunucu bağlantı hatası.', 'error');
  }
}
