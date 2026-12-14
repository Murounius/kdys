// KDYS Yönetim Paneli — Bölünmüş Ekran (Multi-Zone) Slaytları & Klasörden Günlük Seri Dağıtıcı

const SplitModalDraft = {
  left: { type: 'dining', daysCount: 4, seminarId: '', folder: '', startDate: '', sortOrder: 'natural_desc', items: [], mediaUrl: '', mediaType: 'video', blurBg: true, annTitle: 'KURUMSAL DUYURU', annBody: '' },
  right: { type: 'daily_series', daysCount: 4, seminarId: '', folder: '', startDate: '', sortOrder: 'natural_desc', items: [], mediaUrl: '', mediaType: 'video', blurBg: true, annTitle: 'KURUMSAL DUYURU', annBody: '' }
};

let folderSeriesDraftItems = [];

function getFilesInMediaFolder(folderName) {
  const all = AppState.mediaFiles || [];
  if (!folderName) return [...all];
  return all.filter(f => (f.virtualFolder || '') === folderName);
}

function sortMediaItemsList(list, sortOrder) {
  const arr = [...(list || [])];
  const natCmp = (a, b) => String(a.fileName || a.title || '').localeCompare(String(b.fileName || b.title || ''), 'tr', { numeric: true, sensitivity: 'base' });
  const strCmp = (a, b) => String(a.fileName || a.title || '').localeCompare(String(b.fileName || b.title || ''), 'tr');
  if (sortOrder === 'natural_desc') arr.sort((a, b) => natCmp(b, a));
  else if (sortOrder === 'name_asc') arr.sort(strCmp);
  else if (sortOrder === 'name_desc') arr.sort((a, b) => strCmp(b, a));
  else arr.sort(natCmp);
  return arr;
}

function getDefaultTomorrowIso() {
  const today = typeof getLocalTodayIso === 'function' ? getLocalTodayIso() : new Date().toISOString().slice(0, 10);
  return typeof addDaysToIso === 'function' ? addDaysToIso(today, 1) : today;
}

// ============================================================================
// 1. BÖLÜNMÜŞ EKRAN (MULTI-ZONE) SLAYT MODALI
// ============================================================================
function openSplitSlideModal(editSlideId = '', presetTargetScreen = '') {
  const editSlide = editSlideId ? (AppState.slides || []).find(s => s.id === editSlideId) : null;
  document.getElementById('splitEditSlideId').value = editSlide ? editSlide.id : '';
  document.getElementById('splitModalTitle').textContent = editSlide ? 'Bölünmüş Ekran Slaytını Düzenle' : 'Bölünmüş Ekran Slaytı Oluştur';

  const targetSel = document.getElementById('splitTargetScreenSel');
  if (targetSel && typeof buildTargetScreenOptionsHtml === 'function') {
    targetSel.innerHTML = buildTargetScreenOptionsHtml(editSlide?.targetScreen || presetTargetScreen || 'ALL');
  }

  const tomorrow = getDefaultTomorrowIso();
  const defLeft = { type: 'dining', daysCount: 4, seminarId: '', folder: '', startDate: tomorrow, sortOrder: 'natural_desc', items: [], mediaUrl: '', mediaType: 'video', blurBg: true, annTitle: 'KURUMSAL DUYURU', annBody: '' };
  const defRight = { type: 'daily_series', daysCount: 4, seminarId: '', folder: '', startDate: tomorrow, sortOrder: 'natural_desc', items: [], mediaUrl: '', mediaType: 'video', blurBg: true, annTitle: 'KURUMSAL DUYURU', annBody: '' };

  if (editSlide && editSlide.splitConfig) {
    document.getElementById('splitTitleInp').value = editSlide.title || 'Bölünmüş Ekran';
    document.getElementById('splitRatioSel').value = editSlide.splitConfig.ratio || 'auto_9_16';
    document.getElementById('splitDurationInp').value = Number(editSlide.durationSeconds) || 25;
    document.getElementById('splitWaitForVideoEndChk').checked = editSlide.waitForEnd !== false;
    document.getElementById('splitFramelessChk').checked = !!editSlide.frameless;
    document.getElementById('splitScheduleModeSel').value = editSlide.scheduleMode || 'always';
    document.getElementById('splitStartDateInp').value = editSlide.startDate || tomorrow;
    document.getElementById('splitEndDateInp').value = editSlide.endDate || editSlide.startDate || tomorrow;
    SplitModalDraft.left = { ...defLeft, ...(editSlide.splitConfig.left || {}) };
    SplitModalDraft.right = { ...defRight, ...(editSlide.splitConfig.right || {}) };
  } else {
    document.getElementById('splitTitleInp').value = 'Bölünmüş Ekran — Menü & Dikey Yayın';
    document.getElementById('splitRatioSel').value = 'auto_9_16';
    document.getElementById('splitDurationInp').value = 25;
    document.getElementById('splitWaitForVideoEndChk').checked = true;
    document.getElementById('splitFramelessChk').checked = false;
    document.getElementById('splitScheduleModeSel').value = 'always';
    document.getElementById('splitStartDateInp').value = tomorrow;
    document.getElementById('splitEndDateInp').value = typeof addDaysToIso === 'function' ? addDaysToIso(tomorrow, 59) : tomorrow;
    SplitModalDraft.left = defLeft;
    SplitModalDraft.right = defRight;
  }

  onSplitScheduleModeChange();
  document.getElementById('splitLeftTypeSel').value = SplitModalDraft.left.type;
  document.getElementById('splitRightTypeSel').value = SplitModalDraft.right.type;
  renderSplitZoneConfig('left');
  renderSplitZoneConfig('right');
  openModal('splitSlideModal');
}

