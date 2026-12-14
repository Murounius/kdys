// KDYS Yönetim Paneli — Seminer & Eğitim Programı Modülü
// Görsel (JPG/PNG) veya PDF dosyasından otomatik program okuma, çok günlük/haftalık düzenleme
// ve Yemek Menüsü ile aynı kurumsal tablo görünümünde slayt olarak yayınlama.

let pendingSeminarFile = null;
let editingSeminarDraft = null;

function getSeminarDayLabelFromIso(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', weekday: 'long' });
}

function getValidSeminarDays(prog) {
  return (prog?.days || []).filter(d => Array.isArray(d.sessions) && d.sessions.some(s => (s.title || '').trim() || (s.time || '').trim()));
}

function getCurrentLocalHHmm() {
  const now = new Date();
  return String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
}

function isSeminarEndTimePassedToday(prog, datedDays, isoDate) {
  const endTime = String(prog?.endTime || '').trim();
  if (!/^\d{2}:\d{2}$/.test(endTime)) return false;
  if (isoDate !== getLocalTodayIso()) return false;
  const mode = prog.scheduleMode || 'only_program_days';
  const isLastDay = datedDays.length === 0 || mode === 'always' || datedDays[datedDays.length - 1] === isoDate;
  if (!isLastDay) return false;
  return getCurrentLocalHHmm() >= endTime;
}

function isSeminarProgramActiveOnDate(prog, isoDate) {
  if (!prog || prog.isActive === false) return false;
  const days = getValidSeminarDays(prog);
  if (days.length === 0) return false;

  const mode = prog.scheduleMode || 'only_program_days';
  const datedDays = days.map(d => d.date).filter(Boolean).sort();

  let dayMatch = false;
  if (mode === 'always') {
    dayMatch = true;
  } else if (mode === 'date_range') {
    if (datedDays.length === 0) dayMatch = true;
    else dayMatch = isoDate >= datedDays[0] && isoDate <= datedDays[datedDays.length - 1];
  } else {
    // Varsayılan: only_program_days — yalnızca programın tanımlı olduğu günlerde göster
    dayMatch = datedDays.length > 0 ? datedDays.includes(isoDate) : true;
  }

  if (!dayMatch) return false;
  if (isSeminarEndTimePassedToday(prog, datedDays, isoDate)) return false;
  return true;
}

