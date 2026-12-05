// KDYS Yönetim Paneli — Dahili Görsel Düzenleyici

const Studio = {
  bgImage: null,
  bgTheme: 'teal',
  customBg: '#1e3a4c',
  rotation: 0,
  zoom: 100,
  fitMode: 'cover',
  editingSlideId: null
};

function changeStudioAspect(val) {
  const [w, h] = val.split('x').map(Number);
  const canvas = document.getElementById('studioCanvas');
  if (!canvas) return;
  canvas.width = w || 1920;
  canvas.height = h || 1080;
  renderStudioCanvas();
}

function setStudioBgTheme(theme, hex) {
  Studio.bgTheme = theme;
  if (hex) Studio.customBg = hex;
  renderStudioCanvas();
}

function loadStudioImageFromFile(input) {
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      Studio.bgImage = img;
      Studio.rotation = 0;
      Studio.zoom = 100;
      document.getElementById('stZoom').value = 100;
      document.getElementById('stZoomLbl').textContent = '%100';
      document.getElementById('stExportTitle').value = file.name.replace(/\.[^/.]+$/, '');
      renderStudioCanvas();
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
  input.value = '';
}

function openSlideInStudio(slideId) {
  const slide = AppState.slides.find(s => s.id === slideId);
  if (!slide || !slide.url) return;
  Studio.editingSlideId = slideId;
  document.getElementById('stExportTitle').value = slide.title || 'Düzenlenen Afiş';
  document.getElementById('stExportDuration').value = slide.durationSeconds || 15;
  document.getElementById('stDim').value = 0;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    Studio.bgImage = img;
    if (img.height > img.width) {
      document.getElementById('stAspect').value = '1080x1920';
      changeStudioAspect('1080x1920');
    } else {
      document.getElementById('stAspect').value = '1920x1080';
      changeStudioAspect('1920x1080');
    }
    Studio.fitMode = 'contain';
    renderStudioCanvas();
  };
  img.src = slide.url;
  navigateTo('page-studio');
}

function clearStudioBgImage() {
  Studio.bgImage = null;
  renderStudioCanvas();
}

function rotateStudioImage(deg) {
  Studio.rotation = (Studio.rotation + deg) % 360;
  renderStudioCanvas();
}

function setStudioFitMode(mode) {
  Studio.fitMode = mode;
  Studio.zoom = 100;
  document.getElementById('stZoom').value = 100;
  document.getElementById('stZoomLbl').textContent = '%100';
  renderStudioCanvas();
}

function updateStudioTransform() {
  Studio.zoom = parseInt(document.getElementById('stZoom')?.value, 10) || 100;
  document.getElementById('stZoomLbl').textContent = `%${Studio.zoom}`;
  renderStudioCanvas();
}

function resetStudioCanvas() {
  Studio.bgImage = null;
  Studio.editingSlideId = null;
  Studio.rotation = 0;
  Studio.zoom = 100;
  document.getElementById('stZoom').value = 100;
  document.getElementById('stBright').value = 100;
  document.getElementById('stDim').value = 15;
  document.getElementById('stBadgeText').value = '';
  document.getElementById('stTitleText').value = '';
  document.getElementById('stSubText').value = '';
  renderStudioCanvas();
}

