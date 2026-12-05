// KDYS Yönetim Paneli — Tarih Bazlı Sınırsız Slayt Takvimi
// Özellikler: Sınırsız slayt, her slayta ayrı süre ve tarih, 30+ toplu ardışık tarih dağıtma,
// sürükle-bırak sıralama, tarih takası, canlı yayın & web/embed slaytları.

let activeSlideFilter = 'all';
let activeSlideDateFilter = '';
let draggedSlideId = null;

function isSlideActiveOnDate(slide, isoDate) {
  if (!slide || slide.isActive === false) return false;
  const mode = slide.scheduleMode || 'always';
  if (mode === 'always') return true;
  if (mode === 'single_date') {
    return !!slide.startDate && slide.startDate === isoDate;
  }
  if (mode === 'date_range') {
    const startOk = !slide.startDate || isoDate >= slide.startDate;
    const endOk = !slide.endDate || isoDate <= slide.endDate;
    return startOk && endOk;
  }
  return true;
}

function getTodayActiveSlidesCount() {
  const today = getLocalTodayIso();
  return (AppState.slides || []).filter(s => isSlideActiveOnDate(s, today)).length;
}

function setSlideFilter(filterKey) {
  activeSlideFilter = filterKey;
  ['All', 'Today', 'Scheduled', 'Always'].forEach(k => {
    const el = document.getElementById('slideFilter' + k);
    if (el) el.classList.toggle('active', k.toLowerCase() === filterKey);
  });
  renderSlidesList();
}

function setSlideDateFilter(isoVal) {
  activeSlideDateFilter = isoVal || '';
  const clearBtn = document.getElementById('clearSlideDateFilterBtn');
  if (clearBtn) clearBtn.style.display = activeSlideDateFilter ? 'inline-flex' : 'none';
  renderSlidesList();
}

function clearSlideDateFilter() {
  activeSlideDateFilter = '';
  const inp = document.getElementById('slideDateFilterInput');
  if (inp) inp.value = '';
  const clearBtn = document.getElementById('clearSlideDateFilterBtn');
  if (clearBtn) clearBtn.style.display = 'none';
  renderSlidesList();
}

function getFilteredSlides() {
  const today = getLocalTodayIso();
  return (AppState.slides || []).filter(s => {
    if (activeSlideDateFilter) {
      return isSlideActiveOnDate(s, activeSlideDateFilter);
    }
    if (activeSlideFilter === 'today') return isSlideActiveOnDate(s, today);
    if (activeSlideFilter === 'scheduled') return (s.scheduleMode === 'single_date' || s.scheduleMode === 'date_range');
    if (activeSlideFilter === 'always') return (!s.scheduleMode || s.scheduleMode === 'always');
    return true;
  });
}