function renderSeminarProgramsList() {
  const list = AppState.seminarPrograms || [];
  const badge = document.getElementById('navSeminarCount');
  if (badge) {
    const activeCount = list.filter(p => p.isActive !== false).length;
    badge.textContent = String(activeCount);
    badge.style.display = activeCount > 0 ? 'inline-block' : 'none';
  }

  renderSlidesSeminarBanner();

  const container = document.getElementById('seminarProgramsList');
  if (!container) return;

  if (list.length === 0) {
    container.innerHTML = `
      <div class="card" style="text-align:center; padding:38px 20px;">
        <p style="font-weight:700; font-size:15px; margin-bottom:6px;">Henüz ekli seminer veya eğitim programı yok</p>
        <p class="card-sub" style="margin-bottom:16px;">Bir seminer programının <strong>görselini veya PDF dosyasını</strong> seçerek yemek menüsü gibi otomatik okuyabilir ya da manuel program oluşturabilirsiniz.</p>
        <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
          <label class="btn btn-primary" style="cursor:pointer;">
            Görsel / PDF'ten Program Ekle
            <input type="file" accept="image/*,.pdf,application/pdf" style="display:none;" onchange="handleSeminarFileUpload(this)">
          </label>
          <button class="btn btn-secondary" onclick="openNewSeminarManualModal()">+ Manuel Program Oluştur</button>
        </div>
      </div>
    `;
    return;
  }

  const today = getLocalTodayIso();
  container.innerHTML = list.map((p) => {
    const validDays = getValidSeminarDays(p);
    const totalSessions = validDays.reduce((acc, d) => acc + (d.sessions || []).length, 0);
    const dated = validDays.map(d => d.date).filter(Boolean).sort();
    const dateRangeStr = dated.length === 0
      ? 'Tarihsiz'
      : (dated.length === 1 ? formatIsoTr(dated[0]) : `${formatIsoTr(dated[0])} – ${formatIsoTr(dated[dated.length - 1])}`);

    const activeToday = isSeminarProgramActiveOnDate(p, today);
    const endedByTimeToday = isSeminarEndTimePassedToday(p, dated, today);
    const isPast = ((dated.length > 0 && dated[dated.length - 1] < today) || endedByTimeToday) && (p.scheduleMode || 'only_program_days') !== 'always';
    const isUnassigned = p.targetScreen === 'NONE';
    const statusBadge = p.isActive === false
      ? '<span class="badge">Pasif</span>'
      : (isUnassigned
          ? '<span class="badge badge-primary">Atanmaya Hazır (Henüz Ekrana Eklenmedi)</span>'
          : (activeToday
              ? '<span class="badge badge-success">Bugün Slaytta Yayında</span>'
              : (isPast
                  ? '<span class="badge">Tamamlandı</span>'
                  : '<span class="badge badge-accent">Program Gününü Bekliyor</span>')));

    const dayPills = validDays.map(d => {
      const lbl = d.date ? formatIsoTr(d.date) : (d.dayLabel || 'Gün');
      const isTodayPill = d.date === today;
      return `<span class="badge ${isTodayPill ? 'badge-primary' : ''}" style="font-size:11.5px;">${escapeHtml(lbl)} (${(d.sessions || []).length} oturum)</span>`;
    }).join('');

    return `
      <div class="card" style="${p.isActive === false ? 'opacity:0.65;' : ''}">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:14px; flex-wrap:wrap; margin-bottom:12px;">
          <div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <strong style="font-size:16px;">${escapeHtml(p.title || 'Seminer Programı')}</strong>
              ${statusBadge}
            </div>
            <div class="card-sub" style="margin-top:4px;">
              ${p.subtitle ? `${escapeHtml(p.subtitle)} • ` : ''}${escapeHtml(dateRangeStr)}${p.endTime ? ` (Bitiş: <strong>${escapeHtml(p.endTime)}</strong>)` : ''} • <strong>${validDays.length} Gün</strong> • ${totalSessions} Oturum
            </div>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" onclick="moveSeminarProgram('${escapeHtml(p.id)}', -1)" title="Sırada Yukarı Taşı">↑</button>
            <button class="btn btn-secondary btn-sm" onclick="moveSeminarProgram('${escapeHtml(p.id)}', 1)" title="Sırada Aşağı Taşı">↓</button>
            <button class="btn btn-soft btn-sm" onclick="duplicateSeminarProgram('${escapeHtml(p.id)}')" title="Ayrı bir slayt döngüsü için kopyasını oluştur">Çoğalt (Ayrı Slayt)</button>
            <button class="btn btn-primary btn-sm" onclick="openEditSeminarModal('${escapeHtml(p.id)}')">Programı Düzenle</button>
            <button class="btn btn-danger btn-sm" onclick="deleteSeminarProgram('${escapeHtml(p.id)}')">Sil</button>
          </div>
        </div>

        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:14px;">
          ${dayPills || '<span class="card-sub">Oturum girilmemiş</span>'}
        </div>

        <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap; padding-top:12px; border-top:1px solid var(--border);">
          <label style="display:flex; align-items:center; gap:6px; font-size:13px; font-weight:600; cursor:pointer;">
            <input type="checkbox" ${p.isActive !== false ? 'checked' : ''} onchange="quickUpdateSeminarProp('${escapeHtml(p.id)}', 'isActive', this.checked)">
            Slaytta Göster
          </label>

          <div style="display:flex; align-items:center; gap:6px;">
            <span class="card-sub" style="font-size:12px;">Süre (sn):</span>
            <input type="number" class="input" value="${Number(p.durationSeconds) || 20}" min="5" max="600" style="width:70px; padding:4px 8px; text-align:center;"
                   onchange="quickUpdateSeminarProp('${escapeHtml(p.id)}', 'durationSeconds', Math.max(5, parseInt(this.value,10)||20))">
          </div>

          <div style="display:flex; align-items:center; gap:6px;">
            <span class="card-sub" style="font-size:12px;">Yazı Boyutu (px):</span>
            <input type="number" class="input" value="${Number(p.fontSize) || 15}" min="10" max="32" style="width:66px; padding:4px 8px; text-align:center; font-weight:700;"
                   onchange="quickUpdateSeminarProp('${escapeHtml(p.id)}', 'fontSize', Math.max(10, Math.min(32, parseInt(this.value,10)||15)))">
          </div>

          <div style="display:flex; align-items:center; gap:6px;" title="Son gün bu saat geldiğinde seminer otomatik yayından kalkar (boşsa gün sonuna kadar sürer)">
            <span class="card-sub" style="font-size:12px;">Bitiş Saati:</span>
            <input type="time" class="input" value="${escapeHtml(p.endTime || '')}" style="width:108px; padding:4px 6px; font-weight:600;"
                   onchange="quickUpdateSeminarProp('${escapeHtml(p.id)}', 'endTime', this.value)">
          </div>

          <select class="select" style="width:auto; padding:5px 10px; font-size:12.5px;"
                  onchange="quickUpdateSeminarProp('${escapeHtml(p.id)}', 'scheduleMode', this.value)">
            <option value="only_program_days" ${(p.scheduleMode || 'only_program_days') === 'only_program_days' ? 'selected' : ''}>Yalnızca Program Olan Günlerde</option>
            <option value="date_range" ${p.scheduleMode === 'date_range' ? 'selected' : ''}>İlk–Son Gün Arasında Her Gün</option>
            <option value="always" ${p.scheduleMode === 'always' ? 'selected' : ''}>Her Gün Slaytta Göster</option>
          </select>

          <select class="select" style="width:auto; padding:5px 10px; font-size:12.5px;"
                  onchange="quickUpdateSeminarProp('${escapeHtml(p.id)}', 'displayStyle', this.value)">
            <option value="both_slides" ${p.displayStyle === 'both_slides' ? 'selected' : ''}>Haftalık + Günün Programı (Arka Arkaya 2 Slayt)</option>
            <option value="weekly_table" ${(p.displayStyle || 'weekly_table') === 'weekly_table' ? 'selected' : ''}>Sadece Haftalık / Çok Günlü Program</option>
            <option value="daily_focus" ${p.displayStyle === 'daily_focus' ? 'selected' : ''}>Sadece Bugünün Programı</option>
          </select>

          <select class="select" style="width:auto; padding:5px 10px; font-size:12.5px;" title="Bugünden itibaren ekranda kaç gün gösterilsin?"
                  onchange="quickUpdateSeminarProp('${escapeHtml(p.id)}', 'visibleDaysCount', parseInt(this.value, 10) || 0)">
            <option value="0" ${!(Number(p.visibleDaysCount) > 0) ? 'selected' : ''}>Gün Sayısı: Tümü</option>
            <option value="1" ${Number(p.visibleDaysCount) === 1 ? 'selected' : ''}>Bugünden 1 Gün</option>
            <option value="2" ${Number(p.visibleDaysCount) === 2 ? 'selected' : ''}>Bugünden 2 Gün</option>
            <option value="3" ${Number(p.visibleDaysCount) === 3 ? 'selected' : ''}>Bugünden 3 Gün</option>
            <option value="4" ${Number(p.visibleDaysCount) === 4 ? 'selected' : ''}>Bugünden 4 Gün</option>
            <option value="5" ${Number(p.visibleDaysCount) === 5 ? 'selected' : ''}>Bugünden 5 Gün</option>
          </select>

          <select class="select" style="width:auto; padding:5px 10px; font-size:12.5px;" title="Bu seminer hangi ekranlarda gösterilsin?"
                  onchange="quickUpdateSeminarProp('${escapeHtml(p.id)}', 'targetScreen', this.value)">
            ${buildTargetScreenOptionsHtml(p.targetScreen || 'ALL', { allowNone: true })}
          </select>
        </div>
      </div>
    `;
  }).join('');
}

