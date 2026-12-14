// KDYS Yönetim Paneli — Program Yayını Sihirbazı (Saat Dilimli Zamanlama, Film Şeridi & Sessiz Oynatma)

const BroadcastWizardState = {
  selectedDeviceCodes: new Set(),
  playlist: [], // { uid, kind: 'image'|'video'|'seminar'|'dining'|'live', title, url, seminarId, durationSeconds, frameless }
  activePreviewUid: null,
  timeSlots: [{ start: '08:00', end: '18:00' }],
  daysOfWeek: [1, 2, 3, 4, 5, 6, 0], // 1=Pzt .. 6=Cmt, 0=Paz
  dragUid: null
};

function initBroadcastWizardPage() {
  const nameInp = document.getElementById('wizProgramNameInp');
  if (nameInp && !nameInp.value.trim()) {
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    nameInp.value = `Program-${stamp}`;
  }
  const startDateInp = document.getElementById('wizStartDateInp');
  if (startDateInp && !startDateInp.value) {
    startDateInp.value = typeof getLocalTodayIso === 'function' ? getLocalTodayIso() : '';
  }

  renderWizardDeviceList();
  renderWizardTimeSlots();
  renderWizardFilmstrip();
  renderWizardPreview();
  renderWizardTimeline();
  renderWizardScheduledOverview();
}

function preloadWizardWithMediaFiles(files) {
  (files || []).forEach(f => {
    BroadcastWizardState.playlist.push({
      uid: 'wi_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      kind: f.fileType === 'video' ? 'video' : 'image',
      title: (f.fileName || 'Medya').replace(/\.[^/.]+$/, ''),
      url: f.url,
      durationSeconds: 15,
      frameless: false
    });
  });
  if (BroadcastWizardState.playlist.length > 0 && !BroadcastWizardState.activePreviewUid) {
    BroadcastWizardState.activePreviewUid = BroadcastWizardState.playlist[0].uid;
  }
}

function preloadWizardWithDevices(deviceCodes) {
  BroadcastWizardState.selectedDeviceCodes = new Set(deviceCodes || []);
}

function getWizardBroadcastScreens() {
  return (AppState.screens || []).filter(s => {
    const t = String(s.type || '').toLowerCase();
    return t !== 'conferencedesk' && t !== 'conferencelectern';
  });
}

function renderWizardDeviceList() {
  const listEl = document.getElementById('wizDeviceList');
  const grpBtnsEl = document.getElementById('wizGroupQuickBtns');
  if (!listEl) return;

  const allScreens = getWizardBroadcastScreens();
  const q = (document.getElementById('wizDeviceSearchInp')?.value || '').trim().toLocaleLowerCase('tr-TR');

  // Grup hızlı seçim butonları
  if (grpBtnsEl) {
    const groups = Array.from(new Set(allScreens.map(s => (s.groupName || 'Genel').trim()))).sort((a, b) => a.localeCompare(b, 'tr'));
    grpBtnsEl.innerHTML = groups.map(g => `
      <button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px; font-size:11px;" onclick="selectWizardDevicesByGroup('${escapeHtml(g)}')">+ ${escapeHtml(g)}</button>
    `).join('');
  }

  const filtered = allScreens.filter(s => {
    if (!q) return true;
    const hay = `${s.name || ''} ${s.deviceCode || ''} ${s.groupName || ''}`.toLocaleLowerCase('tr-TR');
    return hay.includes(q);
  });

  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="card-sub" style="padding:8px;">Yayın ekranı bulunamadı.</div>';
  } else {
    listEl.innerHTML = filtered.map(s => {
      const checked = BroadcastWizardState.selectedDeviceCodes.has(s.deviceCode);
      return `
        <label class="wizard-device-row">
          <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleWizardDevice('${escapeHtml(s.deviceCode)}', this.checked)">
          <span class="nav-leaf-dot ${s.isOnline ? 'online' : ''}"></span>
          <span style="flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;"><strong>${escapeHtml(s.name)}</strong></span>
          <span class="badge" style="font-size:10px;">${escapeHtml(s.groupName || 'Genel')}</span>
        </label>
      `;
    }).join('');
  }

  const selAllChk = document.getElementById('wizSelectAllDevicesChk');
  if (selAllChk) {
    selAllChk.checked = allScreens.length > 0 && allScreens.every(s => BroadcastWizardState.selectedDeviceCodes.has(s.deviceCode));
  }
  updateWizardSummaryLabel();
}

