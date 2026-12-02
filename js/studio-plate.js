/* ============================================================
   myhome-kitchen — Studio Plate (AI Food Photography & Replating)
   Live 16:9 Camera Viewfinder + Native Camera + Gallery Upload
   ============================================================ */

const STUDIO_PRESETS = [
  {
    id: 'botanical_daylight',
    label: 'Botanical Daylight',
    desc: 'Soft morning window light, matte stoneware, clean linen & stone'
  },
  {
    id: 'warm_rustic',
    label: 'Warm Rustic Table',
    desc: 'Golden-hour side light, speckled ceramic, natural timber'
  },
  {
    id: 'crisp_minimalist',
    label: 'Crisp Minimalist',
    desc: 'High-key studio light, matte white/sage plate, clean porcelain'
  }
];

let STUDIO_CAMERA_STREAM = null;

let STUDIO_DRAFT = {
  recipeId: null,
  recipeTitle: '',
  ingredients: '',
  mode: 'enhance',
  preset: 'botanical_daylight',
  cameraActive: false,
  facingMode: 'environment',
  origCompressed: null,
  enhancedResult: null,
  comparePct: 50,
  isProcessing: false,
  errorMsg: '',
  onSaved: null
};

const _origCloseModalForStudio = window.closeModal;
window.closeModal = function() {
  stopStudioCamera();
  if (typeof _origCloseModalForStudio === 'function') _origCloseModalForStudio();
};

function stopStudioCamera() {
  if (STUDIO_CAMERA_STREAM) {
    try {
      STUDIO_CAMERA_STREAM.getTracks().forEach(function(t) { t.stop(); });
    } catch (e) {}
    STUDIO_CAMERA_STREAM = null;
  }
  STUDIO_DRAFT.cameraActive = false;
}

function canvasSupportsWebp() {
  try {
    const c = document.createElement('canvas');
    return c.toDataURL('image/webp').indexOf('data:image/webp') === 0;
  } catch (e) {
    return false;
  }
}

function loadImageFromSource(src) {
  return new Promise(function(resolve, reject) {
    const img = new Image();
    img.onload = function() { resolve(img); };
    img.onerror = function() { reject(new Error('Could not decode image.')); };
    img.src = src;
  });
}

