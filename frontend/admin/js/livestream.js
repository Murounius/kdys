// KDYS Yönetim Paneli — Canlı Ekran / Pencere / Bölge Yayını (OBS Mantığı)
// Bilgisayardan seçilen pencereyi, ekranı veya fare ile kırpılan belirli bir dikdörtgen bölgeyi
// doğrudan ekranlara tam ekran olarak veya slayt döngüsü içinde N. slayt olarak yayınlar.

const LiveCapture = {
  stream: null,
  isBroadcasting: false,
  timer: null,
  sendingFrame: false,
  sentFrames: 0,
  crop: null, // { x, y, w, h } 0..1 normalize koordinatlar
  isDragging: false,
  dragStart: null,
  hiddenCanvas: document.createElement('canvas')
};

function refreshLiveStreamPage() {
  const hint = document.getElementById('liveCaptureHint');
  if (!hint) return;
  const isElectron = !!(window.kdysDesktop && window.kdysDesktop.isDesktopApp);
  const canUseDisplayMedia = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

  if (!isElectron && !canUseDisplayMedia) {
    hint.style.display = 'block';
    hint.className = 'notice warn';
    hint.innerHTML = `
      <strong>Bilgi:</strong> Güvenli olmayan yerel ağ adreslerinde (<code>http://</code>) tarayıcılar ekran paylaşımını kısıtlayabilir.
      Ekran veya pencere yakalama özelliğini kısıtsız kullanmak için <strong>KDYS Masaüstü Uygulamasını</strong> kullanabilir
      veya Chrome adres çubuğuna <code>chrome://flags/#unsafely-treat-insecure-origin-as-secure</code> yazıp
      <code>${escapeHtml(window.location.origin)}</code> adresini ekleyebilirsiniz.
    `;
  } else {
    hint.style.display = 'none';
  }

  // Hedef ekran dropdown'ını kayıtlı ekranlarla doldur
  const sel = document.getElementById('liveTargetScreen');
  if (sel && AppState.screens && AppState.screens.length > 0) {
    const cur = sel.value;
    sel.innerHTML = '<option value="ALL">Tüm Ekranlar</option>' +
      AppState.screens.map(s => `<option value="${escapeHtml(s.deviceCode)}">${escapeHtml(s.name)} (${escapeHtml(s.deviceCode)})</option>`).join('');
    if (cur) sel.value = cur;
  }
}

function onLiveModeChange() {
  const mode = document.getElementById('liveBroadcastMode').value;
  document.getElementById('liveTargetScreenGroup').style.display = mode === 'fullscreen' ? 'block' : 'none';
  document.getElementById('liveSlideDurationGroup').style.display = mode === 'slide' ? 'block' : 'none';
}

// 1. Bilgisayardan Ekran / Pencere Kaynağı Seç
async function pickScreenCaptureSource() {
  try {
    let mediaStream = null;

    // Electron Masaüstü Uygulaması içindeyse (HTTPS gerektirmez!)
    if (window.kdysDesktop && typeof window.kdysDesktop.pickDesktopSource === 'function') {
      const sourceId = await window.kdysDesktop.pickDesktopSource();
      if (!sourceId) return;
      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: sourceId,
            maxWidth: 1920,
            maxHeight: 1080,
            maxFrameRate: 15
          }
        }
      });
    } else if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
      mediaStream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'never', frameRate: { ideal: 15, max: 20 } },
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
    document.getElementById('liveStreamMetrics').textContent = 'Kaynak hazır. İsterseniz fareyle kırpma alanı çizin, ardından yayını başlatın.';

    // Kullanıcı işletim sistemi çubuğundan paylaşımı durdurursa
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