function toggleWizardDevice(code, checked) {
  if (checked) BroadcastWizardState.selectedDeviceCodes.add(code);
  else BroadcastWizardState.selectedDeviceCodes.delete(code);
  updateWizardSummaryLabel();
}

function toggleWizardAllDevices(checked) {
  const all = getWizardBroadcastScreens();
  if (checked) all.forEach(s => BroadcastWizardState.selectedDeviceCodes.add(s.deviceCode));
  else BroadcastWizardState.selectedDeviceCodes.clear();
  renderWizardDeviceList();
}

function selectWizardDevicesByGroup(groupName) {
  getWizardBroadcastScreens().forEach(s => {
    if ((s.groupName || 'Genel').trim() === groupName) {
      BroadcastWizardState.selectedDeviceCodes.add(s.deviceCode);
    }
  });
  renderWizardDeviceList();
}

function toggleWizardDay(btnEl) {
  const d = parseInt(btnEl.dataset.day, 10);
  const idx = BroadcastWizardState.daysOfWeek.indexOf(d);
  if (idx >= 0) {
    BroadcastWizardState.daysOfWeek.splice(idx, 1);
    btnEl.classList.remove('active');
  } else {
    BroadcastWizardState.daysOfWeek.push(d);
    btnEl.classList.add('active');
  }
}

function renderWizardTimeSlots() {
  const box = document.getElementById('wizTimeSlotsContainer');
  if (!box) return;
  box.innerHTML = BroadcastWizardState.timeSlots.map((slot, idx) => `
    <div style="display:flex; align-items:center; gap:6px; padding:6px 8px; border:1px solid var(--border); border-radius:6px; background:var(--bg-subtle);">
      <span style="font-size:11.5px; font-weight:700; color:var(--primary); min-width:52px; white-space:nowrap;">Dönem ${idx + 1}</span>
      <input type="time" class="input" value="${escapeHtml(slot.start)}" style="flex:1; min-width:0; padding:4px 6px; font-size:12px;" onchange="updateWizardTimeSlot(${idx}, 'start', this.value)">
      <span style="color:var(--text-muted);">-</span>
      <input type="time" class="input" value="${escapeHtml(slot.end)}" style="flex:1; min-width:0; padding:4px 6px; font-size:12px;" onchange="updateWizardTimeSlot(${idx}, 'end', this.value)">
      ${BroadcastWizardState.timeSlots.length > 1
        ? `<button type="button" class="btn btn-danger btn-sm" style="padding:3px 7px; flex-shrink:0;" onclick="removeWizardTimeSlot(${idx})">✕</button>`
        : ''}
    </div>
  `).join('');
  renderWizardTimeline();
}

function addWizardTimeSlot() {
  const last = BroadcastWizardState.timeSlots[BroadcastWizardState.timeSlots.length - 1];
  const nextStart = last ? last.end : '08:00';
  BroadcastWizardState.timeSlots.push({ start: nextStart === '23:59' ? '13:00' : nextStart, end: '23:59' });
  renderWizardTimeSlots();
}

function updateWizardTimeSlot(idx, field, val) {
  if (!BroadcastWizardState.timeSlots[idx]) return;
  BroadcastWizardState.timeSlots[idx][field] = val || '00:00';
  renderWizardTimeline();
}

function removeWizardTimeSlot(idx) {
  if (BroadcastWizardState.timeSlots.length <= 1) return;
  BroadcastWizardState.timeSlots.splice(idx, 1);
  renderWizardTimeSlots();
}

function timeToMinutes(hhmm) {
  const parts = String(hhmm || '00:00').split(':').map(Number);
  return Math.max(0, Math.min(1440, ((parts[0] || 0) * 60) + (parts[1] || 0)));
}

