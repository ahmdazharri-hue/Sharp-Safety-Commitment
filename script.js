'use strict';

/*
 * Safety Commitment Twibbon Generator – P2K3 SEID (v4-fixed)
 *
 * URUTAN LAYER (sama persis untuk preview dan unduhan):
 *   1. Dasar putih
 *   2. Foto pengguna, di-clip lingkaran (di belakang artwork)
 *   3. twibbon-foreground.png  = artwork original utuh; hanya area putih
 *                                interior lingkaran yang dilubangi (transparan)
 *   4. Konten dinamis: komitmen 1 & 2, nama, tanda tangan
 *
 * Semua koordinat dalam piksel artwork 2048 x 2048 dan diukur langsung dari template.
 */
const DESIGN_W = 2048;
const DESIGN_H = 2048;

// Hasil fit lingkaran pada piksel ring hijau template original.
const PHOTO = Object.freeze({
  x: 1023.5,
  y: 936.4,
  radius: 557,   // tepi dalam ring hijau
  clipRadius: 561 // sedikit melewati tepi dalam agar tidak ada celah; tertutup ring (ring 557–586)
});

// Bagian dalam kotak komitmen (diukur dari template).
const COMMITMENT = Object.freeze({
  left:  { x: 57,   y: 682, width: 343, height: 598 },
  right: { x: 1648, y: 682, width: 343, height: 598 }
});
const COMMIT_PAD_X = 26;
const COMMIT_PAD_Y = 40; // sudut kotak membulat

// Kotak putih tanda tangan (pill) pada template.
const SIGNATURE_BOX = Object.freeze({
  x: 723, y: 1525, width: 613, height: 223,
  nameY: 1574,       // pusat vertikal nama (bagian atas kotak)
  nameMaxWidth: 490,
  signature: { x: 785, y: 1606, width: 488, height: 116 }
});

const ZOOM_MIN = 1, ZOOM_MAX = 4;

const $ = id => document.getElementById(id);
const photoInput = $('photoInput');
const nameInput = $('nameInput');
const commitment1 = $('commitment1');
const commitment2 = $('commitment2');
const signatureCanvas = $('signatureCanvas');
const signatureCtx = signatureCanvas.getContext('2d', { willReadFrequently: true });
const previewCanvas = $('previewCanvas');
const previewCtx = previewCanvas.getContext('2d');
const statusEl = $('status');
const zoomInput = $('zoomInput');
const zoomValue = $('zoomValue');
const photoControls = $('photoControls');

const foreground = new Image();
foreground.src = 'twibbon-foreground.png';

let userPhoto = null;
const photoState = { zoom: 1, offX: 0, offY: 0 }; // offset dalam piksel artwork
let isDrawing = false;
let hasSignature = false;
let signatureBoundsCache = null;
let renderQueued = false;

signatureCtx.strokeStyle = '#102044';
signatureCtx.lineWidth = 8;
signatureCtx.lineCap = 'round';
signatureCtx.lineJoin = 'round';

function setStatus(message, isError = true) {
  statusEl.textContent = message;
  statusEl.style.color = isError ? '#a12b2b' : '#16784a';
}

/* ------------------------------ Tanda tangan ------------------------------ */
function sigPoint(event) {
  const rect = signatureCanvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * signatureCanvas.width / rect.width,
    y: (event.clientY - rect.top) * signatureCanvas.height / rect.height
  };
}

signatureCanvas.addEventListener('pointerdown', event => {
  event.preventDefault();
  isDrawing = true;
  signatureCanvas.setPointerCapture(event.pointerId);
  const p = sigPoint(event);
  signatureCtx.beginPath();
  signatureCtx.moveTo(p.x, p.y);
  signatureCtx.lineTo(p.x + 0.1, p.y + 0.1);
  signatureCtx.stroke();
  hasSignature = true;
  signatureBoundsCache = null;
  requestRender();
});

