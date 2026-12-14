// KDYS Yönetim Paneli — Sınırsız Haftalık Yemek Menüsü & Yemekhane Ekran Görünümü

let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth() + 1;
let selectedMenuDate = getLocalTodayIso();
let activeMealTab = 'Lunch';
let calMonthMap = {};
let dayMenuState = {
  breakfast: [],
  lunch: [],
  dinner: [],
  breakfastHours: '07:30 - 09:00',
  lunchHours: '12:00 - 13:30',
  dinnerHours: '18:00 - 19:30'
};
let aiParsedWeekRows = [];

function getDefaultHoursForMeal(dateIso, mealType) {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  const isWeekend = dow === 0 || dow === 6;
  if (mealType === 'Breakfast') return isWeekend ? '08:00 - 10:00' : '07:00 - 09:00';
  if (mealType === 'Lunch') return '12:00 - 13:30';
  return '18:00 - 19:30';
}

// ============================================================================
// 1. AYLIK TAKVİM VE SINIRSIZ HAFTA GEZİNME
// ============================================================================
async function renderCalendar() {
  const titleEl = document.getElementById('calMonthTitle');
  const gridEl = document.getElementById('calendarDaysGrid');
  if (!titleEl || !gridEl) return;

  const monthNames = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  titleEl.textContent = `${monthNames[calMonth - 1]} ${calYear}`;

  try {
    const res = await fetch(`${apiBase}/api/dining/calendar?year=${calYear}&month=${calMonth}`);
    if (res.ok) {
      const list = await res.json();
      calMonthMap = {};
      list.forEach(item => { calMonthMap[item.date] = item; });
    }
  } catch (e) {}

  const firstDay = new Date(calYear, calMonth - 1, 1);
  const daysInMonth = new Date(calYear, calMonth, 0).getDate();
  const startOffset = (firstDay.getDay() + 6) % 7; // Pazartesi=0
  const todayIso = getLocalTodayIso();

  let html = '';
  for (let i = 0; i < startOffset; i++) {
    html += '<div></div>';
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${calYear}-${String(calMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const info = calMonthMap[iso];
    const cls = [
      'cal-day',
      iso === selectedMenuDate ? 'selected' : '',
      iso === todayIso ? 'today' : ''
    ].filter(Boolean).join(' ');

    const dots = info ? `
      ${info.hasBreakfast ? '<span class="cal-dot b"></span>' : ''}
      ${info.hasLunch ? '<span class="cal-dot l"></span>' : ''}
      ${info.hasDinner ? '<span class="cal-dot d"></span>' : ''}
    ` : '';

    html += `
      <div class="${cls}" onclick="selectMenuDate('${iso}')">
        <div class="day-num">${day}</div>
        <div class="cal-dots">${dots}</div>
      </div>
    `;
  }
  gridEl.innerHTML = html;
}

function changeCalMonth(delta) {
  calMonth += delta;
  if (calMonth > 12) { calMonth = 1; calYear++; }
  if (calMonth < 1) { calMonth = 12; calYear--; }
  renderCalendar();
}

function jumpToToday() {
  selectMenuDate(getLocalTodayIso());
}

function shiftSelectedDate(days) {
  selectMenuDate(addDaysToIso(selectedMenuDate, days));
}

async function selectMenuDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return;
  selectedMenuDate = isoDate;
  const [y, m] = isoDate.split('-').map(Number);
  calYear = y;
  calMonth = m;

  const jumpInp = document.getElementById('manualDateJump');
  if (jumpInp) jumpInp.value = isoDate;

  const mon = getMondayOfIso(isoDate);
  const sun = addDaysToIso(mon, 6);
  const headEl = document.getElementById('selectedDateHeader');
  const subEl = document.getElementById('selectedWeekRangeSub');
  if (headEl) headEl.textContent = formatIsoTr(isoDate, true);
  if (subEl) subEl.textContent = `Hafta: ${formatIsoTr(mon)} — ${formatIsoTr(sun)}`;

  renderCalendar();
  renderPlannedWeeksList();
  await loadDayMenu(isoDate);
  await loadWeeklySummaryTable(isoDate);
}

// ============================================================================
// 2. KAYITLI TÜM HAFTALAR (SINIRSIZ) & HAFTA KOPYALAMA
// ============================================================================
async function loadPlannedWeeks() {
  try {
    const res = await fetch(`${apiBase}/api/dining/weeks`);
    if (res.ok) {
      AppState.plannedWeeks = await res.json();
      renderPlannedWeeksList();
      refreshOverviewStats();
    }
  } catch (e) {}
}

function renderPlannedWeeksList() {
  const container = document.getElementById('plannedWeeksList');
  if (!container) return;
  const currentMon = getMondayOfIso(selectedMenuDate);

  if (!AppState.plannedWeeks || AppState.plannedWeeks.length === 0) {
    container.innerHTML = '<p class="card-sub">Henüz kayıtlı hafta yok. Takvimden herhangi bir gün seçerek menü ekleyebilirsiniz.</p>';
    return;
  }

  container.innerHTML = AppState.plannedWeeks.map(w => `
    <div class="week-item ${w.mondayDate === currentMon ? 'active' : ''}" onclick="selectMenuDate('${w.mondayDate}')">
      <div>
        <div style="font-size:13px;">${escapeHtml(w.label)}</div>
        <div class="card-sub">${w.filledDays} / 7 gün dolu</div>
      </div>
      <span class="badge ${w.filledDays >= 5 ? 'badge-success' : 'badge-accent'}">${w.filledDays} gün</span>
    </div>
  `).join('');
}

function jumpToNextEmptyWeek() {
  let candidateMon = getMondayOfIso(getLocalTodayIso());
  const existing = new Set((AppState.plannedWeeks || []).map(w => w.mondayDate));
  for (let i = 0; i < 200; i++) {
    if (!existing.has(candidateMon)) break;
    candidateMon = addDaysToIso(candidateMon, 7);
  }
  selectMenuDate(candidateMon);
  showToast(`Yeni hafta seçildi: ${formatIsoTr(candidateMon)}`, 'info');
}

function openCopyWeekModal() {
  const curMon = getMondayOfIso(selectedMenuDate);
  document.getElementById('copySrcMonday').value = curMon;
  document.getElementById('copyDstMonday').value = addDaysToIso(curMon, 7);
  openModal('copyWeekModal');
}

async function submitCopyWeek() {
  const sourceMonday = document.getElementById('copySrcMonday').value;
  const targetMonday = document.getElementById('copyDstMonday').value;
  if (!sourceMonday || !targetMonday) {
    showToast('Lütfen kaynak ve hedef tarih seçin.', 'error');
    return;
  }
  try {
    const res = await fetch(`${apiBase}/api/dining/copy-week`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceMonday, targetMonday })
    });
    const data = await res.json();
    if (res.ok && data.success) {
      closeModal('copyWeekModal');
      showToast(data.message || 'Hafta kopyalandı.', 'success');
      await loadPlannedWeeks();
      await selectMenuDate(data.targetMonday || targetMonday);
    } else {
      showToast(data.message || 'Kopyalama yapılamadı.', 'error');
    }
  } catch (e) {
    showToast('Sunucuya bağlanılamadı.', 'error');
  }
}