function renderSlidesList() {
  const container = document.getElementById('slidesContainer');
  const countBadge = document.getElementById('navSlideCount');
  if (countBadge) countBadge.textContent = String((AppState.slides || []).length);
  if (!container) return;

  const list = getFilteredSlides();
  const today = getLocalTodayIso();

  if (list.length === 0) {
    container.innerHTML = `
      <div class="card" style="text-align:center; padding:34px 20px;">
        <p style="font-weight:600; margin-bottom:6px;">Bu görünümde slayt bulunmuyor</p>
        <p class="card-sub" style="margin-bottom:14px;">Yeni afiş, video, web içeriği veya canlı ekran yayını slaytı ekleyebilirsiniz.</p>
        <button class="btn btn-primary" onclick="openBulkSlideModal()">+ Çoklu Slayt Ekle</button>
      </div>
    `;
    return;
  }

  container.innerHTML = list.map((s, visIdx) => {
    const realIdx = AppState.slides.findIndex(x => x.id === s.id);
    const activeToday = isSlideActiveOnDate(s, today);
    const mode = s.scheduleMode || 'always';

    let thumbHtml = '<span>Slayt</span>';
    if (s.type === 'image' && s.url) {
      thumbHtml = `<img src="${escapeHtml(s.url)}" alt="">`;
    } else if (s.type === 'video' && s.url) {
      thumbHtml = `<video src="${escapeHtml(s.url)}" muted></video>`;
    } else if (s.type === 'livestream') {
      thumbHtml = `<span style="color:var(--danger); font-weight:700;">CANLI</span>`;
    } else if (s.type === 'embed') {
      thumbHtml = `<span style="color:var(--primary);">WEB</span>`;
    }

    const typeLabels = {
      image: 'Görsel',
      video: 'Video',
      embed: 'Web / Embed',
      livestream: `Canlı Kanal (${s.streamId || 'canli-1'})`
    };

    const statusBadge = s.isActive === false
      ? '<span class="badge">Pasif</span>'
      : (activeToday
          ? '<span class="badge badge-success">Bugün Yayında</span>'
          : (s.startDate && s.startDate < today
              ? '<span class="badge">Süresi Geçti</span>'
              : '<span class="badge badge-accent">Planlandı</span>'));

    return `
      <div class="slide-row ${s.isActive === false ? 'inactive' : ''}"
           draggable="true"
           ondragstart="onSlideDragStart(event, '${s.id}')"
           ondragover="onSlideDragOver(event)"
           ondrop="onSlideDrop(event, '${s.id}')"
           ondragend="onSlideDragEnd(event)">
        <div class="drag-handle" title="Sıralamak için sürükleyin">⋮⋮</div>
        <div class="slide-thumb">${thumbHtml}</div>
        <div style="min-width:0;">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span class="badge badge-primary">#${realIdx + 1}</span>
            <input type="text" class="input" value="${escapeHtml(s.title)}"
                   style="width:230px; padding:4px 8px; font-weight:600; font-size:13px;"
                   onchange="updateSlideField('${s.id}', 'title', this.value)">
            <span class="badge">${escapeHtml(typeLabels[s.type] || s.type)}</span>
            ${statusBadge}
          </div>

          <div class="slide-controls-inline">
            <label style="font-size:12px; color:var(--text-muted);">Yayın:</label>
            <select class="select" style="width:142px; padding:4px 7px; font-size:12px;"
                    onchange="updateSlideScheduleMode('${s.id}', this.value)">
              <option value="always" ${mode === 'always' ? 'selected' : ''}>Her Gün</option>
              <option value="single_date" ${mode === 'single_date' ? 'selected' : ''}>Tek Tarih</option>
              <option value="date_range" ${mode === 'date_range' ? 'selected' : ''}>Tarih Aralığı</option>
            </select>

            ${mode === 'single_date' ? `
              <input type="date" class="input" value="${escapeHtml(s.startDate || today)}"
                     style="width:142px; padding:4px 7px; font-size:12px;"
                     onchange="updateSlideDateSingle('${s.id}', this.value)">
            ` : ''}

            ${mode === 'date_range' ? `
              <input type="date" class="input" value="${escapeHtml(s.startDate || today)}"
                     style="width:136px; padding:4px 7px; font-size:12px;"
                     onchange="updateSlideField('${s.id}', 'startDate', this.value)">
              <span class="card-sub">—</span>
              <input type="date" class="input" value="${escapeHtml(s.endDate || today)}"
                     style="width:136px; padding:4px 7px; font-size:12px;"
                     onchange="updateSlideField('${s.id}', 'endDate', this.value)">
            ` : ''}

            <label style="font-size:12px; color:var(--text-muted); margin-left:4px;">Süre (sn):</label>
            <input type="number" class="input" min="3" max="3600" value="${Number(s.durationSeconds) || 15}"
                   style="width:68px; padding:4px 7px; font-size:12px; text-align:center;"
                   onchange="updateSlideField('${s.id}', 'durationSeconds', Math.max(3, parseInt(this.value,10)||15))">
          </div>
        </div>

        <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; justify-content:flex-end;">
          <button class="btn btn-secondary btn-sm" onclick="moveSlide(${realIdx}, -1)" title="Yukarı taşı">↑</button>
          <button class="btn btn-secondary btn-sm" onclick="moveSlide(${realIdx}, 1)" title="Aşağı taşı">↓</button>
          ${s.scheduleMode === 'single_date' && realIdx < AppState.slides.length - 1 && AppState.slides[realIdx + 1]?.scheduleMode === 'single_date'
            ? `<button class="btn btn-soft btn-sm" onclick="swapSlideDates(${realIdx}, ${realIdx + 1})" title="Alttaki slaytla tarihleri takas et">Tarih Takas</button>`
            : ''}
          ${s.type === 'image' && s.url
            ? `<button class="btn btn-secondary btn-sm" onclick="openSlideInStudio('${s.id}')">Düzenle</button>`
            : ''}
          <button class="btn btn-secondary btn-sm" onclick="toggleSlideActive('${s.id}')">${s.isActive === false ? 'Aktif Et' : 'Pasif Yap'}</button>
          <button class="btn btn-danger btn-sm" onclick="deleteSlide('${s.id}')">Sil</button>
        </div>
      </div>
    `;
  }).join('');
}

