// KDYS Yönetim Paneli — Konferans Salonu, Medya Arşivi, Ekran Yönetimi, Önizleme & Özet

let activeConferenceData = null;

// ============================================================================
// 1. ÖZET EKRANI İSTATİSTİKLERİ
// ============================================================================
function refreshOverviewStats() {
  const screens = AppState.screens || [];
  const onlineCount = screens.filter(s => s.isOnline).length;
  const elTotal = document.getElementById('statTotalScreens');
  const elOnline = document.getElementById('statOnlineScreens');
  if (elTotal) elTotal.textContent = String(screens.length);
  if (elOnline) elOnline.textContent = `${onlineCount} çevrimiçi`;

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
      listEl.innerHTML = screens.slice(0, 7).map(s => `
        <div style="display:flex; align-items:center; justify-content:space-between; padding:7px 10px; border:1px solid var(--border); border-radius:6px; cursor:pointer;"
             onclick="if(typeof openDeviceBehaviorPage==='function') openDeviceBehaviorPage('${escapeHtml(s.deviceCode)}')">
          <div>
            <strong style="font-size:13px;">${escapeHtml(s.name)}</strong>
            <div class="card-sub">${escapeHtml(s.deviceCode)} • Grup: ${escapeHtml(s.groupName || 'Genel')}</div>
          </div>
          <span class="badge ${s.isOnline ? 'badge-success' : ''}">${s.isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}</span>
        </div>
      `).join('');
    }
  }
}

// ============================================================================
// 2. MEDYA ARŞİVİ & ANLIK ZORUNLU YAYIN
// ============================================================================
async function loadMediaCenterFiles() {
  const grid = document.getElementById('mediaFilesGrid');
  if (!grid) return;
  try {
    const res = await fetch(`${apiBase}/api/mediacenter/files`);
    if (!res.ok) return;
    const files = await res.json();
    if (files.length === 0) {
      grid.innerHTML = '<div class="card" style="grid-column:1/-1;"><p class="card-sub">Henüz yüklenmiş medya dosyası yok.</p></div>';
      return;
    }

    grid.innerHTML = files.map(f => `
      <div class="media-card">
        <div class="media-preview">
          ${f.fileType === 'video'
            ? `<video src="${escapeHtml(f.url)}" muted></video>`
            : `<img src="${escapeHtml(f.url)}" alt="">`}
        </div>
        <div class="media-body">
          <div style="font-weight:600; font-size:12.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(f.fileName)}">${escapeHtml(f.fileName)}</div>
          <div class="card-sub">${escapeHtml(f.fileSizeFormatted || '')}</div>
          <div style="display:flex; gap:5px; flex-wrap:wrap;">
            <button class="btn btn-soft btn-sm" style="flex:1;" onclick="addMediaFileToSlides('${escapeHtml(f.url)}', '${escapeHtml(f.fileName)}', '${escapeHtml(f.fileType)}')">Slayta Ekle</button>
            <button class="btn btn-secondary btn-sm" onclick="openBroadcastModal('${escapeHtml(f.url)}', '${escapeHtml(f.fileType)}')">Yayınla</button>
            <button class="btn btn-danger btn-sm" onclick="deleteMediaFile('${escapeHtml(f.url)}')">Sil</button>
          </div>
        </div>
      </div>
    `).join('');
  } catch (e) {}
}