async function deleteCurrentWeekMenus() {
  const mon = getMondayOfIso(selectedMenuDate);
  const sun = addDaysToIso(mon, 6);
  if (!confirm(`${formatIsoTr(mon)} — ${formatIsoTr(sun)} haftasının tüm menülerini silmek istediğinize emin misiniz?`)) return;
  try {
    const res = await fetch(`${apiBase}/api/dining/week?mondayDate=${mon}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Seçili haftanın menüsü temizlendi.', 'success');
      await loadPlannedWeeks();
      await selectMenuDate(selectedMenuDate);
    }
  } catch (e) {
    showToast('Silme sırasında hata oluştu.', 'error');
  }
}

// ============================================================================
// 3. GÜNÜN 3 ÖĞÜNÜNÜ DÜZENLEME VE KAYDETME
// ============================================================================
async function loadDayMenu(isoDate) {
  try {
    const res = await fetch(`${apiBase}/api/dining/day-menu?date=${isoDate}`);
    if (res.ok) {
      const data = await res.json();
      dayMenuState.breakfast = (data.breakfast || []).map(x => ({ name: x.name || '', isActive: x.isActive !== false }));
      dayMenuState.lunch = (data.lunch || []).map(x => ({ name: x.name || '', isActive: x.isActive !== false }));
      dayMenuState.dinner = (data.dinner || []).map(x => ({ name: x.name || '', isActive: x.isActive !== false }));
      dayMenuState.breakfastHours = data.breakfastServiceHours || getDefaultHoursForMeal(isoDate, 'Breakfast');
      dayMenuState.lunchHours = data.lunchServiceHours || getDefaultHoursForMeal(isoDate, 'Lunch');
      dayMenuState.dinnerHours = data.dinnerServiceHours || getDefaultHoursForMeal(isoDate, 'Dinner');
    }
  } catch (e) {}

  ['breakfast', 'lunch', 'dinner'].forEach(k => {
    if (dayMenuState[k].length === 0) {
      dayMenuState[k] = [{ name: '', isActive: true }, { name: '', isActive: true }, { name: '', isActive: true }, { name: '', isActive: true }];
    }
  });
  renderMealSlots();
}

function captureCurrentMealSlotsToMemory() {
  const key = activeMealTab.toLowerCase();
  const rows = document.querySelectorAll('#mealSlotsContainer .dish-row');
  if (rows.length > 0) {
    dayMenuState[key] = Array.from(rows).map(row => ({
      name: row.querySelector('input[type="text"]').value.trim(),
      isActive: row.querySelector('input[type="checkbox"]').checked
    }));
  }
  const hrs = document.getElementById('mealServiceHoursInput');
  if (hrs) {
    dayMenuState[`${key}Hours`] = hrs.value.trim();
  }
}

function switchMealTab(mealType) {
  captureCurrentMealSlotsToMemory();
  activeMealTab = mealType;
  document.getElementById('mealTabBreakfast').classList.toggle('active', mealType === 'Breakfast');
  document.getElementById('mealTabLunch').classList.toggle('active', mealType === 'Lunch');
  document.getElementById('mealTabDinner').classList.toggle('active', mealType === 'Dinner');
  renderMealSlots();
}

function renderMealSlots() {
  const container = document.getElementById('mealSlotsContainer');
  if (!container) return;
  const key = activeMealTab.toLowerCase();
  const items = dayMenuState[key] || [];

  const hrs = document.getElementById('mealServiceHoursInput');
  if (hrs) hrs.value = dayMenuState[`${key}Hours`] || getDefaultHoursForMeal(selectedMenuDate, activeMealTab);

  container.innerHTML = items.map((item, idx) => `
    <div class="dish-row">
      <input type="checkbox" ${item.isActive !== false ? 'checked' : ''} title="Ekranda göster">
      <span style="font-size:12px; color:var(--text-muted); width:22px;">${idx + 1}.</span>
      <input type="text" class="input" value="${escapeHtml(item.name)}" placeholder="Yemek adı yazın..." style="padding:6px 10px;">
      <button type="button" class="btn btn-secondary btn-sm" onclick="removeMealSlot(${idx})" title="Satırı kaldır">Sil</button>
    </div>
  `).join('');
}

function addNewMealSlot() {
  captureCurrentMealSlotsToMemory();
  const key = activeMealTab.toLowerCase();
  dayMenuState[key].push({ name: '', isActive: true });
  renderMealSlots();
}

function removeMealSlot(idx) {
  captureCurrentMealSlotsToMemory();
  const key = activeMealTab.toLowerCase();
  if (dayMenuState[key].length <= 1) {
    dayMenuState[key][0].name = '';
  } else {
    dayMenuState[key].splice(idx, 1);
  }
  renderMealSlots();
}

function importQuickText(appendMode) {
  const raw = (document.getElementById('quickTextInput')?.value || '').trim();
  if (!raw) {
    showToast('Lütfen yemek listesini yazın.', 'error');
    return;
  }
  const names = raw
    .split(/(?:,|\n|(?<!\d)\s*\/\s*|\s*\/\s*(?!\d))/)
    .map(s => normalizeTurkishDishName(s.trim()))
    .filter(Boolean);
  if (names.length === 0) return;

  captureCurrentMealSlotsToMemory();
  const key = activeMealTab.toLowerCase();
  const existing = appendMode ? dayMenuState[key].filter(x => x.name) : [];
  dayMenuState[key] = [...existing, ...names.map(n => ({ name: n, isActive: true }))];
  document.getElementById('quickTextInput').value = '';
  renderMealSlots();
  showToast(`${names.length} çeşit listeye aktarıldı.`, 'success');
}

async function saveSingleMealApi(mealType) {
  const key = mealType.toLowerCase();
  const items = (dayMenuState[key] || [])
    .filter(x => x.name && x.name.trim())
    .map((x, idx) => ({
      name: normalizeTurkishDishName(x.name.trim()),
      title: `${idx + 1}. Çeşit`,
      imageUrl: null,
      calories: 0,
      allergens: null,
      isActive: x.isActive !== false
    }));

  const payload = {
    date: selectedMenuDate,
    mealType,
    serviceHours: dayMenuState[`${key}Hours`] || getDefaultHoursForMeal(selectedMenuDate, mealType),
    items,
    calories: null,
    dietaryNote: null
  };

  const res = await fetch(`${apiBase}/api/dining/save-meal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  let msg = '';
  try {
    const data = await res.json();
    msg = data?.message || '';
  } catch (e) {}
  return { ok: res.ok, status: res.status, message: msg };
}

async function saveActiveMeal() {
  captureCurrentMealSlotsToMemory();
  try {
    const r = await saveSingleMealApi(activeMealTab);
    if (r.ok) {
      showToast('Öğün kaydedildi ve ekranlara gönderildi.', 'success');
      await renderCalendar();
      await loadPlannedWeeks();
      await loadWeeklySummaryTable(selectedMenuDate);
    } else {
      showToast(r.message || `Kaydetme başarısız (HTTP ${r.status}).`, 'error');
    }
  } catch (e) {
    showToast('Sunucuya bağlanılamadı.', 'error');
  }
}

async function saveAllDayMeals() {
  captureCurrentMealSlotsToMemory();
  try {
    const r1 = await saveSingleMealApi('Breakfast');
    const r2 = await saveSingleMealApi('Lunch');
    const r3 = await saveSingleMealApi('Dinner');
    const failed = [
      !r1.ok ? `Kahvaltı (${r1.message || r1.status})` : null,
      !r2.ok ? `Öğle (${r2.message || r2.status})` : null,
      !r3.ok ? `Akşam (${r3.message || r3.status})` : null
    ].filter(Boolean);

    if (failed.length === 0) {
      showToast('Günün tüm öğünleri kaydedildi.', 'success');
    } else {
      showToast('Kaydedilemeyen öğün: ' + failed.join(', '), 'error');
    }
    await renderCalendar();
    await loadPlannedWeeks();
    await loadWeeklySummaryTable(selectedMenuDate);
  } catch (e) {
    showToast('Kaydetme sırasında hata oluştu.', 'error');
  }
}

async function loadWeeklySummaryTable(refIso) {
  const tbody = document.getElementById('weeklySummaryTableBody');
  if (!tbody) return;
  try {
    const res = await fetch(`${apiBase}/api/dining/screen-data?deviceCode=KDYS-DINE-01&refDate=${refIso}`);
    if (!res.ok) return;
    const data = await res.json();
    const rows = data.weeklyMenus || [];
    tbody.innerHTML = rows.map(r => `
      <tr style="cursor:pointer; ${r.date === selectedMenuDate ? 'background:var(--primary-soft);' : ''}" onclick="selectMenuDate('${r.date}')">
        <td><strong>${escapeHtml(r.dayName)}</strong><div class="card-sub">${escapeHtml(r.date)}</div></td>
        <td>${escapeHtml(r.breakfast || '—')}</td>
        <td>${escapeHtml(r.lunch || '—')}</td>
        <td>${escapeHtml(r.dinner || '—')}</td>
      </tr>
    `).join('');
  } catch (e) {}
}

// ============================================================================
// 4. GÖRSELDEN HAFTALIK MENÜ AKTARMA (ELECTRON UYUMLU MODAL + HIZLI GÖRSEL KÜÇÜLTME)
// ============================================================================
let pendingMenuImageFile = null;

function promptGeminiApiKey() {
  const cur = localStorage.getItem('kdys_gemini_api_key') || '';
  const inp = document.getElementById('geminiApiKeyInput');
  if (inp) inp.value = cur;
  openModal('apiKeyModal');
  setTimeout(() => { if (inp) inp.focus(); }, 60);
}

async function saveGeminiApiKeyFromModal() {
  const val = (document.getElementById('geminiApiKeyInput')?.value || '').trim();
  if (!val) {
    showToast('Lütfen geçerli bir Gemini API anahtarı girin.', 'error');
    return;
  }
  localStorage.setItem('kdys_gemini_api_key', val);
  closeModal('apiKeyModal');
  showToast('API anahtarı kaydedildi.', 'success');

  if (pendingMenuImageFile) {
    const fileToProcess = pendingMenuImageFile;
    pendingMenuImageFile = null;
    await processMenuImageFile(fileToProcess, val);
  }
  if (typeof pendingSeminarFile !== 'undefined' && pendingSeminarFile) {
    const semFile = pendingSeminarFile;
    pendingSeminarFile = null;
    if (typeof processSeminarFile === 'function') {
      await processSeminarFile(semFile, val);
    }
  }
}

async function compressImageFileToJpegBase64(file, maxDim = 1800) {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Dosya okunamadı.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve({ mime: file.type || 'image/jpeg', base64: String(reader.result).split(',')[1] });
      img.onload = () => {
        let w = img.width, h = img.height;
        if (w > maxDim || h > maxDim) {
          const r = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * r);
          h = Math.round(h * r);
        }
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/jpeg', 0.88);
        resolve({ mime: 'image/jpeg', base64: dataUrl.split(',')[1] });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleMenuImageUpload(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  input.value = '';

  const apiKey = (localStorage.getItem('kdys_gemini_api_key') || '').trim();
  if (!apiKey) {
    pendingMenuImageFile = file;
    promptGeminiApiKey();
    showToast('Görseli okumak için önce Gemini API anahtarınızı girin.', 'info');
    return;
  }

  await processMenuImageFile(file, apiKey);
}

function readMenuPdfAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('PDF dosyası okunamadı.'));
    reader.onload = () => {
      const str = String(reader.result || '');
      const base64 = str.includes(',') ? str.split(',')[1] : str;
      resolve({ mime: file.type || 'application/pdf', base64 });
    };
    reader.readAsDataURL(file);
  });
}

