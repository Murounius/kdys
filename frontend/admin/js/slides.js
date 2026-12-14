// KDYS Yönetim Paneli — Tarih Bazlı Sınırsız Slayt Takvimi
// Özellikler: Sınırsız slayt, her slayta ayrı süre ve tarih, 30+ toplu ardışık tarih dağıtma,
// sürükle-bırak sıralama, tarih takası, canlı yayın & web/embed slaytları.

let activeSlideFilter = 'all';
let activeSlideDateFilter = '';
let activeSlideScreenFilter = '';
let draggedSlideId = null;
const expandedSlideSeriesGroups = new Set();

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

function setSlideScreenFilter(val) {
  activeSlideScreenFilter = val || '';
  renderSlidesList();
}

function populateSlideScreenFilterDropdown() {
  const sel = document.getElementById('slideScreenFilterSel');
  if (!sel) return;
  const screens = (AppState.screens || []).filter(s => typeof isConferenceScreenObj === 'function' ? !isConferenceScreenObj(s) : true);
  const groups = Array.from(new Set(screens.map(s => (s.groupName || 'Genel').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'tr'));
  let html = `<option value="">Tüm Ekranlar (Süzgeç Yok)</option>`;
  groups.forEach(g => {
    const v = `GROUP:${g}`;
    html += `<option value="${escapeHtml(v)}" ${activeSlideScreenFilter === v ? 'selected' : ''}>Grup: ${escapeHtml(g)}</option>`;
  });
  screens.forEach(s => {
    html += `<option value="${escapeHtml(s.deviceCode)}" ${activeSlideScreenFilter === s.deviceCode ? 'selected' : ''}>Ekran: ${escapeHtml(s.name)}</option>`;
  });
  sel.innerHTML = html;
}

function getEffectiveScreensForSlide(slide, todayIso) {
  const screens = (AppState.screens || []).filter(s => typeof isConferenceScreenObj === 'function' ? !isConferenceScreenObj(s) : true);
  if (!slide || slide.isActive === false) return [];
  if (todayIso && !isSlideActiveOnDate(slide, todayIso)) return [];

  const orderKey = 'slide:' + (slide.id || '');
  const matched = [];
  for (const sc of screens) {
    const prof = typeof parseDeviceBehaviorProfile === 'function' ? parseDeviceBehaviorProfile(sc) : {};
    if (prof.showSlides === false) continue;
    const hidden = Array.isArray(prof.hiddenPlaylistKeys) ? prof.hiddenPlaylistKeys : [];
    const removed = Array.isArray(prof.removedPlaylistKeys) ? prof.removedPlaylistKeys : [];
    if (hidden.includes(orderKey) || removed.includes(orderKey)) continue;

    // Ekran sabit tam ekran canlı yayındaysa bu slayt şu an dönmüyordur
    const liveList = prof.liveEnabled && typeof getNormalizedLiveStreams === 'function' ? getNormalizedLiveStreams(prof) : [];
    const isFixedLive = liveList.length > 0 && prof.liveShowMode !== 'in_loop' && liveList.length <= 1;
    if (isFixedLive) continue;

    const hideMenu = !prof.showDiningMenu;
    const allowed = typeof isItemAllowedOnScreenObj === 'function'
      ? isItemAllowedOnScreenObj(slide, sc, hideMenu)
      : true;
    if (allowed) matched.push(sc);
  }
  return matched;
}

function getFilteredSlides() {
  const today = getLocalTodayIso();
  const screens = (AppState.screens || []).filter(s => typeof isConferenceScreenObj === 'function' ? !isConferenceScreenObj(s) : true);

  return (AppState.slides || []).filter(s => {
    if (activeSlideScreenFilter) {
      if (activeSlideScreenFilter.startsWith('GROUP:')) {
        const gName = activeSlideScreenFilter.slice(6).toLowerCase();
        const grpScreens = screens.filter(sc => (sc.groupName || 'Genel').trim().toLowerCase() === gName);
        const matchesGrp = s.targetScreen === activeSlideScreenFilter || grpScreens.some(sc => {
          const prof = typeof parseDeviceBehaviorProfile === 'function' ? parseDeviceBehaviorProfile(sc) : {};
          return typeof isItemAllowedOnScreenObj === 'function' ? isItemAllowedOnScreenObj(s, sc, !prof.showDiningMenu) : true;
        });
        if (!matchesGrp) return false;
      } else {
        const sc = screens.find(x => x.deviceCode === activeSlideScreenFilter);
        if (sc) {
          const prof = typeof parseDeviceBehaviorProfile === 'function' ? parseDeviceBehaviorProfile(sc) : {};
          const allowed = typeof isItemAllowedOnScreenObj === 'function' ? isItemAllowedOnScreenObj(s, sc, !prof.showDiningMenu) : (s.targetScreen === 'ALL' || s.targetScreen === sc.deviceCode);
          if (!allowed) return false;
        }
      }
    }
    if (activeSlideDateFilter) {
      return isSlideActiveOnDate(s, activeSlideDateFilter);
    }
    if (activeSlideFilter === 'today') return isSlideActiveOnDate(s, today);
    if (activeSlideFilter === 'scheduled') return (s.scheduleMode === 'single_date' || s.scheduleMode === 'date_range');
    if (activeSlideFilter === 'always') return (!s.scheduleMode || s.scheduleMode === 'always');
    return true;
  });
}

function toggleSlideSeriesExpand(groupKey) {
  if (expandedSlideSeriesGroups.has(groupKey)) expandedSlideSeriesGroups.delete(groupKey);
  else expandedSlideSeriesGroups.add(groupKey);
  renderSlidesList();
}

function getSlidesBySeriesKey(groupKey) {
  return (AppState.slides || []).filter(s => getSlideSeriesGroupKey(s) === groupKey);
}

function getSlideSeriesGroupKey(s) {
  if (!s) return '';
  if (s.seriesGroupId) return String(s.seriesGroupId);
  if (s.scheduleMode !== 'single_date') return '';
  // Eski sihirbaz serileri: ser_<timestamp>_<idx>
  const mSer = String(s.id || '').match(/^(ser_\d+)_\d+$/);
  if (mSer) return mSer[1];
  // Eski klasör serileri / toplu tek tarihli dağıtımlar: aynı hedef + aynı tip
  return `auto_series|${s.targetScreen || 'ALL'}|${s.type || 'video'}`;
}

function getSlideSeriesGroupTitle(groupKey, groupSlides) {
  const first = groupSlides[0] || {};
  if (first.seriesGroupTitle) return first.seriesGroupTitle;
  const t = String(first.title || '');
  if (t.includes(' — ')) return t.split(' — ')[0].trim();
  const typeLbl = first.type === 'video' ? 'Günlük Video Serisi' : (first.type === 'image' ? 'Günlük Görsel Serisi' : 'Günlük Slayt Serisi');
  return typeLbl;
}

async function bulkUpdateSlideSeriesProp(groupKey, prop, val) {
  const members = getSlidesBySeriesKey(groupKey);
  if (members.length === 0) return;
  members.forEach(s => { s[prop] = val; });
  renderSlidesList();
  await pushFullDiningConfig(true);
  showToast(`Serideki ${members.length} slayt güncellendi.`, 'success');
}

async function deleteSlideSeriesGroup(groupKey, title) {
  const members = getSlidesBySeriesKey(groupKey);
  if (members.length === 0) return;
  if (!confirm(`"${title}" serisindeki toplam ${members.length} günlük slaytın tamamı silinsin mi?`)) return;
  const idSet = new Set(members.map(m => m.id));
  AppState.slides = (AppState.slides || []).filter(s => !idSet.has(s.id));
  expandedSlideSeriesGroups.delete(groupKey);
  renderSlidesList();
  await pushFullDiningConfig(true);
  showToast(`"${title}" serisi (${members.length} slayt) tamamen silindi.`, 'info');
}

function renderSingleSlideRowHtml(s, today) {
  const realIdx = AppState.slides.findIndex(x => x.id === s.id);
  const activeToday = isSlideActiveOnDate(s, today);
  const mode = s.scheduleMode || 'always';
  const isFrameless = (s.type === 'livestream' || s.type === 'embed') ? (s.frameless !== false) : (s.frameless === true);

  const hasThumb = (s.type === 'image' || s.type === 'video') && !!s.url;
  let thumbHtml = '';
  if (s.type === 'image' && s.url) {
    thumbHtml = `<img src="${escapeHtml(s.url)}" alt="">`;
  } else if (s.type === 'video' && s.url) {
    thumbHtml = `<video src="${escapeHtml(s.url)}" muted></video>`;
  }

  const typeLabels = {
    image: 'Görsel',
    video: 'Video',
    embed: 'Web / Embed',
    livestream: `Canlı Kanal (${s.streamId || 'canli-1'})`,
    split_screen: `Bölünmüş Ekran (${s.splitConfig?.ratio || '70/30'})`
  };

  const statusBadge = s.isActive === false
    ? '<span class="badge">Pasif</span>'
    : (activeToday
        ? '<span class="badge badge-success">Bugün Yayında</span>'
        : (s.startDate && s.startDate < today
            ? '<span class="badge">Süresi Geçti</span>'
            : '<span class="badge badge-accent">Planlandı</span>'));

  const splitSummary = s.type === 'split_screen' && typeof describeSplitSlideSummary === 'function'
    ? describeSplitSlideSummary(s)
    : '';

  const activeScreensNow = getEffectiveScreensForSlide(s, today);
  const activeScreensHtml = activeToday
    ? (activeScreensNow.length > 0
        ? `<div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; margin-top:5px;">
             <span style="font-size:11px; color:var(--text-muted); font-weight:600;">Yayında olduğu ekranlar:</span>
             ${activeScreensNow.map(sc => `<span class="badge badge-success" style="font-size:10.5px; padding:2px 7px;">▶ ${escapeHtml(sc.name)}</span>`).join('')}
           </div>`
        : `<div style="margin-top:5px;"><span class="badge" style="font-size:10.5px; color:#f59e0b; border-color:rgba(245,158,11,0.4);">⚠ Şu an hiçbir ekranda aktif değil (ekranlardan kaldırılmış veya sabit canlı yayın açık)</span></div>`)
    : '';

  return `
    <div class="slide-row ${s.isActive === false ? 'inactive' : ''} ${hasThumb ? '' : 'no-thumb'}"
         draggable="true"
         ondragstart="onSlideDragStart(event, '${s.id}')"
         ondragover="onSlideDragOver(event)"
         ondrop="onSlideDrop(event, '${s.id}')"
         ondragend="onSlideDragEnd(event)">
      <div class="drag-handle" title="Sıralamak için sürükleyin">⋮⋮</div>
      ${hasThumb ? `<div class="slide-thumb">${thumbHtml}</div>` : ''}
      <div style="min-width:0;">
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span class="badge badge-primary">#${(getGlobalSlideOrderIndex('slide:' + s.id) >= 0 ? getGlobalSlideOrderIndex('slide:' + s.id) : realIdx) + 1}</span>
          <input type="text" class="input" value="${escapeHtml(s.title)}"
                 style="width:230px; padding:4px 8px; font-weight:600; font-size:13px;"
                 onchange="updateSlideField('${s.id}', 'title', this.value)">
          <span class="badge">${escapeHtml(typeLabels[s.type] || s.type)}</span>
          ${statusBadge}
        </div>
        ${splitSummary ? `<div class="card-sub" style="font-size:11.5px; margin-top:4px;">${escapeHtml(splitSummary)}</div>` : ''}
        ${activeScreensHtml}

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

          <label style="font-size:12px; color:var(--text-muted); margin-left:4px;">Ekran:</label>
          <select class="select" style="width:auto; max-width:210px; padding:4px 7px; font-size:12px;"
                  onchange="updateSlideField('${s.id}', 'targetScreen', this.value)">
            ${buildTargetScreenOptionsHtml(s.targetScreen || 'ALL')}
          </select>

          <label style="font-size:12px; color:var(--text-muted); margin-left:4px;">Görünüm:</label>
          <select class="select" style="width:auto; padding:4px 7px; font-size:12px;"
                  onchange="updateSlideField('${s.id}', 'frameless', this.value === 'true')">
            <option value="false" ${!isFrameless ? 'selected' : ''}>Çerçeveli (Başlıklı)</option>
            <option value="true" ${isFrameless ? 'selected' : ''}>Çerçevesiz Tam Ekran</option>
          </select>

          ${(s.type === 'image' || s.type === 'video') ? `
            <label style="display:inline-flex; align-items:center; gap:5px; font-size:12px; color:#38bdf8; font-weight:600; cursor:pointer; margin-left:6px;" title="Dikey görsel veya videonun yanındaki boşlukları bulanık kopyasıyla doldurur">
              <input type="checkbox" ${s.blurBg === true ? 'checked' : ''} onchange="updateSlideField('${s.id}', 'blurBg', this.checked)">
              Bulanık Arka Plan
            </label>
          ` : ''}

          ${(s.type === 'video' || s.type === 'split_screen') ? `
            <label style="display:inline-flex; align-items:center; gap:5px; font-size:12px; color:var(--primary); font-weight:600; cursor:pointer; margin-left:6px;" title="İşaretliyse video bitene kadar yeni slayta geçmez, bittiği saniye sıradaki slayta geçer">
              <input type="checkbox" ${s.waitForEnd !== false ? 'checked' : ''} onchange="updateSlideField('${s.id}', 'waitForEnd', this.checked)">
              Video bitene kadar bekle
            </label>
          ` : ''}

          ${(s.type === 'livestream' || s.type === 'embed') ? `
            <label style="display:inline-flex; align-items:center; gap:5px; font-size:12px; color:var(--accent); font-weight:600; cursor:pointer; margin-left:6px;" title="İşaretliyse canlı yayın/video bitene kadar diğer slaytlara geçmeden bu yayında kalır">
              <input type="checkbox" ${s.waitForEnd === true ? 'checked' : ''} onchange="updateSlideField('${s.id}', 'waitForEnd', this.checked)">
              Yayın bitene kadar bekle (döngüyü duraklat)
            </label>
          ` : ''}
        </div>
      </div>

      <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; justify-content:flex-end;">
        <label style="display:inline-flex; align-items:center; gap:5px; font-size:12.5px; font-weight:600; cursor:pointer; margin-right:4px;">
          <input type="checkbox" ${s.isActive !== false ? 'checked' : ''} onchange="toggleSlideActive('${s.id}')"> Göster
        </label>
        <button class="btn btn-secondary btn-sm" onclick="moveGlobalSlideOrder('slide:${s.id}', -1)" title="Genel döngüde yukarı taşı">↑</button>
        <button class="btn btn-secondary btn-sm" onclick="moveGlobalSlideOrder('slide:${s.id}', 1)" title="Genel döngüde aşağı taşı">↓</button>
        ${s.scheduleMode === 'single_date' && realIdx < AppState.slides.length - 1 && AppState.slides[realIdx + 1]?.scheduleMode === 'single_date'
          ? `<button class="btn btn-soft btn-sm" onclick="swapSlideDates(${realIdx}, ${realIdx + 1})" title="Alttaki slaytla tarihleri takas et">Tarih Takas</button>`
          : ''}
        ${s.type === 'split_screen'
          ? `<button class="btn btn-primary btn-sm" onclick="openSplitSlideModal('${s.id}')">Bölgeleri Düzenle</button>`
          : ''}
        ${s.type === 'image' && s.url
          ? `<button class="btn btn-secondary btn-sm" onclick="openSlideInStudio('${s.id}')">Düzenle</button>`
          : ''}
        <button class="btn btn-danger btn-sm" onclick="deleteSlide('${s.id}')">Sil</button>
      </div>
    </div>
  `;
}

function renderSlidesList() {
  populateSlideScreenFilterDropdown();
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
        <p class="card-sub" style="margin-bottom:14px;">Yeni görsel, video, bölünmüş ekran veya günlük seri slaytı ekleyebilirsiniz.</p>
        <button class="btn btn-primary" onclick="if(typeof openSlideWizard==='function') openSlideWizard(); else openBulkSlideModal();">+ Yeni Slayt Ekle</button>
      </div>
    `;
    return;
  }

  // Çok günlük serileri (aynı seriesGroupKey'de 3+ tek tarihli slayt) tek kompakt satırda grupla
  const groupBuckets = new Map();
  list.forEach(s => {
    const gk = getSlideSeriesGroupKey(s);
    if (!gk) return;
    if (!groupBuckets.has(gk)) groupBuckets.set(gk, []);
    groupBuckets.get(gk).push(s);
  });

  const renderedGroups = new Set();
  const blocks = [];

  list.forEach(s => {
    const gk = getSlideSeriesGroupKey(s);
    const bucket = gk ? groupBuckets.get(gk) : null;
    if (bucket && bucket.length >= 3) {
      if (renderedGroups.has(gk)) return;
      renderedGroups.add(gk);

      const sorted = [...bucket].sort((a, b) => String(a.startDate || '').localeCompare(String(b.startDate || '')));
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      const title = getSlideSeriesGroupTitle(gk, sorted);
      const startTr = first.startDate ? (typeof formatIsoTr === 'function' ? formatIsoTr(first.startDate) : first.startDate) : '';
      const endTr = last.startDate ? (typeof formatIsoTr === 'function' ? formatIsoTr(last.startDate) : last.startDate) : '';
      const todaySlide = sorted.find(x => isSlideActiveOnDate(x, today));
      const allActive = sorted.some(x => x.isActive !== false);
      const isExpanded = expandedSlideSeriesGroups.has(gk);
      const activeScreensNow = todaySlide ? getEffectiveScreensForSlide(todaySlide, today) : [];

      const activeScreensHtml = todaySlide
        ? (activeScreensNow.length > 0
            ? `<div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; margin-top:5px;">
                 <span style="font-size:11px; color:var(--text-muted); font-weight:600;">Bugün yayında:</span>
                 <span class="badge" style="font-size:10.5px;">${escapeHtml(todaySlide.title)}</span>
                 ${activeScreensNow.map(sc => `<span class="badge badge-success" style="font-size:10.5px; padding:2px 7px;">▶ ${escapeHtml(sc.name)}</span>`).join('')}
               </div>`
            : `<div style="margin-top:5px;"><span class="badge" style="font-size:10.5px; color:#f59e0b; border-color:rgba(245,158,11,0.4);">⚠ Bugünkü öğe hiçbir ekranda aktif değil</span></div>`)
        : '';

      blocks.push(`
        <div class="card" style="padding:13px 15px; border-color:var(--primary-border); opacity:${allActive ? '1' : '0.6'};">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
            <div style="min-width:0; flex:1;">
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span class="badge badge-primary">📁 Günlük Seri (${sorted.length} Gün)</span>
                <strong style="font-size:14px;">${escapeHtml(title)}</strong>
                ${startTr ? `<span class="badge">${escapeHtml(startTr)}${endTr && endTr !== startTr ? ` – ${escapeHtml(endTr)}` : ''}</span>` : ''}
                ${todaySlide ? '<span class="badge badge-success">Bugün Yayında</span>' : '<span class="badge badge-accent">Planlandı</span>'}
              </div>
              ${activeScreensHtml}
              <div class="slide-controls-inline" style="margin-top:8px;">
                <label style="font-size:12px; color:var(--text-muted);">Tüm Seri Süresi (sn):</label>
                <input type="number" class="input" min="3" max="3600" value="${Number(first.durationSeconds) || 20}"
                       style="width:68px; padding:4px 7px; font-size:12px; text-align:center;"
                       onchange="bulkUpdateSlideSeriesProp('${escapeHtml(gk)}', 'durationSeconds', Math.max(3, parseInt(this.value,10)||20))">
                <label style="font-size:12px; color:var(--text-muted); margin-left:6px;">Ekran:</label>
                <select class="select" style="width:auto; max-width:210px; padding:4px 7px; font-size:12px;"
                        onchange="bulkUpdateSlideSeriesProp('${escapeHtml(gk)}', 'targetScreen', this.value)">
                  ${buildTargetScreenOptionsHtml(first.targetScreen || 'ALL')}
                </select>
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <label style="display:inline-flex; align-items:center; gap:5px; font-size:12.5px; font-weight:600; cursor:pointer;">
                <input type="checkbox" ${allActive ? 'checked' : ''} onchange="bulkUpdateSlideSeriesProp('${escapeHtml(gk)}', 'isActive', this.checked)"> Göster
              </label>
              <button type="button" class="btn btn-soft btn-sm" onclick="toggleSlideSeriesExpand('${escapeHtml(gk)}')">
                ${isExpanded ? `▴ Günleri Gizle` : `▾ Günleri Aç (${sorted.length})`}
              </button>
              <button type="button" class="btn btn-danger btn-sm" onclick="deleteSlideSeriesGroup('${escapeHtml(gk)}', '${escapeHtml(title)}')">Seriyi Sil</button>
            </div>
          </div>
          ${isExpanded ? `
            <div style="margin-top:12px; padding-top:12px; border-top:1px solid var(--border); display:flex; flex-direction:column; gap:8px; max-height:460px; overflow-y:auto;">
              ${sorted.map(item => renderSingleSlideRowHtml(item, today)).join('')}
            </div>
          ` : ''}
        </div>
      `);
      return;
    }

    blocks.push(renderSingleSlideRowHtml(s, today));
  });

  container.innerHTML = blocks.join('');
}

// ============================================================================
// BİRLEŞİK GENEL SLAYT SIRASI (Ana Slayt + Seminerler + Normal & Bölünmüş Slaytlar)
// ============================================================================
function getGlobalSlideOrder() {
  let saved = [];
  try {
    const mObj = JSON.parse(AppState.diningConfig?.mainZoneCustomMediaJson || '{}');
    if (Array.isArray(mObj._globalSlideOrder)) saved = mObj._globalSlideOrder;
  } catch (e) {}

  const allKeys = ['dining:weekly'];
  (AppState.seminarPrograms || []).forEach(p => allKeys.push('seminar:' + p.id));
  (AppState.slides || []).forEach(s => allKeys.push('slide:' + s.id));

  const validSet = new Set(allKeys);
  const merged = saved.filter(k => validSet.has(k));
  allKeys.forEach(k => { if (!merged.includes(k)) merged.push(k); });
  return merged;
}

function getGlobalSlideOrderIndex(key) {
  return getGlobalSlideOrder().indexOf(key);
}

function refreshWeeklyOrderBadge() {
  const b = document.getElementById('weeklySlideOrderBadge');
  if (b) {
    const idx = getGlobalSlideOrderIndex('dining:weekly');
    b.textContent = '#' + (idx >= 0 ? idx + 1 : 1);
  }
}

async function moveGlobalSlideOrder(key, delta) {
  const order = getGlobalSlideOrder();
  const idx = order.indexOf(key);
  const next = idx + delta;
  if (idx < 0 || next < 0 || next >= order.length) return;
  const [moved] = order.splice(idx, 1);
  order.splice(next, 0, moved);

  // AppState.slides dizisini de yeni sıraya uyumlu diz
  const slideKeys = order.filter(k => k.startsWith('slide:')).map(k => k.slice(6));
  const slideMap = new Map((AppState.slides || []).map(s => [s.id, s]));
  const reorderedSlides = [];
  slideKeys.forEach(id => { if (slideMap.has(id)) { reorderedSlides.push(slideMap.get(id)); slideMap.delete(id); } });
  slideMap.forEach(s => reorderedSlides.push(s));
  AppState.slides = reorderedSlides;

  // Config içine kaydet
  let mObj = {};
  try {
    const parsed = JSON.parse(AppState.diningConfig?.mainZoneCustomMediaJson || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) mObj = parsed;
  } catch (e) {}
  mObj._globalSlideOrder = order;
  if (!AppState.diningConfig) AppState.diningConfig = {};
  AppState.diningConfig.mainZoneCustomMediaJson = JSON.stringify(mObj);

  refreshWeeklyOrderBadge();
  renderSlidesList();
  if (typeof renderSlidesSeminarBanner === 'function') renderSlidesSeminarBanner();
  await pushFullDiningConfig(true);
  showToast('Slayt sırası güncellendi ve ekranlara yayınlandı.', 'success');
}

// ============================================================================
// SLAYT ALAN GÜNCELLEME, SIRALAMA & SÜRÜKLE-BIRAK
// ============================================================================
async function updateSlideField(id, field, val) {
  const s = AppState.slides.find(x => x.id === id);
  if (!s) return;
  s[field] = val;
  renderSlidesList();
  await pushFullDiningConfig(true);
}

async function updateSlideScheduleMode(id, mode) {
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
  await pushFullDiningConfig(true);
}

async function updateSlideDateSingle(id, isoDate) {
  const s = AppState.slides.find(x => x.id === id);
  if (!s) return;
  s.startDate = isoDate;
  s.endDate = isoDate;
  renderSlidesList();
  await pushFullDiningConfig(true);
}

async function moveSlide(idx, delta) {
  const target = idx + delta;
  if (target < 0 || target >= AppState.slides.length) return;
  const item = AppState.slides.splice(idx, 1)[0];
  AppState.slides.splice(target, 0, item);
  renderSlidesList();
  await pushFullDiningConfig(true);
}

async function swapSlideDates(idxA, idxB) {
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
  await pushFullDiningConfig(true);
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

async function toggleSlideActive(id) {
  const s = AppState.slides.find(x => x.id === id);
  if (!s) return;
  s.isActive = s.isActive === false;
  renderSlidesList();
  if (typeof renderYoutubeQuickList === 'function') renderYoutubeQuickList();
  await pushFullDiningConfig(true);
  showToast(s.isActive ? `"${s.title}" aktif edildi ve yayına alındı.` : `"${s.title}" devre dışı bırakıldı.`, 'info');
}

async function deleteSlide(id) {
  if (!confirm('Bu slaytı listeden kaldırmak istediğinize emin misiniz?')) return;
  AppState.slides = AppState.slides.filter(x => x.id !== id);
  renderSlidesList();
  if (typeof renderYoutubeQuickList === 'function') renderYoutubeQuickList();
  await pushFullDiningConfig(true);
  showToast('Slayt kaldırıldı ve ekranlar güncellendi.', 'success');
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

async function onWeeklySlideControlChanged() {
  const enabled = document.getElementById('slidesWeeklyEnabledChk')?.checked !== false;
  const dur = Math.max(5, parseInt(document.getElementById('slidesWeeklyDurationInp')?.value, 10) || 15);
  if (document.getElementById('cfgShowWeeklySlide')) document.getElementById('cfgShowWeeklySlide').checked = enabled;
  if (document.getElementById('cfgSlideInterval')) document.getElementById('cfgSlideInterval').value = dur;
  await pushFullDiningConfig(true);
  showToast(enabled ? `Haftalık menü süresi ${dur} saniye olarak yayınlandı.` : 'Haftalık menü slaytı döngüden gizlendi.', 'success');
}

async function saveSlidesToServer() {
  await pushFullDiningConfig(false);
}

// ============================================================================
// TOPLU ÇOKLU SLAYT EKLEME VE GÜNLERE ARDIŞIK DAĞITMA (30+ GÜN RAMAZAN VB.)
// ============================================================================
function openBulkSlideModal(presetTargetScreen = '') {
  document.getElementById('bulkSlideFilesInput').value = '';
  const tgtSel = document.getElementById('bulkTargetScreenSel');
  if (tgtSel && typeof buildTargetScreenOptionsHtml === 'function') {
    tgtSel.innerHTML = buildTargetScreenOptionsHtml(presetTargetScreen || 'ALL');
  }
  document.getElementById('bulkStartDate').value = getLocalTodayIso();
  document.getElementById('bulkEndDate').value = addDaysToIso(getLocalTodayIso(), 29);
  document.getElementById('bulkSlideDuration').value = document.getElementById('cfgSlideInterval')?.value || 15;
  const bulkFrSel = document.getElementById('bulkFramelessSel');
  if (bulkFrSel) bulkFrSel.value = 'false';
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
  const targetScreen = document.getElementById('bulkTargetScreenSel')?.value || 'ALL';
  const frameless = document.getElementById('bulkFramelessSel')?.value === 'true';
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
          targetScreen,
          frameless,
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
    frameless: true,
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
    frameless: true,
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

function extractYoutubeVideoId(urlStr) {
  try {
    const raw = (urlStr || '').trim();
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      if (id && id.length >= 6) return id;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = u.searchParams.get('v');
      if (v) return v;
      const m = u.pathname.match(/^\/(live|embed|shorts|v)\/([A-Za-z0-9_-]{6,})/);
      if (m) return m[2];
    }
  } catch (e) {}
  return null;
}

function convertToEmbeddableUrl(url) {
  const ytId = extractYoutubeVideoId(url);
  if (ytId) {
    return `https://www.youtube.com/embed/${ytId}?autoplay=1&mute=1&playsinline=1&rel=0`;
  }
  return url;
}