function renderWizardTimeline() {
  const track = document.getElementById('wizTimelineTrack');
  const scale = document.getElementById('wizTimelineHoursScale');
  if (scale && !scale.innerHTML) {
    scale.innerHTML = Array.from({ length: 24 }, (_, h) => `<div>${String(h).padStart(2, '0')}</div>`).join('');
  }
  if (!track) return;
  track.innerHTML = BroadcastWizardState.timeSlots.map((slot, idx) => {
    const sMin = timeToMinutes(slot.start);
    let eMin = timeToMinutes(slot.end);
    if (eMin <= sMin) eMin = Math.min(1440, sMin + 30);
    const leftPct = (sMin / 1440) * 100;
    const widthPct = Math.max(2, ((eMin - sMin) / 1440) * 100);
    return `<div class="timeline-slot-bar" style="left:${leftPct.toFixed(2)}%; width:${widthPct.toFixed(2)}%;" title="Dönem ${idx + 1}: ${slot.start} - ${slot.end}">Dönem ${idx + 1} (${slot.start}-${slot.end})</div>`;
  }).join('');
}

function renderWizardFilmstrip() {
  const row = document.getElementById('wizFilmstripRow');
  if (!row) return;

  const cardsHtml = BroadcastWizardState.playlist.map((item, idx) => {
    const active = item.uid === BroadcastWizardState.activePreviewUid;
    let thumb = '📄';
    if (item.kind === 'image') thumb = `<img src="${escapeHtml(item.url)}" alt="">`;
    else if (item.kind === 'video') thumb = '🎬';
    else if (item.kind === 'seminar') thumb = '📅';
    else if (item.kind === 'dining') thumb = '🍽';
    else if (item.kind === 'live') thumb = '📡';

    return `
      <div class="filmstrip-card ${active ? 'active' : ''}" draggable="true"
           ondragstart="BroadcastWizardState.dragUid='${item.uid}'"
           ondragover="event.preventDefault()"
           ondrop="dropWizardFilmstripItem('${item.uid}')"
           onclick="selectWizardPreviewItem('${item.uid}')">
        <div class="filmstrip-thumb">${thumb}</div>
        <div class="filmstrip-meta" title="${escapeHtml(item.title)}">
          <strong>#${idx + 1}</strong> ${escapeHtml(item.title)}
        </div>
        <div style="display:flex; align-items:center; justify-content:space-between; padding:0 5px 5px 5px; gap:4px;">
          <input type="number" value="${item.durationSeconds || 15}" min="3" max="3600"
                 onclick="event.stopPropagation()"
                 onchange="updateWizardItemDuration('${item.uid}', this.value)"
                 style="width:52px; padding:2px 4px; font-size:11px; border:1px solid var(--border); border-radius:4px; background:var(--bg-input); color:var(--text-main);" title="Süre (sn)">
          <button type="button" class="btn btn-danger btn-sm" style="padding:1px 6px; font-size:11px;"
                  onclick="event.stopPropagation(); removeWizardPlaylistItem('${item.uid}')">✕</button>
        </div>
      </div>
    `;
  }).join('');

  const addBtn = `
    <button type="button" class="filmstrip-add-btn" onclick="openWizardAddContentModal()" title="Oynatma listesine içerik ekle">
      <span>+</span>
      <span style="font-size:11px; font-weight:600;">İçerik Ekle</span>
    </button>
  `;

  row.innerHTML = cardsHtml + addBtn;
  updateWizardSummaryLabel();
}

function selectWizardPreviewItem(uid) {
  BroadcastWizardState.activePreviewUid = uid;
  renderWizardFilmstrip();
  renderWizardPreview();
}

function updateWizardItemDuration(uid, val) {
  const item = BroadcastWizardState.playlist.find(x => x.uid === uid);
  if (item) item.durationSeconds = Math.max(3, parseInt(val, 10) || 15);
}

function removeWizardPlaylistItem(uid) {
  BroadcastWizardState.playlist = BroadcastWizardState.playlist.filter(x => x.uid !== uid);
  if (BroadcastWizardState.activePreviewUid === uid) {
    BroadcastWizardState.activePreviewUid = BroadcastWizardState.playlist[0]?.uid || null;
  }
  renderWizardFilmstrip();
  renderWizardPreview();
}