async function processMenuImageFile(file, apiKey) {
  const statusBar = document.getElementById('aiParseStatusBar');
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (isPdf && file.size > 18 * 1024 * 1024) {
    showToast('PDF dosyası 18 MB sınırını aşıyor. Daha küçük bir PDF veya ekran görüntüsü yükleyin.', 'error');
    return;
  }

  if (statusBar) {
    statusBar.style.display = 'block';
    statusBar.className = 'notice';
    statusBar.textContent = isPdf
      ? 'PDF yemek menüsü hazırlanıyor ve okunuyor, lütfen bekleyin...'
      : 'Görsel hazırlanıyor ve okunuyor, lütfen bekleyin...';
  }

  let imgData;
  try {
    imgData = isPdf
      ? await readMenuPdfAsBase64(file)
      : await compressImageFileToJpegBase64(file, 1400);
  } catch (e) {
    if (statusBar) statusBar.style.display = 'none';
    showToast(isPdf ? 'PDF dosyası açılamadı.' : 'Görsel dosyası açılamadı.', 'error');
    return;
  }

  const promptText = `Bu haftalık yemek menüsü ${isPdf ? 'PDF belgesini' : 'görselini'} eksiksiz oku. Sadece saf JSON dizisi döndür (markdown veya açıklama yok).
Format: [{"dayName":"Pazartesi","dateStr":"YYYY-MM-DD","breakfast":["..."],"lunch":["..."],"dinner":["..."]}]
ÖNEMLİ: Pazartesi'den Pazar'a kadar TÜM 7 GÜNÜ ve özellikle son sütun/satırdaki PAZAR AKŞAM yemeğini kesinlikle atlamadan oku.
Türkçe karakterleri (ç,ğ,ı,İ,ö,ş,ü) eksiksiz ve doğru yaz. Tarih okunabiliyorsa YYYY-MM-DD yaz, yoksa boş bırak.`;

  // 1. Kullanıcının API anahtarında gerçekten aktif olan modelleri ListModels ile otomatik keşfet
  let models = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.0-flash', 'gemini-flash-latest', 'gemini-2.5-flash'];
  try {
    if (statusBar) statusBar.textContent = 'API anahtarı ve uygun modeller kontrol ediliyor...';
    const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    const listJson = await listRes.json().catch(() => ({}));
    if (!listRes.ok) {
      const apiErr = listJson?.error?.message || `HTTP ${listRes.status}`;
      if (statusBar) {
        statusBar.className = 'notice warn';
        statusBar.textContent = `API Anahtarı Hatası: ${apiErr}`;
      }
      showToast('API Anahtarı Hatası: ' + apiErr, 'error');
      return;
    }
    if (Array.isArray(listJson.models)) {
      const valid = listJson.models
        .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map(m => String(m.name || '').replace(/^models\//, ''))
        .filter(name => name.includes('gemini') && !name.includes('embedding') && !name.includes('tts') && !name.includes('image-generation'));

      // Güncel Gemini 3.5 / 3.x Flash modellerini önceliklendir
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
      if (prioritized.length > 0) {
        models = [...new Set(prioritized)].slice(0, 8);
      }
    }
  } catch (e) {}

  let parsed = null;
  const errorLog = [];

  for (const model of models) {
    if (statusBar) statusBar.textContent = `${isPdf ? 'PDF' : 'Görsel'} okunuyor (${model})...`;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60000);
      const reqBody = {
        contents: [{
          parts: [
            { text: promptText },
            { inline_data: { mime_type: imgData.mime, data: imgData.base64 } }
          ]
        }],
        generationConfig: {
          temperature: 0.1
        }
      };

      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(reqBody)
      });
      clearTimeout(timer);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        errorLog.push(`${model}: ${json?.error?.message || ('HTTP ' + res.status)}`);
        continue;
      }
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const clean = rawText.replace(/```json|```/g, '').trim();
      const arrMatch = clean.match(/\[[\s\S]*\]/);
      if (arrMatch) {
        parsed = JSON.parse(arrMatch[0]);
        break;
      } else {
        errorLog.push(`${model}: JSON formatı alınamadı`);
      }
    } catch (e) {
      errorLog.push(e?.name === 'AbortError' ? `${model}: Zaman aşımı (60 sn)` : `${model}: ${e?.message || 'Ağ hatası'}`);
    }
  }

  if (!parsed || !Array.isArray(parsed) || parsed.length === 0) {
    const summaryErr = errorLog.slice(0, 2).join(' | ') || 'Bilinmeyen hata';
    if (statusBar) {
      statusBar.className = 'notice warn';
      statusBar.textContent = `Görsel okunamadı → ${summaryErr}`;
    }
    showToast('Görsel okunamadı: ' + summaryErr, 'error');
    return;
  }

  if (statusBar) statusBar.style.display = 'none';

  const firstIso = (parsed[0]?.dateStr && /^\d{4}-\d{2}-\d{2}$/.test(parsed[0].dateStr))
    ? getMondayOfIso(parsed[0].dateStr)
    : getMondayOfIso(selectedMenuDate);

  aiParsedWeekRows = parsed.map((row, i) => ({
    dayName: row.dayName || `Gün ${i + 1}`,
    isoDate: addDaysToIso(firstIso, i),
    breakfast: (row.breakfast || []).map(normalizeTurkishDishName),
    lunch: (row.lunch || []).map(normalizeTurkishDishName),
    dinner: (row.dinner || []).map(normalizeTurkishDishName)
  }));

  document.getElementById('aiTargetMondayInput').value = firstIso;
  renderAiReviewTable();
  openModal('aiWeeklyReviewModal');
}

