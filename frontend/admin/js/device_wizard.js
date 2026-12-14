// KDYS Yönetim Paneli — 3 Adımlı Cihaz Eşleştirme & Salon Atama Sihirbazı

const DeviceWiz = {
  step: 1,
  mac: '',
  name: '',
  category: 'group', // 'group' | 'hall'
  groupName: 'Genel',
  newGroupName: '',
  hallId: '',
  createNewHall: false,
  newHallName: '',
  hallRole: 'lectern', // 'lectern' | 'desk' | 'screen'
  orientation: 'Horizontal',
  showDiningMenu: false,
  muteAudio: false,
  showTicker: false
};

async function openDevicePairWizard(presetMac = '', presetHallId = '') {
  if (!Array.isArray(conferenceHalls) || conferenceHalls.length === 0) {
    if (typeof loadConferenceData === 'function') {
      await loadConferenceData().catch(() => {});
    }
  }
  if (!Array.isArray(AppState.screenGroups) || AppState.screenGroups.length === 0) {
    if (typeof loadScreenGroups === 'function') {
      await loadScreenGroups().catch(() => {});
    }
  }

  DeviceWiz.step = 1;
  DeviceWiz.mac = (presetMac || '').trim();
  DeviceWiz.name = '';
  DeviceWiz.category = presetHallId ? 'hall' : 'group';
  DeviceWiz.groupName = (AppState.screenGroups && AppState.screenGroups[0]?.name) || 'Genel';
  DeviceWiz.newGroupName = '';
  DeviceWiz.hallId = presetHallId || (conferenceHalls && conferenceHalls[0]?.id) || '';
  DeviceWiz.createNewHall = !(conferenceHalls && conferenceHalls.length > 0);
  DeviceWiz.newHallName = '';
  DeviceWiz.hallRole = 'lectern';
  DeviceWiz.orientation = 'Horizontal';
  DeviceWiz.showDiningMenu = false;
  DeviceWiz.muteAudio = false;
  DeviceWiz.showTicker = false;

  const macInp = document.getElementById('dwMacInp');
  const nameInp = document.getElementById('dwNameInp');
  if (macInp) macInp.value = DeviceWiz.mac;
  if (nameInp) nameInp.value = '';

  renderDeviceWizardStep();
  openModal('deviceWizardModal');
  setTimeout(() => { nameInp && nameInp.focus(); }, 60);
}

function dwSelectCategory(cat) {
  DeviceWiz.category = cat === 'hall' ? 'hall' : 'group';
  renderDeviceWizardStep();
}

function dwSelectHallRole(role) {
  DeviceWiz.hallRole = role;
  if (role === 'lectern') DeviceWiz.orientation = 'Vertical';
  else if (role === 'desk') DeviceWiz.orientation = 'Horizontal';
  renderDeviceWizardStep();
}

function renderDeviceWizardStep() {
  for (let i = 1; i <= 3; i++) {
    const pill = document.getElementById('dwStepPill' + i);
    const pane = document.getElementById('dwStepPane' + i);
    if (pill) {
      pill.classList.toggle('active', i === DeviceWiz.step);
      pill.classList.toggle('done', i < DeviceWiz.step);
    }
    if (pane) pane.style.display = (i === DeviceWiz.step) ? 'block' : 'none';
  }

  if (DeviceWiz.step === 2) {
    renderDeviceWizardStep2();
  } else if (DeviceWiz.step === 3) {
    renderDeviceWizardStep3();
  }

  const prevBtn = document.getElementById('dwPrevBtn');
  const nextBtn = document.getElementById('dwNextBtn');
  const saveBtn = document.getElementById('dwSaveBtn');
  if (prevBtn) prevBtn.style.display = DeviceWiz.step > 1 ? 'inline-flex' : 'none';
  if (nextBtn) nextBtn.style.display = DeviceWiz.step < 3 ? 'inline-flex' : 'none';
  if (saveBtn) saveBtn.style.display = DeviceWiz.step === 3 ? 'inline-flex' : 'none';
}