function getSplitEffectiveStartDate() {
  return document.getElementById('splitStartDateInp')?.value || getDefaultTomorrowIso();
}

function onSplitTopDateChange() {
  const dt = getSplitEffectiveStartDate();
  SplitModalDraft.left.startDate = dt;
  SplitModalDraft.right.startDate = dt;
  if (SplitModalDraft.left.type === 'daily_series') renderSplitZoneConfig('left');
  if (SplitModalDraft.right.type === 'daily_series') renderSplitZoneConfig('right');
}

function onSplitScheduleModeChange() {
  const mode = document.getElementById('splitScheduleModeSel')?.value || 'always';
  const sField = document.getElementById('splitStartDateField');
  const eField = document.getElementById('splitEndDateField');
  if (sField) sField.style.display = mode === 'always' ? 'none' : 'flex';
  if (eField) eField.style.display = mode === 'date_range' ? 'flex' : 'none';
  onSplitTopDateChange();
}

function syncSplitScheduleFromDailySeries() {
  const z = (SplitModalDraft.right.type === 'daily_series' && (SplitModalDraft.right.items || []).length > 0)
    ? SplitModalDraft.right
    : ((SplitModalDraft.left.type === 'daily_series' && (SplitModalDraft.left.items || []).length > 0) ? SplitModalDraft.left : null);
  if (!z) {
    showToast('Önce Sol veya Sağ bölgede "Klasörden Günlük Seri" seçip dosyaları yükleyin.', 'info');
    return;
  }
  const startIso = getSplitEffectiveStartDate();
  const count = Math.max(1, (z.items || []).length);
  const endIso = typeof addDaysToIso === 'function' ? addDaysToIso(startIso, count - 1) : startIso;
  document.getElementById('splitScheduleModeSel').value = count === 1 ? 'single_date' : 'date_range';
  document.getElementById('splitStartDateInp').value = startIso;
  document.getElementById('splitEndDateInp').value = endIso;
  onSplitScheduleModeChange();
  showToast(`Yayın aralığı ${startIso} → ${endIso} (${count} gün) olarak ayarlandı.`, 'success');
}

function onSplitZoneTypeChange(side) {
  const sel = document.getElementById(side === 'left' ? 'splitLeftTypeSel' : 'splitRightTypeSel');
  SplitModalDraft[side].type = sel ? sel.value : 'dining';
  renderSplitZoneConfig(side);
}

function swapSplitZones() {
  const tmp = SplitModalDraft.left;
  SplitModalDraft.left = SplitModalDraft.right;
  SplitModalDraft.right = tmp;
  document.getElementById('splitLeftTypeSel').value = SplitModalDraft.left.type;
  document.getElementById('splitRightTypeSel').value = SplitModalDraft.right.type;
  renderSplitZoneConfig('left');
  renderSplitZoneConfig('right');
}