function renderSlidesSeminarBanner() {
  const banner = document.getElementById('slidesSeminarSummaryBanner');
  if (!banner) return;
  const list = AppState.seminarPrograms || [];
  const today = getLocalTodayIso();
  const activeToday = list.filter(p => isSeminarProgramActiveOnDate(p, today));
  const enabledCount = list.filter(p => p.isActive !== false).length;

  if (list.length === 0) {
    banner.style.display = 'none';
    return;
  }

  banner.style.display = 'block';
  banner.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:10px;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
        <div>
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="badge ${activeToday.length > 0 ? 'badge-success' : 'badge-accent'}">Seminer Slaytı</span>
            <strong style="font-size:13.5px;">${activeToday.length > 0
              ? `Bugün Yayında (${activeToday.length} Program)`
              : (enabledCount > 0 ? `${enabledCount} aktif seminer programı kendi günlerinde yayına girecek` : 'Tüm seminer programları gizli')}</strong>
          </div>
          <div class="card-sub">Seminer programlarını buradan tek tıkla gösterebilir/gizleyebilir, sırasını ve süresini değiştirebilirsiniz.</div>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="navigateTo('page-seminars')">Seminer Programlarını Yönet</button>
      </div>
      ${list.map(p => {
        const orderKey = 'seminar:' + p.id;
        const pos = typeof getGlobalSlideOrderIndex === 'function' ? getGlobalSlideOrderIndex(orderKey) : -1;
        return `
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; padding-top:8px; border-top:1px solid var(--border); opacity:${p.isActive === false ? '0.6' : '1'};">
          <div style="display:flex; align-items:center; gap:8px;">
            ${pos >= 0 ? `<span class="badge badge-primary">#${pos + 1}</span>` : ''}
            <strong style="font-size:13px;">${escapeHtml(p.title || 'Seminer Programı')}</strong>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <label style="display:flex; align-items:center; gap:5px; font-size:12.5px; font-weight:600; cursor:pointer;">
              <input type="checkbox" ${p.isActive !== false ? 'checked' : ''} onchange="quickUpdateSeminarProp('${escapeHtml(p.id)}', 'isActive', this.checked)"> Göster
            </label>
            <label style="font-size:12.5px; color:var(--text-secondary);">Yazı (px):</label>
            <input type="number" id="slideSemFont_${escapeHtml(p.id)}" class="input" value="${Number(p.fontSize) || 15}" min="10" max="32"
                   style="width:62px; padding:4px 6px; text-align:center; font-weight:700;"
                   onchange="quickUpdateSeminarProp('${escapeHtml(p.id)}', 'fontSize', Math.max(10, Math.min(32, parseInt(this.value,10)||15)))">
            <label style="font-size:12.5px; color:var(--text-secondary);">Süre (sn):</label>
            <input type="number" id="slideSemDur_${escapeHtml(p.id)}" class="input" value="${Number(p.durationSeconds) || 20}" min="5" max="600"
                   style="width:66px; padding:4px 6px; text-align:center; font-weight:700;"
                   onchange="quickUpdateSeminarProp('${escapeHtml(p.id)}', 'durationSeconds', Math.max(5, parseInt(this.value,10)||20))">
            <button type="button" class="btn btn-secondary btn-sm" onclick="moveGlobalSlideOrder('${escapeHtml(orderKey)}', -1)" title="Genel döngüde yukarı al">↑</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="moveGlobalSlideOrder('${escapeHtml(orderKey)}', 1)" title="Genel döngüde aşağı al">↓</button>
          </div>
        </div>
      `;}).join('')}
    </div>
  `;
}

async function quickUpdateSeminarProp(id, key, value) {
  const prog = (AppState.seminarPrograms || []).find(p => p.id === id);
  if (!prog) return;
  prog[key] = value;
  renderSeminarProgramsList();
  await pushFullDiningConfig(false);
}

async function deleteSeminarProgram(id) {
  const prog = (AppState.seminarPrograms || []).find(p => p.id === id);
  if (!prog) return;
  if (!confirm(`"${prog.title}" seminer programını silmek istediğinize emin misiniz?`)) return;
  AppState.seminarPrograms = (AppState.seminarPrograms || []).filter(p => p.id !== id);
  renderSeminarProgramsList();
  await pushFullDiningConfig(false);
}

async function moveSeminarProgram(id, delta) {
  const list = AppState.seminarPrograms || [];
  const idx = list.findIndex(p => p.id === id);
  const target = idx + delta;
  if (idx < 0 || target < 0 || target >= list.length) return;
  const item = list.splice(idx, 1)[0];
  list.splice(target, 0, item);
  renderSeminarProgramsList();
  await pushFullDiningConfig(false);
}

async function duplicateSeminarProgram(id) {
  const src = (AppState.seminarPrograms || []).find(p => p.id === id);
  if (!src) return;
  const copy = JSON.parse(JSON.stringify(src));
  copy.id = 'sem_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  // Eğer kopyalanan tüm günler ise yenisini sadece bugüne, değilse tersine ayarla ki kullanıcı iki slayt olarak döndürebilsin
  if ((src.displayStyle || 'weekly_table') === 'weekly_table') {
    copy.displayStyle = 'daily_focus';
    copy.title = (src.title || 'Seminer Programı') + ' (Günün Programı)';
  } else {
    copy.title = (src.title || 'Seminer Programı') + ' (Ek Slayt)';
  }
  const idx = AppState.seminarPrograms.findIndex(p => p.id === id);
  AppState.seminarPrograms.splice(idx + 1, 0, copy);
  renderSeminarProgramsList();
  await pushFullDiningConfig(false);
  showToast('Seminer programı kopyası ayrı slayt olarak eklendi.', 'success');
}

// ============================================================================
// GÖRSEL VEYA PDF DOSYASINDAN OTOMATİK SEMİNER PROGRAMI OKUMA (GEMINI API)
// ============================================================================
function readBinaryFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Dosya okunamadı.'));
    reader.onload = () => {
      const str = String(reader.result || '');
      const base64 = str.includes(',') ? str.split(',')[1] : str;
      resolve({ mime: file.type || 'application/pdf', base64 });
    };
    reader.readAsDataURL(file);
  });
}

