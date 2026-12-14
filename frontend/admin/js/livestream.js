// KDYS Yönetim Paneli — Canlı Ekran / Pencere / Bölge Yayını (OBS Mantığı — Arka Planda Donmayan 25-30 FPS WebRTC + Hızlı Yedek)

const LiveCapture = {
  stream: null,
  isBroadcasting: false,
  drawTimer: null,
  fallbackTimer: null,
  sendingFrame: false,
  sentFrames: 0,
  crop: null, // { x, y, w, h } 0..1 normalize koordinatlar
  isDragging: false,
  dragStart: null,
  hiddenCanvas: document.createElement('canvas'),
  canvasStream: null,
  activeStreamId: 'canli-1',
  hubConn: null,
  peers: {} // viewerConnectionId -> RTCPeerConnection
};

function refreshLiveStreamPage() {
  const hint = document.getElementById('liveCaptureHint');
  if (hint) {
    const isElectron = !!(window.kdysDesktop && window.kdysDesktop.isDesktopApp);
    const canUseDisplayMedia = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

    if (!isElectron && !canUseDisplayMedia) {
      hint.style.display = 'block';
      hint.className = 'notice warn';
      hint.innerHTML = '<strong>Bilgi:</strong> Yerel HTTP bağlantısında tarayıcı ekran paylaşımını kısıtlayabilir. Sorunsuz pencere/ekran yayını için <strong>KDYS Masaüstü Uygulamasını</strong> kullanın.';
    } else {
      hint.style.display = 'block';
      hint.className = 'notice';
      hint.innerHTML = '<strong>İpucu:</strong> Paylaştığınız pencereyi simge durumuna küçültmeyin (Windows küçültülen pencerede siyah ekran verir). En akıcı sonuç için <strong>Ekran 1 (Monitör)</strong> seçip fareyle sadece video alanını kırpabilirsiniz.';
    }
  }

  renderLiveTargetsBox();
  renderLiveActiveScreensList();
  onLiveModeChange();
  renderYoutubeQuickList();
}

// ============================================================================
// HEDEF EKRAN SEÇİMİ (Çoklu Ekran + Grup)
// ============================================================================
function getLiveCapableScreens() {
  return (AppState.screens || []).filter(s => typeof isConferenceScreenObj === 'function' ? !isConferenceScreenObj(s) : true);
}

function renderLiveTargetsBox() {
  const box = document.getElementById('liveTargetsBox');
  if (!box) return;
  const prevChecked = new Set(Array.from(box.querySelectorAll('input.live-target-chk:checked')).map(el => el.value));
  const screens = getLiveCapableScreens();
  if (screens.length === 0) {
    box.innerHTML = '<div class="card-sub" style="font-size:12px;">Henüz kayıtlı yayın ekranı yok.</div>';
    return;
  }
  const groups = Array.from(new Set(screens.map(s => (s.groupName || 'Genel').trim() || 'Genel'))).sort((a, b) => a.localeCompare(b, 'tr'));
  const rowStyle = 'display:flex; align-items:center; gap:8px; padding:5px 8px; border-radius:6px; cursor:pointer; font-size:12.5px;';

  const groupHtml = groups.map(g => {
    const val = 'GROUP:' + g;
    const cnt = screens.filter(s => ((s.groupName || 'Genel').trim() || 'Genel') === g).length;
    return `<label style="${rowStyle} background:var(--bg-subtle);">
      <input type="checkbox" class="live-target-chk" value="${escapeHtml(val)}" ${prevChecked.has(val) ? 'checked' : ''}>
      <strong>Grup: ${escapeHtml(g)}</strong><span class="card-sub">(${cnt} ekran)</span>
    </label>`;
  }).join('');

  const screenHtml = screens.map(s => {
    const cfg = getDefaultScreenBehaviorProfile(s);
    const liveTxt = cfg.liveEnabled ? `<span class="badge badge-success" style="margin-left:auto;">● ${escapeHtml(getLiveSummaryText(cfg))}</span>` : '';
    return `<label style="${rowStyle}">
      <input type="checkbox" class="live-target-chk" value="${escapeHtml(s.deviceCode)}" ${prevChecked.has(s.deviceCode) ? 'checked' : ''}>
      <span class="nav-leaf-dot ${s.isOnline ? 'online' : ''}"></span>
      <span>${escapeHtml(s.name || s.deviceCode)}</span>
      <span class="card-sub">${escapeHtml(s.groupName || 'Genel')}</span>
      ${liveTxt}
    </label>`;
  }).join('');

  box.innerHTML = `
    <div style="font-size:11px; font-weight:700; color:var(--text-muted); text-transform:uppercase; padding:2px 4px;">Gruplar</div>
    ${groupHtml}
    <div style="font-size:11px; font-weight:700; color:var(--text-muted); text-transform:uppercase; padding:6px 4px 2px;">Ekranlar</div>
    ${screenHtml}
  `;
}