function renderSplitZoneConfig(side) {
  const box = document.getElementById(side === 'left' ? 'splitLeftConfigBox' : 'splitRightConfigBox');
  if (!box) return;
  const z = SplitModalDraft[side];

  if (z.type === 'dining') {
    box.innerHTML = `
      <div class="field" style="margin-bottom:0;">
        <label>Bugünden İtibaren Kaç Gün Gösterilsin?</label>
        <select class="select" onchange="SplitModalDraft.${side}.daysCount = parseInt(this.value,10)||4">
          <option value="3" ${z.daysCount == 3 ? 'selected' : ''}>Bugünden 3 Gün (En Geniş Yazı)</option>
          <option value="4" ${z.daysCount == 4 ? 'selected' : ''}>Bugünden 4 Gün (Önerilen)</option>
          <option value="5" ${z.daysCount == 5 ? 'selected' : ''}>Bugünden 5 Gün</option>
          <option value="7" ${z.daysCount == 7 ? 'selected' : ''}>Tam Hafta (7 Gün)</option>
        </select>
        <p class="help-text">Her gece 00:00'da bugünü otomatik en sola alarak ilerler.</p>
      </div>`;
    return;
  }

  if (z.type === 'seminar') {
    const sems = AppState.seminarPrograms || [];
    if (!z.seminarId && sems.length > 0) z.seminarId = sems[0].id;
    box.innerHTML = `
      <div class="field">
        <label>Seminer Programı</label>
        <select class="select" onchange="SplitModalDraft.${side}.seminarId = this.value">
          ${sems.length === 0
            ? '<option value="">Kayıtlı seminer yok</option>'
            : sems.map(s => `<option value="${escapeHtml(s.id)}" ${z.seminarId === s.id ? 'selected' : ''}>${escapeHtml(s.title || 'Seminer')}</option>`).join('')}
        </select>
      </div>
      <div class="field" style="margin-bottom:0;">
        <label>Bugünden İtibaren Kaç Gün Gösterilsin?</label>
        <select class="select" onchange="SplitModalDraft.${side}.daysCount = parseInt(this.value,10)||0">
          <option value="0" ${!z.daysCount ? 'selected' : ''}>Tüm Günler</option>
          <option value="1" ${z.daysCount == 1 ? 'selected' : ''}>Sadece Bugün (1 Gün)</option>
          <option value="2" ${z.daysCount == 2 ? 'selected' : ''}>Bugünden 2 Gün</option>
          <option value="3" ${z.daysCount == 3 ? 'selected' : ''}>Bugünden 3 Gün (Önerilen)</option>
          <option value="4" ${z.daysCount == 4 ? 'selected' : ''}>Bugünden 4 Gün</option>
          <option value="5" ${z.daysCount == 5 ? 'selected' : ''}>Bugünden 5 Gün</option>
        </select>
      </div>`;
    return;
  }

  if (z.type === 'daily_series') {
    const folders = AppState.mediaFolders || [];
    const folderOpts = '<option value="">— Tüm Materyaller —</option>' +
      folders.map(f => `<option value="${escapeHtml(f.name)}" ${z.folder === f.name ? 'selected' : ''}>${escapeHtml(f.name)} (${f.count || 0})</option>`).join('');

    const effectiveStart = getSplitEffectiveStartDate();
    const itemsHtml = (z.items || []).length === 0
      ? '<div class="card-sub">Klasör seçip "Klasörden Çek" butonuna tıklayın.</div>'
      : z.items.slice(0, 120).map((it, idx) => {
          const dtIso = (effectiveStart && typeof addDaysToIso === 'function') ? addDaysToIso(effectiveStart, idx) : '';
          const dtLbl = dtIso && typeof formatIsoTr === 'function' ? formatIsoTr(dtIso, false) : `Gün ${idx + 1}`;
          return `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; padding:4px 6px; border:1px solid var(--border); border-radius:5px; font-size:11.5px; background:var(--bg-card);">
              <span class="badge badge-primary" style="font-size:10px; flex-shrink:0;">${escapeHtml(dtLbl)}</span>
              <span style="flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(it.fileName)}">${escapeHtml(it.fileName)}</span>
              <span style="display:flex; gap:2px; flex-shrink:0;">
                <button type="button" class="btn btn-secondary btn-sm" style="padding:1px 5px; font-size:10px;" onclick="moveSplitSeriesItem('${side}', ${idx}, -1)">↑</button>
                <button type="button" class="btn btn-secondary btn-sm" style="padding:1px 5px; font-size:10px;" onclick="moveSplitSeriesItem('${side}', ${idx}, 1)">↓</button>
                <button type="button" class="btn btn-danger btn-sm" style="padding:1px 5px; font-size:10px;" onclick="removeSplitSeriesItem('${side}', ${idx})">✕</button>
              </span>
            </div>`;
        }).join('');

    box.innerHTML = `
      <div class="field">
        <label>Kaynak Klasör</label>
        <select class="select" onchange="SplitModalDraft.${side}.folder=this.value; loadSplitSeriesFromFolder('${side}')">
          ${folderOpts}
        </select>
      </div>
      <div style="display:flex; gap:6px; align-items:center; margin-bottom:8px; flex-wrap:wrap;">
        <select class="select" style="flex:1; font-size:12px;" onchange="SplitModalDraft.${side}.sortOrder=this.value; resortSplitSeries('${side}')">
          <option value="natural_asc" ${z.sortOrder === 'natural_asc' ? 'selected' : ''}>Sayısal Artan (1, 2, 3...)</option>
          <option value="natural_desc" ${z.sortOrder === 'natural_desc' ? 'selected' : ''}>Sayısal Azalan (60, 59, 58...)</option>
          <option value="name_asc" ${z.sortOrder === 'name_asc' ? 'selected' : ''}>Ada Göre (A → Z)</option>
          <option value="name_desc" ${z.sortOrder === 'name_desc' ? 'selected' : ''}>Ada Göre (Z → A)</option>
        </select>
        <button type="button" class="btn btn-soft btn-sm" onclick="loadSplitSeriesFromFolder('${side}')">Klasörden Çek</button>
        <button type="button" class="btn btn-secondary btn-sm" onclick="reverseSplitSeries('${side}')">⇅ Ters</button>
      </div>
      <label style="display:flex; align-items:center; gap:6px; font-size:12px; font-weight:600; margin-bottom:8px; cursor:pointer;">
        <input type="checkbox" ${z.blurBg !== false ? 'checked' : ''} onchange="SplitModalDraft.${side}.blurBg=this.checked"> Bulanık Arka Plan (Blur) ile doldur
      </label>
      <div style="font-size:11.5px; font-weight:700; margin-bottom:4px; color:var(--text-secondary);">Planlı Seri (${(z.items || []).length} gün)</div>
      <div style="max-height:175px; overflow-y:auto; display:flex; flex-direction:column; gap:4px; padding:6px; border:1px solid var(--border); border-radius:6px; background:var(--bg-subtle);">
        ${itemsHtml}
      </div>`;
    return;
  }

  if (z.type === 'media') {
    const files = AppState.mediaFiles || [];
    box.innerHTML = `
      <div class="field">
        <label>Görsel veya Video Seç</label>
        <select class="select" onchange="const f=(AppState.mediaFiles||[]).find(x=>x.url===this.value); SplitModalDraft.${side}.mediaUrl=this.value; SplitModalDraft.${side}.mediaType=f?f.fileType:'image';">
          <option value="">— Dosya Seçin —</option>
          ${files.map(f => `<option value="${escapeHtml(f.url)}" ${z.mediaUrl === f.url ? 'selected' : ''}>[${f.fileType === 'video' ? 'VİDEO' : 'GÖRSEL'}] ${escapeHtml(f.fileName)}</option>`).join('')}
        </select>
      </div>
      <label style="display:flex; align-items:center; gap:6px; font-size:12px; font-weight:600; cursor:pointer;">
        <input type="checkbox" ${z.blurBg !== false ? 'checked' : ''} onchange="SplitModalDraft.${side}.blurBg=this.checked"> Bulanık Arka Plan (Blur) ile doldur
      </label>`;
    return;
  }

  // announcement
  box.innerHTML = `
    <div class="field">
      <label>Duyuru Başlığı</label>
      <input type="text" class="input" value="${escapeHtml(z.annTitle || 'KURUMSAL DUYURU')}" oninput="SplitModalDraft.${side}.annTitle=this.value">
    </div>
    <div class="field" style="margin-bottom:0;">
      <label>Duyuru Metni</label>
      <textarea class="textarea" rows="3" oninput="SplitModalDraft.${side}.annBody=this.value">${escapeHtml(z.annBody || '')}</textarea>
    </div>`;
}

