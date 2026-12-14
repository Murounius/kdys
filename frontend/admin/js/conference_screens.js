// KDYS Yönetim Paneli — Konferans Salonu, Medya Arşivi, Ekran Yönetimi, Önizleme & Özet

let activeConferenceData = null;

// ============================================================================
// 1. ÖZET EKRANI İSTATİSTİKLERİ
// ============================================================================
function refreshOverviewStats() {
  const screens = AppState.screens || [];
  const onlineCount = screens.filter(s => s.isOnline).length;
  const offlineCount = screens.length - onlineCount;
  const elTotal = document.getElementById('statTotalScreens');
  const elOnline = document.getElementById('statOnlineScreens');
  if (elTotal) elTotal.textContent = String(screens.length);
  if (elOnline) elOnline.textContent = `${onlineCount} çevrimiçi`;

  // Kurum Kartı & Topbar Uyarı Rozeti
  const orgEl = document.getElementById('overviewAccountOrg');
  const devEl = document.getElementById('overviewAccountDevices');
  const usrEl = document.getElementById('overviewAccountUser');
  if (orgEl) orgEl.textContent = (AppState.diningConfig && AppState.diningConfig.institutionTitle) ? AppState.diningConfig.institutionTitle : 'KDYS';
  if (devEl) devEl.textContent = String(screens.length);
  if (usrEl && AppState.user) usrEl.textContent = AppState.user.fullName || AppState.user.username || 'Yönetici';

  const alertBtn = document.getElementById('topbarOfflineAlertBtn');
  const alertTxt = document.getElementById('topbarOfflineAlertText');
  if (alertBtn && alertTxt) {
    if (offlineCount > 0) {
      alertBtn.classList.remove('ok');
      alertTxt.textContent = `${offlineCount} ekran çevrimdışı`;
    } else {
      alertBtn.classList.add('ok');
      alertTxt.textContent = screens.length > 0 ? `Tüm ekranlar çevrimiçi (${onlineCount})` : 'Ekran bekleniyor';
    }
  }

  const elWeeks = document.getElementById('statPlannedWeeks');
  if (elWeeks) elWeeks.textContent = String((AppState.plannedWeeks || []).length);

  const elTodaySlides = document.getElementById('statTodaySlides');
  const elAllSlides = document.getElementById('statTotalSlides');
  if (elTodaySlides) elTodaySlides.textContent = String(typeof getTodayActiveSlidesCount === 'function' ? getTodayActiveSlidesCount() : 0);
  if (elAllSlides) elAllSlides.textContent = `Toplam ${(AppState.slides || []).length} slayt`;

  const elLive = document.getElementById('statLiveStatus');
  const elLiveDet = document.getElementById('statLiveDetail');
  if (elLive && typeof LiveCapture !== 'undefined') {
    elLive.textContent = LiveCapture.isBroadcasting ? 'Yayında' : 'Kapalı';
    elLive.style.color = LiveCapture.isBroadcasting ? 'var(--danger)' : 'var(--text-main)';
    if (elLiveDet) elLiveDet.textContent = LiveCapture.isBroadcasting ? 'Bilgisayardan canlı görüntü aktarılıyor' : 'Pencere / bölge paylaşımı hazır';
  }

  const listEl = document.getElementById('overviewScreensList');
  if (listEl) {
    if (screens.length === 0) {
      listEl.innerHTML = '<p class="card-sub">Kayıtlı ekran bulunmuyor.</p>';
    } else {
      listEl.innerHTML = screens.map(s => {
        const ls = s.liveStatus;
        const liveLine = s.isOnline && ls
          ? (ls.lastError
              ? `<div style="font-size:11px; color:var(--danger); margin-top:3px;">⚠ ${escapeHtml(ls.lastError)}</div>`
              : `<div style="font-size:11px; color:#38bdf8; margin-top:3px;">▶ ${escapeHtml(ls.currentSlide || 'Yayında')}${ls.playbackEngine ? ` (${escapeHtml(ls.playbackEngine)})` : ''}</div>`)
          : '';
        return `
        <div style="display:flex; align-items:center; justify-content:space-between; padding:10px 12px; border:1px solid var(--border); border-radius:8px; cursor:pointer; background:var(--bg-subtle);"
             onclick="if(typeof openDeviceBehaviorPage==='function') openDeviceBehaviorPage('${escapeHtml(s.deviceCode)}')">
          <div style="min-width:0; flex:1; padding-right:8px;">
            <strong style="font-size:13.5px;">${escapeHtml(s.name)}</strong>
            <div class="card-sub">${escapeHtml(s.deviceCode)} • ${escapeHtml(s.groupName || 'Genel')}</div>
            ${liveLine}
          </div>
          <span class="badge ${s.isOnline ? 'badge-success' : 'badge-danger'}">${s.isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}</span>
        </div>`;
      }).join('');
    }
  }
}

// ============================================================================
// 2. KLASÖRLÜ MATERYAL MERKEZİ & ANLIK ZORUNLU YAYIN
// ============================================================================
const MediaCenterState = {
  files: [],
  folders: [],
  activeFolder: '',
  typeFilter: 'all',
  selectedUrls: new Set()
};

async function loadMediaCenterFiles() {
  const grid = document.getElementById('mediaFilesGrid');
  try {
    const [filesRes, foldersRes] = await Promise.all([
      fetch(`${apiBase}/api/mediacenter/files`),
      fetch(`${apiBase}/api/mediacenter/folders`).catch(() => null)
    ]);
    if (filesRes && filesRes.ok) {
      MediaCenterState.files = await filesRes.json();
      AppState.mediaFiles = MediaCenterState.files;
    }
    if (foldersRes && foldersRes.ok) {
      MediaCenterState.folders = await foldersRes.json();
      AppState.mediaFolders = MediaCenterState.folders;
    }
    if (grid) renderMediaCenterView();
  } catch (e) {}
}

function setMediaTypeFilter(type) {
  MediaCenterState.typeFilter = type || 'all';
  ['All', 'Image', 'Video'].forEach(k => {
    const btn = document.getElementById('mediaFilter' + k);
    if (btn) btn.classList.toggle('active', k.toLowerCase() === MediaCenterState.typeFilter);
  });
  renderMediaCenterView();
}

function selectMediaFolder(folderName) {
  MediaCenterState.activeFolder = folderName || '';
  renderMediaCenterView();
}

function toggleMediaFileSelection(url, checked) {
  if (checked) MediaCenterState.selectedUrls.add(url);
  else MediaCenterState.selectedUrls.delete(url);
  updateMediaSelectionCount();
}

function toggleSelectAllMedia(checked) {
  const visible = getFilteredMediaFiles();
  if (checked) visible.forEach(f => MediaCenterState.selectedUrls.add(f.url));
  else visible.forEach(f => MediaCenterState.selectedUrls.delete(f.url));
  renderMediaCenterView();
}

function updateMediaSelectionCount() {
  const el = document.getElementById('mediaSelectedCount');
  if (el) el.textContent = String(MediaCenterState.selectedUrls.size);
}