function dropWizardFilmstripItem(targetUid) {
  const fromUid = BroadcastWizardState.dragUid;
  BroadcastWizardState.dragUid = null;
  if (!fromUid || fromUid === targetUid) return;
  const fromIdx = BroadcastWizardState.playlist.findIndex(x => x.uid === fromUid);
  const toIdx = BroadcastWizardState.playlist.findIndex(x => x.uid === targetUid);
  if (fromIdx < 0 || toIdx < 0) return;
  const [moved] = BroadcastWizardState.playlist.splice(fromIdx, 1);
  BroadcastWizardState.playlist.splice(toIdx, 0, moved);
  renderWizardFilmstrip();
}

function renderWizardPreview() {
  const box = document.getElementById('wizPreviewBox');
  if (!box) return;
  const item = BroadcastWizardState.playlist.find(x => x.uid === BroadcastWizardState.activePreviewUid) || BroadcastWizardState.playlist[0];
  if (!item) {
    box.innerHTML = `
      <div style="text-align:center; color:var(--text-muted); padding:20px;">
        <div style="font-size:34px; margin-bottom:8px;">▶</div>
        <div>Aşağıdaki <strong>+ İçerik Ekle</strong> butonuna tıklayarak görsel, video, seminer, yemek menüsü veya canlı yayın ekleyin.</div>
      </div>`;
    return;
  }
  if (item.kind === 'image') {
    box.innerHTML = `<img src="${escapeHtml(item.url)}" alt="">`;
  } else if (item.kind === 'video') {
    box.innerHTML = `<video src="${escapeHtml(item.url)}" controls muted autoplay loop></video>`;
  } else if (item.kind === 'seminar') {
    box.innerHTML = `<div style="text-align:center; color:#e2e8f0; padding:20px;"><div style="font-size:36px; margin-bottom:8px;">📅</div><strong>Seminer Programı</strong><div style="opacity:0.8; margin-top:4px;">${escapeHtml(item.title)}</div></div>`;
  } else if (item.kind === 'dining') {
    box.innerHTML = `<div style="text-align:center; color:#e2e8f0; padding:20px;"><div style="font-size:36px; margin-bottom:8px;">🍽</div><strong>Haftalık Yemek Menüsü</strong><div style="opacity:0.8; margin-top:4px;">${item.durationSeconds} sn gösterim</div></div>`;
  } else if (item.kind === 'live') {
    box.innerHTML = `<div style="text-align:center; color:#e2e8f0; padding:20px;"><div style="font-size:36px; margin-bottom:8px;">📡</div><strong>Canlı Yayın: ${escapeHtml(item.title)}</strong><div style="opacity:0.75; font-size:12px; margin-top:4px; word-break:break-all;">${escapeHtml(item.url)}</div></div>`;
  }
}

function updateWizardSummaryLabel() {
  const el = document.getElementById('wizSummaryInfo');
  if (el) {
    el.textContent = `${BroadcastWizardState.selectedDeviceCodes.size} cihaz, ${BroadcastWizardState.playlist.length} içerik, ${BroadcastWizardState.timeSlots.length} saat dilimi`;
  }
}

function clearWizardPlaylist() {
  BroadcastWizardState.playlist = [];
  BroadcastWizardState.activePreviewUid = null;
  renderWizardFilmstrip();
  renderWizardPreview();
}

function resetBroadcastWizard() {
  BroadcastWizardState.selectedDeviceCodes.clear();
  BroadcastWizardState.playlist = [];
  BroadcastWizardState.activePreviewUid = null;
  BroadcastWizardState.timeSlots = [{ start: '08:00', end: '18:00' }];
  BroadcastWizardState.daysOfWeek = [1, 2, 3, 4, 5, 6, 0];
  document.querySelectorAll('#wizDaysRow .day-pill-btn').forEach(b => b.classList.add('active'));
  initBroadcastWizardPage();
}