function loadSplitSeriesFromFolder(side) {
  const z = SplitModalDraft[side];
  const files = sortMediaItemsList(getFilesInMediaFolder(z.folder), z.sortOrder);
  z.items = files.map(f => ({ url: f.url, fileName: f.fileName, fileType: f.fileType }));
  renderSplitZoneConfig(side);
}

function resortSplitSeries(side) {
  const z = SplitModalDraft[side];
  z.items = sortMediaItemsList(z.items || [], z.sortOrder);
  renderSplitZoneConfig(side);
}

function reverseSplitSeries(side) {
  SplitModalDraft[side].items = (SplitModalDraft[side].items || []).reverse();
  renderSplitZoneConfig(side);
}

function moveSplitSeriesItem(side, idx, delta) {
  const arr = SplitModalDraft[side].items || [];
  const next = idx + delta;
  if (next < 0 || next >= arr.length) return;
  const [m] = arr.splice(idx, 1);
  arr.splice(next, 0, m);
  renderSplitZoneConfig(side);
}

function removeSplitSeriesItem(side, idx) {
  (SplitModalDraft[side].items || []).splice(idx, 1);
  renderSplitZoneConfig(side);
}

function describeSplitZoneShort(z) {
  if (!z || typeof z !== 'object') return 'Boş';
  if (z.type === 'dining') return `Yemek Menüsü (${z.daysCount || 4} gün)`;
  if (z.type === 'seminar') {
    const sp = (AppState.seminarPrograms || []).find(p => p.id === z.seminarId);
    return sp ? `Seminer: ${sp.title}` : `Seminer (${z.daysCount || 3} gün)`;
  }
  if (z.type === 'daily_series') {
    const cnt = Array.isArray(z.items) ? z.items.length : 0;
    const fld = z.folder ? `"${z.folder}"` : 'Seri';
    const todayIso = typeof getLocalTodayIso === 'function' ? getLocalTodayIso() : '';
    const todayItem = (typeof resolveDailySeriesItemForAdminDate === 'function' && todayIso)
      ? resolveDailySeriesItemForAdminDate(z, todayIso)
      : null;
    const todayPart = todayItem ? `, bugün: ${todayItem.fileName || todayItem.title || ''}` : '';
    return `Günlük Seri ${fld} (${cnt} dosya${todayPart})`;
  }
  if (z.type === 'media') {
    const fname = String(z.mediaUrl || '').split('/').pop().split('?')[0] || (z.mediaType === 'image' ? 'Görsel' : 'Video');
    return `${z.mediaType === 'image' ? 'Görsel' : 'Video'}: ${decodeURIComponent(fname)}`;
  }
  if (z.type === 'announcement') return `Duyuru: ${z.annTitle || 'Kurumsal'}`;
  return z.type || 'Bölge';
}

function describeSplitSlideSummary(slide) {
  if (!slide) return '';
  const sc = slide.splitConfig || {};
  const parts = [];
  if (slide.type === 'split_screen') {
    parts.push(`Sol: ${describeSplitZoneShort(sc.left)}`);
    parts.push(`Sağ: ${describeSplitZoneShort(sc.right)}`);
  } else if (slide.url) {
    const fname = String(slide.url).split('/').pop().split('?')[0];
    if (fname) parts.push(decodeURIComponent(fname));
  }
  const sm = slide.scheduleMode || 'always';
  if (sm === 'single_date' && slide.startDate) {
    parts.push(`Tarih: ${typeof formatIsoTr === 'function' ? formatIsoTr(slide.startDate) : slide.startDate}`);
  } else if (sm === 'date_range' && slide.startDate) {
    const sTr = typeof formatIsoTr === 'function' ? formatIsoTr(slide.startDate) : slide.startDate;
    const eTr = typeof formatIsoTr === 'function' ? formatIsoTr(slide.endDate || slide.startDate) : (slide.endDate || slide.startDate);
    parts.push(`Aralık: ${sTr} – ${eTr}`);
  } else {
    parts.push('Her Gün');
  }
  return parts.join(' • ');
}