// ============================================================================
// SLAYT ALAN GÜNCELLEME, SIRALAMA & SÜRÜKLE-BIRAK
// ============================================================================
function updateSlideField(id, field, val) {
  const s = AppState.slides.find(x => x.id === id);
  if (!s) return;
  s[field] = val;
  renderSlidesList();
}

function updateSlideScheduleMode(id, mode) {
  const s = AppState.slides.find(x => x.id === id);
  if (!s) return;
  s.scheduleMode = mode;
  if (mode === 'single_date') {
    const d = s.startDate || getLocalTodayIso();
    s.startDate = d;
    s.endDate = d;
  } else if (mode === 'date_range') {
    const d = s.startDate || getLocalTodayIso();
    s.startDate = d;
    s.endDate = s.endDate && s.endDate >= d ? s.endDate : addDaysToIso(d, 7);
  } else {
    s.startDate = '';
    s.endDate = '';
  }
  renderSlidesList();
}

function updateSlideDateSingle(id, isoDate) {
  const s = AppState.slides.find(x => x.id === id);
  if (!s) return;
  s.startDate = isoDate;
  s.endDate = isoDate;
  renderSlidesList();
}

function moveSlide(idx, delta) {
  const target = idx + delta;
  if (target < 0 || target >= AppState.slides.length) return;
  const item = AppState.slides.splice(idx, 1)[0];
  AppState.slides.splice(target, 0, item);
  renderSlidesList();
}

function swapSlideDates(idxA, idxB) {
  const a = AppState.slides[idxA];
  const b = AppState.slides[idxB];
  if (!a || !b) return;
  const tmpStart = a.startDate;
  const tmpEnd = a.endDate;
  a.startDate = b.startDate;
  a.endDate = b.endDate;
  b.startDate = tmpStart;
  b.endDate = tmpEnd;
  AppState.slides[idxA] = b;
  AppState.slides[idxB] = a;
  renderSlidesList();
  showToast('İki slaytın tarihleri ve yerleri değiştirildi.', 'success');
}

function onSlideDragStart(e, id) {
  draggedSlideId = id;
  e.currentTarget.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
}

function onSlideDragOver(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
}