function renderStudioCanvas() {
  const canvas = document.getElementById('studioCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  const bright = parseInt(document.getElementById('stBright')?.value, 10) || 100;
  const dim = parseInt(document.getElementById('stDim')?.value, 10) || 0;
  if (document.getElementById('stBrightLbl')) document.getElementById('stBrightLbl').textContent = `${bright}%`;
  if (document.getElementById('stDimLbl')) document.getElementById('stDimLbl').textContent = `%${dim}`;

  ctx.save();
  ctx.clearRect(0, 0, W, H);

  const palettes = {
    teal: ['#143b3e', '#1f6e6c'],
    slate: ['#1e2733', '#334155'],
    warm: ['#4a3728', '#8c6239'],
    forest: ['#1b3a2b', '#2d6a4f'],
    custom: [Studio.customBg, Studio.customBg]
  };
  const [c1, c2] = palettes[Studio.bgTheme] || palettes.teal;
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  if (Studio.bgImage) {
    ctx.save();
    ctx.filter = `brightness(${bright}%)`;
    ctx.translate(W / 2, H / 2);
    ctx.rotate((Studio.rotation * Math.PI) / 180);
    const z = Studio.zoom / 100;
    ctx.scale(z, z);

    const iw = Studio.bgImage.width || 100;
    const ih = Studio.bgImage.height || 100;
    const rot90 = Math.abs(Studio.rotation % 180) === 90;
    const tw = rot90 ? H : W;
    const th = rot90 ? W : H;
    const scale = Studio.fitMode === 'contain' ? Math.min(tw / iw, th / ih) : Math.max(tw / iw, th / ih);
    ctx.drawImage(Studio.bgImage, -(iw * scale) / 2, -(ih * scale) / 2, iw * scale, ih * scale);
    ctx.restore();
  }

  if (dim > 0) {
    ctx.fillStyle = `rgba(15, 23, 32, ${dim / 100})`;
    ctx.fillRect(0, 0, W, H);
  }

  const badgeText = (document.getElementById('stBadgeText')?.value || '').trim();
  const titleText = (document.getElementById('stTitleText')?.value || '').trim();
  const subText = (document.getElementById('stSubText')?.value || '').trim();
  const titleSize = parseInt(document.getElementById('stTitleSize')?.value, 10) || 62;
  const textPos = document.getElementById('stTextPos')?.value || 'center';

  if (badgeText || titleText || subText) {
    const maxW = W * 0.80;
    const wrap = (txt, font) => {
      if (!txt) return [];
      ctx.font = font;
      const lines = [];
      txt.split('\n').forEach(p => {
        let cur = '';
        p.split(' ').forEach(w => {
          const t = cur ? `${cur} ${w}` : w;
          if (ctx.measureText(t).width > maxW && cur) {
            lines.push(cur);
            cur = w;
          } else {
            cur = t;
          }
        });
        if (cur) lines.push(cur);
      });
      return lines;
    };

    const tLines = wrap(titleText, `700 ${titleSize}px "Inter", "Segoe UI", sans-serif`);
    const subSize = Math.round(titleSize * 0.56);
    const sLines = wrap(subText, `500 ${subSize}px "Inter", "Segoe UI", sans-serif`);

    const totalH = (badgeText ? 54 : 0) + tLines.length * titleSize * 1.25 + (sLines.length ? 18 + sLines.length * subSize * 1.32 : 0);
    let y = (H - totalH) / 2;
    if (textPos === 'top') y = 120;
    if (textPos === 'bottom') y = H - totalH - 120;

    ctx.fillStyle = 'rgba(18, 25, 34, 0.72)';
    ctx.beginPath();
    ctx.roundRect(W * 0.08, y - 36, W * 0.84, totalH + 72, 22);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    if (badgeText) {
      ctx.font = '700 22px "Inter", "Segoe UI", sans-serif';
      const bw = ctx.measureText(badgeText).width + 44;
      ctx.fillStyle = '#e5a93c';
      ctx.beginPath();
      ctx.roundRect((W - bw) / 2, y, bw, 38, 19);
      ctx.fill();
      ctx.fillStyle = '#14181e';
      ctx.fillText(badgeText, W / 2, y + 7);
      y += 54;
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${titleSize}px "Inter", "Segoe UI", sans-serif`;
    tLines.forEach(line => {
      ctx.fillText(line, W / 2, y);
      y += titleSize * 1.25;
    });

    if (sLines.length > 0) {
      y += 14;
      ctx.fillStyle = '#e2e8f0';
      ctx.font = `500 ${subSize}px "Inter", "Segoe UI", sans-serif`;
      sLines.forEach(line => {
        ctx.fillText(line, W / 2, y);
        y += subSize * 1.32;
      });
    }
  }

  ctx.restore();
}

async function exportStudioToServerUrl() {
  const canvas = document.getElementById('studioCanvas');
  const dataUrl = canvas.toDataURL('image/png', 0.92);
  try {
    const blob = await (await fetch(dataUrl)).blob();
    const name = (document.getElementById('stExportTitle')?.value || 'afis').replace(/[^a-zA-Z0-9_-]/g, '_') + '_' + Date.now() + '.png';
    const fd = new FormData();
    fd.append('file', blob, name);
    const res = await fetch(`${apiBase}/api/mediacenter/upload`, { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok && data.success && data.url) return data.url;
  } catch (e) {}
  return dataUrl;
}

function downloadStudioImage() {
  const canvas = document.getElementById('studioCanvas');
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = ((document.getElementById('stExportTitle')?.value || 'afis').replace(/\s+/g, '_')) + '.png';
  a.click();
}

async function saveStudioToMediaCenter() {
  const url = await exportStudioToServerUrl();
  if (url && !url.startsWith('data:')) {
    loadMediaCenterFiles();
    showToast('Görsel Medya Arşivine kaydedildi.', 'success');
  } else {
    downloadStudioImage();
  }
}

async function publishStudioToSlides() {
  const url = await exportStudioToServerUrl();
  const title = (document.getElementById('stExportTitle')?.value || 'Yeni Afiş').trim();
  const dur = Math.max(3, parseInt(document.getElementById('stExportDuration')?.value, 10) || 15);

  if (Studio.editingSlideId) {
    const existing = AppState.slides.find(s => s.id === Studio.editingSlideId);
    if (existing) {
      existing.title = title;
      existing.url = url;
      existing.durationSeconds = dur;
    }
    Studio.editingSlideId = null;
  } else {
    AppState.slides.push({
      id: 'sl_' + Date.now(),
      title,
      type: 'image',
      url,
      html: '',
      streamId: '',
      durationSeconds: dur,
      isActive: true,
      scheduleMode: 'always',
      startDate: '',
      endDate: ''
    });
  }

  renderSlidesList();
  await pushFullDiningConfig(true);
  showToast(`"${title}" slayt takvimine eklendi ve yayınlandı.`, 'success');
  navigateTo('page-slides');
}