async function saveSplitSlideFromModal() {
  let title = document.getElementById('splitTitleInp').value.trim();
  const targetScreen = document.getElementById('splitTargetScreenSel').value || 'ALL';
  const ratio = document.getElementById('splitRatioSel').value || '70/30';
  const durationSeconds = Math.max(5, parseInt(document.getElementById('splitDurationInp').value, 10) || 25);
  const waitForEnd = document.getElementById('splitWaitForVideoEndChk').checked;
  const frameless = document.getElementById('splitFramelessChk').checked;
  const scheduleMode = document.getElementById('splitScheduleModeSel')?.value || 'always';
  const rawStart = document.getElementById('splitStartDateInp')?.value || '';
  const rawEnd = document.getElementById('splitEndDateInp')?.value || rawStart;
  const startDate = scheduleMode === 'always' ? '' : rawStart;
  const endDate = scheduleMode === 'always' ? '' : (scheduleMode === 'single_date' ? rawStart : rawEnd);
  const effectiveSeriesStart = rawStart || getDefaultTomorrowIso();
  SplitModalDraft.left.startDate = effectiveSeriesStart;
  SplitModalDraft.right.startDate = effectiveSeriesStart;
  const editId = document.getElementById('splitEditSlideId').value;

  if (!title || title === 'Bölünmüş Ekran — Menü & Dikey Yayın') {
    const lShort = describeSplitZoneShort(SplitModalDraft.left).split('(')[0].trim();
    const rShort = describeSplitZoneShort(SplitModalDraft.right).split(',')[0].trim();
    title = `${lShort} + ${rShort}`;
  }

  const slideObj = {
    id: editId || ('split_' + Date.now()),
    title,
    type: 'split_screen',
    url: '',
    html: '',
    streamId: '',
    durationSeconds,
    waitForEnd,
    frameless,
    targetScreen,
    isActive: true,
    scheduleMode,
    startDate,
    endDate,
    splitConfig: {
      ratio,
      left: JSON.parse(JSON.stringify(SplitModalDraft.left)),
      right: JSON.parse(JSON.stringify(SplitModalDraft.right))
    }
  };

  if (editId) {
    const idx = AppState.slides.findIndex(s => s.id === editId);
    if (idx >= 0) AppState.slides[idx] = { ...AppState.slides[idx], ...slideObj };
    else AppState.slides.push(slideObj);
  } else {
    AppState.slides.push(slideObj);
  }

  closeModal('splitSlideModal');
  renderSlidesList();
  if (typeof renderDevicePlaylistOrderList === 'function') renderDevicePlaylistOrderList();
  await pushFullDiningConfig(true);
  showToast('Bölünmüş ekran slaytı kaydedildi ve ekranlara yayınlandı.', 'success');
}

// ============================================================================
// 2. KLASÖRDEN GÜNLÜK SERİ DAĞITICI (TEKİL SLAYT TAKVİMİNE 90 GÜN DAĞIT)
// ============================================================================
function openFolderSeriesModal(presetTargetScreen = '') {
  const fldSel = document.getElementById('fsFolderSel');
  if (fldSel) {
    fldSel.innerHTML = '<option value="">— Tüm Materyaller —</option>' +
      (AppState.mediaFolders || []).map(f => `<option value="${escapeHtml(f.name)}">${escapeHtml(f.name)} (${f.count || 0})</option>`).join('');
  }
  const tgtSel = document.getElementById('fsTargetScreenSel');
  if (tgtSel && typeof buildTargetScreenOptionsHtml === 'function') {
    tgtSel.innerHTML = buildTargetScreenOptionsHtml(presetTargetScreen || 'ALL');
  }
  const sdInp = document.getElementById('fsStartDateInp');
  if (sdInp && !sdInp.value) sdInp.value = getDefaultTomorrowIso();

  loadFolderSeriesPreview();
  openModal('folderSeriesModal');
}

function loadFolderSeriesPreview() {
  const folder = document.getElementById('fsFolderSel')?.value || '';
  const sortOrder = document.getElementById('fsSortOrderSel')?.value || 'natural_asc';
  folderSeriesDraftItems = sortMediaItemsList(getFilesInMediaFolder(folder), sortOrder)
    .map(f => ({ url: f.url, fileName: f.fileName, fileType: f.fileType }));
  renderFolderSeriesPreviewList();
}

function applyFolderSeriesSort() {
  const sortOrder = document.getElementById('fsSortOrderSel')?.value || 'natural_asc';
  folderSeriesDraftItems = sortMediaItemsList(folderSeriesDraftItems, sortOrder);
  renderFolderSeriesPreviewList();
}

function reverseFolderSeriesItems() {
  folderSeriesDraftItems.reverse();
  renderFolderSeriesPreviewList();
}

function moveFolderSeriesDraftItem(idx, delta) {
  const next = idx + delta;
  if (next < 0 || next >= folderSeriesDraftItems.length) return;
  const [m] = folderSeriesDraftItems.splice(idx, 1);
  folderSeriesDraftItems.splice(next, 0, m);
  renderFolderSeriesPreviewList();
}

function removeFolderSeriesDraftItem(idx) {
  folderSeriesDraftItems.splice(idx, 1);
  renderFolderSeriesPreviewList();
}