function onSlideDrop(e, targetId) {
  e.preventDefault();
  if (!draggedSlideId || draggedSlideId === targetId) return;
  const fromIdx = AppState.slides.findIndex(x => x.id === draggedSlideId);
  const toIdx = AppState.slides.findIndex(x => x.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return;

  const moved = AppState.slides.splice(fromIdx, 1)[0];
  AppState.slides.splice(toIdx, 0, moved);
  renderSlidesList();
}

function onSlideDragEnd(e) {
  draggedSlideId = null;
  document.querySelectorAll('.slide-row.dragging').forEach(el => el.classList.remove('dragging'));
}

function toggleSlideActive(id) {
  const s = AppState.slides.find(x => x.id === id);
  if (!s) return;
  s.isActive = s.isActive === false;
  renderSlidesList();
}

function deleteSlide(id) {
  if (!confirm('Bu slaytı listeden kaldırmak istediğinize emin misiniz?')) return;
  AppState.slides = AppState.slides.filter(x => x.id !== id);
  renderSlidesList();
}

function applyDurationToAllSlides() {
  const dur = Math.max(3, parseInt(document.getElementById('bulkDurationInput')?.value, 10) || 15);
  AppState.slides.forEach(s => { s.durationSeconds = dur; });
  renderSlidesList();
  showToast(`Tüm slaytların süresi ${dur} saniye yapıldı. Yayınlamak için "Değişiklikleri Yayınla"ya tıklayın.`, 'info');
}

function sortSlidesByDate() {
  AppState.slides.sort((a, b) => {
    const da = a.startDate || '9999-12-31';
    const db = b.startDate || '9999-12-31';
    return da.localeCompare(db);
  });
  renderSlidesList();
  showToast('Slaytlar tarihe göre sıralandı.', 'info');
}

async function saveSlidesToServer() {
  await pushFullDiningConfig(false);
}

// ============================================================================
// TOPLU ÇOKLU SLAYT EKLEME VE GÜNLERE ARDIŞIK DAĞITMA (30+ GÜN RAMAZAN VB.)
// ============================================================================
function openBulkSlideModal() {
  document.getElementById('bulkSlideFilesInput').value = '';
  document.getElementById('bulkStartDate').value = getLocalTodayIso();
  document.getElementById('bulkEndDate').value = addDaysToIso(getLocalTodayIso(), 29);
  document.getElementById('bulkSlideDuration').value = document.getElementById('cfgSlideInterval')?.value || 15;
  document.getElementById('bulkTitlePrefix').value = '';
  document.getElementById('bulkUploadProgress').textContent = '';
  toggleBulkDateFields();
  openModal('bulkSlideModal');
}

function toggleBulkDateFields() {
  const strat = document.getElementById('bulkScheduleStrategy').value;
  document.getElementById('bulkDateFieldsRow').style.display = strat === 'always' ? 'none' : 'grid';
  document.getElementById('bulkEndDateField').style.display = strat === 'date_range' ? 'block' : 'none';
}

async function submitBulkSlides() {
  const input = document.getElementById('bulkSlideFilesInput');
  if (!input.files || input.files.length === 0) {
    showToast('Lütfen en az bir görsel veya video seçin.', 'error');
    return;
  }

  // Dosya adlarını doğal sayısal sırayla sırala (1.jpg, 2.jpg, ..., 10.jpg, ..., 30.jpg)
  const files = Array.from(input.files).sort((a, b) =>
    a.name.localeCompare(b.name, 'tr', { numeric: true, sensitivity: 'base' })
  );

  const strategy = document.getElementById('bulkScheduleStrategy').value;
  const startDate = document.getElementById('bulkStartDate').value || getLocalTodayIso();
  const endDate = document.getElementById('bulkEndDate').value || startDate;
  const duration = Math.max(3, parseInt(document.getElementById('bulkSlideDuration').value, 10) || 15);
  const prefix = (document.getElementById('bulkTitlePrefix').value || '').trim();

  const btn = document.getElementById('bulkUploadSubmitBtn');
  const prog = document.getElementById('bulkUploadProgress');
  btn.disabled = true;

  let uploadedCount = 0;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    prog.textContent = `Yükleniyor: ${i + 1} / ${files.length} (${file.name})`;

    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await fetch(`${apiBase}/api/mediacenter/upload`, { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok && data.success && data.url) {
        let scheduleMode = 'always';
        let sDate = '';
        let eDate = '';

        if (strategy === 'sequential') {
          scheduleMode = 'single_date';
          sDate = addDaysToIso(startDate, i);
          eDate = sDate;
        } else if (strategy === 'same_date') {
          scheduleMode = 'single_date';
          sDate = startDate;
          eDate = startDate;
        } else if (strategy === 'date_range') {
          scheduleMode = 'date_range';
          sDate = startDate;
          eDate = endDate;
        }

        const baseName = file.name.replace(/\.[^/.]+$/, '');
        const title = prefix ? `${prefix} — ${i + 1}. Gün (${baseName})` : baseName;

        AppState.slides.push({
          id: 'sl_' + Date.now() + '_' + i + '_' + Math.floor(Math.random() * 1000),
          title,
          type: data.fileType === 'video' ? 'video' : 'image',
          url: data.url,
          html: '',
          streamId: '',
          durationSeconds: duration,
          isActive: true,
          scheduleMode,
          startDate: sDate,
          endDate: eDate
        });
        uploadedCount++;
      }
    } catch (e) {}
  }

  btn.disabled = false;
  prog.textContent = '';
  closeModal('bulkSlideModal');

  if (uploadedCount > 0) {
    renderSlidesList();
    await pushFullDiningConfig(true);
    showToast(`${uploadedCount} slayt takvime eklendi ve yayına alındı.`, 'success');
  } else {
    showToast('Dosyalar yüklenemedi. Dosya formatlarını kontrol edin.', 'error');
  }
}