function renderDeviceWizardStep2() {
  document.querySelectorAll('#dwCatGrid .sw-kind-card').forEach(el => {
    el.classList.toggle('selected', el.getAttribute('data-cat') === DeviceWiz.category);
  });

  const detail = document.getElementById('dwStep2Detail');
  if (!detail) return;

  if (DeviceWiz.category === 'group') {
    const knownGroups = typeof getKnownGroupNames === 'function' ? getKnownGroupNames() : ['Genel'];
    detail.innerHTML = `
      <div class="field">
        <label>Mevcut Ekran Grubu</label>
        <select id="dwGroupSel" class="select" onchange="DeviceWiz.groupName=this.value">
          ${knownGroups.map(g => `<option value="${escapeHtml(g)}" ${DeviceWiz.groupName === g ? 'selected' : ''}>${escapeHtml(g)}</option>`).join('')}
        </select>
      </div>
      <div class="field" style="margin-bottom:0;">
        <label>Veya Yeni Grup Oluştur (İsteğe bağlı)</label>
        <input type="text" id="dwNewGroupInp" class="input" value="${escapeHtml(DeviceWiz.newGroupName)}" placeholder="Örn: Yemekhane, Resepsiyon, Eğitim Katı" oninput="DeviceWiz.newGroupName=this.value.trim()">
      </div>
    `;
  } else {
    const halls = Array.isArray(conferenceHalls) ? conferenceHalls : [];
    detail.innerHTML = `
      <div style="display:flex; gap:8px; margin-bottom:10px;">
        <button type="button" class="btn ${!DeviceWiz.createNewHall ? 'btn-primary' : 'btn-secondary'} btn-sm" ${halls.length === 0 ? 'disabled' : ''} onclick="DeviceWiz.createNewHall=false; renderDeviceWizardStep2();">Mevcut Salonu Seç (${halls.length})</button>
        <button type="button" class="btn ${DeviceWiz.createNewHall ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="DeviceWiz.createNewHall=true; renderDeviceWizardStep2();">+ Yeni Salon Oluştur</button>
      </div>
      ${!DeviceWiz.createNewHall && halls.length > 0 ? `
        <div class="field" style="margin-bottom:0;">
          <label>Hangi Salona Eklensin?</label>
          <select id="dwHallSel" class="select" onchange="DeviceWiz.hallId=this.value">
            ${halls.map(h => `<option value="${escapeHtml(h.id)}" ${DeviceWiz.hallId === h.id ? 'selected' : ''}>${escapeHtml(h.hallName)} (${h.deskCount || 0} Masa${h.hasLectern ? ' + Kürsü' : ''})</option>`).join('')}
          </select>
        </div>
      ` : `
        <div class="field" style="margin-bottom:0;">
          <label>Yeni Salon Adı</label>
          <input type="text" id="dwNewHallNameInp" class="input" value="${escapeHtml(DeviceWiz.newHallName)}" placeholder="Örn: 2. Konferans Salonu / Eğitim Salonu" oninput="DeviceWiz.newHallName=this.value.trim()">
          <p class="help-text">Yeni salon boş olarak oluşturulur ve bu cihaz ilk ekipmanı olarak otomatik atanır.</p>
        </div>
      `}
    `;
  }
}