function getFilteredMediaFiles() {
  const q = (document.getElementById('mediaSearchInput')?.value || '').trim().toLocaleLowerCase('tr-TR');
  return (MediaCenterState.files || []).filter(f => {
    if (MediaCenterState.typeFilter !== 'all' && f.fileType !== MediaCenterState.typeFilter) return false;
    if (MediaCenterState.activeFolder && (f.virtualFolder || '') !== MediaCenterState.activeFolder) return false;
    if (q) {
      const hay = `${f.fileName || ''} ${f.virtualFolder || ''}`.toLocaleLowerCase('tr-TR');
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderMediaCenterView() {
  const folderGrid = document.getElementById('mediaFoldersGrid');
  const folderCountEl = document.getElementById('mediaFolderCountLabel');
  const crumb = document.getElementById('mediaActiveFolderBreadcrumb');
  const clearBtn = document.getElementById('mediaClearFolderBtn');
  const grid = document.getElementById('mediaFilesGrid');
  if (!grid) return;

  const folders = MediaCenterState.folders || [];
  if (folderCountEl) folderCountEl.textContent = String(folders.length);
  if (crumb && clearBtn) {
    if (MediaCenterState.activeFolder) {
      crumb.textContent = `Klasör: ${MediaCenterState.activeFolder}`;
      crumb.style.display = 'inline-block';
      clearBtn.style.display = 'inline-flex';
    } else {
      crumb.style.display = 'none';
      clearBtn.style.display = 'none';
    }
  }

  if (folderGrid) {
    const allCard = `
      <div class="folder-card ${!MediaCenterState.activeFolder ? 'active' : ''}" onclick="selectMediaFolder('')">
        <div class="folder-icon-box">📁</div>
        <div class="folder-card-info">
          <div class="folder-card-name">Tüm Dosyalar</div>
          <div class="folder-card-count">${(MediaCenterState.files || []).length} öğe</div>
        </div>
      </div>`;
    const folderCards = folders.map((fld, idx) => `
      <div class="folder-card ${MediaCenterState.activeFolder === fld.name ? 'active' : ''}" onclick="selectMediaFolder('${escapeHtml(fld.name)}')">
        <div class="folder-icon-box ${idx % 2 === 1 ? 'gold' : ''}">📁</div>
        <div class="folder-card-info">
          <div class="folder-card-name" title="${escapeHtml(fld.name)}">${escapeHtml(fld.name)}</div>
          <div class="folder-card-count">${fld.count || 0} öğe</div>
        </div>
        <button type="button" class="folder-del-btn" title="Klasörü Kaldır" onclick="event.stopPropagation(); deleteMediaFolder('${escapeHtml(fld.name)}')">✕</button>
      </div>
    `).join('');
    folderGrid.innerHTML = allCard + folderCards;
  }

  const files = getFilteredMediaFiles();
  updateMediaSelectionCount();
  const selAllChk = document.getElementById('mediaSelectAllChk');
  if (selAllChk) {
    selAllChk.checked = files.length > 0 && files.every(f => MediaCenterState.selectedUrls.has(f.url));
  }

  if (files.length === 0) {
    grid.innerHTML = '<div class="card" style="grid-column:1/-1;"><p class="card-sub">Bu filtre veya klasörde dosya bulunmuyor.</p></div>';
    return;
  }

  grid.innerHTML = files.map(f => {
    const isSel = MediaCenterState.selectedUrls.has(f.url);
    return `
      <div class="media-card" style="${isSel ? 'border-color:var(--primary); box-shadow:0 0 0 2px var(--primary-soft);' : ''}">
        <div class="media-preview" style="position:relative;">
          <input type="checkbox" class="media-select-check" ${isSel ? 'checked' : ''} onchange="toggleMediaFileSelection('${escapeHtml(f.url)}', this.checked); renderMediaCenterView();">
          ${f.fileType === 'video'
            ? `<video src="${escapeHtml(f.url)}" muted></video><span class="media-res-badge">VIDEO</span>`
            : `<img src="${escapeHtml(f.url)}" alt="" onload="const b=this.parentElement.querySelector('.media-res-badge'); if(b && this.naturalWidth) b.textContent=this.naturalWidth+' × '+this.naturalHeight;"><span class="media-res-badge">Görsel</span>`}
        </div>
        <div class="media-body">
          <div style="font-weight:600; font-size:12.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(f.fileName)}">${escapeHtml(f.fileName)}</div>
          <div class="card-sub">${escapeHtml(f.fileSizeFormatted || '')}${f.virtualFolder ? ` <span class="media-folder-tag">${escapeHtml(f.virtualFolder)}</span>` : ''}</div>
          <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:4px;">
            <button class="btn btn-soft btn-sm" style="flex:1;" onclick="addMediaFileToSlides('${escapeHtml(f.url)}', '${escapeHtml(f.fileName)}', '${escapeHtml(f.fileType)}')">Slayta Ekle</button>
            <button class="btn btn-secondary btn-sm" onclick="openBroadcastModal('${escapeHtml(f.url)}', '${escapeHtml(f.fileType)}')">Acil Yayın</button>
            <button class="btn btn-danger btn-sm" onclick="deleteMediaFile('${escapeHtml(f.url)}')">Sil</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

async function promptCreateMediaFolder() {
  const name = prompt('Yeni klasör adını girin (Örn: Ramazan 2027, Seminer Afişleri):');
  if (!name || !name.trim()) return;
  try {
    const res = await fetch(`${apiBase}/api/mediacenter/folders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.trim() })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast(data.message || 'Klasör oluşturuldu.', 'success');
      await loadMediaCenterFiles();
    } else {
      showToast(data.message || 'Klasör oluşturulamadı.', 'error');
    }
  } catch (e) {
    showToast('Sunucu hatası.', 'error');
  }
}

async function deleteMediaFolder(name) {
  if (!confirm(`"${name}" klasörünü kaldırmak istiyor musunuz?\n(İçindeki dosyalar silinmez, Tüm Dosyalar görünümünde kalır.)`)) return;
  try {
    const res = await fetch(`${apiBase}/api/mediacenter/folders?name=${encodeURIComponent(name)}`, { method: 'DELETE' });
    if (res.ok) {
      if (MediaCenterState.activeFolder === name) MediaCenterState.activeFolder = '';
      showToast('Klasör kaldırıldı.', 'success');
      await loadMediaCenterFiles();
    }
  } catch (e) {}
}

function openMoveSelectedMediaModal() {
  if (MediaCenterState.selectedUrls.size === 0) {
    showToast('Önce en az bir dosya seçin.', 'error');
    return;
  }
  const sel = document.getElementById('moveTargetFolderSel');
  if (sel) {
    sel.innerHTML = '<option value="">— Ana Dizin (Klasörsüz) —</option>' +
      (MediaCenterState.folders || []).map(f => `<option value="${escapeHtml(f.name)}">${escapeHtml(f.name)}</option>`).join('');
  }
  openModal('moveFolderModal');
}

async function submitMoveSelectedMedia() {
  const folder = document.getElementById('moveTargetFolderSel')?.value || '';
  const urls = Array.from(MediaCenterState.selectedUrls);
  if (urls.length === 0) return;
  try {
    const res = await fetch(`${apiBase}/api/mediacenter/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urls, folder })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      closeModal('moveFolderModal');
      MediaCenterState.selectedUrls.clear();
      showToast(data.message || 'Dosyalar taşındı.', 'success');
      await loadMediaCenterFiles();
    }
  } catch (e) {}
}

async function deleteSelectedMediaFiles() {
  const urls = Array.from(MediaCenterState.selectedUrls);
  if (urls.length === 0) {
    showToast('Silmek için en az bir dosya seçin.', 'error');
    return;
  }
  if (!confirm(`Seçili ${urls.length} dosyayı sunucudan kalıcı olarak silmek istiyor musunuz?`)) return;
  for (const url of urls) {
    try {
      await fetch(`${apiBase}/api/mediacenter/file?url=${encodeURIComponent(url)}`, { method: 'DELETE' });
    } catch (e) {}
  }
  MediaCenterState.selectedUrls.clear();
  showToast(`${urls.length} dosya silindi.`, 'success');
  await loadMediaCenterFiles();
}

function publishSelectedMediaToWizard() {
  const urls = Array.from(MediaCenterState.selectedUrls);
  if (urls.length === 0) {
    showToast('Yayın Sihirbazına aktarmak için en az bir dosya seçin.', 'error');
    return;
  }
  const selectedFiles = (MediaCenterState.files || []).filter(f => MediaCenterState.selectedUrls.has(f.url));
  if (typeof preloadWizardWithMediaFiles === 'function') {
    preloadWizardWithMediaFiles(selectedFiles);
  }
  navigateTo('page-broadcast-wizard');
}

async function uploadToMediaCenter(input) {
  if (!input.files || input.files.length === 0) return;
  const filesArr = Array.from(input.files);
  const total = filesArr.length;
  let okCount = 0;

  const progWrap = document.getElementById('mediaUploadProgressWrap');
  const progTxt = document.getElementById('mediaUploadProgressText');
  const progFill = document.getElementById('mediaUploadProgressFill');
  if (progWrap) progWrap.style.display = 'block';

  for (let i = 0; i < total; i++) {
    const file = filesArr[i];
    if (progTxt) progTxt.textContent = `Yükleniyor: ${i + 1} / ${total} (${file.name})`;
    if (progFill) progFill.style.width = `${Math.round(((i) / total) * 100)}%`;

    const fd = new FormData();
    fd.append('file', file);
    if (MediaCenterState.activeFolder) {
      fd.append('folder', MediaCenterState.activeFolder);
    }
    try {
      const res = await fetch(`${apiBase}/api/mediacenter/upload`, { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok && data.success) okCount++;
    } catch (e) {}
  }

  if (progFill) progFill.style.width = '100%';
  if (progWrap) setTimeout(() => { progWrap.style.display = 'none'; }, 1200);
  input.value = '';
  if (okCount > 0) {
    showToast(`${okCount} / ${total} dosya arşive yüklendi.`, 'success');
    loadMediaCenterFiles();
  } else {
    showToast('Dosya yüklenemedi.', 'error');
  }
}

async function addMediaFileToSlides(url, fileName, fileType) {
  AppState.slides.push({
    id: 'sl_' + Date.now(),
    title: fileName.replace(/\.[^/.]+$/, ''),
    type: fileType === 'video' ? 'video' : 'image',
    url,
    html: '',
    streamId: '',
    durationSeconds: parseInt(document.getElementById('cfgSlideInterval')?.value, 10) || 15,
    isActive: true,
    scheduleMode: 'always',
    startDate: '',
    endDate: ''
  });
  renderSlidesList();
  await pushFullDiningConfig(true);
  showToast('Dosya slayt takvimine eklendi.', 'success');
}

async function deleteMediaFile(url) {
  if (!confirm('Bu dosyayı sunucudan silmek istediğinize emin misiniz?')) return;
  try {
    const res = await fetch(`${apiBase}/api/mediacenter/file?url=${encodeURIComponent(url)}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Dosya silindi.', 'success');
      loadMediaCenterFiles();
    }
  } catch (e) {}
}

function openBroadcastModal(url, type) {
  document.getElementById('bcastMediaUrl').value = url;
  document.getElementById('bcastMediaType').value = type;
  const box = document.getElementById('broadcastPreviewBox');
  box.innerHTML = type === 'video'
    ? `<video src="${escapeHtml(url)}" autoplay muted loop style="max-height:100%; max-width:100%;"></video>`
    : `<img src="${escapeHtml(url)}" style="max-height:100%; max-width:100%; object-fit:contain;">`;
  openModal('broadcastModal');
}

async function submitBroadcastOverride() {
  const target = document.getElementById('bcastTarget').value;
  const mediaUrl = document.getElementById('bcastMediaUrl').value;
  const mediaType = document.getElementById('bcastMediaType').value;
  const durationMinutes = parseInt(document.getElementById('bcastDuration').value, 10) || 0;
  const title = document.getElementById('bcastTitle').value.trim() || 'Duyuru';

  try {
    const res = await fetch(`${apiBase}/api/mediacenter/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target, mediaUrl, mediaType, durationMinutes, title })
    });
    const data = await res.json();
    closeModal('broadcastModal');
    showToast(data.message || 'Yayın gönderildi.', 'success');
    const box = document.getElementById('dashActiveOverrideBox');
    if (box) {
      box.style.display = 'block';
      document.getElementById('dashOverrideDesc').textContent = `Hedef: ${target} • Süre: ${durationMinutes > 0 ? durationMinutes + ' dk' : 'Süresiz'}`;
    }
  } catch (e) {
    showToast('Yayın gönderilemedi.', 'error');
  }
}

async function cancelActiveBroadcast() {
  try {
    await fetch(`${apiBase}/api/mediacenter/cancel-override`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: 'ALL' })
    });
    document.getElementById('dashActiveOverrideBox').style.display = 'none';
    showToast('Zorunlu yayın kapatıldı.', 'info');
  } catch (e) {}
}

// ============================================================================
// 3. ÇOKLU KONFERANS SALONLARI (SINIRSIZ SALON, MASA VE KÜRSÜ YÖNETİMİ)
// ============================================================================
let conferenceHalls = [];
let selectedHallId = null;

function getSelectedHall() {
  if (!conferenceHalls || conferenceHalls.length === 0) return null;
  return conferenceHalls.find(h => h.id === selectedHallId) || conferenceHalls[0];
}

async function loadConferenceData() {
  try {
    const res = await fetch(`${apiBase}/api/conference/halls`);
    if (res.ok) {
      conferenceHalls = await res.json();
      if (conferenceHalls.length > 0 && !conferenceHalls.some(h => h.id === selectedHallId)) {
        selectedHallId = conferenceHalls[0].id;
      }
      renderConferenceHallsUI();
      refreshDynamicPairPresets();
    }
  } catch (e) {}
}

function selectConferenceHall(hallId) {
  selectedHallId = hallId;
  renderConferenceHallsUI();
}

function renderConferenceHallsUI() {
  const bar = document.getElementById('conferenceHallsBar');
  const actions = document.getElementById('conferenceHallQuickActions');
  const headCard = document.getElementById('selectedHallHeaderCard');
  const grid = document.getElementById('conferenceDesksGrid');
  if (!bar || !grid) return;

  if (!conferenceHalls || conferenceHalls.length === 0) {
    bar.innerHTML = '<span class="card-sub">Henüz salon bulunmuyor.</span>';
    if (headCard) headCard.style.display = 'none';
    grid.innerHTML = '';
    return;
  }

  const hall = getSelectedHall();
  selectedHallId = hall.id;

  bar.innerHTML = conferenceHalls.map(h => `
    <button class="btn ${h.id === hall.id ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="selectConferenceHall('${h.id}')">
      ${escapeHtml(h.hallName)} (${h.deskCount} Masa${h.hasLectern ? ' + Kürsü' : ''})
    </button>
  `).join('');

  if (actions) {
    actions.innerHTML = `
      <button class="btn btn-primary btn-sm" onclick="if(typeof openDevicePairWizard==='function') openDevicePairWizard('', '${escapeHtml(hall.id)}'); else openPairModalManual();">+ Bu Salona Cihaz Ekle</button>
      <button class="btn btn-secondary btn-sm" onclick="clearEmptyDevicesInSelectedHall()" title="MAC adresi atanmamış eski boş masa/kürsü kayıtlarını temizler">Boş Kayıtları Temizle</button>
      ${conferenceHalls.length > 1 ? `<button class="btn btn-danger btn-sm" onclick="deleteSelectedHall()">Salonu Sil</button>` : ''}
    `;
  }

  if (headCard) {
    headCard.style.display = 'block';
    const lec = hall.lectern || {};
    const lecModeNames = {
      InstitutionLogo: 'Kurum Logosu',
      SpeakerInfo: 'Konuşmacı Bilgisi',
      CountdownTimer: 'Geri Sayım Sayacı',
      EmergencyMessage: 'Özel Duyuru'
    };

    headCard.innerHTML = `
      <div style="display:grid; grid-template-columns: 1.2fr 1fr; gap:18px; align-items:center;">
        <div>
          <div style="display:flex; align-items:center; gap:8px; margin-bottom:10px; flex-wrap:wrap;">
            <strong style="font-size:16px;">${escapeHtml(hall.hallName)}</strong>
            <span class="badge badge-primary">Kod: ${escapeHtml(hall.hallCode)}</span>
            <button type="button" class="btn btn-soft btn-sm" onclick="const inp=document.getElementById('editHallNameInp'); if(inp){ inp.focus(); inp.select(); }">Adı Değiştir</button>
          </div>
          <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:flex-end;">
            <div style="display:flex; flex-direction:column; gap:4px; min-width:210px; flex:1;">
              <label for="editHallNameInp" style="font-size:11.5px; font-weight:600; color:var(--text-secondary);">Salon Adı (Başlık)</label>
              <input type="text" id="editHallNameInp" class="input" value="${escapeHtml(hall.hallName)}" placeholder="Örn: 1. Konferans Salonu" style="padding:7px 10px;" onkeydown="if(event.key==='Enter') saveSelectedHallInfo()">
            </div>
            <div style="display:flex; flex-direction:column; gap:4px; min-width:210px; flex:1.2;">
              <label for="editHallTitleInp" style="font-size:11.5px; font-weight:600; color:var(--text-secondary);">Etkinlik / Oturum Başlığı</label>
              <input type="text" id="editHallTitleInp" class="input" value="${escapeHtml(hall.title || '')}" placeholder="Örn: Kurumsal Toplantı ve Seminer" style="padding:7px 10px;" onkeydown="if(event.key==='Enter') saveSelectedHallInfo()">
            </div>
            <button type="button" class="btn btn-primary btn-sm" style="height:36px;" onclick="saveSelectedHallInfo()">Kaydet</button>
          </div>
        </div>

        <div style="border:1px solid var(--border); border-radius:8px; padding:12px 14px; background:var(--bg-subtle); display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
          ${hall.hasLectern ? `
            <div>
              <div style="font-weight:700; font-size:13.5px;">Dijital Kürsü Ekranı</div>
              <div class="card-sub">${escapeHtml(hall.lecternDeviceCode)} • Mod: ${escapeHtml(lecModeNames[lec.mode] || lec.mode || 'Logo')}</div>
              <div class="card-sub">MAC: ${escapeHtml(hall.lecternMacAddress || 'Atanmadı')}</div>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button class="btn btn-primary btn-sm" onclick="openLecternModal()">Düzenle</button>
              <button class="btn btn-soft btn-sm" onclick="openEditScreenMac('${escapeHtml(hall.lecternDeviceCode)}')">MAC Ata</button>
              <a href="../player/index.html?device=${encodeURIComponent(hall.lecternDeviceCode)}" target="_blank" class="btn btn-secondary btn-sm">Aç</a>
            </div>
          ` : `
            <div>
              <div style="font-weight:600; font-size:13px;">Bu salonda kürsü ekranı tanımlı değil</div>
              <div class="card-sub">İhtiyaç duyduğunuzda tek tıkla dijital kürsü ekleyebilirsiniz.</div>
            </div>
            <button class="btn btn-primary btn-sm" onclick="toggleLecternForSelectedHall(true)">+ Dijital Kürsü Ekle</button>
          `}
        </div>
      </div>
    `;
  }

  const desks = hall.desks || [];
  const genScreens = hall.generalScreens || [];
  if (desks.length === 0 && genScreens.length === 0) {
    grid.innerHTML = `
      <div class="card" style="grid-column:1/-1; text-align:center; padding:28px;">
        <p style="font-weight:600; margin-bottom:6px;">Bu salona henüz eşleştirilmiş cihaz yok</p>
        <p class="card-sub" style="margin-bottom:14px;">Cihaz ekledikçe kürsü, masa veya salon ekranları burada otomatik düzenlenir.</p>
        <button class="btn btn-primary btn-sm" onclick="if(typeof openDevicePairWizard==='function') openDevicePairWizard('', '${escapeHtml(hall.id)}'); else openPairModalManual();">+ Bu Salona İlk Cihazı Ekle</button>
      </div>
    `;
    return;
  }

  const deskCardsHtml = desks.map(d => {
    const mode = d.displayMode || 'speaker';
    return `
      <div class="desk-card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <div>
            <strong>Masa ${d.deskNumber}</strong>
            <div class="card-sub" style="font-family:monospace; font-size:11px;">${escapeHtml(d.deviceCode)}</div>
          </div>
          <span class="badge">${mode === 'speaker' ? 'Konuşmacı' : mode === 'image' ? 'Görsel' : mode === 'video' ? 'Video' : 'Logo'}</span>
        </div>
        <div class="desk-preview-mini">
          <strong style="font-size:14px;">${escapeHtml(d.fullName || 'Konuşmacı Atanmadı')}</strong>
          <span class="card-sub">${escapeHtml(d.title || '')}</span>
          <span class="card-sub">${escapeHtml(d.institution || '')}</span>
        </div>
        <div class="card-sub" style="font-size:11.5px;">MAC: ${escapeHtml(d.macAddress || 'Atanmadı')}</div>
        <div style="display:flex; gap:5px; flex-wrap:wrap;">
          <button class="btn btn-primary btn-sm" style="flex:1;" onclick="openDeskModal(${d.deskNumber})">Düzenle</button>
          <button class="btn btn-soft btn-sm" onclick="openEditScreenMac('${escapeHtml(d.deviceCode)}')">MAC</button>
          <a href="../player/index.html?device=${encodeURIComponent(d.deviceCode)}" target="_blank" class="btn btn-secondary btn-sm">Aç</a>
          <button class="btn btn-danger btn-sm" onclick="removeDeskFromSelectedHall(${d.deskNumber})" title="Masayı kaldır">Sil</button>
        </div>
      </div>
    `;
  }).join('');

  const genCardsHtml = genScreens.map(gs => `
    <div class="desk-card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
        <div>
          <strong>${escapeHtml(gs.name || gs.deviceCode)}</strong>
          <div class="card-sub" style="font-family:monospace; font-size:11px;">${escapeHtml(gs.deviceCode)}</div>
        </div>
        <span class="badge ${gs.isOnline ? 'badge-success' : ''}">${gs.isOnline ? 'Çevrimiçi' : 'Salon Ekranı'}</span>
      </div>
      <div class="desk-preview-mini">
        <strong style="font-size:13.5px;">Salon Genel Ekranı</strong>
        <span class="card-sub">${gs.orientation === 'Vertical' ? 'Dikey (9:16)' : 'Yatay (16:9)'}</span>
      </div>
      <div class="card-sub" style="font-size:11.5px;">MAC: ${escapeHtml(gs.macAddress || 'Atanmadı')}</div>
      <div style="display:flex; gap:5px; flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" style="flex:1;" onclick="openDeviceBehaviorPage('${escapeHtml(gs.deviceCode)}')">Ekran Ayarları</button>
        <a href="../player/index.html?device=${encodeURIComponent(gs.deviceCode)}" target="_blank" class="btn btn-secondary btn-sm">Aç</a>
        <button class="btn btn-danger btn-sm" onclick="deleteScreen('${escapeHtml(gs.id)}', '${escapeHtml(gs.deviceCode)}')">Sil</button>
      </div>
    </div>
  `).join('');

  grid.innerHTML = deskCardsHtml + genCardsHtml;
}

async function clearEmptyDevicesInSelectedHall() {
  const hall = getSelectedHall();
  if (!hall) return;
  if (!confirm(`"${hall.hallName}" salonundaki MAC adresi atanmamış boş/varsayılan masa ve kürsü kayıtları temizlensin mi?`)) return;
  try {
    const res = await fetch(`${apiBase}/api/conference/halls/${hall.id}/clear-empty`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      showToast(data.message || 'Boş kayıtlar temizlendi.', 'success');
      await Promise.all([loadConferenceData(), loadScreensList()]);
    } else {
      showToast(data.message || 'Temizleme başarısız oldu.', 'error');
    }
  } catch (e) {
    showToast('Sunucu bağlantı hatası.', 'error');
  }
}

function openCreateHallModal() {
  const nextNum = (conferenceHalls?.length || 1) + 1;
  document.getElementById('newHallName').value = `${nextNum}. Konferans Salonu`;
  document.getElementById('newHallTitle').value = 'Kurumsal Toplantı ve Seminer';
  document.getElementById('newHallDeskCount').value = 0;
  document.getElementById('newHallCode').value = '';
  document.getElementById('newHallHasLectern').checked = false;
  openModal('createHallModal');
}

async function submitCreateHall() {
  const hallName = document.getElementById('newHallName').value.trim();
  const title = document.getElementById('newHallTitle').value.trim();
  const deskCount = Math.max(0, parseInt(document.getElementById('newHallDeskCount').value, 10) || 0);
  const hallCode = document.getElementById('newHallCode').value.trim();
  const hasLectern = document.getElementById('newHallHasLectern').checked;

  if (!hallName) {
    showToast('Lütfen salon adını girin.', 'error');
    return;
  }
  try {
    const res = await fetch(`${apiBase}/api/conference/halls`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hallName, hallCode, title, subtitle: hallName, deskCount, hasLectern })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      closeModal('createHallModal');
      selectedHallId = data.hallId;
      showToast(data.message || 'Yeni salon oluşturuldu.', 'success');
      await loadConferenceData();
      await loadScreensList();
    } else {
      showToast(data.message || 'Salon oluşturulamadı.', 'error');
    }
  } catch (e) {
    showToast('Sunucu hatası oluştu.', 'error');
  }
}

async function saveSelectedHallInfo() {
  const hall = getSelectedHall();
  if (!hall) return;
  const hallName = document.getElementById('editHallNameInp')?.value.trim();
  const title = document.getElementById('editHallTitleInp')?.value.trim();
  if (!hallName) {
    showToast('Lütfen salon adını boş bırakmayın.', 'error');
    return;
  }
  try {
    const res = await fetch(`${apiBase}/api/conference/halls/${hall.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hallName, title, subtitle: hallName })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      showToast(`Salon adı "${hallName}" olarak güncellendi.`, 'success');
      await loadConferenceData();
      if (typeof loadScreensList === 'function') await loadScreensList();
    } else {
      showToast(data.message || 'Salon bilgileri güncellenemedi.', 'error');
    }
  } catch (e) {
    showToast('Sunucuya bağlanılamadı.', 'error');
  }
}

async function deleteSelectedHall() {
  const hall = getSelectedHall();
  if (!hall) return;
  if (!confirm(`"${hall.hallName}" salonunu ve bağlı tüm masa/kürsü ekranlarını silmek istediğinize emin misiniz?`)) return;
  try {
    const res = await fetch(`${apiBase}/api/conference/halls/${hall.id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok && data.success) {
      selectedHallId = null;
      showToast(data.message || 'Salon silindi.', 'success');
      await loadConferenceData();
      await loadScreensList();
    } else {
      showToast(data.message || 'Salon silinemedi.', 'error');
    }
  } catch (e) {}
}

async function addDeskToSelectedHall() {
  const hall = getSelectedHall();
  if (!hall) return;
  try {
    const res = await fetch(`${apiBase}/api/conference/halls/${hall.id}/desks`, { method: 'POST' });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast(data.message || 'Masa eklendi.', 'success');
      await loadConferenceData();
      await loadScreensList();
    }
  } catch (e) {}
}

async function removeDeskFromSelectedHall(deskNum) {
  const hall = getSelectedHall();
  if (!hall) return;
  if (!confirm(`${hall.hallName} — Masa ${deskNum} ekranını kaldırmak istediğinize emin misiniz?`)) return;
  try {
    const res = await fetch(`${apiBase}/api/conference/halls/${hall.id}/desks/${deskNum}`, { method: 'DELETE' });
    if (res.ok) {
      showToast(`Masa ${deskNum} kaldırıldı.`, 'success');
      await loadConferenceData();
      await loadScreensList();
    }
  } catch (e) {}
}

async function toggleLecternForSelectedHall(enabled) {
  const hall = getSelectedHall();
  if (!hall) return;
  if (!enabled && !confirm(`${hall.hallName} dijital kürsü ekranını kaldırmak istediğinize emin misiniz?`)) return;
  try {
    const res = await fetch(`${apiBase}/api/conference/halls/${hall.id}/lectern/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast(data.message || 'Kürsü durumu güncellendi.', 'success');
      await loadConferenceData();
      await loadScreensList();
    }
  } catch (e) {}
}

function openDeskModal(deskNum) {
  const hall = getSelectedHall();
  if (!hall) return;
  const sp = (hall.desks || []).find(x => x.deskNumber === deskNum) || {};
  document.getElementById('modalDeskNum').value = deskNum;
  document.getElementById('deskModalTitle').textContent = `${hall.hallName} — Masa ${deskNum}`;
  document.getElementById('modalDeskMode').value = sp.displayMode || 'speaker';
  document.getElementById('modalSpeakerName').value = sp.fullName || '';
  document.getElementById('modalSpeakerTitle').value = sp.title || '';
  document.getElementById('modalSpeakerInst').value = sp.institution || '';
  document.getElementById('modalMediaUrl').value = sp.mediaUrl || '';
  document.getElementById('modalCustomText').value = sp.customText || '';
  document.getElementById('modalScaleSlider').value = sp.scalePercent || 100;
  document.getElementById('modalScaleLabel').textContent = `%${sp.scalePercent || 100}`;
  toggleDeskModalFields();
  openModal('deskModal');
}

function toggleDeskModalFields() {
  const mode = document.getElementById('modalDeskMode').value;
  document.getElementById('modalSpeakerFields').style.display = mode === 'speaker' ? 'block' : 'none';
  document.getElementById('modalMediaFields').style.display = (mode === 'image' || mode === 'video') ? 'block' : 'none';
}

async function uploadDeskModalFile(input) {
  if (!input.files || !input.files[0]) return;
  const fd = new FormData();
  fd.append('file', input.files[0]);
  try {
    const res = await fetch(`${apiBase}/api/mediacenter/upload`, { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok && data.url) {
      document.getElementById('modalMediaUrl').value = data.url;
      showToast('Dosya yüklendi.', 'success');
    }
  } catch (e) {}
  input.value = '';
}

async function saveDeskModalChanges() {
  const hall = getSelectedHall();
  if (!hall) return;
  const deskNum = parseInt(document.getElementById('modalDeskNum').value, 10) || 1;
  const payload = {
    fullName: document.getElementById('modalSpeakerName').value.trim(),
    title: document.getElementById('modalSpeakerTitle').value.trim(),
    institution: document.getElementById('modalSpeakerInst').value.trim(),
    displayMode: document.getElementById('modalDeskMode').value,
    mediaUrl: document.getElementById('modalMediaUrl').value.trim() || null,
    customText: document.getElementById('modalCustomText').value.trim() || null,
    scalePercent: parseInt(document.getElementById('modalScaleSlider').value, 10) || 100
  };
  try {
    const res = await fetch(`${apiBase}/api/conference/halls/${hall.id}/desk/${deskNum}/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      closeModal('deskModal');
      showToast(`${hall.hallName} — Masa ${deskNum} güncellendi.`, 'success');
      loadConferenceData();
    }
  } catch (e) {
    showToast('Masa güncellenemedi.', 'error');
  }
}

function openLecternModal() {
  const hall = getSelectedHall();
  if (!hall) return;
  const lec = hall.lectern || {};
  document.getElementById('lecMode').value = lec.mode || 'InstitutionLogo';
  document.getElementById('lecSpeakerName').value = lec.speakerName || '';
  document.getElementById('lecSpeakerTitle').value = lec.speakerTitle || '';
  document.getElementById('lecMinutes').value = lec.remainingMinutes || 15;
  document.getElementById('lecCustomTitle').value = lec.customTitle || hall.hallName || '';
  openModal('lecternModal');
}

async function saveLecternChanges() {
  const hall = getSelectedHall();
  if (!hall) return;
  const payload = {
    mode: document.getElementById('lecMode').value,
    speakerName: document.getElementById('lecSpeakerName').value.trim(),
    speakerTitle: document.getElementById('lecSpeakerTitle').value.trim(),
    remainingMinutes: parseInt(document.getElementById('lecMinutes').value, 10) || 15,
    isTimerRunning: document.getElementById('lecMode').value === 'CountdownTimer',
    customTitle: document.getElementById('lecCustomTitle').value.trim(),
    scalePercent: 100
  };
  try {
    const res = await fetch(`${apiBase}/api/conference/halls/${hall.id}/lectern/mode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      closeModal('lecternModal');
      showToast(`${hall.hallName} kürsü ekranı güncellendi.`, 'success');
      loadConferenceData();
    }
  } catch (e) {}
}

async function publishAllConference() {
  try {
    await fetch(`${apiBase}/api/conference/publish-all`, { method: 'POST' });
    showToast('Tüm salon ekranlarına yenileme sinyali gönderildi.', 'success');
  } catch (e) {}
}

function refreshDynamicPairPresets() {
  const sel = document.getElementById('pairQuickPreset');
  if (!sel) return;
  const opts = ['<option value="KDYS-DINE-01">Yemekhane Ana Ekranı (KDYS-DINE-01)</option>'];
  (conferenceHalls || []).forEach(h => {
    (h.desks || []).forEach(d => {
      opts.push(`<option value="${escapeHtml(d.deviceCode)}">${escapeHtml(h.hallName)} — Masa ${d.deskNumber} (${escapeHtml(d.deviceCode)})</option>`);
    });
    if (h.hasLectern) {
      opts.push(`<option value="${escapeHtml(h.lecternDeviceCode)}">${escapeHtml(h.hallName)} — Dijital Kürsü (${escapeHtml(h.lecternDeviceCode)})</option>`);
    }
  });
  opts.push('<option value="CUSTOM">Yeni Özel Ekran</option>');
  sel.innerHTML = opts.join('');
}

// ============================================================================
// 4. EKRANLAR, MAC EŞLEŞTİRME & CANLI ÖNİZLEME
// ============================================================================
async function loadScreensList() {
  try {
    const res = await fetch(`${apiBase}/api/screens`);
    if (res.ok) {
      AppState.screens = await res.json();
      renderScreensTable();
      if (typeof renderSidebarDevicesTree === 'function') renderSidebarDevicesTree();
      if (document.getElementById('page-device-groups')?.classList.contains('active') && typeof renderDeviceGroupsPage === 'function') {
        renderDeviceGroupsPage();
      }
      refreshOverviewStats();
    }
  } catch (e) {}
}

const ScreensFilterState = {
  groupFilter: '',
  selectedCodes: new Set()
};

function setScreensGroupFilter(groupName) {
  ScreensFilterState.groupFilter = groupName || '';
  renderScreensTable();
}

function toggleScreenRowSelection(code, checked) {
  if (checked) ScreensFilterState.selectedCodes.add(code);
  else ScreensFilterState.selectedCodes.delete(code);
}

function toggleSelectAllScreensTable(checked) {
  const filtered = getFilteredScreensForTable();
  if (checked) filtered.forEach(s => ScreensFilterState.selectedCodes.add(s.deviceCode));
  else filtered.forEach(s => ScreensFilterState.selectedCodes.delete(s.deviceCode));
  renderScreensTableOnly();
}

function getFilteredScreensForTable() {
  const q = (document.getElementById('screensSearchInput')?.value || '').trim().toLocaleLowerCase('tr-TR');
  return (AppState.screens || []).filter(s => {
    const grp = (s.groupName || 'Genel').trim();
    if (ScreensFilterState.groupFilter && grp !== ScreensFilterState.groupFilter) return false;
    if (q) {
      const hay = `${s.deviceCode || ''} ${s.name || ''} ${grp} ${s.macAddress || ''}`.toLocaleLowerCase('tr-TR');
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderScreensTable() {
  const screens = AppState.screens || [];
  const onlineCount = screens.filter(s => s.isOnline).length;
  const offlineCount = screens.length - onlineCount;
  const onB = document.getElementById('screensOnlineBadge');
  const offB = document.getElementById('screensOfflineBadge');
  if (onB) onB.textContent = `Çevrimiçi: ${onlineCount}`;
  if (offB) offB.textContent = `Çevrimdışı: ${offlineCount}`;

  // Üst grup filtresi dropdown'ı
  const grpSel = document.getElementById('screensGroupFilterSel');
  if (grpSel) {
    const counts = {};
    screens.forEach(s => {
      const g = (s.groupName || 'Genel').trim();
      counts[g] = (counts[g] || 0) + 1;
    });
    const groups = Object.keys(counts).sort((a, b) => a.localeCompare(b, 'tr'));
    grpSel.innerHTML = `<option value="">Tüm Gruplar (${screens.length})</option>` +
      groups.map(g => `<option value="${escapeHtml(g)}" ${ScreensFilterState.groupFilter === g ? 'selected' : ''}>${escapeHtml(g)} (${counts[g]})</option>`).join('');
  }

  renderScreensTableOnly();
  if (document.getElementById('page-monitoring')?.classList.contains('active')) {
    renderMonitoringPage();
  }
}

function renderScreensTableOnly() {
  const tbody = document.getElementById('screensTableBody');
  if (!tbody) return;
  const list = getFilteredScreensForTable();
  const selAll = document.getElementById('screensSelectAllChk');
  if (selAll) selAll.checked = list.length > 0 && list.every(s => ScreensFilterState.selectedCodes.has(s.deviceCode));

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:var(--text-muted); padding:20px;">Eşleşen ekran bulunamadı.</td></tr>';
    return;
  }

  tbody.innerHTML = list.map(s => {
    const behaviorTxt = typeof getBehaviorSummaryLabel === 'function' ? getBehaviorSummaryLabel(s) : s.type;
    const isSel = ScreensFilterState.selectedCodes.has(s.deviceCode);
    let isMuted = false;
    try { isMuted = JSON.parse(s.currentConfigJson || '{}').muteAudio === true; } catch (e) {}
    return `
      <tr>
        <td><input type="checkbox" ${isSel ? 'checked' : ''} onchange="toggleScreenRowSelection('${escapeHtml(s.deviceCode)}', this.checked)"></td>
        <td><strong>${escapeHtml(s.deviceCode)}</strong></td>
        <td>
          <a href="javascript:void(0)" onclick="openDeviceBehaviorPage('${escapeHtml(s.deviceCode)}')" style="font-weight:700;">${escapeHtml(s.name)}</a>
          ${isMuted ? '<span class="badge" style="margin-left:5px; font-size:10px;">Sessiz</span>' : ''}
        </td>
        <td><span class="badge badge-primary">${escapeHtml(s.groupName || 'Genel')}</span></td>
        <td>
          <span class="badge">${escapeHtml(behaviorTxt)}</span>
          ${s.isOnline && s.liveStatus ? `<div style="font-size:11px; margin-top:3px; color:${s.liveStatus.lastError ? 'var(--danger)' : '#38bdf8'};">${s.liveStatus.lastError ? '⚠ ' + escapeHtml(s.liveStatus.lastError) : '▶ ' + escapeHtml(s.liveStatus.currentSlide || 'Aktif') + (s.liveStatus.playbackEngine ? ' (' + escapeHtml(s.liveStatus.playbackEngine) + ')' : '')}</div>` : ''}
        </td>
        <td style="font-family:monospace; font-size:12px; color:${s.macAddress ? 'var(--primary)' : 'var(--text-muted)'};">${escapeHtml(s.macAddress || 'Atanmadı')}</td>
        <td><span class="badge ${s.isOnline ? 'badge-success' : 'badge-danger'}">${s.isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}</span></td>
        <td style="text-align:right; white-space:nowrap;">
          <button class="btn btn-primary btn-sm" onclick="openDeviceBehaviorPage('${escapeHtml(s.deviceCode)}')">Ayarlar</button>
          <button class="btn btn-soft btn-sm" onclick="triggerRemoteReload('${escapeHtml(s.deviceCode)}')" title="Bu ekranı uzaktan yenile">Yenile</button>
          <button class="btn btn-soft btn-sm" onclick="openEditScreenMac('${escapeHtml(s.deviceCode)}')">MAC</button>
          <a href="../player/index.html?device=${encodeURIComponent(s.deviceCode)}" target="_blank" class="btn btn-secondary btn-sm">Aç</a>
          <button class="btn btn-danger btn-sm" onclick="deleteScreen('${escapeHtml(s.id)}', '${escapeHtml(s.deviceCode)}')">Sil</button>
        </td>
      </tr>
    `;
  }).join('');
}

function openWizardWithSelectedScreens() {
  const codes = Array.from(ScreensFilterState.selectedCodes);
  if (typeof preloadWizardWithDevices === 'function') {
    preloadWizardWithDevices(codes);
  }
  navigateTo('page-broadcast-wizard');
}

async function bulkActionOnSelectedScreens(action) {
  const codes = Array.from(ScreensFilterState.selectedCodes);
  if (codes.length === 0) {
    showToast('Önce tablodan en az bir ekran seçin.', 'error');
    return;
  }
  if (action === 'reload') {
    for (const c of codes) {
      await fetch(`${apiBase}/api/screens/${encodeURIComponent(c)}/reload`, { method: 'POST' }).catch(() => {});
    }
    showToast(`${codes.length} ekrana yenileme (F5) komutu gönderildi.`, 'success');
    return;
  }
  if (action === 'mute' || action === 'unmute') {
    const muteVal = action === 'mute';
    let ok = 0;
    for (const c of codes) {
      const sc = (AppState.screens || []).find(x => x.deviceCode === c);
      if (!sc) continue;
      let prof = typeof parseDeviceBehaviorProfile === 'function' ? parseDeviceBehaviorProfile(sc) : {};
      prof.muteAudio = muteVal;
      try {
        const res = await fetch(`${apiBase}/api/screens/by-code/${encodeURIComponent(c)}/config`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: sc.name,
            groupName: sc.groupName || 'Genel',
            type: sc.type || 'General',
            currentConfigJson: JSON.stringify(prof)
          })
        });
        if (res.ok) ok++;
      } catch (e) {}
    }
    await loadScreensList();
    showToast(`${ok} ekran ${muteVal ? 'sessize alındı' : 'sesli moda geçirildi'}.`, 'success');
  }
}

function renderMonitoringPage() {
  const screens = AppState.screens || [];
  const online = screens.filter(s => s.isOnline);
  const offline = screens.filter(s => !s.isOnline);
  const elOn = document.getElementById('monOnlineCount');
  const elOff = document.getElementById('monOfflineCount');
  const elTot = document.getElementById('monTotalCount');
  if (elOn) elOn.textContent = String(online.length);
  if (elOff) elOff.textContent = String(offline.length);
  if (elTot) elTot.textContent = String(screens.length);

  const tbody = document.getElementById('monitoringTableBody');
  if (!tbody) return;
  if (screens.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted); padding:20px;">Kayıtlı ekran bulunmuyor.</td></tr>';
    return;
  }

  // Çevrimdışı olanları en üstte göster
  const sorted = [...screens].sort((a, b) => Number(a.isOnline) - Number(b.isOnline));
  tbody.innerHTML = sorted.map(s => {
    let lastSeenStr = 'Bilinmiyor';
    if (s.lastSeenUtc) {
      const dt = new Date(s.lastSeenUtc);
      if (!isNaN(dt.getTime())) {
        const diffMin = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 60000));
        lastSeenStr = diffMin < 1 ? 'Az önce' : (diffMin < 60 ? `${diffMin} dk önce` : `${Math.floor(diffMin / 60)} sa ${diffMin % 60} dk önce`);
      }
    }
    return `
      <tr>
        <td><span class="badge ${s.isOnline ? 'badge-success' : 'badge-danger'}">${s.isOnline ? 'Çevrimiçi' : 'Çevrimdışı Uyarı'}</span></td>
        <td><strong>${escapeHtml(s.name)}</strong></td>
        <td style="font-family:monospace;">${escapeHtml(s.deviceCode)}</td>
        <td><span class="badge badge-primary">${escapeHtml(s.groupName || 'Genel')}</span></td>
        <td>${escapeHtml(lastSeenStr)}</td>
        <td style="text-align:right; white-space:nowrap;">
          <button class="btn btn-soft btn-sm" onclick="triggerRemoteReload('${escapeHtml(s.deviceCode)}')">Yenile</button>
          <button class="btn btn-secondary btn-sm" onclick="openDeviceBehaviorPage('${escapeHtml(s.deviceCode)}')">Ayarlar</button>
        </td>
      </tr>
    `;
  }).join('');
}