async function handleSeminarFileUpload(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  input.value = '';

  const apiKey = (localStorage.getItem('kdys_gemini_api_key') || '').trim();
  if (!apiKey) {
    pendingSeminarFile = file;
    promptGeminiApiKey();
    showToast('Seminer belgesini okumak için önce Gemini API anahtarınızı girin.', 'info');
    return;
  }

  await processSeminarFile(file, apiKey);
}

async function processSeminarFile(file, apiKey) {
  const statusBar = document.getElementById('semAiStatusBar');
  const setStatus = (text, isWarn = false) => {
    if (!statusBar) return;
    statusBar.style.display = 'block';
    statusBar.className = isWarn ? 'notice warn' : 'notice';
    statusBar.textContent = text;
  };

  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (isPdf && file.size > 18 * 1024 * 1024) {
    showToast('PDF dosyası 18 MB sınırını aşıyor. Daha küçük bir PDF veya ekran görüntüsü yükleyin.', 'error');
    return;
  }

  setStatus(isPdf ? 'PDF seminer programı hazırlanıyor...' : 'Seminer görseli hazırlanıyor...');

  let fileData;
  try {
    fileData = isPdf
      ? await readBinaryFileAsBase64(file)
      : await compressImageFileToJpegBase64(file, 1600);
  } catch (e) {
    if (statusBar) statusBar.style.display = 'none';
    showToast('Dosya okunamadı.', 'error');
    return;
  }

  const currentYear = new Date().getFullYear();
  const promptText = `Bu seminer / eğitim / toplantı programını (${isPdf ? 'PDF belgesi' : 'görsel'}) dikkatlice oku ve günlere bölünmüş saatli akış olarak SADECE saf JSON nesnesi döndür (markdown, kod bloğu veya açıklama yazma).
Şu anki yıl: ${currentYear}. Eğer belgede tarih varsa ama yıl yazmıyorsa ${currentYear} yılını kullan.
JSON formatı:
{
  "title": "Seminer veya Eğitim Başlığı",
  "subtitle": "Yer, salon veya düzenleyen birim (varsa, yoksa boş string)",
  "days": [
    {
      "date": "YYYY-MM-DD (belgede tarih yoksa boş string)",
      "dayLabel": "Pazartesi / 1. Gün vb.",
      "sessions": [
        {
          "time": "09:30 - 10:30",
          "title": "Oturum / Ders / Konu başlığı (birden fazla alt başlık varsa \\n ile ayır)",
          "speaker": "Konuşmacı adı, unvanı ve görevi (unvan/kurum bilgisini ASLA silme; birden fazla konuşmacı varsa her birini \\n ile yeni satıra yaz)",
          "location": "Salon / yer (varsa, yoksa boş string)"
        }
      ]
    }
  ]
}
Kurallar:
- Yalnızca program bulunan günleri days dizisine ekle.
- Saatleri kronolojik sırayla ve Türkçe karakterleri (ç,ğ,ı,İ,ö,ş,ü) doğru yaz.
- Konuşmacıların unvan, görev ve kurum bilgilerini (ör. "Dr. Mustafa ACAR / İzmir Dini Yüksek İhtisas Merkezi Müdürü") kesinlikle kısaltma veya atlama; belgede nasılsa eksiksiz aktar.
- Aynı oturumda birden fazla konuşmacı varsa her konuşmacıyı unvanıyla birlikte yeni satıra (\\n) yaz.
- Yemek / çay arası gibi akış maddeleri varsa kısa ve temiz biçimde ekle.`;

  let models = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.0-flash', 'gemini-flash-latest', 'gemini-2.5-flash'];
  try {
    setStatus('API anahtarı ve uygun Gemini modelleri kontrol ediliyor...');
    const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    const listJson = await listRes.json().catch(() => ({}));
    if (!listRes.ok) {
      const apiErr = listJson?.error?.message || `HTTP ${listRes.status}`;
      setStatus(`API Anahtarı Hatası: ${apiErr}`, true);
      showToast('API Anahtarı Hatası: ' + apiErr, 'error');
      return;
    }
    if (Array.isArray(listJson.models)) {
      const valid = listJson.models
        .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map(m => String(m.name || '').replace(/^models\//, ''))
        .filter(name => name.includes('gemini') && !name.includes('embedding') && !name.includes('tts') && !name.includes('image-generation'));

      const prioritized = [
        ...valid.filter(n => n === 'gemini-3.5-flash-lite'),
        ...valid.filter(n => n === 'gemini-3.5-flash'),
        ...valid.filter(n => n.startsWith('gemini-3') && n.includes('flash')),
        ...valid.filter(n => n === 'gemini-flash-latest' || n === 'gemini-flash-lite-latest'),
        ...valid.filter(n => n.includes('flash') && !n.includes('2.0') && !n.includes('2.5')),
        ...valid.filter(n => n.startsWith('gemini-3')),
        ...valid.filter(n => n.includes('flash')),
        ...valid.filter(n => !n.includes('flash'))
      ];
      if (prioritized.length > 0) models = [...new Set(prioritized)].slice(0, 8);
    }
  } catch (e) {}

  let parsed = null;
  const errorLog = [];

  for (const model of models) {
    setStatus(`${isPdf ? 'PDF' : 'Görsel'} okunuyor (${model})...`);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 75000);
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: promptText },
              { inline_data: { mime_type: fileData.mime, data: fileData.base64 } }
            ]
          }],
          generationConfig: { temperature: 0.1 }
        })
      });
      clearTimeout(timer);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        errorLog.push(`${model}: ${json?.error?.message || ('HTTP ' + res.status)}`);
        continue;
      }
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const clean = rawText.replace(/```json|```/g, '').trim();
      const objMatch = clean.match(/\{[\s\S]*\}/);
      if (objMatch) {
        const candidate = JSON.parse(objMatch[0]);
        if (candidate && Array.isArray(candidate.days) && candidate.days.length > 0) {
          parsed = candidate;
          break;
        }
      }
      errorLog.push(`${model}: Program yapısı okunamadı`);
    } catch (e) {
      errorLog.push(e?.name === 'AbortError' ? `${model}: Zaman aşımı (75 sn)` : `${model}: ${e?.message || 'Ağ hatası'}`);
    }
  }

  if (!parsed) {
    const errText = errorLog.slice(0, 2).join(' | ') || 'Bilinmeyen hata';
    setStatus(`Belge okunamadı → ${errText}`, true);
    showToast('Seminer belgesi okunamadı: ' + errText, 'error');
    return;
  }

  if (statusBar) statusBar.style.display = 'none';

  const today = getLocalTodayIso();
  const normalizedDays = parsed.days.map((d, idx) => {
    let iso = (d.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      iso = addDaysToIso(today, idx);
    }
    const sessions = Array.isArray(d.sessions) ? d.sessions.map(s => ({
      time: (s.time || '').trim(),
      title: (s.title || '').trim(),
      speaker: (s.speaker || '').trim(),
      location: (s.location || '').trim()
    })).filter(s => s.title || s.time) : [];
    return {
      date: iso,
      dayLabel: (d.dayLabel || '').trim() || getSeminarDayLabelFromIso(iso),
      sessions: sessions.length > 0 ? sessions : [{ time: '09:30 - 10:30', title: '', speaker: '', location: '' }]
    };
  });

  const draft = {
    id: 'sem_' + Date.now(),
    title: (parsed.title || file.name.replace(/\.[^.]+$/, '') || 'Seminer Programı').trim(),
    subtitle: (parsed.subtitle || '').trim(),
    isActive: true,
    targetScreen: 'NONE',
    durationSeconds: 20,
    scheduleMode: 'only_program_days',
    displayStyle: 'weekly_table',
    fontSize: 15,
    days: normalizedDays
  };

  openSeminarEditorWithDraft(draft, true);
  showToast(`${normalizedDays.length} günlük seminer programı okundu. Kaydettiğinizde ekranlara atamaya hazır olacaktır.`, 'success');
}