function applyAiTargetMonday(dateVal) {
  if (!dateVal) return;
  const mon = getMondayOfIso(dateVal);
  document.getElementById('aiTargetMondayInput').value = mon;
  aiParsedWeekRows.forEach((row, i) => {
    row.isoDate = addDaysToIso(mon, i);
  });
  renderAiReviewTable();
}

function shiftAiTargetMonday(deltaDays) {
  const cur = document.getElementById('aiTargetMondayInput').value || getMondayOfIso(selectedMenuDate);
  applyAiTargetMonday(addDaysToIso(cur, deltaDays));
}

function renderAiReviewTable() {
  const box = document.getElementById('aiReviewTableContainer');
  if (!box) return;
  box.innerHTML = `
    <table class="table">
      <thead>
        <tr><th style="width:125px;">Tarih</th><th>Kahvaltı</th><th>Öğle</th><th>Akşam</th></tr>
      </thead>
      <tbody>
        ${aiParsedWeekRows.map((r, idx) => `
          <tr data-ai-row="${idx}">
            <td><strong>${escapeHtml(r.dayName)}</strong><div class="card-sub">${escapeHtml(r.isoDate)}</div></td>
            <td><textarea class="textarea ai-meal-b" rows="2" oninput="aiParsedWeekRows[${idx}].breakfast=this.value.split(',').map(s=>normalizeTurkishDishName(s.trim())).filter(Boolean)">${escapeHtml(r.breakfast.join(', '))}</textarea></td>
            <td><textarea class="textarea ai-meal-l" rows="2" oninput="aiParsedWeekRows[${idx}].lunch=this.value.split(',').map(s=>normalizeTurkishDishName(s.trim())).filter(Boolean)">${escapeHtml(r.lunch.join(', '))}</textarea></td>
            <td><textarea class="textarea ai-meal-d" rows="2" oninput="aiParsedWeekRows[${idx}].dinner=this.value.split(',').map(s=>normalizeTurkishDishName(s.trim())).filter(Boolean)">${escapeHtml(r.dinner.join(', '))}</textarea></td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

async function saveAiWeeklyMenuToSystem() {
  // Kaydetmeden önce DOM'daki tüm kutuları (özellikle son satır Pazar akşamı) kesin senkronize et
  document.querySelectorAll('#aiReviewTableContainer tr[data-ai-row]').forEach(tr => {
    const idx = parseInt(tr.getAttribute('data-ai-row'), 10);
    if (!aiParsedWeekRows[idx]) return;
    const parseVal = (sel) => (tr.querySelector(sel)?.value || '').split(/,|\n/).map(s => normalizeTurkishDishName(s.trim())).filter(Boolean);
    aiParsedWeekRows[idx].breakfast = parseVal('.ai-meal-b');
    aiParsedWeekRows[idx].lunch = parseVal('.ai-meal-l');
    aiParsedWeekRows[idx].dinner = parseVal('.ai-meal-d');
  });

  const btn = document.getElementById('aiSaveWeekBtn');
  btn.disabled = true;
  btn.textContent = 'Kaydediliyor...';
  let saved = 0;

  for (const row of aiParsedWeekRows) {
    const meals = [
      { type: 'Breakfast', list: row.breakfast },
      { type: 'Lunch', list: row.lunch },
      { type: 'Dinner', list: row.dinner }
    ];
    for (const m of meals) {
      if (!m.list || m.list.length === 0) continue;
      try {
        await fetch(`${apiBase}/api/dining/save-meal`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            date: row.isoDate,
            mealType: m.type,
            serviceHours: getDefaultHoursForMeal(row.isoDate, m.type),
            items: m.list.map((name, i) => ({
              name: normalizeTurkishDishName(name),
              title: `${i + 1}. Çeşit`,
              imageUrl: null,
              calories: 0,
              allergens: null,
              isActive: true
            }))
          })
        });
        saved++;
      } catch (e) {}
    }
  }

  btn.disabled = false;
  btn.textContent = 'Haftayı Sisteme Kaydet';
  closeModal('aiWeeklyReviewModal');
  showToast(`Haftalık menü (${saved} öğün) kaydedildi.`, 'success');
  await loadPlannedWeeks();
  if (aiParsedWeekRows[0]?.isoDate) {
    await selectMenuDate(aiParsedWeekRows[0].isoDate);
  }
}