function renderFolderSeriesPreviewList() {
  const box = document.getElementById('fsPreviewList');
  const cnt = document.getElementById('fsCountLabel');
  const startIso = document.getElementById('fsStartDateInp')?.value || getDefaultTomorrowIso();
  if (cnt) cnt.textContent = String(folderSeriesDraftItems.length);
  if (!box) return;

  if (folderSeriesDraftItems.length === 0) {
    box.innerHTML = '<div class="card-sub">Bu klasörde dosya bulunmuyor. Önce Materyal ve Klasörler sekmesinden dosyaları yükleyin.</div>';
    return;
  }

  box.innerHTML = folderSeriesDraftItems.map((it, idx) => {
    const dtIso = typeof addDaysToIso === 'function' ? addDaysToIso(startIso, idx) : startIso;
    const dtLbl = typeof formatIsoTr === 'function' ? formatIsoTr(dtIso, true) : dtIso;
    return `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:5px 8px; border:1px solid var(--border); border-radius:6px; background:var(--bg-card); font-size:12px;">
        <span class="badge badge-primary" style="flex-shrink:0;">${escapeHtml(dtLbl)}</span>
        <span style="flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(it.fileName)}">${it.fileType === 'video' ? '🎬 ' : '🖼 '}${escapeHtml(it.fileName)}</span>
        <span style="display:flex; gap:3px; flex-shrink:0;">
          <button type="button" class="btn btn-secondary btn-sm" style="padding:1px 6px;" onclick="moveFolderSeriesDraftItem(${idx}, -1)">↑</button>
          <button type="button" class="btn btn-secondary btn-sm" style="padding:1px 6px;" onclick="moveFolderSeriesDraftItem(${idx}, 1)">↓</button>
          <button type="button" class="btn btn-danger btn-sm" style="padding:1px 6px;" onclick="removeFolderSeriesDraftItem(${idx})">✕</button>
        </span>
      </div>`;
  }).join('');
}

async function submitFolderSeriesToSlides() {
  if (folderSeriesDraftItems.length === 0) {
    showToast('Dağıtılacak dosya bulunmuyor.', 'error');
    return;
  }
  const startIso = document.getElementById('fsStartDateInp')?.value || getDefaultTomorrowIso();
  const targetScreen = document.getElementById('fsTargetScreenSel')?.value || 'ALL';
  const durationSeconds = Math.max(5, parseInt(document.getElementById('fsDurationInp')?.value, 10) || 20);
  const blurBg = !!document.getElementById('fsBlurBgChk')?.checked;
  const waitForEnd = !!document.getElementById('fsWaitEndChk')?.checked;
  const frameless = !!document.getElementById('fsFramelessChk')?.checked;

  const seriesGroupId = 'sergrp_' + Date.now();
  const folderLabel = document.getElementById('fsFolderSel')?.value || 'Günlük Seri';
  folderSeriesDraftItems.forEach((it, idx) => {
    const dtIso = typeof addDaysToIso === 'function' ? addDaysToIso(startIso, idx) : startIso;
    AppState.slides.push({
      id: 'sl_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).slice(2, 5),
      seriesGroupId,
      seriesGroupTitle: folderLabel,
      title: (it.fileName || `Gün ${idx + 1}`).replace(/\.[^/.]+$/, ''),
      type: it.fileType === 'video' ? 'video' : 'image',
      url: it.url,
      html: '',
      streamId: '',
      durationSeconds,
      waitForEnd: it.fileType === 'video' ? waitForEnd : false,
      blurBg,
      frameless,
      targetScreen,
      isActive: true,
      scheduleMode: 'single_date',
      startDate: dtIso,
      endDate: dtIso
    });
  });

  closeModal('folderSeriesModal');
  renderSlidesList();
  await pushFullDiningConfig(true);
  showToast(`${folderSeriesDraftItems.length} günlük seri başarıyla Slayt Takvimine dağıtıldı ve yayınlandı!`, 'success');
}

// ============================================================================
// 3. AYLIK SLAYT YAYIN TAKVİMİ VE GÜN ÖNİZLEME PANELİ
// ============================================================================
const SlideCalState = {
  year: new Date().getFullYear(),
  month: new Date().getMonth(), // 0..11
  selectedIso: typeof getLocalTodayIso === 'function' ? getLocalTodayIso() : new Date().toISOString().slice(0, 10),
  selectedSlideId: null
};

function toggleSlidesCalendarPanel() {
  const sec = document.getElementById('slidesCalendarSection');
  if (!sec) return;
  const hidden = sec.style.display === 'none';
  sec.style.display = hidden ? 'block' : 'none';
  if (hidden) renderSlideCalendar();
}

function changeSlideCalMonth(delta) {
  SlideCalState.month += delta;
  if (SlideCalState.month < 0) { SlideCalState.month = 11; SlideCalState.year--; }
  if (SlideCalState.month > 11) { SlideCalState.month = 0; SlideCalState.year++; }
  renderSlideCalendar();
}

function getActiveSlidesOnCalendarDate(isoDate) {
  return (AppState.slides || []).filter(s => {
    if (s.isActive === false) return false;
    if (typeof isSlideActiveOnDate === 'function') return isSlideActiveOnDate(s, isoDate);
    const mode = s.scheduleMode || 'always';
    if (mode === 'always') return true;
    if (mode === 'single_date') return s.startDate === isoDate;
    if (mode === 'date_range') {
      if (s.startDate && isoDate < s.startDate) return false;
      if (s.endDate && isoDate > s.endDate) return false;
      return true;
    }
    return true;
  });
}