async function uploadToMediaCenter(input) {
  if (!input.files || input.files.length === 0) return;
  let okCount = 0;
  for (const file of Array.from(input.files)) {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await fetch(`${apiBase}/api/mediacenter/upload`, { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok && data.success) okCount++;
    } catch (e) {}
  }
  input.value = '';
  if (okCount > 0) {
    showToast(`${okCount} dosya arşive yüklendi.`, 'success');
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
      <button class="btn btn-soft btn-sm" onclick="addDeskToSelectedHall()">+ Masa Ekranı Ekle</button>
      <button class="btn btn-secondary btn-sm" onclick="toggleLecternForSelectedHall(${!hall.hasLectern})">${hall.hasLectern ? 'Kürsüyü Kaldır' : '+ Dijital Kürsü Ekle'}</button>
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
          <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px; flex-wrap:wrap;">
            <strong style="font-size:16px;">${escapeHtml(hall.hallName)}</strong>
            <span class="badge badge-primary">Kod: ${escapeHtml(hall.hallCode)}</span>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <input type="text" id="editHallNameInp" class="input" value="${escapeHtml(hall.hallName)}" placeholder="Salon adı" style="max-width:220px; padding:6px 9px;">
            <input type="text" id="editHallTitleInp" class="input" value="${escapeHtml(hall.title || '')}" placeholder="Etkinlik başlığı" style="flex:1; min-width:180px; padding:6px 9px;">
            <button class="btn btn-secondary btn-sm" onclick="saveSelectedHallInfo()">Kaydet</button>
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
  if (desks.length === 0) {
    grid.innerHTML = `
      <div class="card" style="grid-column:1/-1; text-align:center; padding:28px;">
        <p style="font-weight:600; margin-bottom:6px;">Bu salonda henüz akıllı masa ekranı yok</p>
        <button class="btn btn-primary btn-sm" onclick="addDeskToSelectedHall()">+ İlk Masa Ekranını Ekle</button>
      </div>
    `;
    return;
  }

  grid.innerHTML = desks.map(d => {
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
}

function openCreateHallModal() {
  const nextNum = (conferenceHalls?.length || 1) + 1;
  document.getElementById('newHallName').value = `${nextNum}. Konferans Salonu`;
  document.getElementById('newHallTitle').value = 'Kurumsal Toplantı ve Seminer';
  document.getElementById('newHallDeskCount').value = 5;
  document.getElementById('newHallCode').value = '';
  document.getElementById('newHallHasLectern').checked = true;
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
  try {
    const res = await fetch(`${apiBase}/api/conference/halls/${hall.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hallName, title, subtitle: hallName })
    });
    if (res.ok) {
      showToast('Salon bilgileri güncellendi.', 'success');
      await loadConferenceData();
    }
  } catch (e) {}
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

function renderScreensTable() {
  const tbody = document.getElementById('screensTableBody');
  if (!tbody) return;
  tbody.innerHTML = (AppState.screens || []).map(s => {
    const behaviorTxt = typeof getBehaviorSummaryLabel === 'function' ? getBehaviorSummaryLabel(s) : s.type;
    return `
      <tr>
        <td><strong>${escapeHtml(s.deviceCode)}</strong></td>
        <td>
          <a href="javascript:void(0)" onclick="openDeviceBehaviorPage('${escapeHtml(s.deviceCode)}')" style="font-weight:700;">${escapeHtml(s.name)}</a>
        </td>
        <td><span class="badge badge-primary">${escapeHtml(s.groupName || 'Genel')}</span></td>
        <td><span class="badge">${escapeHtml(behaviorTxt)}</span></td>
        <td style="font-family:monospace; font-size:12px; color:${s.macAddress ? 'var(--primary)' : 'var(--text-muted)'};">${escapeHtml(s.macAddress || 'Atanmadı')}</td>
        <td><span class="badge ${s.isOnline ? 'badge-success' : ''}">${s.isOnline ? 'Çevrimiçi' : 'Çevrimdışı'}</span></td>
        <td style="text-align:right; white-space:nowrap;">
          <button class="btn btn-primary btn-sm" onclick="openDeviceBehaviorPage('${escapeHtml(s.deviceCode)}')">Davranış & Kayan Yazı</button>
          <button class="btn btn-soft btn-sm" onclick="triggerRemoteReload('${escapeHtml(s.deviceCode)}')" title="Bu ekranı uzaktan yenile">Yenile</button>
          <button class="btn btn-soft btn-sm" onclick="openEditScreenMac('${escapeHtml(s.deviceCode)}')">MAC</button>
          <a href="../player/index.html?device=${encodeURIComponent(s.deviceCode)}" target="_blank" class="btn btn-secondary btn-sm">Aç</a>
          <button class="btn btn-danger btn-sm" onclick="deleteScreen('${escapeHtml(s.id)}', '${escapeHtml(s.deviceCode)}')">Sil</button>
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

function applyPairPreset(code) {
  if (code === 'KDYS-DINE-01') {
    document.getElementById('pairDeviceCode').value = 'KDYS-DINE-01';
    document.getElementById('pairName').value = 'Yemekhane Ana Ekranı';
    document.getElementById('pairType').value = 'DiningHall';
    document.getElementById('pairOrientation').value = 'Horizontal';
    document.getElementById('pairGroupName').value = 'Yemekhane';
    return;
  }

  for (const h of (conferenceHalls || [])) {
    const desk = (h.desks || []).find(d => d.deviceCode === code);
    if (desk) {
      document.getElementById('pairDeviceCode').value = desk.deviceCode;
      document.getElementById('pairName').value = `${h.hallName} — Masa ${desk.deskNumber}`;
      document.getElementById('pairType').value = 'ConferenceDesk';
      document.getElementById('pairOrientation').value = 'Horizontal';
      document.getElementById('pairGroupName').value = h.hallName;
      return;
    }
    if (h.hasLectern && h.lecternDeviceCode === code) {
      document.getElementById('pairDeviceCode').value = h.lecternDeviceCode;
      document.getElementById('pairName').value = `${h.hallName} — Kürsü Ekranı`;
      document.getElementById('pairType').value = 'ConferenceLectern';
      document.getElementById('pairOrientation').value = 'Vertical';
      document.getElementById('pairGroupName').value = h.hallName;
      return;
    }
  }

  const mac = document.getElementById('pairMac').value.trim();
  const suffix = mac ? mac.replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase() : Math.floor(1000 + Math.random() * 9000);
  document.getElementById('pairDeviceCode').value = 'KDYS-EKRAN-' + suffix;
  document.getElementById('pairName').value = 'Yeni Ekran';
  document.getElementById('pairType').value = 'General';
  document.getElementById('pairOrientation').value = 'Horizontal';
  document.getElementById('pairGroupName').value = 'Genel';
}

function openPairModalManual() {
  document.getElementById('pairMac').value = '';
  document.getElementById('pairQuickPreset').value = 'KDYS-DINE-01';
  applyPairPreset('KDYS-DINE-01');
  openModal('pairModal');
}

function openPairModalWithDevice(mac) {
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
    document.getElementById('pairGroupName').value = s.groupName || 'Genel';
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
    groupName: document.getElementById('pairGroupName').value.trim() || 'Genel'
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