function toggleAllLiveTargets(state) {
  document.querySelectorAll('#liveTargetsBox input.live-target-chk').forEach(el => {
    // "Tümünü Seç" yalnızca tekil ekranları işaretler (gruplar zaten ekranları kapsar)
    if (state && el.value.startsWith('GROUP:')) return;
    el.checked = !!state;
  });
}

function getSelectedLiveTargetCodes() {
  const screens = getLiveCapableScreens();
  const codes = new Set();
  document.querySelectorAll('#liveTargetsBox input.live-target-chk:checked').forEach(el => {
    const v = el.value;
    if (v.startsWith('GROUP:')) {
      const g = v.slice(6);
      screens.filter(s => ((s.groupName || 'Genel').trim() || 'Genel') === g).forEach(s => codes.add(s.deviceCode));
    } else {
      codes.add(v);
    }
  });
  return Array.from(codes);
}

function getLiveShowModeSettings() {
  const mode = document.getElementById('liveBroadcastMode')?.value === 'in_loop' ? 'in_loop' : 'fullscreen';
  const dur = Math.max(10, parseInt(document.getElementById('liveSlideDuration')?.value, 10) || 60);
  const frameless = document.getElementById('liveFramelessSel')?.value !== 'false';
  return { liveShowMode: mode, liveLoopDuration: dur, liveFrameless: frameless };
}

async function afterLiveTargetsChanged() {
  if (typeof loadScreensList === 'function') await loadScreensList();
  renderLiveTargetsBox();
  renderLiveActiveScreensList();
  if (typeof renderSidebarDevicesTree === 'function') renderSidebarDevicesTree();
}

// Şu an canlı yayın gösteren ekranlar
function renderLiveActiveScreensList() {
  const box = document.getElementById('liveActiveScreensList');
  if (!box) return;
  const list = getLiveCapableScreens()
    .map(s => ({ s, cfg: getDefaultScreenBehaviorProfile(s) }))
    .filter(x => x.cfg.liveEnabled);
  if (list.length === 0) {
    box.innerHTML = '<div class="card-sub" style="font-size:12px;">Şu an hiçbir ekranda canlı yayın açık değil.</div>';
    return;
  }
  box.innerHTML = list.map(({ s, cfg }) => {
    const srcTxt = cfg.liveSourceType === 'channel'
      ? `Stüdyo kanalı: <strong>${escapeHtml(cfg.liveStreamChannel || 'canli-1')}</strong>`
      : `<span style="word-break:break-all;">${escapeHtml(cfg.liveStreamYoutubeUrl || '')}</span>`;
    return `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border:1px solid var(--border); border-radius:7px;">
        <div style="min-width:0;">
          <div style="display:flex; align-items:center; gap:6px;">
            <span class="nav-leaf-dot ${s.isOnline ? 'online' : ''}"></span>
            <strong style="font-size:12.5px;">${escapeHtml(s.name || s.deviceCode)}</strong>
            <span class="badge">${cfg.liveShowMode === 'in_loop' ? 'Döngüde' : 'Tam Ekran'}</span>
          </div>
          <div class="card-sub" style="font-size:11.5px;">${escapeHtml(cfg.liveTitle || 'Canlı Yayın')} • ${srcTxt}</div>
        </div>
        <div style="display:flex; gap:5px; flex-shrink:0;">
          <button class="btn btn-secondary btn-sm" onclick="openDeviceBehaviorPage('${escapeHtml(s.deviceCode)}')">Ayarla</button>
          <button class="btn btn-danger btn-sm" onclick="stopLiveOnScreen('${escapeHtml(s.deviceCode)}')">Durdur</button>
        </div>
      </div>
    `;
  }).join('');
}

async function stopLiveOnScreen(code) {
  const r = await patchScreenProfiles([code], { liveEnabled: false });
  showToast(r.ok > 0 ? 'Ekrandaki canlı yayın durduruldu.' : 'Yayın durdurulamadı.', r.ok > 0 ? 'info' : 'error');
  await afterLiveTargetsChanged();
}