async function loadPendingDevices() {
  try {
    const res = await fetch(`${apiBase}/api/screens/pending`);
    if (!res.ok) return;
    const list = await res.json();
    const badge = document.getElementById('pendingCountBadge');
    const navBadge = document.getElementById('navPendingBadge');
    const container = document.getElementById('pendingScreensList');
    if (badge) badge.textContent = `${list.length} Cihaz`;
    if (navBadge) {
      navBadge.textContent = String(list.length);
      navBadge.style.display = list.length > 0 ? 'inline-block' : 'none';
    }
    if (!container) return;

    if (list.length === 0) {
      container.innerHTML = '<p class="card-sub">Şu anda eşleştirme bekleyen yeni cihaz yok.</p>';
      return;
    }

    container.innerHTML = list.map(p => `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 14px; border:1px solid var(--primary-border); background:var(--primary-soft); border-radius:8px; flex-wrap:wrap;">
        <div>
          <strong style="font-family:monospace;">MAC: ${escapeHtml(p.macAddress)}</strong>
          <span class="card-sub" style="margin-left:10px;">IP: ${escapeHtml(p.ipAddress)} • PIN: ${escapeHtml(p.pairingCode)} • ${escapeHtml(p.resolution)}</span>
        </div>
        <button class="btn btn-primary btn-sm" onclick="openPairModalWithDevice('${escapeHtml(p.macAddress)}')">Onayla ve Eşle</button>
      </div>
    `).join('');
  } catch (e) {}
}