// ============================================================================
// SEMİNER DÜZENLEME MODALI (MANUEL & OKUNAN PROGRAMLAR)
// ============================================================================
function openNewSeminarManualModal() {
  const today = getLocalTodayIso();
  openSeminarEditorWithDraft({
    id: 'sem_' + Date.now(),
    title: 'Kurumsal Seminer Programı',
    subtitle: '',
    isActive: true,
    targetScreen: 'NONE',
    durationSeconds: 20,
    scheduleMode: 'only_program_days',
    displayStyle: 'weekly_table',
    fontSize: 15,
    days: [
      {
        date: today,
        dayLabel: getSeminarDayLabelFromIso(today),
        sessions: [
          { time: '09:30 - 10:30', title: 'Açılış ve Tanışma', speaker: '', location: '' },
          { time: '10:45 - 12:00', title: '1. Oturum', speaker: '', location: '' }
        ]
      }
    ]
  }, true);
}

function openEditSeminarModal(id) {
  const orig = (AppState.seminarPrograms || []).find(p => p.id === id);
  if (!orig) return;
  const clone = JSON.parse(JSON.stringify(orig));
  openSeminarEditorWithDraft(clone, false);
}

function openSeminarEditorWithDraft(draft, isNew) {
  editingSeminarDraft = draft;
  editingSeminarDraft._isNew = !!isNew;

  document.getElementById('semEditorModalTitle').textContent = isNew ? 'Seminer Programı Ekle ve Yayınla' : 'Seminer Programını Düzenle';
  document.getElementById('semEdTitle').value = draft.title || '';
  document.getElementById('semEdSubtitle').value = draft.subtitle || '';
  document.getElementById('semEdDuration').value = Number(draft.durationSeconds) || 20;
  document.getElementById('semEdScheduleMode').value = draft.scheduleMode || 'only_program_days';
  document.getElementById('semEdDisplayStyle').value = draft.displayStyle || 'weekly_table';
  document.getElementById('semEdFontSize').value = Number(draft.fontSize) || 15;
  const endTimeEl = document.getElementById('semEdEndTime');
  if (endTimeEl) endTimeEl.value = draft.endTime || '';
  document.getElementById('semEdAlignStartDate').value = draft.days?.[0]?.date || getLocalTodayIso();

  renderSeminarDraftDays();
  openModal('seminarEditorModal');
}