async function stopLiveOnSelectedTargets() {
  const codes = getSelectedLiveTargetCodes();
  if (codes.length === 0) {
    showToast('Lütfen yayını durdurulacak ekranları seçin.', 'error');
    return;
  }
  const r = await patchScreenProfiles(codes, { liveEnabled: false });
  showToast(`${r.ok} ekranda canlı yayın durduruldu.`, 'info');
  await afterLiveTargetsChanged();
}

async function publishYoutubeLinkToTargets(appendMode = false) {
  const url = (document.getElementById('youtubeQuickUrl').value || '').trim();
  if (!/^https?:\/\//i.test(url)) {
    showToast('Lütfen geçerli bir canlı yayın linki yapıştırın.', 'error');
    return;
  }
  if (url.includes('youtube.com') && typeof extractYoutubeVideoId === 'function' && !extractYoutubeVideoId(url)) {
    showToast('Bu YouTube linkinde video kimliği bulunamadı (watch?v=... veya /live/... linki kullanın).', 'error');
    return;
  }
  const codes = getSelectedLiveTargetCodes();
  if (codes.length === 0) {
    showToast('Lütfen yayının gösterileceği ekranları seçin.', 'error');
    return;
  }
  const title = (document.getElementById('liveChannelTitle').value || 'Canlı Yayın').trim();
  const settings = getLiveShowModeSettings();
  const newEntry = {
    id: 'ls_' + Date.now(),
    title,
    sourceType: 'youtube',
    url,
    channel: '',
    durationSeconds: settings.liveLoopDuration,
    frameless: settings.liveFrameless
  };

  let ok = 0, fail = 0;
  for (const code of codes) {
    const sc = (AppState.screens || []).find(s => s.deviceCode === code);
    const curCfg = sc ? getDefaultScreenBehaviorProfile(sc) : {};
    const existingList = appendMode ? getNormalizedLiveStreams(curCfg) : [];
    existingList.push({ ...newEntry, id: 'ls_' + Date.now() + '_' + Math.floor(Math.random() * 1000) });
    const first = existingList[0];
    const r = await patchScreenProfiles([code], {
      liveEnabled: true,
      liveSourceType: first.sourceType,
      liveStreamYoutubeUrl: first.url,
      liveStreamChannel: first.channel,
      liveTitle: first.title,
      liveShowMode: appendMode ? 'in_loop' : settings.liveShowMode,
      liveLoopDuration: first.durationSeconds,
      liveFrameless: first.frameless,
      liveStreams: existingList
    });
    ok += r.ok;
    fail += r.fail;
  }
  showToast(
    appendMode
      ? `"${title}" yayını ${ok} ekranın döngü listesine eklendi.`
      : `Canlı yayın ${ok} ekranda başlatıldı${fail ? ` (${fail} ekranda hata)` : ''}.`,
    ok > 0 ? 'success' : 'error'
  );
  await afterLiveTargetsChanged();
}

function renderYoutubeQuickList() {
  const box = document.getElementById('youtubeSlidesQuickList');
  if (!box) return;
  const list = (AppState.slides || []).filter(s => s.type === 'embed' || s.type === 'livestream');
  if (list.length === 0) {
    box.innerHTML = '<div class="card-sub" style="font-size:12px;">Henüz ekli YouTube / Canlı yayın slaytı yok.</div>';
    return;
  }
  box.innerHTML = `
    <div style="font-size:12px; font-weight:600; color:var(--text-secondary); margin-top:4px; border-top:1px solid var(--border); padding-top:10px;">
      Ekli Canlı / YouTube Slaytları (${list.length})
    </div>
    ${list.map(s => `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border:1px solid var(--border); border-radius:6px; background:${s.isActive === false ? 'var(--bg-subtle)' : 'var(--bg-card)'};">
        <div style="min-width:0;">
          <div style="font-weight:600; font-size:12.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(s.title)}</div>
          <div class="card-sub" style="font-size:11.5px;">${s.durationSeconds || 30} sn • ${s.isActive === false ? 'Devre Dışı (Pasif)' : 'Yayında'}</div>
        </div>
        <div style="display:flex; gap:5px; flex-shrink:0;">
          <button class="btn btn-secondary btn-sm" onclick="toggleSlideActive('${s.id}')">${s.isActive === false ? 'Aktif Et' : 'Pasif Yap'}</button>
          <button class="btn btn-danger btn-sm" onclick="deleteSlide('${s.id}')">Kaldır</button>
        </div>
      </div>
    `).join('')}
  `;
}

