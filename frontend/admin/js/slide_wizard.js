// KDYS Yönetim Paneli — Adım Adım "Yeni Slayt Ekle" Sihirbazı (4 Adım)

const SlideWiz = {
  step: 1,
  title: '',
  targetScreen: 'ALL',
  kind: 'media', // media | split_screen | folder_series | seminar | live | embed
  // media
  mediaSource: 'upload', // upload | library
  selectedLibraryUrl: '',
  selectedLibraryType: 'image',
  frameless: false,
  // split_screen
  splitRatio: 'auto_9_16',
  splitLeft: null,
  splitRight: null,
  // folder_series
  seriesFolder: '',
  seriesSort: 'natural_desc',
  seriesItems: [],
  seriesBlurBg: true,
  // seminar
  seminarId: '',
  seminarDisplayStyle: 'daily_focus',
  // live
  liveUrl: '',
  liveFrameless: true,
  // embed
  embedCode: '',
  // step 4
  durationSeconds: 20,
  waitForEnd: true,
  scheduleMode: 'always',
  startDate: '',
  endDate: ''
};

function _swDefaultZone(type, startDate) {
  return {
    type: type || 'dining',
    daysCount: 4,
    seminarId: (AppState.seminarPrograms && AppState.seminarPrograms[0]?.id) || '',
    folder: '',
    startDate: startDate || (typeof getLocalTodayIso === 'function' ? getLocalTodayIso() : ''),
    sortOrder: 'natural_desc',
    items: [],
    mediaUrl: '',
    mediaType: 'video',
    blurBg: true,
    annTitle: 'KURUMSAL DUYURU',
    annBody: ''
  };
}

function openSlideWizard(presetTargetScreen = '') {
  const today = typeof getLocalTodayIso === 'function' ? getLocalTodayIso() : new Date().toISOString().slice(0, 10);
  const tomorrow = typeof addDaysToIso === 'function' ? addDaysToIso(today, 1) : today;

  SlideWiz.step = 1;
  SlideWiz.title = '';
  SlideWiz.targetScreen = presetTargetScreen || 'ALL';
  SlideWiz.kind = 'media';
  SlideWiz.mediaSource = 'upload';
  SlideWiz.selectedLibraryUrl = '';
  SlideWiz.selectedLibraryType = 'image';
  SlideWiz.frameless = false;
  SlideWiz.splitRatio = 'auto_9_16';
  SlideWiz.splitLeft = _swDefaultZone('dining', tomorrow);
  SlideWiz.splitRight = _swDefaultZone('daily_series', tomorrow);
  SlideWiz.seriesFolder = '';
  SlideWiz.seriesSort = 'natural_desc';
  SlideWiz.seriesItems = [];
  SlideWiz.seriesBlurBg = true;
  SlideWiz.seminarId = (AppState.seminarPrograms && AppState.seminarPrograms[0]?.id) || '';
  SlideWiz.seminarDisplayStyle = 'daily_focus';
  SlideWiz.liveUrl = '';
  SlideWiz.liveFrameless = true;
  SlideWiz.embedCode = '';
  SlideWiz.durationSeconds = 20;
  SlideWiz.waitForEnd = true;
  SlideWiz.scheduleMode = 'always';
  SlideWiz.startDate = today;
  SlideWiz.endDate = today;

  const titleInp = document.getElementById('swTitleInp');
  if (titleInp) titleInp.value = '';
  const targetSel = document.getElementById('swTargetScreenSel');
  if (targetSel && typeof buildTargetScreenOptionsHtml === 'function') {
    targetSel.innerHTML = buildTargetScreenOptionsHtml(SlideWiz.targetScreen);
  }
  const fileInp = document.getElementById('swUploadFilesInp');
  if (fileInp) fileInp.value = '';

  renderSlideWizardStep();
  openModal('slideWizardModal');
  setTimeout(() => { titleInp && titleInp.focus(); }, 60);
}

function swSelectKind(kind) {
  SlideWiz.kind = kind;
  if (kind === 'live') {
    SlideWiz.durationSeconds = 60;
    SlideWiz.frameless = true;
  } else if (kind === 'split_screen') {
    SlideWiz.durationSeconds = 25;
  } else if (kind === 'folder_series') {
    SlideWiz.durationSeconds = 20;
    SlideWiz.scheduleMode = 'date_range';
    const tomorrow = typeof getDefaultTomorrowIso === 'function' ? getDefaultTomorrowIso() : SlideWiz.startDate;
    SlideWiz.startDate = tomorrow;
  } else {
    SlideWiz.durationSeconds = 15;
  }
  renderSlideWizardStep();
}