// İçerik Ekleme Modalı
function openWizardAddContentModal() {
  switchWizardPickerTab('media');
  const fldSel = document.getElementById('wizPickerFolderSel');
  if (fldSel) {
    fldSel.innerHTML = '<option value="">Tüm Klasörler</option>' +
      (AppState.mediaFolders || []).map(f => `<option value="${escapeHtml(f.name)}">${escapeHtml(f.name)}</option>`).join('');
  }
  renderWizardMediaPicker();
  renderWizardSeminarPicker();
  openModal('wizardAddContentModal');
}

function switchWizardPickerTab(tab) {
  ['media', 'seminar', 'dining', 'live'].forEach(t => {
    const cap = t.charAt(0).toUpperCase() + t.slice(1);
    const btn = document.getElementById('wizPickTab' + cap);
    const pane = document.getElementById('wizPicker' + cap + 'Pane');
    if (btn) btn.classList.toggle('active', t === tab);
    if (pane) pane.style.display = t === tab ? 'block' : 'none';
  });
}

function renderWizardMediaPicker() {
  const grid = document.getElementById('wizPickerMediaGrid');
  if (!grid) return;
  const folder = document.getElementById('wizPickerFolderSel')?.value || '';
  const q = (document.getElementById('wizPickerSearchInp')?.value || '').trim().toLocaleLowerCase('tr-TR');
  const files = (AppState.mediaFiles || []).filter(f => {
    if (folder && (f.virtualFolder || '') !== folder) return false;
    if (q && !(f.fileName || '').toLocaleLowerCase('tr-TR').includes(q)) return false;
    return true;
  });
  if (files.length === 0) {
    grid.innerHTML = '<div class="card-sub" style="grid-column:1/-1;">Materyal bulunamadı.</div>';
    return;
  }
  grid.innerHTML = files.map(f => `
    <div class="media-card" style="cursor:pointer;" onclick="addMediaToWizardPlaylist('${escapeHtml(f.url)}', '${escapeHtml(f.fileName)}', '${escapeHtml(f.fileType)}')">
      <div class="media-preview" style="height:82px;">
        ${f.fileType === 'video' ? `<video src="${escapeHtml(f.url)}" muted></video>` : `<img src="${escapeHtml(f.url)}" alt="">`}
      </div>
      <div style="padding:6px; font-size:11.5px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(f.fileName)}</div>
    </div>
  `).join('');
}

function renderWizardSeminarPicker() {
  const box = document.getElementById('wizPickerSeminarList');
  if (!box) return;
  const list = AppState.seminarPrograms || [];
  if (list.length === 0) {
    box.innerHTML = '<p class="card-sub">Kayıtlı seminer programı yok. Önce İçerik Merkezi > Seminer Programları sekmesinden ekleyin.</p>';
    return;
  }
  box.innerHTML = list.map(sp => `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px; border:1px solid var(--border); border-radius:8px; background:var(--bg-subtle);">
      <div>
        <strong>${escapeHtml(sp.title || 'Seminer Programı')}</strong>
        <div class="card-sub">${sp.viewMode === 'daily' ? 'Günlük Görünüm' : 'Haftalık Tablo'} • ${sp.durationSeconds || 25} sn</div>
      </div>
      <button type="button" class="btn btn-primary btn-sm" onclick="addSeminarToWizardPlaylist('${escapeHtml(sp.id)}')">+ Listeye Ekle</button>
    </div>
  `).join('');
}

function addMediaToWizardPlaylist(url, fileName, fileType) {
  const item = {
    uid: 'wi_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
    kind: fileType === 'video' ? 'video' : 'image',
    title: (fileName || 'Medya').replace(/\.[^/.]+$/, ''),
    url,
    durationSeconds: 15,
    frameless: false
  };
  BroadcastWizardState.playlist.push(item);
  BroadcastWizardState.activePreviewUid = item.uid;
  renderWizardFilmstrip();
  renderWizardPreview();
  showToast(`"${item.title}" oynatma listesine eklendi.`, 'success');
}