function onLiveModeChange() {
  const mode = document.getElementById('liveBroadcastMode')?.value;
  const durGrp = document.getElementById('liveSlideDurationGroup');
  if (durGrp) durGrp.style.display = mode === 'in_loop' ? 'block' : 'none';
}

// 1. Bilgisayardan Ekran / Pencere Kaynağı Seç
async function pickScreenCaptureSource() {
  try {
    let mediaStream = null;

    if (window.kdysDesktop && typeof window.kdysDesktop.pickDesktopSource === 'function') {
      const sourceId = await window.kdysDesktop.pickDesktopSource();
      if (!sourceId) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast('Ekran yakalama izinleri için uygulamayı kapatıp tekrar açın.', 'error');
        return;
      }
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: sourceId,
            maxWidth: 1920,
            maxHeight: 1080,
            maxFrameRate: 30
          }
        }
      });
    } else if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
      mediaStream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'never', frameRate: { ideal: 30, max: 30 } },
        audio: false
      });
    } else {
      showToast('Tarayıcı ekran yakalamaya izin vermiyor. KDYS Masaüstü Uygulamasını kullanın.', 'error');
      return;
    }

    if (LiveCapture.stream) {
      LiveCapture.stream.getTracks().forEach(t => t.stop());
    }
    LiveCapture.stream = mediaStream;
    LiveCapture.crop = null;
    updateCropVisual();

    const videoEl = document.getElementById('liveSourceVideo');
    videoEl.srcObject = mediaStream;
    await videoEl.play();

    document.getElementById('liveStagePlaceholder').style.display = 'none';
    document.getElementById('liveStreamMetrics').textContent = 'Kaynak hazır (30 FPS). İsterseniz fareyle kırpma alanı çizin, ardından yayını başlatın.';

    mediaStream.getVideoTracks()[0].addEventListener('ended', () => {
      if (LiveCapture.isBroadcasting) stopLiveBroadcast();
      document.getElementById('liveStagePlaceholder').style.display = 'flex';
    });

    showToast('Ekran/pencere kaynağı bağlandı.', 'success');
  } catch (err) {
    if (err && err.name !== 'NotAllowedError') {
      showToast('Kaynak seçilemedi: ' + err.message, 'error');
    }
  }
}

// 2. OBS Mantığı: Önizleme Üzerinde Fareyle Sürükleyerek Bölge Seçme (Crop)
function initLiveCropOverlay() {
  const overlay = document.getElementById('liveCropOverlay');
  if (!overlay) return;

  const getRelPoint = (evt) => {
    const rect = overlay.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (evt.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (evt.clientY - rect.top) / rect.height));
    return { x, y };
  };

  overlay.addEventListener('mousedown', (e) => {
    if (!LiveCapture.stream) return;
    LiveCapture.isDragging = true;
    LiveCapture.dragStart = getRelPoint(e);
  });

  window.addEventListener('mousemove', (e) => {
    if (!LiveCapture.isDragging || !LiveCapture.dragStart) return;
    const cur = getRelPoint(e);
    const x = Math.min(LiveCapture.dragStart.x, cur.x);
    const y = Math.min(LiveCapture.dragStart.y, cur.y);
    const w = Math.abs(cur.x - LiveCapture.dragStart.x);
    const h = Math.abs(cur.y - LiveCapture.dragStart.y);
    if (w > 0.03 && h > 0.03) {
      LiveCapture.crop = { x, y, w, h };
      updateCropVisual();
    }
  });

  window.addEventListener('mouseup', () => {
    LiveCapture.isDragging = false;
  });
}

function resetLiveCropArea() {
  LiveCapture.crop = null;
  updateCropVisual();
}

function updateCropVisual() {
  const rectEl = document.getElementById('liveCropRect');
  const badge = document.getElementById('liveCropBadge');
  if (!rectEl) return;

  if (!LiveCapture.crop) {
    rectEl.style.display = 'none';
    if (badge) badge.textContent = 'Tam Görüntü';
  } else {
    rectEl.style.display = 'block';
    rectEl.style.left = (LiveCapture.crop.x * 100) + '%';
    rectEl.style.top = (LiveCapture.crop.y * 100) + '%';
    rectEl.style.width = (LiveCapture.crop.w * 100) + '%';
    rectEl.style.height = (LiveCapture.crop.h * 100) + '%';
    if (badge) badge.textContent = `Seçili Alan (%${Math.round(LiveCapture.crop.w * 100)} × %${Math.round(LiveCapture.crop.h * 100)})`;
  }
}