function fileToDataUrl(file) {
  return new Promise(function(resolve, reject) {
    const reader = new FileReader();
    reader.onload = function() { resolve(reader.result); };
    reader.onerror = function() { reject(new Error('Failed to read file.')); };
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlob(dataUrl) {
  const parts = dataUrl.split(',');
  const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/jpeg';
  const bin = atob(parts[1]);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

async function processImageCanvas(sourceDataUrl, opts) {
  const img = await loadImageFromSource(sourceDataUrl);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const force16x9 = Boolean(opts && opts.force16x9);
  const targetW = (opts && opts.width) || (force16x9 ? 1200 : 1024);
  const quality = (opts && opts.quality) || 0.86;

  if (force16x9) {
    const targetH = Math.round(targetW * 9 / 16);
    canvas.width = targetW;
    canvas.height = targetH;

    const srcRatio = img.width / img.height;
    const dstRatio = 16 / 9;
    let sx = 0, sy = 0, sw = img.width, sh = img.height;
    if (srcRatio > dstRatio) {
      sw = Math.round(img.height * dstRatio);
      sx = Math.round((img.width - sw) / 2);
    } else {
      sh = Math.round(img.width / dstRatio);
      sy = Math.round((img.height - sh) / 2);
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
  } else {
    const scale = Math.min(1, targetW / Math.max(img.width, img.height));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }

  const useWebp = (opts && opts.preferJpeg) ? false : canvasSupportsWebp();
  const mimeType = useWebp ? 'image/webp' : 'image/jpeg';
  const dataUrl = canvas.toDataURL(mimeType, quality);
  return {
    dataUrl: dataUrl,
    base64: dataUrl.split(',')[1],
    mimeType: mimeType,
    blob: dataUrlToBlob(dataUrl)
  };
}

function openStudioPlateModal(opts) {
  stopStudioCamera();
  STUDIO_DRAFT = {
    recipeId: (opts && opts.recipeId) || null,
    recipeTitle: (opts && opts.recipeTitle) || '',
    ingredients: (opts && opts.ingredients) || '',
    mode: 'enhance',
    preset: (opts && opts.preset) || 'botanical_daylight',
    cameraActive: false,
    facingMode: 'environment',
    origCompressed: null,
    enhancedResult: null,
    comparePct: 50,
    isProcessing: false,
    errorMsg: '',
    onSaved: (opts && opts.onSaved) || null
  };
  renderStudioPlateModal();
}

function resetStudioToCapture() {
  stopStudioCamera();
  STUDIO_DRAFT.origCompressed = null;
  STUDIO_DRAFT.enhancedResult = null;
  STUDIO_DRAFT.errorMsg = '';
  renderStudioPlateModal();
}

async function startStudioCamera() {
  STUDIO_DRAFT.errorMsg = '';
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    const fallback = document.getElementById('studioNativeCameraInput');
    if (fallback) fallback.click();
    return;
  }

  stopStudioCamera();
  STUDIO_DRAFT.cameraActive = true;
  renderStudioPlateModal();

  try {
    STUDIO_CAMERA_STREAM = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: STUDIO_DRAFT.facingMode || 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    });
    const vid = document.getElementById('studioCameraVideo');
    if (vid) {
      vid.srcObject = STUDIO_CAMERA_STREAM;
      await vid.play();
    }
  } catch (err) {
    stopStudioCamera();
    STUDIO_DRAFT.errorMsg = 'Live camera permission unavailable — use "Phone Camera App" or "Upload from Gallery" below.';
    renderStudioPlateModal();
  }
}

function flipStudioCamera() {
  STUDIO_DRAFT.facingMode = STUDIO_DRAFT.facingMode === 'environment' ? 'user' : 'environment';
  startStudioCamera();
}

async function captureStudioCameraFrame() {
  const vid = document.getElementById('studioCameraVideo');
  if (!vid || !vid.videoWidth) return;

  const canvas = document.createElement('canvas');
  canvas.width = vid.videoWidth;
  canvas.height = vid.videoHeight;
  canvas.getContext('2d').drawImage(vid, 0, 0, canvas.width, canvas.height);
  const rawUrl = canvas.toDataURL('image/jpeg', 0.92);

  stopStudioCamera();
  try {
    STUDIO_DRAFT.origCompressed = await processImageCanvas(rawUrl, { force16x9: true, width: 1024, quality: 0.84, preferJpeg: true });
    renderStudioPlateModal();
  } catch (err) {
    STUDIO_DRAFT.errorMsg = err.message || 'Could not capture photo.';
    renderStudioPlateModal();
  }
}

function renderStudioPlateModal() {
  const used = Number(HOUSEHOLD && HOUSEHOLD.studio_enhancements_used) || 0;
  const limit = Number(HOUSEHOLD && HOUSEHOLD.studio_enhancements_limit) || 30;
  const remaining = Math.max(0, limit - used);

  let html = '';

  if (STUDIO_DRAFT.cameraActive && !STUDIO_DRAFT.origCompressed) {
    html = '<div class="space-y-3.5">'
      + '<div class="relative rounded-2xl overflow-hidden bg-black border" style="border-color:var(--border-subtle); aspect-ratio:16/9;">'
      + '<video id="studioCameraVideo" autoplay playsinline muted class="w-full h-full object-cover"></video>'
      + '<div class="pointer-events-none absolute inset-3 border border-white/45 rounded-xl"></div>'
      + '<span class="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold bg-black/60 text-white">16:9 Frame</span>'
      + '</div>'
      + '<div class="flex gap-2">'
      + '<button type="button" onclick="stopStudioCamera();renderStudioPlateModal()" class="mh-btn-ghost px-3 py-3 text-xs">Cancel</button>'
      + '<button type="button" onclick="flipStudioCamera()" class="mh-btn-ghost px-3 py-3 text-xs">🔄 Flip</button>'
      + '<button type="button" onclick="captureStudioCameraFrame()" class="mh-btn-cta flex-1 py-3 text-sm">📸 Snap Photo</button>'
      + '</div></div>';
    openModal('📸 Snap Your Plate', html);
    return;
  }

  if (!STUDIO_DRAFT.origCompressed) {
    const errHtml = STUDIO_DRAFT.errorMsg
      ? '<p class="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">' + esc(STUDIO_DRAFT.errorMsg) + '</p>'
      : '';

    html = '<div class="space-y-3.5">'
      + '<div class="p-4 rounded-2xl border text-center space-y-2" style="background:var(--bg-canvas); border-color:var(--border-subtle);">'
      + '<div class="text-3xl">📸</div>'
      + '<p class="text-sm font-extrabold">' + esc(STUDIO_DRAFT.recipeTitle || 'Snap Your Plate') + '</p>'
      + '<p class="text-xs" style="color:var(--ink-muted);">Take a photo directly with your camera or choose from gallery — then keep original or enhance with Studio Plate.</p>'
      + '<span class="mh-badge">✨ ' + remaining + ' / ' + limit + ' Studio Plate credits left this month</span>'
      + '</div>'
      + errHtml
      + '<button type="button" onclick="startStudioCamera()" class="mh-btn-cta w-full py-3.5 text-sm">📸 Open Live Camera (16:9)</button>'
      + '<div class="grid grid-cols-2 gap-2">'
      + '<label class="mh-btn-primary py-2.5 text-center text-xs cursor-pointer">📱 Phone Camera App'
      + '<input id="studioNativeCameraInput" type="file" accept="image/*" capture="environment" onchange="handleStudioFilePick(event)" class="hidden" /></label>'
      + '<label class="mh-btn-ghost py-2.5 text-center text-xs cursor-pointer">🖼️ Upload from Gallery'
      + '<input type="file" accept="image/*" onchange="handleStudioFilePick(event)" class="hidden" /></label>'
      + '</div></div>';
    openModal('✨ Studio Plate Photo', html);
    return;
  }

  const modeToggle = '<div class="grid grid-cols-2 gap-1.5 p-1 rounded-xl text-xs font-semibold" style="background:var(--bg-canvas); border:1px solid var(--border-subtle);">'
    + '<button type="button" onclick="STUDIO_DRAFT.mode=\'enhance\';renderStudioPlateModal()" class="py-2 rounded-lg ' + (STUDIO_DRAFT.mode === 'enhance' ? 'bg-white shadow-2xs' : '') + '" style="color:' + (STUDIO_DRAFT.mode === 'enhance' ? 'var(--structure)' : 'var(--ink-muted)') + ';">✨ Enhance &amp; Replate</button>'
    + '<button type="button" onclick="STUDIO_DRAFT.mode=\'original\';renderStudioPlateModal()" class="py-2 rounded-lg ' + (STUDIO_DRAFT.mode === 'original' ? 'bg-white shadow-2xs' : '') + '" style="color:' + (STUDIO_DRAFT.mode === 'original' ? 'var(--structure)' : 'var(--ink-muted)') + ';">📷 Keep Original</button>'
    + '</div>';

  let previewHtml = '';
  if (STUDIO_DRAFT.mode === 'enhance' && STUDIO_DRAFT.enhancedResult) {
    const pct = STUDIO_DRAFT.comparePct;
    previewHtml = '<div class="space-y-2">'
      + '<div class="relative rounded-2xl overflow-hidden border select-none" style="border-color:var(--border-subtle); aspect-ratio:16/9;">'
      + '<img src="' + STUDIO_DRAFT.enhancedResult.dataUrl + '" alt="Studio Enhanced" class="absolute inset-0 w-full h-full object-cover" />'
      + '<div class="absolute inset-0 overflow-hidden" style="clip-path: inset(0 ' + (100 - pct) + '% 0 0);">'
      + '<img src="' + STUDIO_DRAFT.origCompressed.dataUrl + '" alt="Original" class="w-full h-full object-cover" />'
      + '</div>'
      + '<div class="absolute top-0 bottom-0 w-0.5 bg-white shadow" style="left:' + pct + '%;"></div>'
      + '<span class="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold bg-black/60 text-white">Original</span>'
      + '<span class="absolute top-2 right-2 px-2 py-0.5 rounded-md text-[10px] font-bold text-white" style="background:var(--accent-cta);">Studio Enhanced</span>'
      + '</div>'
      + '<div class="flex items-center gap-2 text-[11px]" style="color:var(--ink-muted);">'
      + '<span>Original</span>'
      + '<input type="range" min="0" max="100" value="' + pct + '" oninput="STUDIO_DRAFT.comparePct=Number(this.value);renderStudioPlateModal()" class="flex-1 accent-emerald-900" />'
      + '<span>Enhanced</span></div></div>';
  } else {
    previewHtml = '<div class="relative rounded-2xl overflow-hidden border" style="border-color:var(--border-subtle); aspect-ratio:16/9;">'
      + '<img src="' + STUDIO_DRAFT.origCompressed.dataUrl + '" alt="Preview" class="w-full h-full object-cover" />'
      + (STUDIO_DRAFT.isProcessing
        ? '<div class="absolute inset-0 bg-black/55 flex flex-col items-center justify-center text-white p-4 text-center space-y-2">'
          + '<div class="text-2xl animate-pulse">✨</div>'
          + '<p class="text-xs font-bold">Replating &amp; lighting in Studio Plate...</p>'
          + '<p class="text-[11px] opacity-80">Preserving your exact ingredients in 16:9</p></div>'
        : '')
      + '</div>';
  }

  const presetsHtml = STUDIO_DRAFT.mode === 'enhance'
    ? '<div class="space-y-1.5">'
      + '<div class="flex items-center justify-between text-[11px]">'
      + '<span class="font-bold uppercase tracking-wider" style="color:var(--ink-muted);">Editorial Preset</span>'
      + '<span style="color:var(--ink-muted);">' + remaining + '/' + limit + ' left</span></div>'
      + '<div class="grid grid-cols-1 gap-1.5">'
      + STUDIO_PRESETS.map(function(pr) {
        const active = STUDIO_DRAFT.preset === pr.id;
        return '<button type="button" onclick="STUDIO_DRAFT.preset=\'' + pr.id + '\';renderStudioPlateModal()" class="text-left px-3 py-2 rounded-xl border transition" style="background:' + (active ? 'var(--structure-soft)' : '#fff') + '; border-color:' + (active ? 'var(--structure)' : 'var(--border-subtle)') + ';">'
          + '<p class="text-xs font-bold" style="color:var(--ink-primary);">' + esc(pr.label) + (pr.id === 'botanical_daylight' ? ' <span class="font-normal opacity-70">(Default)</span>' : '') + '</p>'
          + '<p class="text-[11px]" style="color:var(--ink-muted);">' + esc(pr.desc) + '</p></button>';
      }).join('') + '</div></div>'
    : '';

  const errHtml = STUDIO_DRAFT.errorMsg
    ? '<p class="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">' + esc(STUDIO_DRAFT.errorMsg) + '</p>'
    : '';

  let actionsHtml = '';
  if (STUDIO_DRAFT.mode === 'original') {
    actionsHtml = '<div class="flex gap-2">'
      + '<button type="button" onclick="resetStudioToCapture()" class="mh-btn-ghost px-3 py-2.5 text-xs">Retake</button>'
      + '<button type="button" onclick="saveStudioPlatePhoto(false)" class="mh-btn-cta flex-1 py-2.5 text-xs">Save Original (16:9)</button></div>';
  } else if (STUDIO_DRAFT.enhancedResult) {
    actionsHtml = '<div class="space-y-2">'
      + '<button type="button" onclick="saveStudioPlatePhoto(true)" class="mh-btn-cta w-full py-3 text-xs">✓ Use Enhanced Studio Photo</button>'
      + '<div class="grid grid-cols-2 gap-2">'
      + '<button type="button" ' + (STUDIO_DRAFT.isProcessing ? 'disabled' : '') + ' onclick="runStudioPlateEnhance()" class="mh-btn-ghost py-2 text-xs">↻ Regenerate</button>'
      + '<button type="button" onclick="saveStudioPlatePhoto(false)" class="mh-btn-ghost py-2 text-xs">Revert to Original</button>'
      + '</div></div>';
  } else {
    actionsHtml = '<div class="flex gap-2">'
      + '<button type="button" onclick="resetStudioToCapture()" class="mh-btn-ghost px-3 py-2.5 text-xs">Retake</button>'
      + '<button type="button" ' + (STUDIO_DRAFT.isProcessing ? 'disabled' : '') + ' onclick="runStudioPlateEnhance()" class="mh-btn-cta flex-1 py-2.5 text-xs">' + (STUDIO_DRAFT.isProcessing ? 'Enhancing...' : '✨ Generate Studio Plate') + '</button></div>';
  }

  html = '<div class="space-y-3.5">' + modeToggle + previewHtml + errHtml + presetsHtml + actionsHtml + '</div>';
  openModal('✨ Studio Plate Photo', html);
}

async function handleStudioFilePick(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  e.target.value = '';
  STUDIO_DRAFT.errorMsg = '';
  STUDIO_DRAFT.enhancedResult = null;
  try {
    const rawUrl = await fileToDataUrl(file);
    STUDIO_DRAFT.origCompressed = await processImageCanvas(rawUrl, { force16x9: true, width: 1024, quality: 0.84, preferJpeg: true });
    renderStudioPlateModal();
  } catch (err) {
    STUDIO_DRAFT.errorMsg = err.message || 'Could not process photo.';
    renderStudioPlateModal();
  }
}

async function runStudioPlateEnhance() {
  if (!STUDIO_DRAFT.origCompressed || STUDIO_DRAFT.isProcessing) return;
  STUDIO_DRAFT.isProcessing = true;
  STUDIO_DRAFT.errorMsg = '';
  renderStudioPlateModal();
  startLoading('Replating photo with Studio Plate AI...', 40, true);

  try {
    const { data, error } = await sb.functions.invoke('enhance-recipe-photo', {
      body: {
        imageBase64: STUDIO_DRAFT.origCompressed.base64,
        mimeType: STUDIO_DRAFT.origCompressed.mimeType,
        preset: STUDIO_DRAFT.preset,
        recipeTitle: STUDIO_DRAFT.recipeTitle,
        ingredients: STUDIO_DRAFT.ingredients
      }
    });

    if (error) {
      let detail = error.message || 'Enhancement failed.';
      if (error.context && typeof error.context.json === 'function') {
        try {
          const j = await error.context.json();
          if (j && j.error) detail = j.error;
        } catch (ex) {}
      }
      throw new Error(detail);
    }

    if (!data || !data.enhancedBase64) {
      throw new Error((data && data.error) || 'No enhanced image returned.');
    }

    if (data.quota && HOUSEHOLD) {
      HOUSEHOLD.studio_enhancements_used = data.quota.used;
      HOUSEHOLD.studio_enhancements_limit = data.quota.limit;
    }

    const aiDataUrl = 'data:' + (data.mimeType || 'image/png') + ';base64,' + data.enhancedBase64;
    const std = await processImageCanvas(aiDataUrl, { force16x9: true, width: 1200, quality: 0.86 });
    STUDIO_DRAFT.enhancedResult = Object.assign({}, std, { preset: STUDIO_DRAFT.preset });
    STUDIO_DRAFT.comparePct = 40;
  } catch (err) {
    STUDIO_DRAFT.errorMsg = err.message || 'Studio Plate error.';
  } finally {
    STUDIO_DRAFT.isProcessing = false;
    stopLoading();
    renderStudioPlateModal();
  }
}

async function uploadBlobToRecipeImages(path, blob, mimeType) {
  const { error } = await sb.storage.from('recipe-images').upload(path, blob, {
    contentType: mimeType,
    upsert: true
  });
  if (error) throw error;
  const { data } = sb.storage.from('recipe-images').getPublicUrl(path);
  return data.publicUrl + '?t=' + Date.now();
}

async function saveStudioPlatePhoto(useEnhanced) {
  if (!STUDIO_DRAFT.origCompressed || !HOUSEHOLD) return;
  startLoading('Saving 16:9 photo to Supabase Storage...', 55, true);
  try {
    const stamp = Date.now();
    const baseKey = HOUSEHOLD.id + '/' + (STUDIO_DRAFT.recipeId || ('draft_' + stamp));
    const ext = canvasSupportsWebp() ? 'webp' : 'jpg';

    const origStd = await processImageCanvas(STUDIO_DRAFT.origCompressed.dataUrl, { force16x9: true, width: 1200, quality: 0.84 });
    const origUrl = await uploadBlobToRecipeImages(baseKey + '_orig_' + stamp + '.' + ext, origStd.blob, origStd.mimeType);

    let finalUrl = origUrl;
    let stylePreset = 'original';

    if (useEnhanced && STUDIO_DRAFT.enhancedResult) {
      finalUrl = await uploadBlobToRecipeImages(
        baseKey + '_studio_' + stamp + '.' + ext,
        STUDIO_DRAFT.enhancedResult.blob,
        STUDIO_DRAFT.enhancedResult.mimeType
      );
      stylePreset = STUDIO_DRAFT.enhancedResult.preset || STUDIO_DRAFT.preset;
    }

    if (STUDIO_DRAFT.recipeId) {
      const { error } = await sb.from('recipes').update({
        image_url: finalUrl,
        original_image_url: origUrl,
        image_style_preset: stylePreset
      }).eq('id', STUDIO_DRAFT.recipeId);
      if (error) throw error;

      const rec = STATE.recipes.find(r => r.id === STUDIO_DRAFT.recipeId);
      if (rec) {
        rec.image_url = finalUrl;
        rec.original_image_url = origUrl;
        rec.image_style_preset = stylePreset;
      }
    }

    const cb = STUDIO_DRAFT.onSaved;
    closeModal();
    if (typeof cb === 'function') {
      cb({ image_url: finalUrl, original_image_url: origUrl, image_style_preset: stylePreset });
    } else {
      renderApp();
    }
    showToast(useEnhanced ? '✨ Studio Plate photo saved!' : 'Original photo saved ✓', 'accent');
  } catch (err) {
    showToast('Upload Error: ' + (err.message || err), 'error');
  } finally {
    stopLoading();
  }
}

async function revertRecipeToOriginalPhoto(recipeId) {
  const r = STATE.recipes.find(x => x.id === recipeId);
  if (!r || !r.original_image_url) return;
  const { error } = await sb.from('recipes').update({
    image_url: r.original_image_url,
    image_style_preset: 'original'
  }).eq('id', recipeId);
  if (error) { showToast(error.message, 'error'); return; }
  r.image_url = r.original_image_url;
  r.image_style_preset = 'original';
  openRecipeModal(recipeId, false);
  renderApp();
  showToast('Reverted to original photo ✓');
}