// ============================================================================
// CANLI YAYIN VE WEB/EMBED SLAYTI EKLEME
// ============================================================================
function openAddLiveSlideModal() {
  document.getElementById('lsTitle').value = document.getElementById('liveChannelTitle')?.value || 'Canlı Ekran Yayını';
  document.getElementById('lsChannelId').value = document.getElementById('liveChannelId')?.value || 'canli-1';
  document.getElementById('lsDuration').value = document.getElementById('liveSlideDuration')?.value || 30;
  document.getElementById('lsDate').value = '';
  openModal('liveSlideModal');
}

async function submitLiveSlideModal() {
  const title = document.getElementById('lsTitle').value.trim() || 'Canlı Ekran Yayını';
  const streamId = document.getElementById('lsChannelId').value.trim() || 'canli-1';
  const durationSeconds = Math.max(5, parseInt(document.getElementById('lsDuration').value, 10) || 30);
  const dateVal = document.getElementById('lsDate').value;

  AppState.slides.push({
    id: 'sl_live_' + Date.now(),
    title,
    type: 'livestream',
    url: '',
    html: '',
    streamId,
    durationSeconds,
    isActive: true,
    scheduleMode: dateVal ? 'single_date' : 'always',
    startDate: dateVal || '',
    endDate: dateVal || ''
  });

  closeModal('liveSlideModal');
  renderSlidesList();
  await pushFullDiningConfig(true);
  showToast(`"${title}" slayt döngüsüne eklendi (${durationSeconds} sn).`, 'success');
}

function openAddEmbedSlideModal() {
  document.getElementById('embTitle').value = '';
  document.getElementById('embCode').value = '';
  document.getElementById('embDuration').value = 25;
  document.getElementById('embDate').value = '';
  openModal('embedSlideModal');
}

async function submitEmbedSlideModal() {
  const title = document.getElementById('embTitle').value.trim() || 'Web İçeriği';
  const raw = document.getElementById('embCode').value.trim();
  const durationSeconds = Math.max(5, parseInt(document.getElementById('embDuration').value, 10) || 25);
  const dateVal = document.getElementById('embDate').value;

  if (!raw) {
    showToast('Lütfen bir web adresi veya iframe kodu girin.', 'error');
    return;
  }

  let html = raw;
  if (/^https?:\/\//i.test(raw)) {
    const embedUrl = convertToEmbeddableUrl(raw);
    html = `<iframe src="${embedUrl}" style="width:100%;height:100%;border:none;" allow="autoplay; fullscreen; encrypted-media" allowfullscreen></iframe>`;
  }

  AppState.slides.push({
    id: 'sl_emb_' + Date.now(),
    title,
    type: 'embed',
    url: '',
    html,
    streamId: '',
    durationSeconds,
    isActive: true,
    scheduleMode: dateVal ? 'single_date' : 'always',
    startDate: dateVal || '',
    endDate: dateVal || ''
  });

  closeModal('embedSlideModal');
  renderSlidesList();
  await pushFullDiningConfig(true);
  showToast(`"${title}" slayt takvimine eklendi.`, 'success');
}

function convertToEmbeddableUrl(url) {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}?autoplay=1&mute=1&rel=0`;
      if (u.pathname.startsWith('/live/')) {
        const id = u.pathname.split('/live/')[1].split('/')[0];
        return `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&rel=0`;
      }
    }
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.replace('/', '');
      if (id) return `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&rel=0`;
    }
  } catch (e) {}
  return url;
}