function captureSeminarDraftFromDom() {
  if (!editingSeminarDraft) return;
  editingSeminarDraft.title = (document.getElementById('semEdTitle')?.value || '').trim();
  editingSeminarDraft.subtitle = (document.getElementById('semEdSubtitle')?.value || '').trim();
  editingSeminarDraft.durationSeconds = Math.max(5, parseInt(document.getElementById('semEdDuration')?.value, 10) || 20);
  editingSeminarDraft.scheduleMode = document.getElementById('semEdScheduleMode')?.value || 'only_program_days';
  editingSeminarDraft.displayStyle = document.getElementById('semEdDisplayStyle')?.value || 'weekly_table';
  editingSeminarDraft.fontSize = Math.max(10, Math.min(32, parseInt(document.getElementById('semEdFontSize')?.value, 10) || 15));
  editingSeminarDraft.endTime = (document.getElementById('semEdEndTime')?.value || '').trim();

  const dayCards = document.querySelectorAll('#semEdDaysContainer .sem-day-editor-card');
  const days = [];
  dayCards.forEach((card) => {
    const dateVal = card.querySelector('.sem-day-date')?.value || '';
    const labelVal = card.querySelector('.sem-day-label')?.value.trim() || getSeminarDayLabelFromIso(dateVal);
    const sessions = [];
    card.querySelectorAll('.sem-session-row').forEach(row => {
      const time = row.querySelector('.sem-s-time')?.value.trim() || '';
      const title = row.querySelector('.sem-s-title')?.value.trim() || '';
      const speaker = row.querySelector('.sem-s-speaker')?.value.trim() || '';
      const location = row.querySelector('.sem-s-loc')?.value.trim() || '';
      if (time || title || speaker || location) {
        sessions.push({ time, title, speaker, location });
      }
    });
    days.push({ date: dateVal, dayLabel: labelVal, sessions });
  });
  editingSeminarDraft.days = days;
}