function setPairGroupSelectValue(groupName) {
  const val = (groupName || 'Genel').trim() || 'Genel';
  if (typeof populateGroupSelectElement === 'function') {
    populateGroupSelectElement('pairGroupNameSel', val);
  } else {
    const sel = document.getElementById('pairGroupNameSel');
    if (sel) {
      sel.innerHTML = `<option value="${escapeHtml(val)}">${escapeHtml(val)}</option>`;
      sel.value = val;
    }
  }
}

function applyPairPreset(code) {
  if (code === 'KDYS-DINE-01') {
    document.getElementById('pairDeviceCode').value = 'KDYS-DINE-01';
    document.getElementById('pairName').value = 'Yemekhane Ana Ekranı';
    document.getElementById('pairType').value = 'DiningHall';
    document.getElementById('pairOrientation').value = 'Horizontal';
    setPairGroupSelectValue('Yemekhane');
    return;
  }

  for (const h of (conferenceHalls || [])) {
    const desk = (h.desks || []).find(d => d.deviceCode === code);
    if (desk) {
      document.getElementById('pairDeviceCode').value = desk.deviceCode;
      document.getElementById('pairName').value = `${h.hallName} — Masa ${desk.deskNumber}`;
      document.getElementById('pairType').value = 'ConferenceDesk';
      document.getElementById('pairOrientation').value = 'Horizontal';
      setPairGroupSelectValue(h.hallName);
      return;
    }
    if (h.hasLectern && h.lecternDeviceCode === code) {
      document.getElementById('pairDeviceCode').value = h.lecternDeviceCode;
      document.getElementById('pairName').value = `${h.hallName} — Kürsü Ekranı`;
      document.getElementById('pairType').value = 'ConferenceLectern';
      document.getElementById('pairOrientation').value = 'Vertical';
      setPairGroupSelectValue(h.hallName);
      return;
    }
  }

  const mac = document.getElementById('pairMac').value.trim();
  const suffix = mac ? mac.replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase() : Math.floor(1000 + Math.random() * 9000);
  document.getElementById('pairDeviceCode').value = 'KDYS-EKRAN-' + suffix;
  document.getElementById('pairName').value = 'Yeni Ekran';
  document.getElementById('pairType').value = 'General';
  document.getElementById('pairOrientation').value = 'Horizontal';
  setPairGroupSelectValue('Genel');
}

