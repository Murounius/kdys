// KDYS Yönetim Paneli — Cihazlar Ağaç Menüsü, Tekil Ekran Davranışı & Ekran Grupları Yönetimi
// Her ekranın bağımsız yayın davranışı (karma döngü, slayt, seminer, yemek, canlı yayın, özel duyuru),
// her ekranın kendi bağımsız alt kayan yazısı (ticker) ve gruplara tek seferde toplu aktarım sağlar.

let selectedDeviceCodeForDetail = null;
let currentDeviceDraftConfig = null;
let isDevicesTreeCollapsed = false;
let isConfSubtreeOpen = false;
let activeBulkTargetGroup = '';

function getKnownGroupNames() {
  const set = new Set(['Genel', 'Yemekhane']);
  (AppState.screens || []).forEach(s => {
    if (s.groupName && s.groupName.trim()) set.add(s.groupName.trim());
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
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
    liveShowMode: 'fullscreen', // fullscreen | in_loop
    liveLoopDuration: 60,
    liveTitle: 'Canlı Yayın'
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

function getLiveSummaryText(cfg) {
  if (!cfg || !cfg.liveEnabled) return '';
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
  renderSidebarDevicesTree();

  // Başlık ve meta bilgileri doldur
  document.getElementById('devDetTitle').textContent = screen.name || screen.deviceCode;
  document.getElementById('devDetMeta').innerHTML = `
    Kod: <strong>${escapeHtml(screen.deviceCode)}</strong> •
    MAC: <code>${escapeHtml(screen.macAddress || 'Atanmadı')}</code> •
    Grup: <strong>${escapeHtml(screen.groupName || 'Genel')}</strong> •
    <span class="badge ${screen.isOnline ? 'badge-success' : ''}">${screen.isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}</span>
  `;
  const openLink = document.getElementById('devDetOpenPlayerLink');
  if (openLink) openLink.href = `../player/index.html?device=${encodeURIComponent(screen.deviceCode)}`;

  // Form alanlarını doldur
  document.getElementById('devDetNameInp').value = screen.name || '';
  document.getElementById('devDetGroupInp').value = screen.groupName || 'Genel';
  document.getElementById('devDetTypeSel').value = screen.type || 'General';
  document.getElementById('devDetSubtitleInp').value = currentDeviceDraftConfig.headerSubtitle || '';

  // Kayan yazı (bu ekrana özel)
  document.getElementById('devDetShowTickerChk').checked = !!currentDeviceDraftConfig.showTicker;
  document.getElementById('devDetTickerTextInp').value = currentDeviceDraftConfig.tickerText || '';

  // Kenar sığdırma (bu ekrana özel)
  document.getElementById('devDetSafePadX').value = Number(currentDeviceDraftConfig.safePadX) || 0;
  document.getElementById('devDetSafePadY').value = Number(currentDeviceDraftConfig.safePadY) || 0;

  // Modül kutucukları ve alt ayarlar
  document.getElementById('devDetModDiningChk').checked = !!currentDeviceDraftConfig.showDiningMenu;
  document.getElementById('devDetDiningDurInp').value = Number(currentDeviceDraftConfig.diningSlideDuration) || 15;
  document.getElementById('devDetModSeminarsChk').checked = currentDeviceDraftConfig.showSeminars !== false;
  document.getElementById('devDetModSlidesChk').checked = currentDeviceDraftConfig.showSlides !== false;

  document.getElementById('devDetLiveChannelInp').value = currentDeviceDraftConfig.liveStreamChannel || 'canli-1';
  document.getElementById('devDetLiveYoutubeInp').value = currentDeviceDraftConfig.liveStreamYoutubeUrl || '';
  document.getElementById('devDetLiveSourceSel').value = currentDeviceDraftConfig.liveSourceType === 'channel' ? 'channel' : 'youtube';
  document.getElementById('devDetLiveShowModeSel').value = currentDeviceDraftConfig.liveShowMode === 'in_loop' ? 'in_loop' : 'fullscreen';
  document.getElementById('devDetLiveLoopDurInp').value = Number(currentDeviceDraftConfig.liveLoopDuration) || 60;
  document.getElementById('devDetLiveTitleInp').value = currentDeviceDraftConfig.liveTitle || 'Canlı Yayın';
  updateDevLiveStatusBadge(currentDeviceDraftConfig);
  onDevLiveSourceChange();

  document.getElementById('devDetAnnTitleInp').value = currentDeviceDraftConfig.announcementTitle || 'KURUMSAL DUYURU';
  document.getElementById('devDetAnnBodyInp').value = currentDeviceDraftConfig.announcementBody || '';
  document.getElementById('devDetAnnColorInp').value = currentDeviceDraftConfig.announcementBgColor || '#0f172a';

  selectDeviceBehaviorMode(currentDeviceDraftConfig.behaviorMode || 'custom_mix');
}

function selectDeviceBehaviorMode(mode) {
  if (!currentDeviceDraftConfig) currentDeviceDraftConfig = {};
  currentDeviceDraftConfig.behaviorMode = mode;

  document.querySelectorAll('#devBehaviorCardsGrid .behavior-card').forEach(el => {
    el.classList.toggle('selected', el.getAttribute('data-bmode') === mode);
  });

  document.getElementById('devMixOptionsBox').style.display = mode === 'custom_mix' ? 'block' : 'none';
  document.getElementById('devAnnounceOptionsBox').style.display = mode === 'only_announcement' ? 'block' : 'none';
}

async function saveCurrentDeviceBehavior() {
  if (!selectedDeviceCodeForDetail) return;

  const name = document.getElementById('devDetNameInp').value.trim();
  const groupName = document.getElementById('devDetGroupInp').value.trim() || 'Genel';
  const type = document.getElementById('devDetTypeSel').value || 'General';

  if (!name) {
    showToast('Lütfen ekran adını girin.', 'error');
    return;
  }

  const profile = {
    behaviorMode: currentDeviceDraftConfig?.behaviorMode || 'custom_mix',
    showDiningMenu: document.getElementById('devDetModDiningChk').checked,
    diningSlideDuration: Math.max(5, parseInt(document.getElementById('devDetDiningDurInp').value, 10) || 15),
    showSeminars: document.getElementById('devDetModSeminarsChk').checked,
    showSlides: document.getElementById('devDetModSlidesChk').checked,
    ...collectDeviceLiveFields(),
    liveEnabled: !!currentDeviceDraftConfig?.liveEnabled,
    announcementTitle: document.getElementById('devDetAnnTitleInp').value.trim() || 'KURUMSAL DUYURU',
    announcementBody: document.getElementById('devDetAnnBodyInp').value.trim(),
    announcementBgColor: document.getElementById('devDetAnnColorInp').value || '#0f172a',
    showTicker: document.getElementById('devDetShowTickerChk').checked,
    tickerText: document.getElementById('devDetTickerTextInp').value.trim(),
    headerSubtitle: document.getElementById('devDetSubtitleInp').value.trim(),
    safePadX: Math.max(0, parseInt(document.getElementById('devDetSafePadX').value, 10) || 0),
    safePadY: Math.max(0, parseInt(document.getElementById('devDetSafePadY').value, 10) || 0)
  };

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
      await loadScreensList();
      openDeviceBehaviorPage(selectedDeviceCodeForDetail);
    } else {
      showToast(data.message || 'Ekran ayarları kaydedilemedi.', 'error');
    }
  } catch (e) {
    showToast('Sunucuya ulaşılamadı.', 'error');
  }
}

// ============================================================================
// 2B. BU EKRANA ÖZEL CANLI YAYIN
// ============================================================================
function collectDeviceLiveFields() {
  return {
    liveSourceType: document.getElementById('devDetLiveSourceSel').value === 'channel' ? 'channel' : 'youtube',
    liveStreamChannel: (document.getElementById('devDetLiveChannelInp').value || 'canli-1').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'canli-1',
    liveStreamYoutubeUrl: document.getElementById('devDetLiveYoutubeInp').value.trim(),
    liveShowMode: document.getElementById('devDetLiveShowModeSel').value === 'in_loop' ? 'in_loop' : 'fullscreen',
    liveLoopDuration: Math.max(10, parseInt(document.getElementById('devDetLiveLoopDurInp').value, 10) || 60),
    liveTitle: document.getElementById('devDetLiveTitleInp').value.trim() || 'Canlı Yayın'
  };
}

function onDevLiveSourceChange() {
  const isChannel = document.getElementById('devDetLiveSourceSel').value === 'channel';
  document.getElementById('devDetLiveYoutubeField').style.display = isChannel ? 'none' : 'block';
  document.getElementById('devDetLiveChannelField').style.display = isChannel ? 'block' : 'none';
  const inLoop = document.getElementById('devDetLiveShowModeSel').value === 'in_loop';
  document.getElementById('devDetLiveLoopDurField').style.display = inLoop ? 'block' : 'none';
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

async function startLiveOnCurrentDevice() {
  if (!selectedDeviceCodeForDetail) return;
  const live = collectDeviceLiveFields();
  if (live.liveSourceType === 'youtube' && !live.liveStreamYoutubeUrl) {
    showToast('Lütfen bu ekran için bir canlı yayın linki girin.', 'error');
    return;
  }
  const r = await patchScreenProfiles([selectedDeviceCodeForDetail], { ...live, liveEnabled: true });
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
  const r = await patchScreenProfiles([selectedDeviceCodeForDetail], { liveEnabled: false });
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
// 3. EKRAN GRUPLARI VE GRUBA TEK SEFERDE TOPLU AKTARIM
// ============================================================================
function renderDeviceGroupsPage() {
  const container = document.getElementById('deviceGroupsGrid');
  if (!container) return;

  const screens = (AppState.screens || []).filter(s => !isConferenceScreenObj(s));
  const groupsMap = new Map();

  screens.forEach(s => {
    const g = (s.groupName || 'Genel').trim() || 'Genel';
    if (!groupsMap.has(g)) groupsMap.set(g, []);
    groupsMap.get(g).push(s);
  });

  if (groupsMap.size === 0) {
    container.innerHTML = `
      <div class="card" style="grid-column:1/-1; text-align:center; padding:34px;">
        <p style="font-weight:600; margin-bottom:6px;">Henüz gruplanacak yayın ekranı bulunmuyor</p>
        <p class="card-sub">Önce Cihaz Listesi sayfasından ekranlarınızı ekleyin.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = Array.from(groupsMap.entries()).map(([groupName, list]) => {
    const onlineCnt = list.filter(x => x.isOnline).length;
    return `
      <div class="card" style="display:flex; flex-direction:column; justify-content:space-between; gap:14px;">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
            <div>
              <strong style="font-size:16px;">${escapeHtml(groupName)}</strong>
              <div class="card-sub">${list.length} Ekran • ${onlineCnt} Çevrimiçi</div>
            </div>
            <span class="badge badge-primary">Grup</span>
          </div>

          <div style="display:flex; flex-direction:column; gap:6px;">
            ${list.map(s => {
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
            }).join('')}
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

function openGroupAssignModal(existingGroupName = '') {
  document.getElementById('grpAssignNameInp').value = existingGroupName || '';
  const listBox = document.getElementById('grpAssignScreensCheckboxes');
  const screens = (AppState.screens || []).filter(s => !isConferenceScreenObj(s));

  listBox.innerHTML = screens.map(s => {
    const checked = existingGroupName && (s.groupName || 'Genel') === existingGroupName;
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
    showToast('Lütfen grup adını yazın (ör. Lobi Ekranları, Eğitim Katı).', 'error');
    return;
  }
  const codes = Array.from(document.querySelectorAll('#grpAssignScreensCheckboxes .grp-assign-chk:checked')).map(el => el.value);
  if (codes.length === 0) {
    showToast('Lütfen gruba dahil edilecek en az bir ekran seçin.', 'error');
    return;
  }

  try {
    const res = await fetch(`${apiBase}/api/screens/groups/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupName, deviceCodes: codes })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      closeModal('groupAssignModal');
      showToast(data.message || 'Grup kaydedildi.', 'success');
      await loadScreensList();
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