function renderSeminarDraftDays() {
  const box = document.getElementById('semEdDaysContainer');
  if (!box || !editingSeminarDraft) return;

  box.innerHTML = (editingSeminarDraft.days || []).map((day, dIdx) => `
    <div class="sem-day-editor-card" style="border:1px solid var(--border); border-radius:10px; padding:12px 14px; background:var(--bg-subtle); margin-bottom:12px;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:10px;">
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span class="badge badge-primary">${dIdx + 1}. Gün</span>
          <input type="date" class="input sem-day-date" value="${escapeHtml(day.date || '')}" style="width:155px; padding:5px 8px;"
                 onchange="onSeminarDayDateChanged(${dIdx}, this.value)">
          <input type="text" class="input sem-day-label" value="${escapeHtml(day.dayLabel || getSeminarDayLabelFromIso(day.date))}"
                 placeholder="Gün başlığı" style="width:200px; padding:5px 8px;">
        </div>
        <div style="display:flex; gap:6px;">
          <button type="button" class="btn btn-soft btn-sm" onclick="addSeminarSessionRow(${dIdx})">+ Oturum Ekle</button>
          <button type="button" class="btn btn-danger btn-sm" onclick="removeSeminarDay(${dIdx})">Günü Sil</button>
        </div>
      </div>

      <div style="display:flex; flex-direction:column; gap:6px;">
        ${(day.sessions || []).map((s, sIdx) => `
          <div class="sem-session-row" style="display:grid; grid-template-columns: 120px 1.45fr 1.35fr 0.75fr auto; gap:6px; align-items:start;">
            <input type="text" class="input sem-s-time" value="${escapeHtml(s.time || '')}" placeholder="09:30 - 10:30" style="padding:6px 8px; font-size:12.5px;">
            <textarea class="textarea sem-s-title" rows="2" placeholder="Oturum / Konu Başlığı (Enter ile alt satıra geçilebilir)" style="padding:5px 8px; font-size:12.5px; font-weight:600; min-height:44px; resize:vertical;">${escapeHtml(s.title || '')}</textarea>
            <textarea class="textarea sem-s-speaker" rows="2" placeholder="Konuşmacı / Unvan (Enter ile her kişiyi alt satıra yazın)" style="padding:5px 8px; font-size:12.5px; min-height:44px; resize:vertical;">${escapeHtml(s.speaker || '')}</textarea>
            <input type="text" class="input sem-s-loc" value="${escapeHtml(s.location || '')}" placeholder="Salon / Yer" style="padding:6px 8px; font-size:12.5px;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="removeSeminarSessionRow(${dIdx}, ${sIdx})" title="Oturumu sil">×</button>
          </div>
        `).join('')}
      </div>
    </div>
  `).join('');
}