// 3. Arka Planda Asla Donmayan 25 FPS Canvas Çizim Döngüsü (setInterval tabanlı — rAF throttle etkilenmez!)
function drawCurrentFrameToCanvas() {
  const videoEl = document.getElementById('liveSourceVideo');
  if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) return null;

  const vw = videoEl.videoWidth;
  const vh = videoEl.videoHeight;
  let sx = 0, sy = 0, sw = vw, sh = vh;

  if (LiveCapture.crop) {
    const wrap = document.getElementById('liveStageWrap');
    const boxW = (wrap && wrap.clientWidth) ? wrap.clientWidth : 16;
    const boxH = (wrap && wrap.clientHeight) ? wrap.clientHeight : 9;
    const vidAspect = vw / vh;
    const boxAspect = boxW / boxH;

    let renW = boxW, renH = boxH, offX = 0, offY = 0;
    if (vidAspect > boxAspect) {
      renH = boxW / vidAspect;
      offY = (boxH - renH) / 2;
    } else {
      renW = boxH * vidAspect;
      offX = (boxW - renW) / 2;
    }

    const cx1 = LiveCapture.crop.x * boxW;
    const cy1 = LiveCapture.crop.y * boxH;
    const cx2 = (LiveCapture.crop.x + LiveCapture.crop.w) * boxW;
    const cy2 = (LiveCapture.crop.y + LiveCapture.crop.h) * boxH;

    const rx1 = Math.max(0, Math.min(1, (cx1 - offX) / renW));
    const ry1 = Math.max(0, Math.min(1, (cy1 - offY) / renH));
    const rx2 = Math.max(0, Math.min(1, (cx2 - offX) / renW));
    const ry2 = Math.max(0, Math.min(1, (cy2 - offY) / renH));

    if (rx2 - rx1 > 0.05 && ry2 - ry1 > 0.05) {
      sx = Math.round(rx1 * vw);
      sy = Math.round(ry1 * vh);
      sw = Math.round((rx2 - rx1) * vw);
      sh = Math.round((ry2 - ry1) * vh);
    }
  }

  const maxW = 1920;
  const scale = sw > maxW ? (maxW / sw) : 1;
  const outW = Math.max(64, Math.round((sw * scale) / 2) * 2);
  const outH = Math.max(64, Math.round((sh * scale) / 2) * 2);

  const canvas = LiveCapture.hiddenCanvas;
  if (canvas.width !== outW || canvas.height !== outH) {
    canvas.width = outW;
    canvas.height = outH;
  }
  const ctx = canvas.getContext('2d');
  ctx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, outW, outH);
  return { outW, outH };
}

function startCanvasRenderLoop() {
  if (LiveCapture.drawTimer) clearInterval(LiveCapture.drawTimer);
  drawCurrentFrameToCanvas();
  // requestAnimationFrame arka planda 0 FPS'e düşer; setInterval(40ms) + backgroundThrottling:false 25 FPS kesintisiz çizer
  LiveCapture.drawTimer = setInterval(() => {
    if (!LiveCapture.isBroadcasting) return;
    drawCurrentFrameToCanvas();
  }, 40);
}

function getActiveOutboundMediaStream() {
  // Kırpma yoksa ham 30 FPS MediaStream'i doğrudan ver (en yüksek netlik, sıfır gecikme!)
  if (!LiveCapture.crop && LiveCapture.stream) {
    return LiveCapture.stream;
  }
  return LiveCapture.canvasStream || LiveCapture.stream;
}