signatureCanvas.addEventListener('pointermove', event => {
  if (!isDrawing) return;
  event.preventDefault();
  const p = sigPoint(event);
  signatureCtx.lineTo(p.x, p.y);
  signatureCtx.stroke();
  signatureBoundsCache = null;
  requestRender();
});

function finishStroke() {
  if (!isDrawing) return;
  isDrawing = false;
  signatureCtx.closePath();
  signatureBoundsCache = null;
  requestRender();
}
signatureCanvas.addEventListener('pointerup', finishStroke);
signatureCanvas.addEventListener('pointercancel', finishStroke);
signatureCanvas.addEventListener('lostpointercapture', finishStroke);

$('clearSignature').addEventListener('click', () => {
  signatureCtx.clearRect(0, 0, signatureCanvas.width, signatureCanvas.height);
  hasSignature = false;
  signatureBoundsCache = null;
  requestRender();
});

function signatureBounds() {
  if (signatureBoundsCache) return signatureBoundsCache;
  const w = signatureCanvas.width, h = signatureCanvas.height;
  const px = signatureCtx.getImageData(0, 0, w, h).data;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (px[(y * w + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  const pad = 5;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(w - 1, maxX + pad); maxY = Math.min(h - 1, maxY + pad);
  signatureBoundsCache = { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
  return signatureBoundsCache;
}

/* ---------------------------------- Foto ---------------------------------- */
function photoBaseScale() {
  const d = PHOTO.radius * 2;
  return Math.max(d / userPhoto.width, d / userPhoto.height);
}

// Pastikan foto selalu menutup seluruh lingkaran (tidak ada area kosong).
function clampPhoto() {
  if (!userPhoto) return;
  const s = photoBaseScale() * photoState.zoom;
  const d = PHOTO.clipRadius * 2;
  const maxX = Math.max(0, (userPhoto.width * s - d) / 2);
  const maxY = Math.max(0, (userPhoto.height * s - d) / 2);
  photoState.offX = Math.min(maxX, Math.max(-maxX, photoState.offX));
  photoState.offY = Math.min(maxY, Math.max(-maxY, photoState.offY));
}

function setZoom(zoom, anchor) {
  if (!userPhoto) return;
  const old = photoState.zoom;
  const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
  if (anchor) { // zoom terhadap titik tertentu agar terasa natural
    const k = next / old;
    const ax = anchor.x - PHOTO.x, ay = anchor.y - PHOTO.y;
    photoState.offX = ax - (ax - photoState.offX) * k;
    photoState.offY = ay - (ay - photoState.offY) * k;
  } else {
    const k = next / old;
    photoState.offX *= k; photoState.offY *= k;
  }
  photoState.zoom = next;
  clampPhoto();
  zoomInput.value = String(next);
  zoomValue.textContent = next.toFixed(2).replace(/\.?0+$/, '') + '×';
  requestRender();
}

function resetPhoto() {
  photoState.zoom = 1; photoState.offX = 0; photoState.offY = 0;
  zoomInput.value = '1';
  zoomValue.textContent = '1×';
  requestRender();
}

photoInput.addEventListener('change', () => {
  const file = photoInput.files && photoInput.files[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    setStatus('Silakan pilih file gambar yang valid.');
    return;
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.onerror = () => { URL.revokeObjectURL(url); setStatus('Format foto tidak dapat dibuka browser.'); };
  image.onload = () => {
    userPhoto = image;
    photoControls.hidden = false;
    previewCanvas.classList.add('has-photo');
    resetPhoto();
    setStatus('Foto berhasil dimuat. Geser foto pada preview dan atur zoom sesuai kebutuhan.', false);
    URL.revokeObjectURL(url);
  };
  image.src = url;
});

function drawPhoto(ctx) {
  if (!userPhoto) return;
  const s = photoBaseScale() * photoState.zoom;
  const w = userPhoto.width * s, h = userPhoto.height * s;
  ctx.save();
  ctx.beginPath();
  ctx.arc(PHOTO.x, PHOTO.y, PHOTO.clipRadius, 0, Math.PI * 2);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(userPhoto, PHOTO.x + photoState.offX - w / 2, PHOTO.y + photoState.offY - h / 2, w, h);
  ctx.restore();
}

zoomInput.addEventListener('input', () => setZoom(parseFloat(zoomInput.value)));
$('resetPhoto').addEventListener('click', resetPhoto);

// Geser foto (mouse/stylus/sentuh) + pinch dua jari + roda mouse pada preview.
const pointers = new Map();
let dragStart = null, pinchStart = null;

function previewPoint(event) {
  const rect = previewCanvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * DESIGN_W / rect.width,
    y: (event.clientY - rect.top) * DESIGN_H / rect.height
  };
}
function insidePhotoCircle(p) {
  return Math.hypot(p.x - PHOTO.x, p.y - PHOTO.y) <= PHOTO.radius;
}

previewCanvas.addEventListener('pointerdown', event => {
  if (!userPhoto) return;
  const p = previewPoint(event);
  if (!insidePhotoCircle(p) && pointers.size === 0) return;
  previewCanvas.setPointerCapture(event.pointerId);
  pointers.set(event.pointerId, p);
  if (pointers.size === 1) {
    dragStart = { p, offX: photoState.offX, offY: photoState.offY };
    previewCanvas.classList.add('dragging');
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: photoState.zoom };
    dragStart = null;
  }
  event.preventDefault();
});

previewCanvas.addEventListener('pointermove', event => {
  if (!pointers.has(event.pointerId)) return;
  const p = previewPoint(event);
  pointers.set(event.pointerId, p);
  if (pointers.size === 1 && dragStart) {
    photoState.offX = dragStart.offX + (p.x - dragStart.p.x);
    photoState.offY = dragStart.offY + (p.y - dragStart.p.y);
    clampPhoto();
    requestRender();
  } else if (pointers.size === 2 && pinchStart) {
    const [a, b] = [...pointers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    setZoom(pinchStart.zoom * dist / pinchStart.dist, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  event.preventDefault();
});

function endPointer(event) {
  pointers.delete(event.pointerId);
  pinchStart = null;
  if (pointers.size === 1) {
    const p = [...pointers.values()][0];
    dragStart = { p, offX: photoState.offX, offY: photoState.offY };
  } else {
    dragStart = null;
    previewCanvas.classList.remove('dragging');
  }
}
previewCanvas.addEventListener('pointerup', endPointer);
previewCanvas.addEventListener('pointercancel', endPointer);

previewCanvas.addEventListener('wheel', event => {
  if (!userPhoto) return;
  const p = previewPoint(event);
  if (!insidePhotoCircle(p)) return;
  event.preventDefault();
  setZoom(photoState.zoom * Math.exp(-event.deltaY * 0.0015), p);
}, { passive: false });

/* -------------------------------- Teks ----------------------------------- */
function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  const pushWord = word => {
    // kata lebih panjang dari lebar kotak dipecah per karakter
    if (ctx.measureText(word).width <= maxWidth) return word;
    let chunk = '';
    for (const ch of word) {
      if (ctx.measureText(chunk + ch).width > maxWidth && chunk) { lines.push(chunk); chunk = ch; }
      else chunk += ch;
    }
    return chunk;
  };
  for (const raw of words) {
    const candidate = line ? line + ' ' + raw : raw;
    if (ctx.measureText(candidate).width <= maxWidth) { line = candidate; continue; }
    if (line) lines.push(line);
    line = pushWord(raw);
  }
  if (line) lines.push(line);
  return lines;
}

function drawCommitment(ctx, value, side) {
  const text = value.trim();
  if (!text) return;
  const area = COMMITMENT[side];
  const maxWidth = area.width - COMMIT_PAD_X * 2;
  const maxHeight = area.height - COMMIT_PAD_Y * 2;
  let fontSize = 44, lines = [], lineHeight = 0;
  for (; fontSize >= 14; fontSize -= 1) {
    ctx.font = `700 ${fontSize}px Arial, Helvetica, sans-serif`;
    lines = wrapText(ctx, text, maxWidth);
    lineHeight = fontSize * 1.22;
    if (lines.length * lineHeight <= maxHeight) break;
  }
  ctx.save();
  ctx.font = `700 ${fontSize}px Arial, Helvetica, sans-serif`;
  ctx.fillStyle = '#111111';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const blockH = lines.length * lineHeight;
  const firstY = area.y + (area.height - blockH) / 2 + lineHeight / 2;
  lines.forEach((line, i) => ctx.fillText(line, area.x + area.width / 2, firstY + i * lineHeight));
  ctx.restore();
}

function drawNameAndSignature(ctx) {
  ctx.save();
  // Clip ke pill putih yang sudah ada pada artwork; tidak dibuat background baru.
  ctx.beginPath();
  roundRectPath(ctx, SIGNATURE_BOX.x, SIGNATURE_BOX.y, SIGNATURE_BOX.width, SIGNATURE_BOX.height, SIGNATURE_BOX.height / 2);
  ctx.clip();

  const name = nameInput.value.trim();
  if (name) {
    let fontSize = 40;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#102044';
    for (; fontSize > 18; fontSize -= 1) {
      ctx.font = `700 ${fontSize}px Arial, Helvetica, sans-serif`;
      if (ctx.measureText(name).width <= SIGNATURE_BOX.nameMaxWidth) break;
    }
    ctx.fillText(name, SIGNATURE_BOX.x + SIGNATURE_BOX.width / 2, SIGNATURE_BOX.nameY);
  }

  if (hasSignature) {
    const b = signatureBounds();
    if (b) {
      const t = SIGNATURE_BOX.signature;
      const scale = Math.min(t.width / b.width, t.height / b.height, 1.6);
      const w = b.width * scale, h = b.height * scale;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(signatureCanvas, b.x, b.y, b.width, b.height,
        t.x + (t.width - w) / 2, t.y + (t.height - h) / 2, w, h);
    }
  }
  ctx.restore();
}

/* ------------------------------- Render ---------------------------------- */
function renderTo(ctx) {
  ctx.clearRect(0, 0, DESIGN_W, DESIGN_H);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, DESIGN_W, DESIGN_H);          // Layer 1: dasar putih
  drawPhoto(ctx);                                    // Layer 2: foto (clip lingkaran)
  ctx.drawImage(foreground, 0, 0, DESIGN_W, DESIGN_H); // Layer 3: seluruh artwork foreground
  drawCommitment(ctx, commitment1.value, 'left');    // Layer 4: konten dinamis
  drawCommitment(ctx, commitment2.value, 'right');
  drawNameAndSignature(ctx);
}

function render() {
  renderQueued = false;
  if (!foreground.complete || !foreground.naturalWidth) return;
  renderTo(previewCtx);
}
function requestRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(render);
}

[nameInput, commitment1, commitment2].forEach(el => {
  el.addEventListener('input', () => {
    if (el === commitment1) $('count1').textContent = el.value.length;
    if (el === commitment2) $('count2').textContent = el.value.length;
    requestRender();
  });
});

foreground.onload = () => {
  render();
  setStatus('Desain siap digunakan.', false);
};
foreground.onerror = () => setStatus('twibbon-foreground.png tidak ditemukan. Pastikan semua file berada di root repository.');

$('downloadBtn').addEventListener('click', () => {
  if (!foreground.complete || !foreground.naturalWidth) {
    setStatus('Desain belum selesai dimuat. Silakan tunggu sebentar.');
    return;
  }
  if (!userPhoto) {
    setStatus('Silakan unggah foto terlebih dahulu.');
    return;
  }
  const output = document.createElement('canvas');
  output.width = DESIGN_W;
  output.height = DESIGN_H;
  renderTo(output.getContext('2d'));
  output.toBlob(blob => {
    if (!blob) { setStatus('PNG gagal dibuat. Silakan coba kembali.'); return; }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'safety-commitment-twibbon.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    setStatus('Twibbon berhasil dibuat dalam resolusi 2048 × 2048 px.', false);
  }, 'image/png');
});

if (foreground.complete && foreground.naturalWidth) render();