function onSeminarDayDateChanged(dIdx, newIso) {
  captureSeminarDraftFromDom();
  if (editingSeminarDraft.days[dIdx]) {
    editingSeminarDraft.days[dIdx].date = newIso;
    editingSeminarDraft.days[dIdx].dayLabel = getSeminarDayLabelFromIso(newIso);
  }
  renderSeminarDraftDays();
}

function alignSeminarDaysFromStartDate() {
  captureSeminarDraftFromDom();
  const baseDate = document.getElementById('semEdAlignStartDate')?.value;
  if (!baseDate || !editingSeminarDraft) return;
  editingSeminarDraft.days.forEach((d, idx) => {
    const nextIso = addDaysToIso(baseDate, idx);
    d.date = nextIso;
    d.dayLabel = getSeminarDayLabelFromIso(nextIso);
  });
  renderSeminarDraftDays();
  showToast('Tüm günlerin tarihleri başlangıç tarihinden itibaren ardışık hizalandı.', 'success');
}

function addSeminarDayToDraft() {
  captureSeminarDraftFromDom();
  const lastDate = editingSeminarDraft.days.length > 0
    ? editingSeminarDraft.days[editingSeminarDraft.days.length - 1].date
    : getLocalTodayIso();
  const nextDate = lastDate ? addDaysToIso(lastDate, 1) : getLocalTodayIso();
  editingSeminarDraft.days.push({
    date: nextDate,
    dayLabel: getSeminarDayLabelFromIso(nextDate),
    sessions: [{ time: '09:30 - 10:30', title: '', speaker: '', location: '' }]
  });
  renderSeminarDraftDays();
}

function removeSeminarDay(dIdx) {
  captureSeminarDraftFromDom();
  editingSeminarDraft.days.splice(dIdx, 1);
  renderSeminarDraftDays();
}

function addSeminarSessionRow(dIdx) {
  captureSeminarDraftFromDom();
  if (!editingSeminarDraft.days[dIdx]) return;
  editingSeminarDraft.days[dIdx].sessions.push({ time: '', title: '', speaker: '', location: '' });
  renderSeminarDraftDays();
}

function removeSeminarSessionRow(dIdx, sIdx) {
  captureSeminarDraftFromDom();
  if (!editingSeminarDraft.days[dIdx]) return;
  editingSeminarDraft.days[dIdx].sessions.splice(sIdx, 1);
  renderSeminarDraftDays();
}

async function saveSeminarDraftToSystem() {
  captureSeminarDraftFromDom();
  if (!editingSeminarDraft) return;
  if (!editingSeminarDraft.title) {
    showToast('Lütfen seminer başlığını girin.', 'error');
    return;
  }
  const cleanDays = (editingSeminarDraft.days || []).filter(d => d.sessions && d.sessions.length > 0);
  if (cleanDays.length === 0) {
    showToast('Lütfen en az bir gün ve oturum ekleyin.', 'error');
    return;
  }

  const record = {
    id: editingSeminarDraft.id || ('sem_' + Date.now()),
    title: editingSeminarDraft.title,
    subtitle: editingSeminarDraft.subtitle || '',
    isActive: editingSeminarDraft.isActive !== false,
    durationSeconds: editingSeminarDraft.durationSeconds || 20,
    scheduleMode: editingSeminarDraft.scheduleMode || 'only_program_days',
    displayStyle: editingSeminarDraft.displayStyle || 'weekly_table',
    targetScreen: editingSeminarDraft.targetScreen || 'NONE',
    fontSize: editingSeminarDraft.fontSize || 15,
    endTime: editingSeminarDraft.endTime || '',
    days: cleanDays
  };

  if (!Array.isArray(AppState.seminarPrograms)) AppState.seminarPrograms = [];
  const idx = AppState.seminarPrograms.findIndex(x => x.id === record.id);
  if (idx >= 0) {
    AppState.seminarPrograms[idx] = record;
  } else {
    AppState.seminarPrograms.unshift(record);
  }

  closeModal('seminarEditorModal');
  renderSeminarProgramsList();
  const ok = await pushFullDiningConfig(true);
  if (ok) {
    showToast(record.targetScreen === 'NONE'
      ? `"${record.title}" kaydedildi. İstediğiniz ekranın sayfasından veya Slayt Sihirbazından ekleyebilirsiniz.`
      : `"${record.title}" kaydedildi ve güncellendi.`, 'success');
  } else {
    showToast('Seminer kaydedilirken sunucu hatası oluştu.', 'error');
  }
}