function getScheduledSpecificSlidesOnDate(isoDate) {
  return getActiveSlidesOnCalendarDate(isoDate).filter(s => (s.scheduleMode || 'always') !== 'always' || s.type === 'split_screen');
}

function resolveDailySeriesItemForAdminDate(zoneCfg, isoDate) {
  const items = Array.isArray(zoneCfg?.items) ? zoneCfg.items : [];
  if (items.length === 0) return null;
  const startIso = zoneCfg.startDate || isoDate;
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ty, tm, td] = isoDate.split('-').map(Number);
  const startUtc = Date.UTC(sy, (sm || 1) - 1, sd || 1);
  const targetUtc = Date.UTC(ty, (tm || 1) - 1, td || 1);
  const diffDays = Math.floor((targetUtc - startUtc) / 86400000);
  if (diffDays < 0 || diffDays >= items.length) return null;
  return { item: items[diffDays], dayIndex: diffDays + 1, total: items.length };
}

function renderSlideCalendar() {
  const grid = document.getElementById('slideCalendarDaysGrid');
  const titleEl = document.getElementById('slideCalMonthTitle');
  if (!grid || !titleEl) return;

  const monthsTr = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  titleEl.textContent = `${monthsTr[SlideCalState.month]} ${SlideCalState.year}`;

  const firstDay = new Date(SlideCalState.year, SlideCalState.month, 1);
  const daysInMonth = new Date(SlideCalState.year, SlideCalState.month + 1, 0).getDate();
  const startOffset = (firstDay.getDay() + 6) % 7; // Pzt=0..Paz=6
  const todayIso = typeof getLocalTodayIso === 'function' ? getLocalTodayIso() : '';

  let html = '';
  for (let i = 0; i < startOffset; i++) {
    html += '<div class="cal-day empty"></div>';
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${SlideCalState.year}-${String(SlideCalState.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const specific = getScheduledSpecificSlidesOnDate(iso);
    const isToday = iso === todayIso;
    const isSel = iso === SlideCalState.selectedIso;
    html += `
      <button type="button" class="cal-day ${isToday ? 'today' : ''} ${isSel ? 'selected' : ''}" onclick="selectSlideCalendarDate('${iso}')" title="${iso} — ${specific.length} tarihli/özel slayt">
        <span>${d}</span>
        <div class="cal-dots">
          ${specific.length > 0 ? `<span class="cal-dot l"></span><span style="font-size:9px; font-weight:700; color:var(--primary);">${specific.length}</span>` : ''}
        </div>
      </button>`;
  }

  grid.innerHTML = html;
  renderSlideCalendarDayDetail();
}

function selectSlideCalendarDate(iso) {
  if (!iso) return;
  SlideCalState.selectedIso = iso;
  const [y, m] = iso.split('-').map(Number);
  if (y && m) {
    SlideCalState.year = y;
    SlideCalState.month = m - 1;
  }
  SlideCalState.selectedSlideId = null;
  renderSlideCalendar();
}

function renderSlideCalendarDayDetail() {
  const iso = SlideCalState.selectedIso;
  const titleEl = document.getElementById('slideCalSelectedDateTitle');
  const subEl = document.getElementById('slideCalSelectedDateSub');
  const listEl = document.getElementById('slideCalDayItemsList');
  const prevBox = document.getElementById('slideCalPreviewBox');
  if (!listEl || !prevBox) return;

  const formatted = typeof formatIsoTr === 'function' ? formatIsoTr(iso, true) : iso;
  if (titleEl) titleEl.textContent = `${formatted} — Yayınlanacak Slaytlar`;

  const daySlides = getActiveSlidesOnCalendarDate(iso);
  if (subEl) subEl.textContent = `Bu tarihte toplam ${daySlides.length} aktif slayt yayında olacak.`;

  if (daySlides.length === 0) {
    listEl.innerHTML = '<div class="card-sub" style="padding:12px;">Bu tarih için planlanmış slayt bulunmuyor.</div>';
    prevBox.innerHTML = '<div class="card-sub" style="padding:16px; text-align:center;">Bu günde aktif slayt yok.</div>';
    return;
  }

  if (!SlideCalState.selectedSlideId || !daySlides.some(s => s.id === SlideCalState.selectedSlideId)) {
    // Öncelik tarihli/bölünmüş slaytta olsun
    const pref = daySlides.find(s => (s.scheduleMode || 'always') !== 'always' || s.type === 'split_screen') || daySlides[0];
    SlideCalState.selectedSlideId = pref.id;
  }

  listEl.innerHTML = daySlides.map(s => {
    const isSel = s.id === SlideCalState.selectedSlideId;
    let extraInfo = '';
    if (s.type === 'split_screen' && s.splitConfig) {
      const rSer = s.splitConfig.right?.type === 'daily_series' ? resolveDailySeriesItemForAdminDate(s.splitConfig.right, iso) : null;
      const lSer = s.splitConfig.left?.type === 'daily_series' ? resolveDailySeriesItemForAdminDate(s.splitConfig.left, iso) : null;
      const hit = rSer || lSer;
      if (hit) extraInfo = ` • Gün ${hit.dayIndex}/${hit.total}: ${hit.item.fileName}`;
    }
    const modeLbl = (s.scheduleMode || 'always') === 'always' ? 'Her Gün' : (s.scheduleMode === 'single_date' ? 'Tek Tarih' : 'Aralık');
    return `
      <div onclick="previewSlideForCalendarDate('${escapeHtml(s.id)}')"
           style="padding:8px 10px; border-radius:7px; cursor:pointer; border:1.5px solid ${isSel ? 'var(--primary)' : 'var(--border)'}; background:${isSel ? 'var(--primary-soft)' : 'var(--bg-subtle)'};">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
          <strong style="font-size:12.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(s.title)}</strong>
          <span class="badge" style="font-size:10px; flex-shrink:0;">${modeLbl}</span>
        </div>
        <div class="card-sub" style="font-size:11px; margin-top:2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
          ${escapeHtml(s.targetScreen || 'ALL')} • ${s.durationSeconds || 15} sn${escapeHtml(extraInfo)}
        </div>
      </div>`;
  }).join('');

  renderSlideCalendarPreviewBox();
}

function previewSlideForCalendarDate(slideId) {
  SlideCalState.selectedSlideId = slideId;
  renderSlideCalendarDayDetail();
}

function renderSlideCalendarPreviewBox() {
  const prevBox = document.getElementById('slideCalPreviewBox');
  if (!prevBox) return;
  const iso = SlideCalState.selectedIso;
  const s = (AppState.slides || []).find(x => x.id === SlideCalState.selectedSlideId);
  if (!s) return;

  if (s.type === 'image' && s.url) {
    prevBox.innerHTML = `<img src="${escapeHtml(s.url)}" alt="" style="width:100%; height:100%; object-fit:contain;">`;
    return;
  }
  if (s.type === 'video' && s.url) {
    prevBox.innerHTML = `<video src="${escapeHtml(s.url)}" controls muted playsinline style="width:100%; height:100%; object-fit:contain;"></video>`;
    return;
  }
  if (s.type === 'split_screen' && s.splitConfig) {
    const renderMiniZone = (z) => {
      if (!z) return '';
      if (z.type === 'dining') return `<div style="padding:12px; text-align:center; color:#e2e8f0; font-size:12px;">🍽<br><strong>Yemek Menüsü</strong><br>(${z.daysCount || 4} Gün)</div>`;
      if (z.type === 'seminar') return `<div style="padding:12px; text-align:center; color:#e2e8f0; font-size:12px;">📅<br><strong>Seminer</strong><br>(${z.daysCount || 'Tümü'} Gün)</div>`;
      if (z.type === 'daily_series') {
        const hit = resolveDailySeriesItemForAdminDate(z, iso);
        if (!hit || !hit.item?.url) return `<div style="padding:10px; text-align:center; color:#94a3b8; font-size:11px;">Bu tarih seride yok</div>`;
        const isVid = hit.item.fileType === 'video' || /\.(mp4|webm|mkv)$/i.test(hit.item.url);
        return isVid
          ? `<video src="${escapeHtml(hit.item.url)}" controls muted playsinline style="width:100%; height:100%; object-fit:contain; background:#000;"></video>`
          : `<img src="${escapeHtml(hit.item.url)}" alt="" style="width:100%; height:100%; object-fit:contain; background:#000;">`;
      }
      if (z.type === 'media' && z.mediaUrl) {
        return z.mediaType === 'video'
          ? `<video src="${escapeHtml(z.mediaUrl)}" controls muted playsinline style="width:100%; height:100%; object-fit:contain;"></video>`
          : `<img src="${escapeHtml(z.mediaUrl)}" alt="" style="width:100%; height:100%; object-fit:contain;">`;
      }
      return `<div style="padding:10px; text-align:center; color:#fbbf24; font-size:12px;"><strong>${escapeHtml(z.annTitle || 'Duyuru')}</strong></div>`;
    };
    prevBox.innerHTML = `
      <div style="display:flex; gap:6px; width:100%; height:100%; padding:6px; background:#0b1124;">
        <div style="flex:1; min-width:0; border:1px solid rgba(255,255,255,0.12); border-radius:6px; display:flex; align-items:center; justify-content:center; overflow:hidden; background:#111936;">
          ${renderMiniZone(s.splitConfig.left)}
        </div>
        <div style="flex:0 0 auto; height:100%; aspect-ratio:9/16; max-width:42%; border:1px solid rgba(56,189,248,0.35); border-radius:6px; display:flex; align-items:center; justify-content:center; overflow:hidden; background:#000;">
          ${renderMiniZone(s.splitConfig.right)}
        </div>
      </div>`;
    return;
  }

  prevBox.innerHTML = `<div style="padding:16px; text-align:center; color:#cbd5e1;"><strong>${escapeHtml(s.title)}</strong><div class="card-sub" style="margin-top:4px;">Tür: ${escapeHtml(s.type)}</div></div>`;
}

function filterSlidesListByCalendarDate() {
  if (typeof setSlideDateFilter === 'function') {
    const inp = document.getElementById('slideDateFilterInput');
    if (inp) inp.value = SlideCalState.selectedIso;
    setSlideDateFilter(SlideCalState.selectedIso);
  }
}