// ============================================================================
// 5. YEMEKHANE EKRAN GÖRÜNÜMÜ & CONFIG YÜKLEME / KAYDETME
// ============================================================================
async function loadDiningConfig() {
  try {
    const res = await fetch(`${apiBase}/api/dining/screen-data?deviceCode=KDYS-DINE-01`);
    if (!res.ok) return;
    const data = await res.json();
    const cfg = data.config || {};
    AppState.diningConfig = cfg;

    if (document.getElementById('cfgDisplayMode')) document.getElementById('cfgDisplayMode').value = cfg.mainZoneDisplayMode || 'fullscreen_slideshow';
    if (document.getElementById('cfgSlideInterval')) document.getElementById('cfgSlideInterval').value = cfg.sideZoneSlideIntervalSeconds || 15;
    if (document.getElementById('slidesWeeklyDurationInp')) document.getElementById('slidesWeeklyDurationInp').value = cfg.sideZoneSlideIntervalSeconds || 15;
    if (document.getElementById('cfgWeeklyFontSize')) document.getElementById('cfgWeeklyFontSize').value = cfg.weeklyTableFontSize || 15;
    try {
      const mObj = JSON.parse(cfg.mainZoneCustomMediaJson || '{}');
      if (mObj && !Array.isArray(mObj) && mObj._safeMargin) {
        if (document.getElementById('cfgSafePadX')) document.getElementById('cfgSafePadX').value = parseInt(mObj._safeMargin.padX, 10) || 0;
        if (document.getElementById('cfgSafePadY')) document.getElementById('cfgSafePadY').value = parseInt(mObj._safeMargin.padY, 10) || 0;
      }
    } catch (e) {}
    if (document.getElementById('cfgShowWeeklySlide')) document.getElementById('cfgShowWeeklySlide').checked = cfg.showWeeklySummaryInSideZone !== false;
    if (document.getElementById('slidesWeeklyEnabledChk')) document.getElementById('slidesWeeklyEnabledChk').checked = cfg.showWeeklySummaryInSideZone !== false;
    if (document.getElementById('cfgShowTicker')) document.getElementById('cfgShowTicker').checked = cfg.showMarqueeTicker !== false;
    if (document.getElementById('cfgTicker')) document.getElementById('cfgTicker').value = cfg.marqueeTickerText || 'Afiyet olsun.';
    if (document.getElementById('cfgInstName')) document.getElementById('cfgInstName').value = cfg.institutionName || 'Kurumsal Dijital Yayın Sistemi';
    if (document.getElementById('cfgBreakfastStart')) document.getElementById('cfgBreakfastStart').value = cfg.breakfastStartTime || '22:00';
    if (document.getElementById('cfgLunchStart')) document.getElementById('cfgLunchStart').value = cfg.lunchStartTime || '10:00';
    if (document.getElementById('cfgDinnerStart')) document.getElementById('cfgDinnerStart').value = cfg.dinnerStartTime || '15:00';

    if (cfg.logoUrl) {
      if (document.getElementById('cfgLogoUrl')) document.getElementById('cfgLogoUrl').value = cfg.logoUrl;
      const img = document.getElementById('cfgLogoPreview');
      if (img) { img.src = cfg.logoUrl; img.style.display = 'block'; }
    }
    updateInstitutionHeaderPreview();

    // Slayt listesini ve embed listesini yükle
    let parsedSlides = [];
    try { parsedSlides = JSON.parse(cfg.sideZoneCustomMediaJson || '[]'); } catch (e) {}
    if (!Array.isArray(parsedSlides)) parsedSlides = [];

    // Eski ayrı embed listesi varsa tek birleşik slayt takvimine aktar
    let parsedEmbeds = [];
    try { parsedEmbeds = JSON.parse(cfg.externalEmbedsJson || '[]'); } catch (e) {}
    if (Array.isArray(parsedEmbeds) && parsedEmbeds.length > 0) {
      parsedEmbeds.forEach(em => {
        if (!parsedSlides.some(s => s.id === em.id)) {
          parsedSlides.push({
            id: em.id || ('emb_' + Date.now() + Math.random()),
            title: em.title || 'Web İçeriği',
            type: 'embed',
            html: em.html || '',
            durationSeconds: em.durationSeconds || 20,
            isActive: em.isActive !== false,
            scheduleMode: em.scheduleMode || 'always',
            startDate: em.startDate || '',
            endDate: em.endDate || ''
          });
        }
      });
    }

    AppState.slides = parsedSlides.map((s, idx) => ({
      ...s,
      id: s.id || ('sl_' + Date.now() + '_' + idx),
      title: s.title || `Slayt ${idx + 1}`,
      type: s.type || 'image',
      url: s.url || '',
      html: s.html || '',
      streamId: s.streamId || '',
      durationSeconds: Number(s.durationSeconds) || Number(cfg.sideZoneSlideIntervalSeconds) || 15,
      waitForEnd: typeof s.waitForEnd === 'boolean' ? s.waitForEnd : (s.type === 'video' || s.type === 'split_screen'),
      blurBg: !!s.blurBg,
      frameless: !!s.frameless,
      targetScreen: s.targetScreen || 'ALL',
      isActive: s.isActive !== false,
      scheduleMode: s.scheduleMode || (s.startDate ? 'single_date' : 'always'),
      startDate: s.startDate || '',
      endDate: s.endDate || ''
    }));

    // Seminer ve Eğitim Programlarını yükle
    let parsedSeminars = [];
    try { parsedSeminars = JSON.parse(cfg.seminarProgramsJson || '[]'); } catch (e) {}
    AppState.seminarPrograms = Array.isArray(parsedSeminars) ? parsedSeminars : [];

    if (typeof renderSlidesList === 'function') renderSlidesList();
    if (typeof renderSlidesSeminarBanner === 'function') renderSlidesSeminarBanner();
    if (typeof refreshWeeklyOrderBadge === 'function') refreshWeeklyOrderBadge();
    if (typeof renderSlideCalendar === 'function') renderSlideCalendar();
    if (typeof renderSeminarProgramsList === 'function') renderSeminarProgramsList();
    refreshOverviewStats();
  } catch (e) {}
}