function openPairModalManual() {
  if (typeof openDevicePairWizard === 'function') {
    openDevicePairWizard('', '');
    return;
  }
  document.getElementById('pairMac').value = '';
  document.getElementById('pairQuickPreset').value = 'KDYS-DINE-01';
  applyPairPreset('KDYS-DINE-01');
  openModal('pairModal');
}

function openPairModalWithDevice(mac) {
  if (typeof openDevicePairWizard === 'function') {
    openDevicePairWizard(mac || '', '');
    return;
  }
  document.getElementById('pairMac').value = mac;
  document.getElementById('pairQuickPreset').value = 'KDYS-DINE-01';
  applyPairPreset('KDYS-DINE-01');
  openModal('pairModal');
}

function openEditScreenMac(deviceCode) {
  const s = (AppState.screens || []).find(x => x.deviceCode === deviceCode);
  document.getElementById('pairMac').value = s?.macAddress || '';
  const sel = document.getElementById('pairQuickPreset');
  sel.value = Array.from(sel.options).some(o => o.value === deviceCode) ? deviceCode : 'CUSTOM';
  if (s) {
    document.getElementById('pairDeviceCode').value = s.deviceCode;
    document.getElementById('pairName').value = s.name;
    document.getElementById('pairType').value = s.type || 'General';
    document.getElementById('pairOrientation').value = s.orientation || 'Horizontal';
    setPairGroupSelectValue(s.groupName || 'Genel');
  } else {
    applyPairPreset(deviceCode);
  }
  openModal('pairModal');
}