// 4. WebRTC Yayıncı Sinyalizasyonu (SignalR Üzerinden 25-30 FPS Akıcı Akış)
async function ensurePublisherSignalR(streamId) {
  if (typeof signalR === 'undefined') return;
  if (!LiveCapture.hubConn) {
    const conn = new signalR.HubConnectionBuilder()
      .withUrl(`${apiBase}/hub/screens`)
      .withAutomaticReconnect([0, 2000, 5000])
      .build();

    conn.on('ViewerJoinedStream', async (msg) => {
      if (!LiveCapture.isBroadcasting) return;
      if (msg.streamId !== LiveCapture.activeStreamId) return;
      await createOfferForViewer(msg.viewerConnectionId, msg.streamId);
    });

    conn.on('ReceiveRtcAnswer', async (msg) => {
      const pc = LiveCapture.peers[msg.viewerConnectionId];
      if (!pc) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(msg.sdp)));
      } catch (e) {}
    });

    conn.on('ReceiveRtcIceCandidate', async (msg) => {
      const pc = LiveCapture.peers[msg.fromConnectionId];
      if (!pc) return;
      try {
        await pc.addIceCandidate(new RTCIceCandidate(JSON.parse(msg.candidate)));
      } catch (e) {}
    });

    conn.onreconnected(async () => {
      if (LiveCapture.isBroadcasting && LiveCapture.activeStreamId) {
        try {
          await conn.invoke('JoinLiveStreamRoom', LiveCapture.activeStreamId);
          await conn.invoke('NotifyPublisherReady', LiveCapture.activeStreamId);
        } catch (e) {}
      }
    });

    await conn.start();
    LiveCapture.hubConn = conn;
  }

  try {
    await LiveCapture.hubConn.invoke('JoinLiveStreamRoom', streamId);
    await LiveCapture.hubConn.invoke('NotifyPublisherReady', streamId);
  } catch (e) {}
}

async function createOfferForViewer(viewerId, streamId) {
  const outStream = getActiveOutboundMediaStream();
  if (!outStream) return;

  if (LiveCapture.peers[viewerId]) {
    try { LiveCapture.peers[viewerId].close(); } catch (e) {}
  }

  const pc = new RTCPeerConnection({ iceServers: [] });
  LiveCapture.peers[viewerId] = pc;

  outStream.getTracks().forEach(track => {
    pc.addTrack(track, outStream);
  });

  pc.onicecandidate = (evt) => {
    if (evt.candidate && LiveCapture.hubConn) {
      LiveCapture.hubConn.invoke('SendRtcIceCandidate', viewerId, streamId, JSON.stringify(evt.candidate)).catch(() => {});
    }
  };

  let discTimer = null;
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
      if (discTimer) { clearTimeout(discTimer); discTimer = null; }
      if (LiveCapture.peers[viewerId] === pc) delete LiveCapture.peers[viewerId];
      updateLiveMetricsText();
    } else if (pc.connectionState === 'disconnected') {
      if (!discTimer) {
        discTimer = setTimeout(() => {
          discTimer = null;
          if (LiveCapture.peers[viewerId] === pc && pc.connectionState !== 'connected') {
            try { pc.close(); } catch (e) {}
            delete LiveCapture.peers[viewerId];
            updateLiveMetricsText();
          }
        }, 4000);
      }
    } else if (pc.connectionState === 'connected') {
      if (discTimer) { clearTimeout(discTimer); discTimer = null; }
      updateLiveMetricsText();
    }
  };

  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    pc.getSenders().forEach(sender => {
      if (sender.track && sender.track.kind === 'video' && typeof sender.getParameters === 'function') {
        try {
          const params = sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) params.encodings = [{}];
          params.encodings[0].maxBitrate = 4500000;
          sender.setParameters(params).catch(() => {});
        } catch (ex) {}
      }
    });
    await LiveCapture.hubConn.invoke('SendRtcOffer', viewerId, streamId, JSON.stringify(offer));
    updateLiveMetricsText();
  } catch (e) {}
}

function getConnectedRtcPeerCount() {
  return Object.values(LiveCapture.peers).filter(p => p.connectionState === 'connected').length;
}

function updateLiveMetricsText() {
  const el = document.getElementById('liveStreamMetrics');
  if (!el || !LiveCapture.isBroadcasting) return;
  const rtcCount = getConnectedRtcPeerCount();
  const w = LiveCapture.hiddenCanvas.width || 1280;
  const h = LiveCapture.hiddenCanvas.height || 720;
  el.textContent = rtcCount > 0
    ? `CANLI (WebRTC 30 FPS Akıcı) • ${LiveCapture.activeStreamId} • ${w}×${h} • ${rtcCount} ekran canlı bağlı`
    : `CANLI (${LiveCapture.activeStreamId}) • ${w}×${h} • ${LiveCapture.sentFrames} yedek kare • WebRTC hazır`;
}