function renderSlideWizardStep() {
  // Üst adım göstergeleri
  for (let i = 1; i <= 4; i++) {
    const pill = document.getElementById('swStepPill' + i);
    const pane = document.getElementById('swStepPane' + i);
    if (pill) {
      pill.classList.toggle('active', i === SlideWiz.step);
      pill.classList.toggle('done', i < SlideWiz.step);
    }
    if (pane) pane.style.display = (i === SlideWiz.step) ? 'block' : 'none';
  }

  // Adım 2 kart vurgusu
  document.querySelectorAll('#swKindGrid .sw-kind-card').forEach(el => {
    el.classList.toggle('selected', el.getAttribute('data-kind') === SlideWiz.kind);
  });

  // Adım 3 dinamik içerik
  if (SlideWiz.step === 3) {
    renderSlideWizardStep3();
  }

  // Adım 4 süre & takvim
  if (SlideWiz.step === 4) {
    renderSlideWizardStep4();
  }

  // Alt butonlar
  const prevBtn = document.getElementById('swPrevBtn');
  const nextBtn = document.getElementById('swNextBtn');
  const saveBtn = document.getElementById('swSaveBtn');
  if (prevBtn) prevBtn.style.display = SlideWiz.step > 1 ? 'inline-flex' : 'none';
  if (nextBtn) nextBtn.style.display = SlideWiz.step < 4 ? 'inline-flex' : 'none';
  if (saveBtn) saveBtn.style.display = SlideWiz.step === 4 ? 'inline-flex' : 'none';
}

function slideWizardPrev() {
  if (SlideWiz.step > 1) {
    SlideWiz.step--;
    renderSlideWizardStep();
  }
}

function slideWizardNext() {
  if (SlideWiz.step === 1) {
    const titleVal = (document.getElementById('swTitleInp')?.value || '').trim();
    if (!titleVal) {
      showToast('Lütfen slayta anlaşılır bir ad verin (ör. Yemekhane Ramazan Sayacı).', 'error');
      document.getElementById('swTitleInp')?.focus();
      return;
    }
    SlideWiz.title = titleVal;
    SlideWiz.targetScreen = document.getElementById('swTargetScreenSel')?.value || 'ALL';
    SlideWiz.step = 2;
    renderSlideWizardStep();
    return;
  }

  if (SlideWiz.step === 2) {
    if (!SlideWiz.kind) {
      showToast('Lütfen bir içerik türü seçin.', 'error');
      return;
    }
    SlideWiz.step = 3;
    renderSlideWizardStep();
    return;
  }

  if (SlideWiz.step === 3) {
    if (!validateAndCaptureSlideWizStep3()) return;
    SlideWiz.step = 4;
    renderSlideWizardStep();
  }
}