function addSeminarToWizardPlaylist(seminarId) {
  const sp = (AppState.seminarPrograms || []).find(x => x.id === seminarId);
  if (!sp) return;
  const item = {
    uid: 'wi_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
    kind: 'seminar',
    title: sp.title || 'Seminer Programı',
    seminarId: sp.id,
    durationSeconds: sp.durationSeconds || 25,
    frameless: false
  };
  BroadcastWizardState.playlist.push(item);
  BroadcastWizardState.activePreviewUid = item.uid;
  renderWizardFilmstrip();
  renderWizardPreview();
  showToast(`"${item.title}" eklendi.`, 'success');
}

function addDiningToWizardPlaylist() {
  const dur = Math.max(5, parseInt(document.getElementById('wizDiningDurInp')?.value, 10) || 20);
  const item = {
    uid: 'wi_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
    kind: 'dining',
    title: 'Haftalık Yemek Menüsü',
    durationSeconds: dur,
    frameless: false
  };
  BroadcastWizardState.playlist.push(item);
  BroadcastWizardState.activePreviewUid = item.uid;
  renderWizardFilmstrip();
  renderWizardPreview();
  showToast('Haftalık Yemek Menüsü listeye eklendi.', 'success');
}

function addLiveToWizardPlaylist() {
  const title = document.getElementById('wizLiveTitleInp')?.value.trim() || 'Canlı Yayın';
  const url = document.getElementById('wizLiveUrlInp')?.value.trim() || '';
  const dur = Math.max(10, parseInt(document.getElementById('wizLiveDurInp')?.value, 10) || 60);
  const frameless = (document.getElementById('wizLiveFramelessSel')?.value || 'true') === 'true';
  if (!url) {
    showToast('Lütfen bir YouTube canlı yayın linki girin.', 'error');
    return;
  }
  const item = {
    uid: 'wi_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
    kind: 'live',
    title,
    url,
    durationSeconds: dur,
    frameless
  };
  BroadcastWizardState.playlist.push(item);
  BroadcastWizardState.activePreviewUid = item.uid;
  renderWizardFilmstrip();
  renderWizardPreview();
  showToast(`"${title}" canlı yayını listeye eklendi.`, 'success');
}