// 5. Canlı Yayını Başlatma ve Durdurma
async function startLiveBroadcast() {
  const targetCodes = getSelectedLiveTargetCodes();
  if (targetCodes.length === 0) {
    showToast('Lütfen yayının gösterileceği ekranları seçin.', 'error');
    return;
  }
  if (!LiveCapture.stream) {
    await pickScreenCaptureSource();
    if (!LiveCapture.stream) return;
  }

  const streamId = (document.getElementById('liveChannelId').value || 'canli-1').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'canli-1';
  const title = (document.getElementById('liveChannelTitle').value || 'Canlı Yayın').trim();
  const showSettings = getLiveShowModeSettings();
  // Sunucuya genel tam ekran komutu gönderilmez; her seçili ekran kendi profilinden bu kanalı açar
  const target = 'SLIDE_ONLY';
  const mode = 'slide';
  LiveCapture.activeStreamId = streamId;
  LiveCapture.activeTargets = targetCodes;

  LiveCapture.isBroadcasting = true;
  LiveCapture.sentFrames = 0;
  startCanvasRenderLoop();

  if (LiveCapture.hiddenCanvas.captureStream) {
    LiveCapture.canvasStream = LiveCapture.hiddenCanvas.captureStream(25);
  }
  await ensurePublisherSignalR(streamId);

  try {
    const res = await fetch(`${apiBase}/api/livestream/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ streamId, title, target, mode })
    });
    if (!res.ok) {
      LiveCapture.isBroadcasting = false;
      showToast('Canlı yayın sunucuda başlatılamadı.', 'error');
      return;
    }
  } catch (e) {
    LiveCapture.isBroadcasting = false;
    showToast('Sunucu bağlantısı kurulamadı.', 'error');
    return;
  }

  // Seçili ekranların profiline bu kanalı işle (her ekran bağımsız olarak açar)
  const patchRes = await patchScreenProfiles(targetCodes, {
    liveEnabled: true,
    liveSourceType: 'channel',
    liveStreamChannel: streamId,
    liveTitle: title,
    liveStreams: [{
      id: 'ls_ch_' + Date.now(),
      title,
      sourceType: 'channel',
      url: '',
      channel: streamId,
      durationSeconds: showSettings.liveLoopDuration,
      frameless: showSettings.liveFrameless
    }],
    ...showSettings
  });
  await afterLiveTargetsChanged();

  document.getElementById('btnStartLiveBroadcast').style.display = 'none';
  document.getElementById('btnStopLiveBroadcast').style.display = 'inline-flex';
  const navBadge = document.getElementById('navLiveBadge');
  if (navBadge) { navBadge.style.display = 'inline-block'; navBadge.classList.add('live'); }
  refreshOverviewStats();
  updateLiveMetricsText();

  // Yedek JPEG kare döngüsü (WebRTC henüz bağlanmadıysa 200ms'de 5 FPS akıcı gönderir; WebRTC bağlıyken 2 sn'de bir kalp atışı atar)
  if (LiveCapture.fallbackTimer) clearInterval(LiveCapture.fallbackTimer);
  let lastJpegAt = 0;
  LiveCapture.fallbackTimer = setInterval(() => {
    if (!LiveCapture.isBroadcasting) return;
    const now = Date.now();
    const minGap = getConnectedRtcPeerCount() > 0 ? 2000 : 180;
    if (now - lastJpegAt >= minGap) {
      lastJpegAt = now;
      pushFallbackJpegFrame(streamId);
    }
  }, 150);
  pushFallbackJpegFrame(streamId);

  showToast(`Canlı yayın "${streamId}" kanalıyla ${patchRes.ok} ekranda başlatıldı.`, 'success');
}

async function pushFallbackJpegFrame(streamId) {
  if (!LiveCapture.isBroadcasting || LiveCapture.sendingFrame) return;
  drawCurrentFrameToCanvas();
  const canvas = LiveCapture.hiddenCanvas;
  if (!canvas.width || !canvas.height) return;

  LiveCapture.sendingFrame = true;
  try {
    const quality = parseFloat(document.getElementById('liveQualitySelect')?.value || '0.84');
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob) {
      await fetch(`${apiBase}/api/livestream/frame/${encodeURIComponent(streamId)}?w=${canvas.width}&h=${canvas.height}`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg' },
        body: blob
      });
      LiveCapture.sentFrames++;
      updateLiveMetricsText();
    }
  } catch (e) {
  } finally {
    LiveCapture.sendingFrame = false;
  }
}

async function stopLiveBroadcast() {
  LiveCapture.isBroadcasting = false;
  if (LiveCapture.drawTimer) {
    clearInterval(LiveCapture.drawTimer);
    LiveCapture.drawTimer = null;
  }
  if (LiveCapture.fallbackTimer) {
    clearInterval(LiveCapture.fallbackTimer);
    LiveCapture.fallbackTimer = null;
  }
  Object.values(LiveCapture.peers).forEach(pc => { try { pc.close(); } catch (e) {} });
  LiveCapture.peers = {};
  if (LiveCapture.canvasStream) {
    LiveCapture.canvasStream.getTracks().forEach(t => t.stop());
    LiveCapture.canvasStream = null;
  }

  const streamId = LiveCapture.activeStreamId || (document.getElementById('liveChannelId')?.value || 'canli-1').trim().toLowerCase();
  try {
    await fetch(`${apiBase}/api/livestream/stop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ streamId })
    });
  } catch (e) {}

  document.getElementById('btnStartLiveBroadcast').style.display = 'inline-flex';
  document.getElementById('btnStopLiveBroadcast').style.display = 'none';
  const navBadge = document.getElementById('navLiveBadge');
  if (navBadge) navBadge.style.display = 'none';
  document.getElementById('liveStreamMetrics').textContent = 'Durum: Yayın durduruldu.';
  refreshOverviewStats();

  // Bu kanalı gösteren ekranları normal akışlarına döndür
  const channelScreens = getLiveCapableScreens().filter(s => {
    const cfg = getDefaultScreenBehaviorProfile(s);
    return cfg.liveEnabled && cfg.liveSourceType === 'channel' && (cfg.liveStreamChannel || 'canli-1') === streamId;
  }).map(s => s.deviceCode);
  if (channelScreens.length > 0) {
    await patchScreenProfiles(channelScreens, { liveEnabled: false, liveStreams: [] });
  }
  LiveCapture.activeTargets = [];
  await afterLiveTargetsChanged();
  showToast('Canlı ekran yayını durduruldu.', 'info');
}