function renderDeviceWizardStep3() {
  const box = document.getElementById('dwStep3Body');
  if (!box) return;

  if (DeviceWiz.category === 'hall') {
    const roles = [
      { v: 'lectern', icon: '🎤', title: 'Dijital Kürsü', sub: 'Dikey (9:16) kürsü ekranı — logo, konuşmacı, geri sayım' },
      { v: 'desk', icon: '🖥', title: 'Konuşmacı Masa Ekranı', sub: 'Yatay masa ekranı — sıra numarası otomatik atanır' },
      { v: 'screen', icon: '📺', title: 'Salon Genel Ekranı', sub: 'Salondaki duvar TV veya projeksiyon ekranı' }
    ];
    box.innerHTML = `
      <div class="field">
        <label>Bu Cihaz Salonda Ne Görev Yapacak?</label>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:10px;">
          ${roles.map(r => `
            <div class="sw-kind-card ${DeviceWiz.hallRole === r.v ? 'selected' : ''}" onclick="dwSelectHallRole('${r.v}')">
              <div style="font-size:22px; margin-bottom:4px;">${r.icon}</div>
              <strong style="font-size:13px;">${r.title}</strong>
              <div class="card-sub" style="font-size:11.5px; margin-top:3px;">${r.sub}</div>
            </div>
          `).join('')}
        </div>
      </div>
      ${DeviceWiz.hallRole === 'screen' ? `
        <div class="field" style="margin-bottom:0;">
          <label>Ekran Yönelimi</label>
          <select class="select" onchange="DeviceWiz.orientation=this.value">
            <option value="Horizontal" ${DeviceWiz.orientation === 'Horizontal' ? 'selected' : ''}>Yatay (16:9)</option>
            <option value="Vertical" ${DeviceWiz.orientation === 'Vertical' ? 'selected' : ''}>Dikey (9:16)</option>
          </select>
        </div>
      ` : ''}
    `;
  } else {
    box.innerHTML = `
      <div class="field">
        <label>Ekran Yönelimi</label>
        <select class="select" onchange="DeviceWiz.orientation=this.value">
          <option value="Horizontal" ${DeviceWiz.orientation === 'Horizontal' ? 'selected' : ''}>Yatay (16:9 — TV / Monitör)</option>
          <option value="Vertical" ${DeviceWiz.orientation === 'Vertical' ? 'selected' : ''}>Dikey (9:16 — Kiosk / Dikey Ekran)</option>
        </select>
      </div>
      <div style="display:flex; flex-direction:column; gap:10px; padding:12px; border:1px solid var(--border); border-radius:8px; background:var(--bg-subtle);">
        <div style="font-weight:700; font-size:12.5px;">Başlangıç Ayarları (Daha sonra ekran sayfasından değiştirilebilir)</div>
        <label style="display:flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;">
          <input type="checkbox" ${DeviceWiz.showDiningMenu ? 'checked' : ''} onchange="DeviceWiz.showDiningMenu=this.checked">
          Haftalık Yemek Menüsü bu ekranda gösterilsin
        </label>
        <label style="display:flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;">
          <input type="checkbox" ${DeviceWiz.muteAudio ? 'checked' : ''} onchange="DeviceWiz.muteAudio=this.checked">
          Sessiz Oynat (Video ve canlı yayınlar sessiz başlar)
        </label>
        <label style="display:flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;">
          <input type="checkbox" ${DeviceWiz.showTicker ? 'checked' : ''} onchange="DeviceWiz.showTicker=this.checked">
          Altta Kayan Yazı şeridini göster
        </label>
      </div>
    `;
  }
}

function deviceWizardPrev() {
  if (DeviceWiz.step > 1) {
    DeviceWiz.step--;
    renderDeviceWizardStep();
  }
}

function deviceWizardNext() {
  if (DeviceWiz.step === 1) {
    const nameVal = (document.getElementById('dwNameInp')?.value || '').trim();
    const macVal = (document.getElementById('dwMacInp')?.value || '').trim().toUpperCase();
    if (!nameVal) {
      showToast('Lütfen cihaza anlaşılır bir ad verin (ör. 1. Salon Kürsü, Yemekhane TV).', 'error');
      document.getElementById('dwNameInp')?.focus();
      return;
    }
    DeviceWiz.name = nameVal;
    DeviceWiz.mac = macVal;
    DeviceWiz.step = 2;
    renderDeviceWizardStep();
    return;
  }

  if (DeviceWiz.step === 2) {
    if (DeviceWiz.category === 'hall') {
      if (DeviceWiz.createNewHall && !DeviceWiz.newHallName) {
        showToast('Lütfen yeni salon adını girin.', 'error');
        return;
      }
      if (!DeviceWiz.createNewHall && !DeviceWiz.hallId) {
        showToast('Lütfen bir salon seçin veya yeni salon oluşturun.', 'error');
        return;
      }
    }
    DeviceWiz.step = 3;
    renderDeviceWizardStep();
  }
}