// ============================================================================
// KAYDET VE HEDEF EKRANLARA YAYINLA
// ============================================================================
async function publishBroadcastWizardProgram() {
  const codes = Array.from(BroadcastWizardState.selectedDeviceCodes);
  if (codes.length === 0) {
    showToast('Lütfen sol taraftan en az bir hedef cihaz seçin.', 'error');
    return;
  }
  if (BroadcastWizardState.playlist.length === 0) {
    showToast('Lütfen oynatma listesine en az bir içerik ekleyin.', 'error');
    return;
  }
  if (BroadcastWizardState.daysOfWeek.length === 0) {
    showToast('En az bir haftanın gününü seçin.', 'error');
    return;
  }

  const progName = document.getElementById('wizProgramNameInp')?.value.trim() || 'Zamanlanmış Program';
  const muteAudio = document.querySelector('input[name="wizMuteRadio"]:checked')?.value === 'true';
  const publishMode = document.querySelector('input[name="wizPublishModeRadio"]:checked')?.value || 'replace';
  const startDate = document.getElementById('wizStartDateInp')?.value || '';
  const endDate = document.getElementById('wizEndDateInp')?.value || '';

  const programObj = {
    id: 'sp_' + Date.now(),
    name: progName,
    muteAudio,
    startDate,
    endDate,
    daysOfWeek: [...BroadcastWizardState.daysOfWeek],
    timeSlots: BroadcastWizardState.timeSlots.map(s => ({ start: s.start, end: s.end })),
    items: BroadcastWizardState.playlist.map(it => ({
      kind: it.kind,
      title: it.title,
      url: it.url || '',
      seminarId: it.seminarId || '',
      durationSeconds: it.durationSeconds || 15,
      frameless: !!it.frameless
    }))
  };

  let okCount = 0;
  for (const code of codes) {
    const sc = (AppState.screens || []).find(s => s.deviceCode === code);
    if (!sc) continue;
    const prof = typeof parseDeviceBehaviorProfile === 'function' ? parseDeviceBehaviorProfile(sc) : {};
    prof.muteAudio = muteAudio;
    const existing = Array.isArray(prof.scheduledPrograms) ? prof.scheduledPrograms : [];
    prof.scheduledPrograms = publishMode === 'replace' ? [programObj] : [...existing, programObj];

    try {
      const res = await fetch(`${apiBase}/api/screens/by-code/${encodeURIComponent(code)}/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: sc.name,
          groupName: sc.groupName || 'Genel',
          type: sc.type || 'General',
          currentConfigJson: JSON.stringify(prof)
        })
      });
      if (res.ok) okCount++;
    } catch (e) {}
  }

  if (okCount > 0) {
    await loadScreensList();
    renderWizardScheduledOverview();
    showToast(`"${progName}" ${okCount} cihaza başarıyla yayınlandı.`, 'success');
  } else {
    showToast('Program yayınlanamadı.', 'error');
  }
}

function renderWizardScheduledOverview() {
  const box = document.getElementById('wizScheduledProgramsOverview');
  if (!box) return;
  const rows = [];
  (AppState.screens || []).forEach(sc => {
    const prof = typeof parseDeviceBehaviorProfile === 'function' ? parseDeviceBehaviorProfile(sc) : {};
    const list = Array.isArray(prof.scheduledPrograms) ? prof.scheduledPrograms : [];
    list.forEach(p => {
      rows.push({ screen: sc, program: p });
    });
  });

  if (rows.length === 0) {
    box.innerHTML = '<p class="card-sub">Henüz saat dilimli zamanlanmış program oluşturulmadı.</p>';
    return;
  }

  const dayMap = { 1: 'Pzt', 2: 'Sal', 3: 'Çar', 4: 'Per', 5: 'Cum', 6: 'Cmt', 0: 'Paz' };
  box.innerHTML = rows.map(({ screen, program }) => {
    const slotsTxt = (program.timeSlots || []).map(t => `${t.start}-${t.end}`).join(', ');
    const daysTxt = (program.daysOfWeek || []).map(d => dayMap[d] || d).join(' ');
    return `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border:1px solid var(--border); border-radius:8px; background:var(--bg-subtle); flex-wrap:wrap;">
        <div>
          <strong>${escapeHtml(program.name || 'Program')}</strong>
          <span class="badge badge-primary" style="margin-left:6px;">${escapeHtml(screen.name)}</span>
          ${program.muteAudio ? '<span class="badge" style="margin-left:4px;">Sessiz</span>' : ''}
          <div class="card-sub" style="margin-top:3px;">
            Saatler: <strong>${escapeHtml(slotsTxt)}</strong> • Günler: ${escapeHtml(daysTxt)} • ${(program.items || []).length} içerik
            ${program.startDate ? ` • Tarih: ${escapeHtml(program.startDate)}${program.endDate ? ' → ' + escapeHtml(program.endDate) : '+'}` : ''}
          </div>
        </div>
        <button type="button" class="btn btn-danger btn-sm" onclick="deleteScheduledProgramFromDevice('${escapeHtml(screen.deviceCode)}', '${escapeHtml(program.id)}')">Kaldır</button>
      </div>
    `;
  }).join('');
}

async function deleteScheduledProgramFromDevice(deviceCode, programId) {
  const sc = (AppState.screens || []).find(s => s.deviceCode === deviceCode);
  if (!sc) return;
  const prof = typeof parseDeviceBehaviorProfile === 'function' ? parseDeviceBehaviorProfile(sc) : {};
  prof.scheduledPrograms = (prof.scheduledPrograms || []).filter(p => p.id !== programId);
  try {
    const res = await fetch(`${apiBase}/api/screens/by-code/${encodeURIComponent(deviceCode)}/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: sc.name,
        groupName: sc.groupName || 'Genel',
        type: sc.type || 'General',
        currentConfigJson: JSON.stringify(prof)
      })
    });
    if (res.ok) {
      await loadScreensList();
      renderWizardScheduledOverview();
      if (typeof renderDeviceScheduledProgramsList === 'function') renderDeviceScheduledProgramsList();
      showToast('Zamanlanmış program kaldırıldı.', 'success');
    }
  } catch (e) {}
}