// 3. Canlı Yayını Başlatma ve Kırpılmış Kareleri Sunucuya Aktarma
async function startLiveBroadcast() {
  if (!LiveCapture.stream) {
    await pickScreenCaptureSource();
    if (!LiveCapture.stream) return;
  }

  const streamId = (document.getElementById('liveChannelId').value || 'canli-1').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'canli-1';
  const title = (document.getElementById('liveChannelTitle').value || 'Canlı Yayın').trim();
  const mode = document.getElementById('liveBroadcastMode').value;
  const target = mode === 'fullscreen' ? document.getElementById('liveTargetScreen').value : 'SLIDE_ONLY';

  try {
    const res = await fetch(`${apiBase}/api/livestream/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ streamId, title, target, mode })
    });
    if (!res.ok) {
      showToast('Canlı yayın sunucuda başlatılamadı.', 'error');
      return;
    }
  } catch (e) {
    showToast('Sunucu bağlantısı kurulamadı.', 'error');
    return;
  }

  // Eğer Slayt Döngüsü modundaysa ve bu kanal slaytlarda henüz yoksa otomatik ekle
  if (mode === 'slide') {
    const exists = AppState.slides.some(s => s.type === 'livestream' && s.streamId === streamId);
    if (!exists) {
      const dur = Math.max(5, parseInt(document.getElementById('liveSlideDuration').value, 10) || 30);
      AppState.slides.push({
        id: 'sl_live_' + Date.now(),
        title,
        type: 'livestream',
        url: '',
        html: '',
        streamId,
        durationSeconds: dur,
        isActive: true,
        scheduleMode: 'always',
        startDate: '',
        endDate: ''
      });
      renderSlidesList();
      await pushFullDiningConfig(true);
    }
  }

  LiveCapture.isBroadcasting = true;
  LiveCapture.sentFrames = 0;

  document.getElementById('btnStartLiveBroadcast').style.display = 'none';
  document.getElementById('btnStopLiveBroadcast').style.display = 'inline-flex';
  const navBadge = document.getElementById('navLiveBadge');
  if (navBadge) { navBadge.style.display = 'inline-block'; navBadge.classList.add('live'); }
  refreshOverviewStats();

  const fps = parseInt(document.getElementById('liveFpsSelect').value, 10) || 8;
  const intervalMs = Math.max(80, Math.round(1000 / fps));

  if (LiveCapture.timer) clearInterval(LiveCapture.timer);
  LiveCapture.timer = setInterval(() => captureAndPushFrame(streamId), intervalMs);
  captureAndPushFrame(streamId);

  showToast(mode === 'fullscreen'
    ? 'Canlı ekran yayını hedef ekranlarda tam ekran başlatıldı.'
    : `Canlı yayın "${streamId}" kanalıyla başlatıldı ve slayt döngüsünde aktif.`, 'success');
}

async function captureAndPushFrame(streamId) {
  if (!LiveCapture.isBroadcasting || LiveCapture.sendingFrame) return;
  const videoEl = document.getElementById('liveSourceVideo');
  if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) return;

  LiveCapture.sendingFrame = true;
  try {
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;

    // Video contain oranına göre kırpma koordinatlarını gerçek video piksellerine dönüştür
    let sx = 0, sy = 0, sw = vw, sh = vh;
    if (LiveCapture.crop) {
      const wrap = document.getElementById('liveStageWrap');
      const boxW = wrap.clientWidth || 16;
      const boxH = wrap.clientHeight || 9;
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

    // Bant genişliğini dengeli tutmak için maksimum 1280px genişlik
    const maxW = 1280;
    const scale = sw > maxW ? (maxW / sw) : 1;
    const outW = Math.max(64, Math.round(sw * scale));
    const outH = Math.max(64, Math.round(sh * scale));

    const canvas = LiveCapture.hiddenCanvas;
    if (canvas.width !== outW || canvas.height !== outH) {
      canvas.width = outW;
      canvas.height = outH;
    }
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, outW, outH);

    const quality = parseFloat(document.getElementById('liveQualitySelect')?.value || '0.78');
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob) {
      await fetch(`${apiBase}/api/livestream/frame/${encodeURIComponent(streamId)}?w=${outW}&h=${outH}`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg' },
        body: blob
      });
      LiveCapture.sentFrames++;
      const metrics = document.getElementById('liveStreamMetrics');
      if (metrics) {
        metrics.textContent = `Yayında (${streamId}) • ${outW}×${outH} • ${LiveCapture.sentFrames} kare gönderildi`;
      }
    }
  } catch (e) {
  } finally {
    LiveCapture.sendingFrame = false;
  }
}

async function stopLiveBroadcast() {
  LiveCapture.isBroadcasting = false;
  if (LiveCapture.timer) {
    clearInterval(LiveCapture.timer);
    LiveCapture.timer = null;
  }
  const streamId = (document.getElementById('liveChannelId')?.value || 'canli-1').trim().toLowerCase();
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
    isActive: true,
    scheduleMode: 'always',
    startDate: '',
    endDate: ''
  });
  renderSlidesList();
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
  const embedUrl = convertToEmbeddableUrl(url);
  AppState.slides.push({
    id: 'sl_yt_' + Date.now(),
    title: 'YouTube Canlı Yayın',
    type: 'embed',
    url: '',
    html: `<iframe src="${embedUrl}" style="width:100%;height:100%;border:none;" allow="autoplay; fullscreen; encrypted-media" allowfullscreen></iframe>`,
    streamId: '',
    durationSeconds: dur,
    isActive: true,
    scheduleMode: 'always',
    startDate: '',
    endDate: ''
  });
  document.getElementById('youtubeQuickUrl').value = '';
  renderSlidesList();
  await pushFullDiningConfig(true);
  showToast('YouTube yayını slayt döngüsüne eklendi.', 'success');
}

document.addEventListener('DOMContentLoaded', initLiveCropOverlay);