async function submitDeviceWizard() {
  const btn = document.getElementById('dwSaveBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Kaydediliyor...'; }

  try {
    if (DeviceWiz.category === 'hall') {
      let targetHallId = DeviceWiz.hallId;

      if (DeviceWiz.createNewHall) {
        const createRes = await fetch(`${apiBase}/api/conference/halls`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            hallName: DeviceWiz.newHallName,
            title: DeviceWiz.newHallName,
            deskCount: 0,
            hasLectern: false
          })
        });
        const createData = await createRes.json().catch(() => ({}));
        if (!createRes.ok || !createData.hallId) {
          showToast(createData.message || 'Yeni salon oluşturulamadı.', 'error');
          return;
        }
        targetHallId = createData.hallId;
      }

      const regRes = await fetch(`${apiBase}/api/conference/halls/${encodeURIComponent(targetHallId)}/register-device`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: DeviceWiz.hallRole,
          macAddress: DeviceWiz.mac || null,
          name: DeviceWiz.name,
          orientation: DeviceWiz.orientation
        })
      });
      const regData = await regRes.json().catch(() => ({}));
      if (!regRes.ok || !regData.success) {
        showToast(regData.message || 'Cihaz salona eklenemedi.', 'error');
        return;
      }

      closeModal('deviceWizardModal');
      showToast(regData.message || 'Cihaz salona başarıyla eklendi.', 'success');
      if (typeof loadConferenceData === 'function') await loadConferenceData();
      if (typeof loadScreensList === 'function') await loadScreensList();
      if (typeof loadPendingDevices === 'function') await loadPendingDevices();
      return;
    }

    // Genel Ekran Grubu
    let targetGroup = DeviceWiz.newGroupName || DeviceWiz.groupName || 'Genel';
    if (DeviceWiz.newGroupName) {
      await fetch(`${apiBase}/api/screens/groups`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: targetGroup, description: '', isSynchronized: true })
      }).catch(() => {});
    }

    const codeSlug = targetGroup
      .replace(/ç/gi, 'c').replace(/ğ/gi, 'g').replace(/ı/gi, 'i').replace(/İ/g, 'I')
      .replace(/ö/gi, 'o').replace(/ş/gi, 's').replace(/ü/gi, 'u')
      .toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'SCR';
    const deviceCode = `KDYS-${codeSlug}-${String(Date.now()).slice(-3)}`;

    const pairRes = await fetch(`${apiBase}/api/screens/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        macAddress: DeviceWiz.mac || null,
        deviceCode,
        name: DeviceWiz.name,
        type: DeviceWiz.showDiningMenu ? 'DiningHall' : 'General',
        orientation: DeviceWiz.orientation,
        groupName: targetGroup
      })
    });
    const pairData = await pairRes.json().catch(() => ({}));
    if (!pairRes.ok || !pairData.success) {
      showToast(pairData.message || 'Cihaz eşleştirilemedi.', 'error');
      return;
    }

    // Başlangıç profilini kaydet
    const initProfile = {
      behaviorMode: 'custom_mix',
      showDiningMenu: !!DeviceWiz.showDiningMenu,
      diningSlideDuration: 15,
      showSeminars: true,
      showSlides: true,
      muteAudio: !!DeviceWiz.muteAudio,
      showTicker: !!DeviceWiz.showTicker,
      tickerText: '',
      playlistOrder: [],
      hiddenPlaylistKeys: [],
      removedPlaylistKeys: [],
      liveEnabled: false,
      liveStreams: []
    };
    await fetch(`${apiBase}/api/screens/by-code/${encodeURIComponent(deviceCode)}/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: DeviceWiz.name,
        groupName: targetGroup,
        type: DeviceWiz.showDiningMenu ? 'DiningHall' : 'General',
        currentConfigJson: JSON.stringify(initProfile)
      })
    }).catch(() => {});

    closeModal('deviceWizardModal');
    showToast(`"${DeviceWiz.name}" (${deviceCode}) "${targetGroup}" grubuna eklendi.`, 'success');
    await Promise.all([
      typeof loadScreensList === 'function' ? loadScreensList() : Promise.resolve(),
      typeof loadScreenGroups === 'function' ? loadScreenGroups() : Promise.resolve(),
      typeof loadPendingDevices === 'function' ? loadPendingDevices() : Promise.resolve()
    ]);
  } catch (e) {
    showToast('Cihaz eşleştirilirken sunucu hatası oluştu.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Eşleştir ve Kaydet'; }
  }
}