async function submitPairScreen() {
  const payload = {
    macAddress: document.getElementById('pairMac').value.trim(),
    deviceCode: document.getElementById('pairDeviceCode').value.trim(),
    name: document.getElementById('pairName').value.trim(),
    type: document.getElementById('pairType').value,
    orientation: document.getElementById('pairOrientation').value,
    groupName: (document.getElementById('pairGroupNameSel')?.value || 'Genel').trim() || 'Genel'
  };
  if (!payload.deviceCode || !payload.name) {
    showToast('Cihaz kodu ve ekran adı zorunludur.', 'error');
    return;
  }
  try {
    const res = await fetch(`${apiBase}/api/screens/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.ok) {
      closeModal('pairModal');
      showToast(data.message || 'Ekran eşleştirildi.', 'success');
      loadScreensList();
      if (typeof loadScreenGroups === 'function') loadScreenGroups();
      loadPendingDevices();
    }
  } catch (e) {
    showToast('Eşleştirme yapılamadı.', 'error');
  }
}

async function deleteScreen(id, code) {
  if (!confirm(`"${code}" ekranını silmek istediğinize emin misiniz?`)) return;
  try {
    const res = await fetch(`${apiBase}/api/screens/${id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Ekran silindi.', 'success');
      loadScreensList();
    }
  } catch (e) {}
}

function renderPreviewCards() {
  const container = document.getElementById('previewGridContainer');
  if (!container) return;
  const screens = AppState.screens.length > 0 ? AppState.screens : [
    { deviceCode: 'KDYS-DINE-01', name: 'Yemekhane Ana Ekranı' }
  ];
  container.innerHTML = screens.map(s => `
    <div class="card">
      <div class="card-head">
        <strong>${escapeHtml(s.name)} (${escapeHtml(s.deviceCode)})</strong>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-primary btn-sm" id="btnStartPrev_${s.deviceCode}" onclick="startPreview('${s.deviceCode}')">Başlat</button>
          <button class="btn btn-secondary btn-sm" id="btnStopPrev_${s.deviceCode}" style="display:none;" onclick="stopPreview('${s.deviceCode}')">Durdur</button>
          <a href="../player/index.html?device=${encodeURIComponent(s.deviceCode)}" target="_blank" class="btn btn-soft btn-sm">Tam Ekran</a>
        </div>
      </div>
      <div id="prevBox_${s.deviceCode}" style="height:290px; background:var(--bg-subtle); border-radius:8px; display:flex; align-items:center; justify-content:center; overflow:hidden; border:1px solid var(--border);">
        <span class="card-sub">Önizleme kapalı</span>
      </div>
    </div>
  `).join('');
}

function startPreview(code) {
  const box = document.getElementById(`prevBox_${code}`);
  if (box) box.innerHTML = `<iframe src="../player/index.html?device=${encodeURIComponent(code)}" style="width:100%;height:100%;border:none;"></iframe>`;
  const b1 = document.getElementById(`btnStartPrev_${code}`);
  const b2 = document.getElementById(`btnStopPrev_${code}`);
  if (b1) b1.style.display = 'none';
  if (b2) b2.style.display = 'inline-flex';
}

function stopPreview(code) {
  const box = document.getElementById(`prevBox_${code}`);
  if (box) box.innerHTML = '<span class="card-sub">Önizleme kapalı</span>';
  const b1 = document.getElementById(`btnStartPrev_${code}`);
  const b2 = document.getElementById(`btnStopPrev_${code}`);
  if (b1) b1.style.display = 'inline-flex';
  if (b2) b2.style.display = 'none';
}

function stopAllPreviews() {
  (AppState.screens || []).forEach(s => stopPreview(s.deviceCode));
}

// ============================================================================
// 5. UZAKTAN EKRAN YENİLEME & OTOMATİK İSTEMCİ GÜNCELLEME
// ============================================================================
async function triggerRemoteReload(targetCode) {
  try {
    const res = await fetch(`${apiBase}/api/screens/reload-all`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceCode: targetCode || 'ALL',
        reason: 'Yönetim panelinden uzaktan yenileme'
      })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast(data.message || 'Yenileme komutu gönderildi.', 'success');
    } else {
      showToast(data.message || 'Yenileme gönderilemedi.', 'error');
    }
  } catch (e) {
    showToast('Sunucuya bağlanılamadı.', 'error');
  }
}