async function pushFullDiningConfig(silent = false) {
  const cfg = AppState.diningConfig || {};
  const payload = {
    institutionName: document.getElementById('cfgInstName')?.value.trim() || cfg.institutionName || 'Kurumsal Dijital Yayın Sistemi',
    logoUrl: document.getElementById('cfgLogoUrl') ? document.getElementById('cfgLogoUrl').value : (cfg.logoUrl || ''),
    showDishImages: false,
    showAllergens: false,
    showCalories: false,
    showMarqueeTicker: cfg.showMarqueeTicker !== false,
    showWeeklySummaryInSideZone: document.getElementById('slidesWeeklyEnabledChk') ? document.getElementById('slidesWeeklyEnabledChk').checked : (cfg.showWeeklySummaryInSideZone !== false),
    showAnnouncementsInSideZone: false,
    breakfastStartTime: cfg.breakfastStartTime || '22:00',
    lunchStartTime: cfg.lunchStartTime || '10:00',
    dinnerStartTime: cfg.dinnerStartTime || '15:00',
    sideZoneSlideIntervalSeconds: parseInt(document.getElementById('slidesWeeklyDurationInp')?.value, 10) || Number(cfg.sideZoneSlideIntervalSeconds) || 15,
    marqueeTickerText: cfg.marqueeTickerText || 'Afiyet olsun.',
    sideZoneCustomMediaJson: JSON.stringify(AppState.slides || []),
    mainZoneDisplayMode: 'fullscreen_slideshow',
    mainZoneCustomMediaJson: cfg.mainZoneCustomMediaJson || '{}',
    externalEmbedHtml: '',
    showExternalEmbed: false,
    externalEmbedSlideTitle: 'Web İçeriği',
    weeklyTableFontSize: parseInt(document.getElementById('cfgWeeklyFontSize')?.value, 10) || 15,
    externalEmbedsJson: '[]',
    seminarProgramsJson: JSON.stringify(AppState.seminarPrograms || [])
  };

  const res = await fetch(`${apiBase}/api/dining/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (res.ok) {
    if (!silent) showToast('Ayarlar kaydedildi ve ekranlara yayınlandı.', 'success');
    refreshOverviewStats();
    return true;
  }
  if (!silent) showToast('Ayarlar kaydedilemedi.', 'error');
  return false;
}

async function saveDiningAppearance() {
  await pushFullDiningConfig(false);
}

async function uploadLogoFile(input) {
  if (!input.files || !input.files[0]) return;
  const fd = new FormData();
  fd.append('file', input.files[0]);
  try {
    const res = await fetch(`${apiBase}/api/dining/upload-logo`, { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok && data.url) {
      document.getElementById('cfgLogoUrl').value = data.url;
      const img = document.getElementById('cfgLogoPreview');
      img.src = data.url;
      img.style.display = 'block';
      updateInstitutionHeaderPreview();
      showToast('Logo yüklendi. Kaydet butonuna basarak yayına alın.', 'success');
    }
  } catch (e) {
    showToast('Logo yüklenemedi.', 'error');
  }
  input.value = '';
}

function clearLogo() {
  document.getElementById('cfgLogoUrl').value = '';
  const img = document.getElementById('cfgLogoPreview');
  if (img) { img.src = ''; img.style.display = 'none'; }
  updateInstitutionHeaderPreview();
}

function updateInstitutionHeaderPreview() {
  const titleEl = document.getElementById('instHeaderPreviewTitle');
  const logoEl = document.getElementById('instHeaderPreviewLogo');
  if (titleEl) {
    titleEl.textContent = document.getElementById('cfgInstName')?.value.trim() || 'Kurumsal Dijital Yayın Sistemi';
  }
  if (logoEl) {
    const url = document.getElementById('cfgLogoUrl')?.value.trim() || '';
    if (url) {
      logoEl.src = url;
      logoEl.style.display = 'block';
    } else {
      logoEl.src = '';
      logoEl.style.display = 'none';
    }
  }
}

async function saveWeeklyMenuFontSize() {
  const ok = await pushFullDiningConfig(true);
  if (ok) showToast('Yemek menüsü tablo yazı boyutu güncellendi ve ekranlara gönderildi.', 'success');
}