async function addCurrentLiveChannelToSlides() {
  const streamId = (document.getElementById('liveChannelId').value || 'canli-1').trim();
  const title = (document.getElementById('liveChannelTitle').value || 'Canlı Ekran Yayını').trim();
  const dur = Math.max(5, parseInt(document.getElementById('liveSlideDuration').value, 10) || 30);

  AppState.slides.push({
    id: 'sl_live_' + Date.now(),
    title,
    type: 'livestream',
    url: '',
    html: '',
    streamId,
    durationSeconds: dur,
    frameless: document.getElementById('liveFramelessSel')?.value !== 'false',
    isActive: true,
    scheduleMode: 'always',
    startDate: '',
    endDate: ''
  });
  renderSlidesList();
  renderYoutubeQuickList();
  await pushFullDiningConfig(true);
  showToast(`"${title}" slayt takvimine eklendi (${dur} sn).`, 'success');
}

async function addYoutubeLinkAsSlide() {
  const url = (document.getElementById('youtubeQuickUrl').value || '').trim();
  const dur = Math.max(10, parseInt(document.getElementById('youtubeQuickDur').value, 10) || 45);
  if (!url) {
    showToast('Lütfen bir YouTube veya canlı yayın linki yapıştırın.', 'error');
    return;
  }
  const ytId = extractYoutubeVideoId(url);
  if (url.includes('youtube.com') && !ytId) {
    showToast('Bu YouTube linkinde video kimliği bulunamadı. Video/canlı yayın linkini (watch?v=... veya /live/...) yapıştırın.', 'error');
    return;
  }
  const embedUrl = convertToEmbeddableUrl(url);
  AppState.slides.push({
    id: 'sl_yt_' + Date.now(),
    title: 'YouTube Canlı Yayın',
    type: 'embed',
    url: url,
    html: `<iframe src="${embedUrl}" style="width:100%;height:100%;border:none;" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>`,
    streamId: '',
    durationSeconds: dur,
    frameless: document.getElementById('liveFramelessSel')?.value !== 'false',
    isActive: true,
    scheduleMode: 'always',
    startDate: '',
    endDate: ''
  });
  document.getElementById('youtubeQuickUrl').value = '';
  renderSlidesList();
  renderYoutubeQuickList();
  await pushFullDiningConfig(true);
  showToast('YouTube yayını slayt döngüsüne eklendi (KDYS Ekran Uygulamasında engelsiz tam ekran oynar).', 'success');
}

document.addEventListener('DOMContentLoaded', initLiveCropOverlay);