function renderSlideWizardStep3() {
  const box = document.getElementById('swStep3Body');
  if (!box) return;

  if (SlideWiz.kind === 'media') {
    const files = AppState.mediaFiles || [];
    box.innerHTML = `
      <div style="display:flex; gap:8px; margin-bottom:12px;">
        <button type="button" class="btn ${SlideWiz.mediaSource === 'upload' ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="SlideWiz.mediaSource='upload'; renderSlideWizardStep3();">Bilgisayardan Yükle</button>
        <button type="button" class="btn ${SlideWiz.mediaSource === 'library' ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="SlideWiz.mediaSource='library'; renderSlideWizardStep3();">Medya Klasöründen Seç (${files.length})</button>
      </div>
      ${SlideWiz.mediaSource === 'upload' ? `
        <div class="field">
          <label>Görsel veya Video Dosyası Seçin (Birden fazla seçilebilir)</label>
          <input type="file" id="swUploadFilesInp" class="input" accept="image/*,video/*" multiple>
        </div>
      ` : `
        <div class="field">
          <label>Medya Arşivinden Dosya Seçin</label>
          <select id="swLibFileSel" class="select" onchange="SlideWiz.selectedLibraryUrl=this.value; SlideWiz.selectedLibraryType=this.selectedOptions[0]?.dataset.ftype||'image';">
            <option value="">-- Dosya seçin --</option>
            ${files.map(f => `<option value="${escapeHtml(f.url)}" data-ftype="${escapeHtml(f.fileType || 'image')}" ${SlideWiz.selectedLibraryUrl === f.url ? 'selected' : ''}>${escapeHtml(f.virtualFolder ? `[${f.virtualFolder}] ` : '')}${escapeHtml(f.fileName)}</option>`).join('')}
          </select>
        </div>
      `}
      <div class="field">
        <label>Ekran Görünümü</label>
        <select id="swMediaFramelessSel" class="select" onchange="SlideWiz.frameless=(this.value==='true')">
          <option value="false" ${!SlideWiz.frameless ? 'selected' : ''}>Çerçeveli (Kurum Başlıklı)</option>
          <option value="true" ${SlideWiz.frameless ? 'selected' : ''}>Çerçevesiz Tam Ekran</option>
        </select>
      </div>
    `;
    return;
  }

  if (SlideWiz.kind === 'split_screen') {
    const ratios = [
      { v: 'auto_9_16', label: 'Otomatik 9:16 Dikey', sub: 'Dikey 1080×1920 görsel/videoya tam oturur, boşluk kalmaz' },
      { v: '70/30', label: '%70 Sol / %30 Sağ', sub: 'Geniş tablo + dikey yan sütun' },
      { v: '60/40', label: '%60 Sol / %40 Sağ', sub: 'Dengeli geniş/dar iki bölge' },
      { v: '50/50', label: '%50 Sol / %50 Sağ', sub: 'İki eşit yarı ekran' }
    ];
    box.innerHTML = `
      <div class="field">
        <label>1. Bölünme Oranı</label>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:8px;">
          ${ratios.map(r => `
            <div class="sw-ratio-card ${SlideWiz.splitRatio === r.v ? 'selected' : ''}" onclick="SlideWiz.splitRatio='${r.v}'; renderSlideWizardStep3();">
              <strong style="font-size:12.5px;">${r.label}</strong>
              <div class="card-sub" style="font-size:11px; margin-top:2px;">${r.sub}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-top:10px;">
        <div style="border:1px solid var(--border); border-radius:10px; padding:12px; background:var(--bg-subtle);">
          <div style="font-weight:700; font-size:13px; margin-bottom:8px;">2. Sol Bölge İçeriği</div>
          ${_swRenderSplitZoneEditor('left')}
        </div>
        <div style="border:1px solid var(--border); border-radius:10px; padding:12px; background:var(--bg-subtle);">
          <div style="font-weight:700; font-size:13px; margin-bottom:8px;">3. Sağ Bölge İçeriği</div>
          ${_swRenderSplitZoneEditor('right')}
        </div>
      </div>
    `;
    return;
  }

  if (SlideWiz.kind === 'folder_series') {
    const folders = AppState.mediaFolders || [];
    box.innerHTML = `
      <div class="grid-2">
        <div class="field">
          <label>Kaynak Medya Klasörü</label>
          <select id="swSeriesFolderSel" class="select" onchange="swLoadSeriesFolder(this.value)">
            <option value="">-- Klasör seçin --</option>
            ${folders.map(f => `<option value="${escapeHtml(f.name)}" ${SlideWiz.seriesFolder === f.name ? 'selected' : ''}>${escapeHtml(f.name)} (${f.count || 0} dosya)</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Sıralama Düzeni</label>
          <select id="swSeriesSortSel" class="select" onchange="SlideWiz.seriesSort=this.value; swLoadSeriesFolder(SlideWiz.seriesFolder);">
            <option value="natural_desc" ${SlideWiz.seriesSort === 'natural_desc' ? 'selected' : ''}>Sayısal Azalan (60, 59, 58...)</option>
            <option value="natural_asc" ${SlideWiz.seriesSort === 'natural_asc' ? 'selected' : ''}>Sayısal Artan (1, 2, 3...)</option>
            <option value="name_asc" ${SlideWiz.seriesSort === 'name_asc' ? 'selected' : ''}>A → Z</option>
            <option value="name_desc" ${SlideWiz.seriesSort === 'name_desc' ? 'selected' : ''}>Z → A</option>
          </select>
        </div>
      </div>
      <div class="notice" style="font-size:12.5px;">
        ${SlideWiz.seriesItems.length > 0
          ? `<strong>${SlideWiz.seriesItems.length} dosya</strong> sıraya alındı. İlk dosya: <strong>${escapeHtml(SlideWiz.seriesItems[0]?.fileName || '')}</strong> • Son dosya: <strong>${escapeHtml(SlideWiz.seriesItems[SlideWiz.seriesItems.length - 1]?.fileName || '')}</strong>`
          : 'Klasör seçtiğinizde dosyalar otomatik listelenir ve 4. adımda seçeceğiniz başlangıç tarihinden itibaren her güne 1 dosya dağıtılır.'}
      </div>
      <label style="display:flex; align-items:center; gap:7px; font-size:12.5px; font-weight:600; cursor:pointer; margin-top:8px;">
        <input type="checkbox" ${SlideWiz.seriesBlurBg ? 'checked' : ''} onchange="SlideWiz.seriesBlurBg=this.checked"> Dikey videolarda arka planı yumuşak doldur
      </label>
    `;
    return;
  }

  if (SlideWiz.kind === 'seminar') {
    const progs = AppState.seminarPrograms || [];
    if (progs.length === 0) {
      box.innerHTML = '<div class="notice warn">Sistemde kayıtlı seminer programı bulunmuyor. Önce <strong>Seminerler</strong> sekmesinden bir seminer programı ekleyin.</div>';
      return;
    }
    box.innerHTML = `
      <div class="field">
        <label>Hangi Seminer Programı Yayınlansın?</label>
        <select id="swSeminarIdSel" class="select" onchange="SlideWiz.seminarId=this.value">
          ${progs.map(p => `<option value="${escapeHtml(p.id)}" ${SlideWiz.seminarId === p.id ? 'selected' : ''}>${escapeHtml(p.title || 'Seminer Programı')}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label>Ekran Görünümü</label>
        <select id="swSeminarStyleSel" class="select" onchange="SlideWiz.seminarDisplayStyle=this.value">
          <option value="daily_focus" ${SlideWiz.seminarDisplayStyle === 'daily_focus' ? 'selected' : ''}>Sadece Bugünün Programı (Günlük)</option>
          <option value="weekly_table" ${SlideWiz.seminarDisplayStyle === 'weekly_table' ? 'selected' : ''}>Tüm Haftalık / Çok Günlü Program</option>
          <option value="both_slides" ${SlideWiz.seminarDisplayStyle === 'both_slides' ? 'selected' : ''}>Haftalık + Bugünün Programı (Arka Arkaya 2 Slayt)</option>
        </select>
      </div>
    `;
    return;
  }

  if (SlideWiz.kind === 'live') {
    box.innerHTML = `
      <div class="field">
        <label>Canlı Yayın Bağlantısı (YouTube veya .m3u8 HLS)</label>
        <input type="text" id="swLiveUrlInp" class="input" value="${escapeHtml(SlideWiz.liveUrl)}" placeholder="https://www.youtube.com/watch?v=... veya https://.../playlist.m3u8" oninput="SlideWiz.liveUrl=this.value.trim()">
      </div>
      <div class="field">
        <label>Ekran Görünümü</label>
        <select id="swLiveFramelessSel" class="select" onchange="SlideWiz.liveFrameless=(this.value!=='false')">
          <option value="true" ${SlideWiz.liveFrameless ? 'selected' : ''}>Çerçevesiz Tam Ekran (Önerilen)</option>
          <option value="false" ${!SlideWiz.liveFrameless ? 'selected' : ''}>Çerçeveli (Başlıklı)</option>
        </select>
      </div>
    `;
    return;
  }

  if (SlideWiz.kind === 'embed') {
    box.innerHTML = `
      <div class="field">
        <label>Web Adresi (URL) veya iframe Kodu</label>
        <textarea id="swEmbedCodeInp" class="textarea" rows="3" placeholder="https://... veya <iframe src=&quot;...&quot;></iframe>" oninput="SlideWiz.embedCode=this.value.trim()">${escapeHtml(SlideWiz.embedCode)}</textarea>
      </div>
    `;
  }
}

function _swRenderSplitZoneEditor(side) {
  const z = side === 'left' ? SlideWiz.splitLeft : SlideWiz.splitRight;
  const folders = AppState.mediaFolders || [];
  const files = AppState.mediaFiles || [];
  const progs = AppState.seminarPrograms || [];

  let extra = '';
  if (z.type === 'dining') {
    extra = `
      <div class="field" style="margin-bottom:0;">
        <label>Gösterilecek Gün Sayısı</label>
        <select class="select" onchange="swSetSplitZoneProp('${side}','daysCount',parseInt(this.value,10)||4)">
          ${[3, 4, 5, 6, 7].map(n => `<option value="${n}" ${(Number(z.daysCount) || 4) === n ? 'selected' : ''}>Bugünden İtibaren ${n} Gün</option>`).join('')}
        </select>
      </div>`;
  } else if (z.type === 'seminar') {
    extra = `
      <div class="field" style="margin-bottom:6px;">
        <label>Seminer Programı</label>
        <select class="select" onchange="swSetSplitZoneProp('${side}','seminarId',this.value)">
          ${progs.length ? progs.map(p => `<option value="${escapeHtml(p.id)}" ${z.seminarId === p.id ? 'selected' : ''}>${escapeHtml(p.title)}</option>`).join('') : '<option value="">Kayıtlı seminer yok</option>'}
        </select>
      </div>
      <div class="field" style="margin-bottom:0;">
        <label>Gün Sayısı</label>
        <select class="select" onchange="swSetSplitZoneProp('${side}','daysCount',parseInt(this.value,10)||3)">
          ${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${(Number(z.daysCount) || 3) === n ? 'selected' : ''}>Bugünden ${n} Gün</option>`).join('')}
        </select>
      </div>`;
  } else if (z.type === 'daily_series') {
    const cnt = Array.isArray(z.items) ? z.items.length : 0;
    extra = `
      <div class="field" style="margin-bottom:6px;">
        <label>Klasör Seçin</label>
        <select class="select" onchange="swLoadSplitZoneFolder('${side}', this.value)">
          <option value="">-- Klasör seçin --</option>
          ${folders.map(f => `<option value="${escapeHtml(f.name)}" ${z.folder === f.name ? 'selected' : ''}>${escapeHtml(f.name)} (${f.count || 0} dosya)</option>`).join('')}
        </select>
      </div>
      <div class="field" style="margin-bottom:4px;">
        <label>Sıralama</label>
        <select class="select" onchange="swSetSplitZoneProp('${side}','sortOrder',this.value); swLoadSplitZoneFolder('${side}', '${escapeHtml(z.folder || '')}');">
          <option value="natural_desc" ${z.sortOrder === 'natural_desc' ? 'selected' : ''}>Sayısal Azalan (60, 59...)</option>
          <option value="natural_asc" ${z.sortOrder === 'natural_asc' ? 'selected' : ''}>Sayısal Artan (1, 2...)</option>
        </select>
      </div>
      <div class="card-sub" style="font-size:11.5px;">${cnt > 0 ? `<strong>${cnt} dosya</strong> hazır (${escapeHtml(z.items[0]?.fileName || '')} ...)` : 'Henüz klasör seçilmedi.'}</div>`;
  } else if (z.type === 'media') {
    extra = `
      <div class="field" style="margin-bottom:0;">
        <label>Görsel / Video Seçin</label>
        <select class="select" onchange="swSetSplitZoneMedia('${side}', this.value, this.selectedOptions[0]?.dataset.ftype||'image')">
          <option value="">-- Dosya seçin --</option>
          ${files.map(f => `<option value="${escapeHtml(f.url)}" data-ftype="${escapeHtml(f.fileType || 'image')}" ${z.mediaUrl === f.url ? 'selected' : ''}>${escapeHtml(f.virtualFolder ? `[${f.virtualFolder}] ` : '')}${escapeHtml(f.fileName)}</option>`).join('')}
        </select>
      </div>`;
  } else if (z.type === 'announcement') {
    extra = `
      <div class="field" style="margin-bottom:6px;">
        <label>Duyuru Başlığı</label>
        <input type="text" class="input" value="${escapeHtml(z.annTitle || '')}" oninput="swSetSplitZoneProp('${side}','annTitle',this.value)">
      </div>
      <div class="field" style="margin-bottom:0;">
        <label>Duyuru Metni</label>
        <textarea class="textarea" rows="2" oninput="swSetSplitZoneProp('${side}','annBody',this.value)">${escapeHtml(z.annBody || '')}</textarea>
      </div>`;
  }

  return `
    <div class="field" style="margin-bottom:8px;">
      <select class="select" onchange="swSetSplitZoneType('${side}', this.value)">
        <option value="dining" ${z.type === 'dining' ? 'selected' : ''}>Haftalık Yemek Menüsü</option>
        <option value="daily_series" ${z.type === 'daily_series' ? 'selected' : ''}>Klasörden Günlük Seri</option>
        <option value="media" ${z.type === 'media' ? 'selected' : ''}>Tek Görsel / Video</option>
        <option value="seminar" ${z.type === 'seminar' ? 'selected' : ''}>Seminer Programı</option>
        <option value="announcement" ${z.type === 'announcement' ? 'selected' : ''}>Metin Duyurusu</option>
      </select>
    </div>
    ${extra}
  `;
}

function swSetSplitZoneType(side, type) {
  const z = side === 'left' ? SlideWiz.splitLeft : SlideWiz.splitRight;
  z.type = type;
  renderSlideWizardStep3();
}

function swSetSplitZoneProp(side, prop, val) {
  const z = side === 'left' ? SlideWiz.splitLeft : SlideWiz.splitRight;
  z[prop] = val;
}

function swSetSplitZoneMedia(side, url, ftype) {
  const z = side === 'left' ? SlideWiz.splitLeft : SlideWiz.splitRight;
  z.mediaUrl = url;
  z.mediaType = ftype === 'video' ? 'video' : 'image';
}

function swLoadSplitZoneFolder(side, folderName) {
  const z = side === 'left' ? SlideWiz.splitLeft : SlideWiz.splitRight;
  z.folder = folderName || '';
  if (!folderName) {
    z.items = [];
  } else {
    const raw = typeof getFilesInMediaFolder === 'function' ? getFilesInMediaFolder(folderName) : [];
    const sorted = typeof sortMediaItemsList === 'function' ? sortMediaItemsList(raw, z.sortOrder || 'natural_desc') : raw;
    z.items = sorted.map(f => ({ url: f.url, fileName: f.fileName, fileType: f.fileType || 'video' }));
  }
  renderSlideWizardStep3();
}

function swLoadSeriesFolder(folderName) {
  SlideWiz.seriesFolder = folderName || '';
  if (!folderName) {
    SlideWiz.seriesItems = [];
  } else {
    const raw = typeof getFilesInMediaFolder === 'function' ? getFilesInMediaFolder(folderName) : [];
    const sorted = typeof sortMediaItemsList === 'function' ? sortMediaItemsList(raw, SlideWiz.seriesSort || 'natural_desc') : raw;
    SlideWiz.seriesItems = sorted.map(f => ({ url: f.url, fileName: f.fileName, fileType: f.fileType || 'video' }));
  }
  renderSlideWizardStep3();
}

function validateAndCaptureSlideWizStep3() {
  if (SlideWiz.kind === 'media') {
    if (SlideWiz.mediaSource === 'upload') {
      const inp = document.getElementById('swUploadFilesInp');
      if (!inp || !inp.files || inp.files.length === 0) {
        showToast('Lütfen en az bir görsel veya video dosyası seçin.', 'error');
        return false;
      }
      SlideWiz._pendingFiles = Array.from(inp.files);
    } else {
      if (!SlideWiz.selectedLibraryUrl) {
        showToast('Lütfen medya arşivinden bir dosya seçin.', 'error');
        return false;
      }
    }
    return true;
  }

  if (SlideWiz.kind === 'split_screen') {
    for (const [label, z] of [['Sol Bölge', SlideWiz.splitLeft], ['Sağ Bölge', SlideWiz.splitRight]]) {
      if (z.type === 'daily_series' && (!z.items || z.items.length === 0)) {
        showToast(`${label} için bir medya klasörü seçin.`, 'error');
        return false;
      }
      if (z.type === 'media' && !z.mediaUrl) {
        showToast(`${label} için bir görsel veya video seçin.`, 'error');
        return false;
      }
    }
    // Eğer günlük seri varsa tarih aralığını otomatik öner
    const serZ = SlideWiz.splitRight.type === 'daily_series' ? SlideWiz.splitRight : (SlideWiz.splitLeft.type === 'daily_series' ? SlideWiz.splitLeft : null);
    if (serZ && serZ.items.length > 0) {
      SlideWiz.scheduleMode = 'date_range';
      if (!SlideWiz.startDate) SlideWiz.startDate = typeof getDefaultTomorrowIso === 'function' ? getDefaultTomorrowIso() : getLocalTodayIso();
      if (typeof addDaysToIso === 'function') {
        SlideWiz.endDate = addDaysToIso(SlideWiz.startDate, Math.max(0, serZ.items.length - 1));
      }
    }
    return true;
  }

  if (SlideWiz.kind === 'folder_series') {
    if (!SlideWiz.seriesItems || SlideWiz.seriesItems.length === 0) {
      showToast('Lütfen içinde dosya bulunan bir medya klasörü seçin.', 'error');
      return false;
    }
    SlideWiz.scheduleMode = 'date_range';
    if (typeof addDaysToIso === 'function') {
      SlideWiz.endDate = addDaysToIso(SlideWiz.startDate, Math.max(0, SlideWiz.seriesItems.length - 1));
    }
    return true;
  }

  if (SlideWiz.kind === 'seminar') {
    if (!SlideWiz.seminarId) {
      showToast('Lütfen bir seminer programı seçin.', 'error');
      return false;
    }
    return true;
  }

  if (SlideWiz.kind === 'live') {
    if (!SlideWiz.liveUrl) {
      showToast('Lütfen canlı yayın linkini girin.', 'error');
      return false;
    }
    return true;
  }

  if (SlideWiz.kind === 'embed') {
    if (!SlideWiz.embedCode) {
      showToast('Lütfen web adresi veya iframe kodunu girin.', 'error');
      return false;
    }
    return true;
  }
  return true;
}

function renderSlideWizardStep4() {
  const durInp = document.getElementById('swDurationInp');
  const waitChk = document.getElementById('swWaitForEndChk');
  const waitWrap = document.getElementById('swWaitForEndWrap');
  const schedWrap = document.getElementById('swScheduleWrap');
  const schedSel = document.getElementById('swScheduleModeSel');
  const sDate = document.getElementById('swStartDateInp');
  const eDate = document.getElementById('swEndDateInp');

  if (durInp) durInp.value = SlideWiz.durationSeconds || 20;
  if (waitChk) waitChk.checked = SlideWiz.waitForEnd !== false;
  if (waitWrap) waitWrap.style.display = (SlideWiz.kind === 'media' || SlideWiz.kind === 'split_screen' || SlideWiz.kind === 'folder_series') ? 'flex' : 'none';
  if (schedWrap) schedWrap.style.display = (SlideWiz.kind === 'live' || SlideWiz.kind === 'seminar') ? 'none' : 'block';
  if (schedSel) schedSel.value = SlideWiz.scheduleMode || 'always';
  if (sDate) sDate.value = SlideWiz.startDate || '';
  if (eDate) eDate.value = SlideWiz.endDate || SlideWiz.startDate || '';

  onSwScheduleModeChange();
  updateSwSummaryBox();
}

function onSwScheduleModeChange() {
  const mode = document.getElementById('swScheduleModeSel')?.value || 'always';
  SlideWiz.scheduleMode = mode;
  const sF = document.getElementById('swStartDateField');
  const eF = document.getElementById('swEndDateField');
  if (sF) sF.style.display = mode === 'always' ? 'none' : 'flex';
  if (eF) eF.style.display = mode === 'date_range' ? 'flex' : 'none';
  updateSwSummaryBox();
}

function updateSwSummaryBox() {
  const box = document.getElementById('swSummaryBox');
  if (!box) return;
  const kindNames = {
    media: 'Görsel / Video',
    split_screen: 'Bölünmüş Ekran',
    folder_series: 'Klasörden Günlük Seri',
    seminar: 'Seminer Programı',
    live: 'Canlı Yayın',
    embed: 'Web / Embed'
  };
  const targetSel = document.getElementById('swTargetScreenSel');
  const targetLabel = targetSel?.selectedOptions?.[0]?.textContent || SlideWiz.targetScreen;
  const dur = document.getElementById('swDurationInp')?.value || SlideWiz.durationSeconds;
  box.innerHTML = `
    <strong>Özet:</strong> "${escapeHtml(SlideWiz.title)}" • <strong>${kindNames[SlideWiz.kind] || SlideWiz.kind}</strong> • Hedef: <strong>${escapeHtml(targetLabel)}</strong> • Süre: <strong>${escapeHtml(String(dur))} sn</strong>
  `;
}

async function submitSlideWizard() {
  const btn = document.getElementById('swSaveBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Kaydediliyor...'; }

  try {
    SlideWiz.durationSeconds = Math.max(5, parseInt(document.getElementById('swDurationInp')?.value, 10) || 20);
    SlideWiz.waitForEnd = document.getElementById('swWaitForEndChk')?.checked !== false;
    SlideWiz.scheduleMode = document.getElementById('swScheduleModeSel')?.value || 'always';
    SlideWiz.startDate = SlideWiz.scheduleMode === 'always' ? '' : (document.getElementById('swStartDateInp')?.value || '');
    SlideWiz.endDate = SlideWiz.scheduleMode === 'always'
      ? ''
      : (SlideWiz.scheduleMode === 'single_date' ? SlideWiz.startDate : (document.getElementById('swEndDateInp')?.value || SlideWiz.startDate));

    if (SlideWiz.kind === 'media') {
      if (SlideWiz.mediaSource === 'upload') {
        const files = SlideWiz._pendingFiles || [];
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          const fd = new FormData();
          fd.append('file', f);
          const upRes = await fetch(`${apiBase}/api/mediacenter/upload`, { method: 'POST', body: fd });
          const upData = await upRes.json().catch(() => ({}));
          if (!upRes.ok || !upData.url) {
            showToast(`"${f.name}" yüklenemedi.`, 'error');
            continue;
          }
          const isVid = f.type.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/i.test(f.name);
          AppState.slides.push({
            id: 'sl_' + Date.now() + '_' + i,
            title: files.length > 1 ? `${SlideWiz.title} (${i + 1})` : SlideWiz.title,
            type: isVid ? 'video' : 'image',
            url: upData.url,
            durationSeconds: SlideWiz.durationSeconds,
            waitForEnd: SlideWiz.waitForEnd,
            frameless: SlideWiz.frameless,
            targetScreen: SlideWiz.targetScreen,
            isActive: true,
            scheduleMode: SlideWiz.scheduleMode,
            startDate: SlideWiz.startDate,
            endDate: SlideWiz.endDate
          });
        }
      } else {
        AppState.slides.push({
          id: 'sl_' + Date.now(),
          title: SlideWiz.title,
          type: SlideWiz.selectedLibraryType === 'video' ? 'video' : 'image',
          url: SlideWiz.selectedLibraryUrl,
          durationSeconds: SlideWiz.durationSeconds,
          waitForEnd: SlideWiz.waitForEnd,
          frameless: SlideWiz.frameless,
          targetScreen: SlideWiz.targetScreen,
          isActive: true,
          scheduleMode: SlideWiz.scheduleMode,
          startDate: SlideWiz.startDate,
          endDate: SlideWiz.endDate
        });
      }
      await pushFullDiningConfig(true);
    } else if (SlideWiz.kind === 'split_screen') {
      const effStart = SlideWiz.startDate || (typeof getDefaultTomorrowIso === 'function' ? getDefaultTomorrowIso() : getLocalTodayIso());
      SlideWiz.splitLeft.startDate = effStart;
      SlideWiz.splitRight.startDate = effStart;
      AppState.slides.push({
        id: 'split_' + Date.now(),
        title: SlideWiz.title,
        type: 'split_screen',
        url: '',
        html: '',
        streamId: '',
        durationSeconds: SlideWiz.durationSeconds,
        waitForEnd: SlideWiz.waitForEnd,
        frameless: false,
        targetScreen: SlideWiz.targetScreen,
        isActive: true,
        scheduleMode: SlideWiz.scheduleMode,
        startDate: SlideWiz.startDate,
        endDate: SlideWiz.endDate,
        splitConfig: {
          ratio: SlideWiz.splitRatio,
          left: JSON.parse(JSON.stringify(SlideWiz.splitLeft)),
          right: JSON.parse(JSON.stringify(SlideWiz.splitRight))
        }
      });
      await pushFullDiningConfig(true);
    } else if (SlideWiz.kind === 'folder_series') {
      const baseDate = SlideWiz.startDate || (typeof getDefaultTomorrowIso === 'function' ? getDefaultTomorrowIso() : getLocalTodayIso());
      const seriesGroupId = 'sergrp_' + Date.now();
      SlideWiz.seriesItems.forEach((it, idx) => {
        const dIso = typeof addDaysToIso === 'function' ? addDaysToIso(baseDate, idx) : baseDate;
        const cleanName = String(it.fileName || '').replace(/\.[^.]+$/, '');
        AppState.slides.push({
          id: `ser_${Date.now()}_${idx}`,
          seriesGroupId,
          seriesGroupTitle: SlideWiz.title,
          title: `${SlideWiz.title} — ${cleanName || (idx + 1)}`,
          type: it.fileType === 'video' ? 'video' : 'image',
          url: it.url,
          durationSeconds: SlideWiz.durationSeconds,
          waitForEnd: SlideWiz.waitForEnd,
          blurBg: SlideWiz.seriesBlurBg,
          frameless: true,
          targetScreen: SlideWiz.targetScreen,
          isActive: true,
          scheduleMode: 'single_date',
          startDate: dIso,
          endDate: dIso
        });
      });
      await pushFullDiningConfig(true);
    } else if (SlideWiz.kind === 'seminar') {
      const src = (AppState.seminarPrograms || []).find(p => p.id === SlideWiz.seminarId);
      if (src) {
        const clone = JSON.parse(JSON.stringify(src));
        clone.id = 'sem_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
        clone.title = SlideWiz.title;
        clone.displayStyle = SlideWiz.seminarDisplayStyle || 'daily_focus';
        clone.targetScreen = SlideWiz.targetScreen;
        clone.durationSeconds = SlideWiz.durationSeconds;
        clone.isActive = true;
        AppState.seminarPrograms.push(clone);
        await pushFullDiningConfig(true);
        if (typeof renderSeminarProgramsList === 'function') renderSeminarProgramsList();
      }
    } else if (SlideWiz.kind === 'live') {
      const targetScreens = (AppState.screens || []).filter(s => {
        if (typeof isConferenceScreenObj === 'function' && isConferenceScreenObj(s)) return false;
        const t = SlideWiz.targetScreen || 'ALL';
        if (t === 'ALL') return true;
        if (t.startsWith('GROUP:')) return (s.groupName || 'Genel').toLowerCase() === t.slice(6).toLowerCase();
        return s.deviceCode === t;
      });
      for (const sc of targetScreens) {
        const prof = typeof parseDeviceBehaviorProfile === 'function' ? parseDeviceBehaviorProfile(sc) : {};
        const streams = Array.isArray(prof.liveStreams) ? [...prof.liveStreams] : [];
        streams.push({
          id: 'live_' + Date.now(),
          sourceType: 'youtube',
          url: SlideWiz.liveUrl,
          channel: '',
          title: SlideWiz.title,
          durationSeconds: SlideWiz.durationSeconds,
          frameless: SlideWiz.liveFrameless
        });
        await patchScreenProfiles([sc.deviceCode], {
          liveEnabled: true,
          liveSourceType: 'youtube',
          liveStreamYoutubeUrl: SlideWiz.liveUrl,
          liveTitle: SlideWiz.title,
          liveShowMode: 'in_loop',
          liveLoopDuration: SlideWiz.durationSeconds,
          liveFrameless: SlideWiz.liveFrameless,
          liveStreams: streams
        });
      }
      if (typeof loadScreensList === 'function') await loadScreensList();
    } else if (SlideWiz.kind === 'embed') {
      const raw = SlideWiz.embedCode;
      const isIframe = raw.toLowerCase().includes('<iframe');
      AppState.slides.push({
        id: 'emb_' + Date.now(),
        title: SlideWiz.title,
        type: 'embed',
        url: isIframe ? '' : raw,
        html: isIframe ? raw : '',
        durationSeconds: SlideWiz.durationSeconds,
        targetScreen: SlideWiz.targetScreen,
        isActive: true,
        scheduleMode: SlideWiz.scheduleMode,
        startDate: SlideWiz.startDate,
        endDate: SlideWiz.endDate
      });
      await pushFullDiningConfig(true);
    }

    closeModal('slideWizardModal');
    if (typeof renderSlidesList === 'function') renderSlidesList();
    if (typeof renderDevicePlaylistOrderList === 'function') renderDevicePlaylistOrderList();
    showToast(`"${SlideWiz.title}" başarıyla eklendi ve yayınlandı!`, 'success');
  } catch (e) {
    showToast('Slayt eklenirken hata oluştu.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Kaydet ve Yayınla'; }
  }
}