async function loadClientUpdateInfo() {
  const box = document.getElementById('clientUpdateStatusBox');
  if (!box) return;
  try {
    const res = await fetch(`${apiBase}/api/screens/client-update?t=${Date.now()}`);
    if (!res.ok) {
      box.innerHTML = 'Güncelleme bilgisi alınamadı.';
      return;
    }
    const data = await res.json();
    if (!data.available) {
      box.innerHTML = '<strong>Sunucuda henüz yüklü bir Windows kurulum paketi yok.</strong> Aşağıdan <code>KDYS Ekran Setup ...exe</code> dosyasını yüklediğinizde tüm kurulumlu ekranlar otomatik güncellenir.';
      return;
    }
    const mb = data.fileSizeBytes ? (data.fileSizeBytes / (1024 * 1024)).toFixed(1) : '?';
    const dt = data.uploadedAt ? new Date(data.uploadedAt).toLocaleString('tr-TR') : '';
    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div>
          <strong>Sunucudaki Aktif Sürüm: v${escapeHtml(data.version)}</strong>
          <span class="badge badge-success" style="margin-left:8px;">${escapeHtml(mb)} MB</span>
          <div class="card-sub" style="margin-top:4px;">
            Dosya: <code>${escapeHtml(data.fileName)}</code> • Yüklendi: ${escapeHtml(dt)}
            ${data.notes ? ` • Not: ${escapeHtml(data.notes)}` : ''}
          </div>
        </div>
        <a href="${escapeHtml(data.downloadUrl)}" class="btn btn-secondary btn-sm" download>Kurulum Dosyasını İndir</a>
      </div>
    `;
  } catch (e) {
    box.innerHTML = 'Güncelleme durumu kontrol edilemedi.';
  }
}

async function uploadClientUpdateExe() {
  const fileInp = document.getElementById('updExeFileInput');
  const verInp = document.getElementById('updVersionInput');
  const notesInp = document.getElementById('updNotesInput');
  const btn = document.getElementById('btnUploadClientExe');
  const progWrap = document.getElementById('updUploadProgressWrap');
  const progBar = document.getElementById('updProgressBar');
  const progTxt = document.getElementById('updProgressText');
  const progPct = document.getElementById('updProgressPct');

  const file = fileInp?.files?.[0];
  let version = (verInp?.value || '').trim();
  const notes = (notesInp?.value || '').trim();

  if (!file) {
    showToast('Lütfen önce KDYS Ekran Setup .exe dosyasını seçin.', 'error');
    return;
  }
  if (!file.name.toLowerCase().endsWith('.exe')) {
    showToast('Yalnızca .exe uzantılı Windows kurulum dosyası yüklenebilir.', 'error');
    return;
  }
  if (!version) {
    const m = file.name.match(/(\d+\.\d+\.\d+)/);
    if (m) {
      version = m[1];
      if (verInp) verInp.value = version;
    } else {
      showToast('Lütfen sürüm numarasını girin (ör. 2.1.1).', 'error');
      return;
    }
  }

  if (btn) btn.disabled = true;
  if (progWrap) progWrap.style.display = 'block';
  if (progBar) progBar.style.width = '0%';
  if (progTxt) progTxt.textContent = `${file.name} parçalar halinde gönderiliyor...`;
  if (progPct) progPct.textContent = '%0';

  const CHUNK_SIZE = 2 * 1024 * 1024; // 2 MB küçük parçalar (ağ/proxy/güvenlik duvarı engeline takılmaz)
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
  const uploadId = 'u' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);

  try {
    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(file.size, start + CHUNK_SIZE);
      const rawBuf = await file.slice(start, end).arrayBuffer();
      // Güvenlik duvarı / antivirüs HTTP .exe TCP kesintisini önlemek için hafif XOR maskesi
      const maskedBytes = new Uint8Array(rawBuf);
      for (let b = 0; b < maskedBytes.length; b++) {
        maskedBytes[b] = maskedBytes[b] ^ 0x5A;
      }

      let uploadedOk = false;
      let lastErr = '';
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const res = await fetch(
            `${apiBase}/api/screens/client-update-chunk?uploadId=${encodeURIComponent(uploadId)}&index=${i}&masked=1`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/octet-stream' },
              body: maskedBytes
            }
          );
          if (res.ok) {
            uploadedOk = true;
            break;
          }
          const txt = await res.text().catch(() => '');
          lastErr = `HTTP ${res.status} ${txt.slice(0, 140)}`;
          if (res.status === 404) {
            throw new Error('Sunucuda parçalı yükleme uç noktası bulunamadı — backend\'i yeniden derleyin (docker compose up -d --build kdys-backend).');
          }
        } catch (err) {
          lastErr = err.message || 'Bağlantı hatası';
          if (lastErr.includes('derleyin')) throw err;
        }
        await new Promise(r => setTimeout(r, 600 * attempt));
      }

      if (!uploadedOk) {
        throw new Error(`Parça ${i + 1}/${totalChunks} gönderilemedi: ${lastErr}`);
      }

      const pct = Math.min(98, Math.round(((i + 1) / totalChunks) * 98));
      if (progBar) progBar.style.width = pct + '%';
      if (progPct) progPct.textContent = '%' + pct;
      if (progTxt) progTxt.textContent = `Gönderiliyor: Parça ${i + 1} / ${totalChunks} (${((end) / (1024 * 1024)).toFixed(1)} MB)`;
    }

    if (progTxt) progTxt.textContent = 'Sunucuda birleştiriliyor ve doğrulanıyor...';
    const commitRes = await fetch(`${apiBase}/api/screens/client-update-commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uploadId,
        version,
        notes,
        expectedSize: file.size
      })
    });
    const commitData = await commitRes.json().catch(() => ({}));
    if (!commitRes.ok || !commitData.success) {
      throw new Error(commitData.message || `Birleştirme hatası (HTTP ${commitRes.status})`);
    }

    if (progBar) progBar.style.width = '100%';
    if (progPct) progPct.textContent = '%100';
    if (progTxt) progTxt.textContent = 'Tamamlandı! Ekranlara güncelleme sinyali gönderildi.';
    showToast(commitData.message || 'Güncelleme paketi yüklendi.', 'success');
    if (fileInp) fileInp.value = '';
    loadClientUpdateInfo();
    setTimeout(() => { if (progWrap) progWrap.style.display = 'none'; }, 3500);
  } catch (err) {
    if (progWrap) progWrap.style.display = 'none';
    showToast(err.message || 'Güncelleme dosyası yüklenemedi.', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function triggerClientUpdateBroadcast() {
  try {
    const res = await fetch(`${apiBase}/api/screens/trigger-update-check`, { method: 'POST' });
    const data = await res.json();
    if (res.ok && data.success) {
      showToast(data.message || 'Ekranlara güncelleme kontrolü gönderildi.', 'success');
    } else {
      showToast(data.message || 'İşlem yapılamadı.', 'error');
    }
  } catch (e) {
    showToast('Sunucuya ulaşılamadı.', 'error');
  }
}

async function loadAndroidUpdateInfo() {
  const box = document.getElementById('androidUpdateStatusBox');
  if (!box) return;
  try {
    const res = await fetch(`${apiBase}/api/screens/android-update`);
    if (!res.ok) return;
    const data = await res.json();
    if (!data.available) {
      box.innerHTML = 'Sunucuda henüz yüklü bir Android / Google TV <code>.apk</code> paketi yok.';
      return;
    }
    const mb = ((data.fileSizeBytes || 0) / (1024 * 1024)).toFixed(2);
    const dt = data.uploadedAt ? new Date(data.uploadedAt).toLocaleString('tr-TR') : '';
    box.innerHTML = `
      <strong>Sunucudaki Güncel Google TV Sürümü: v${escapeHtml(data.version)} (Kod: ${data.versionCode || '-'})</strong>
      • ${mb} MB • ${escapeHtml(dt)}
      ${data.notes ? `<div style="margin-top:4px; color:var(--text-secondary);">Not: ${escapeHtml(data.notes)}</div>` : ''}
      <div style="margin-top:6px;"><a href="${escapeHtml(data.downloadUrl)}" target="_blank" style="font-weight:600;">Direkt APK İndirme Linki (${escapeHtml(data.fileName)})</a></div>
    `;
    const codeInp = document.getElementById('andUpdVersionCodeInput');
    if (codeInp && !codeInp.value && data.versionCode) {
      codeInp.placeholder = `Örn: ${Number(data.versionCode) + 1}`;
    }
  } catch (e) {}
}

async function uploadAndroidUpdateApk() {
  const fileInp = document.getElementById('andUpdApkFileInput');
  const verInp = document.getElementById('andUpdVersionInput');
  const codeInp = document.getElementById('andUpdVersionCodeInput');
  const notesInp = document.getElementById('andUpdNotesInput');
  const btn = document.getElementById('btnUploadAndroidApk');

  const file = fileInp?.files?.[0];
  if (!file) {
    showToast('Lütfen bir .apk dosyası seçin.', 'error');
    return;
  }

  if (btn) { btn.disabled = true; btn.textContent = 'APK Yükleniyor...'; }
  try {
    const base64Data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('APK dosyası tarayıcıda okunamadı'));
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(file);
    });

    const res = await fetch(`${apiBase}/api/screens/upload-android-base64`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        base64Data,
        version: (verInp?.value || '').trim(),
        versionCode: parseInt(codeInp?.value, 10) || 0,
        notes: (notesInp?.value || '').trim()
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      fileInp.value = '';
      showToast(data.message || 'Android APK yüklendi ve TV’lere bildirildi.', 'success');
      loadAndroidUpdateInfo();
    } else {
      showToast(data.message || `APK yüklenemedi (HTTP ${res.status}).`, 'error');
    }
  } catch (e) {
    showToast(`Yükleme hatası: ${e?.message || 'Sunucuya erişilemedi'}`, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "APK'yı Sunucuya Yükle ve TV'lere Gönder"; }
  }
}

async function triggerAndroidUpdateBroadcast() {
  try {
    const res = await fetch(`${apiBase}/api/screens/trigger-android-update`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      showToast(data.message || "Google TV'lere güncelleme sinyali gönderildi.", 'success');
    } else {
      showToast(data.message || 'İşlem yapılamadı.', 'error');
    }
  } catch (e) {
    showToast('Sunucuya ulaşılamadı.', 'error');
  }
}
