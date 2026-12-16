/**
 * BuckleScanner V3.1 - Production Scanner Patch (Hardened & Fast)
 * Firebase + Gemini Flash Native | Burst Sharpness + Soft Gating + Circuit Breaker
 */
class BuckleScannerV3 {
  constructor(vision, apiKey, options = {}) {
    this.vision = vision;
    this.apiKey = apiKey;
    this.options = Object.assign({
      burstFrames: 4,
      burstInterval: 55,
      geminiModel: 'gemini-2.5-flash',
      hudSelector: '#buckle-hud',
      shortlistSelector: '#buckle-shortlist'
    }, options);
    this.isScanning = false;
  }

  static _geminiDisabled = false;

  // ========== STAGE 0: BURST CAPTURE & CENTER-BOX SHARPNESS SELECTION ==========
  async captureSharpest(video) {
    if (!video || video.videoWidth === 0) {
      throw new Error('Video stream not ready');
    }
    const vw = video.videoWidth, vh = video.videoHeight;
    const boxSide = Math.max(64, Math.round(Math.min(vw, vh) * 0.80));
    const sx = Math.floor((vw - boxSide) / 2);
    const sy = Math.floor((vh - boxSide) / 2);
    const outSide = Math.min(boxSide, this.vision?.CFG?.segMaxSide || 340);

    const frames = [];
    for (let i = 0; i < this.options.burstFrames; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = outSide;
      canvas.height = outSide;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, sx, sy, boxSide, boxSide, 0, 0, outSide, outSide);
      const sharpness = this.laplacianVariance(canvas);
      frames.push({ canvas, sharpness });
      if (i < this.options.burstFrames - 1) {
        await new Promise(r => setTimeout(r, this.options.burstInterval));
      }
    }
    frames.sort((a, b) => b.sharpness - a.sharpness);
    return frames[0].canvas;
  }

  // Zero-allocation 1-pass Laplacian variance
  laplacianVariance(canvas) {
    const w = canvas.width, h = canvas.height;
    const scale = Math.min(1, 240 / Math.max(w, h));
    const tw = Math.max(8, Math.floor(w * scale)), th = Math.max(8, Math.floor(h * scale));
    const tmp = document.createElement('canvas');
    tmp.width = tw; tmp.height = th;
    const tCtx = tmp.getContext('2d', { willReadFrequently: true });
    tCtx.drawImage(canvas, 0, 0, tw, th);
    const data = tCtx.getImageData(0, 0, tw, th).data;
    const gray = new Float32Array(tw * th);
    for (let i = 0; i < tw * th; i++) {
      const idx = i * 4;
      gray[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    }
    let sum = 0, sumSq = 0, count = 0;
    for (let y = 1; y < th - 1; y++) {
      const row = y * tw;
      for (let x = 1; x < tw - 1; x++) {
        const p = row + x;
        const l = 4 * gray[p] - gray[p - 1] - gray[p + 1] - gray[p - tw] - gray[p + tw];
        sum += l;
        sumSq += l * l;
        count++;
      }
    }
    if (!count) return 0;
    const mean = sum / count;
    return Math.max(0, (sumSq / count) - mean * mean);
  }

  // ========== MAIN SCAN PIPELINE ==========
  async scan(video, onProgress = null, filterMm = null, useGemini = true) {
    if (this.isScanning) return null;
    this.isScanning = true;
    try {
      const notify = (stage, data) => {
        if (onProgress) onProgress(stage, data);
        this.renderHUD(data);
      };
      const sharpest = await this.captureSharpest(video);
      const seg = this.vision.segmentBuckle(sharpest);
      if (!seg.mask || seg.mask.area < 40) {
        throw new Error('No buckle detected - check lighting/framing');
      }
      const normRes = this.vision.normalizeTilt(seg);
      if (normRes && typeof normRes === 'object') Object.assign(seg, normRes);
      else seg.theta = normRes || 0;
      const canSize = this.vision.CFG?.canonic || 128;
      const canon = this.vision.cropTo(sharpest, seg, seg.theta, canSize);
      const feat = this.vision.extractFeatures(canon, seg);
      const snapDataUrl = this._makeSnapUrl(sharpest);

      const stage1Traits = {
        shape: 'rectangle', shape_alt: 'roller', plating: 'nickel', plating_alt: 'black',
        roller: 'none', estimated_mm: filterMm || 25, confidenceScore: 35, _fallback: true
      };
      const stage1 = this.vision.rank(feat, stage1Traits, filterMm);
      stage1.stage = 1;
      stage1.feat = feat;
      stage1.snapDataUrl = snapDataUrl;
      notify('stage1', stage1);

      let gemini = null;
      if (useGemini && !BuckleScannerV3._geminiDisabled) {
        try {
          const c448 = this.vision.cropTo(sharpest, seg, seg.theta || 0, 448);
          gemini = await this.analyzeWithGemini(c448);
          if (gemini.plating === 'nickel' && feat.metal[0] < 18) {
            gemini.confidenceScore = Math.floor(gemini.confidenceScore * 0.4);
            gemini.plating_alt = 'black';
          }
          if (gemini.plating === 'black' && feat.metal[0] > 55) {
            gemini.confidenceScore = Math.floor(gemini.confidenceScore * 0.5);
            gemini.plating_alt = 'nickel';
          }
        } catch (e) {
          console.warn('[V4.1] Gemini skipped/fallback:', e.message);
          gemini = stage1Traits;
        }
      } else {
        gemini = stage1Traits;
      }

      const stage2 = this.vision.rank(feat, gemini, filterMm);
      stage2.stage = gemini._fallback ? 1 : 2;
      stage2.gemini = gemini;
      stage2.feat = feat;
      stage2.snapDataUrl = snapDataUrl;
      notify('stage2', stage2);
      return stage2;
    } finally {
      this.isScanning = false;
    }
  }

  async scanImage(imgOrFile, filterMm = null, useGemini = true) {
    let img;
    if (imgOrFile instanceof File) {
      img = await this.fileToImage(imgOrFile);
    } else if (typeof imgOrFile === 'string') {
      img = await this.vision.loadImage(imgOrFile);
    } else {
      img = imgOrFile;
    }
    const segMax = this.vision.CFG?.segMaxSide || 340;
    const canvas = this.vision.imageToCanvas(img, segMax);
    const snapDataUrl = this._makeSnapUrl(canvas);
    const seg = this.vision.segmentBuckle(canvas);
    if (!seg.mask || seg.mask.area < 40) throw new Error('No buckle detected in image');

    const normRes = this.vision.normalizeTilt(seg);
    if (normRes && typeof normRes === 'object') Object.assign(seg, normRes);
    else seg.theta = normRes || 0;
    const canSize = this.vision.CFG?.canonic || 128;
    const canon = this.vision.cropTo(canvas, seg, seg.theta, canSize);
    const feat = this.vision.extractFeatures(canon, seg);

    const stage1Traits = {
      shape: 'rectangle', shape_alt: 'roller', plating: 'nickel', plating_alt: 'black',
      roller: 'none', estimated_mm: filterMm || 25, confidenceScore: 35, _fallback: true
    };
    const stage1 = this.vision.rank(feat, stage1Traits, filterMm);
    stage1.stage = 1;
    stage1.feat = feat;
    stage1.snapDataUrl = snapDataUrl;
    this.renderHUD(stage1);

    let gemini = stage1Traits;
    if (useGemini && !BuckleScannerV3._geminiDisabled) {
      try {
        const c448 = this.vision.cropTo(canvas, seg, seg.theta || 0, 448);
        gemini = await this.analyzeWithGemini(c448);
      } catch (e) {
        console.warn('[V4.1] Gemini skipped/fallback for uploaded photo:', e.message);
        gemini = stage1Traits;
      }
    }

    const stage2 = this.vision.rank(feat, gemini, filterMm);
    stage2.stage = gemini._fallback ? 1 : 2;
    stage2.gemini = gemini;
    stage2.feat = feat;
    stage2.snapDataUrl = snapDataUrl;
    this.renderHUD(stage2);
    return stage2;
  }

  _makeSnapUrl(srcCanvas) {
    try {
      const w = 220, h = Math.round((srcCanvas.height / (srcCanvas.width || 1)) * 220) || 220;
      const c = document.createElement('canvas');
      c.width = w; c.height = Math.min(320, h);
      c.getContext('2d').drawImage(srcCanvas, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.82);
    } catch (_) {
      return '';
    }
  }

  fileToImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); res(img); };
      img.onerror = (e) => { URL.revokeObjectURL(url); rej(e); };
      img.src = url;
    });
  }

  // ========== GEMINI FLASH STRUCTURED ANALYSIS (WITH 403 CIRCUIT BREAKER + TIMEOUT) ==========
  async analyzeWithGemini(canvas448) {
    if (BuckleScannerV3._geminiDisabled) throw new Error('Gemini API disabled on this key');
    if (!this.apiKey) throw new Error('Missing Gemini API Key');

    const base64 = canvas448.toDataURL('image/jpeg', 0.85).split(',')[1];
    const payload = {
      contents: [{
        parts: [
          {
            text: `Analyze this wholesale belt buckle photo. This is a canonical 448px crop on neutral gray. Return ONLY valid JSON. No markdown.
Schema: {
  "shape": "rectangle" | "cut" | "square" | "oval" | "dbuckle" | "roller",
  "shape_alt": "rectangle" | "cut" | "square" | "oval" | "dbuckle" | "roller" | null,
  "plating": "nickel" | "antique" | "black" | "diagold" | "rosegold",
  "plating_alt": "nickel" | "antique" | "black" | "diagold" | "rosegold" | null,
  "roller": "none" | "free" | "fix",
  "estimated_mm": number,
  "confidenceScore": number
}`
          },
          { inline_data: { mime_type: 'image/jpeg', data: base64 } }
        ]
      }],
      generationConfig: {
        response_mime_type: 'application/json',
        temperature: 0.2,
        maxOutputTokens: 400
      }
    };

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${this.options.geminiModel}:generateContent?key=${this.apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ctrl.signal
      });
      if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404) {
        BuckleScannerV3._geminiDisabled = true;
        throw new Error(`Gemini API ${res.status} (disabled for session)`);
      }
      if (!res.ok) {
        throw new Error(`Gemini API ${res.status}`);
      }
      const json = await res.json();
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Empty Gemini response');
      const parsed = JSON.parse(text);
      return {
        shape: parsed.shape || 'rectangle',
        shape_alt: parsed.shape_alt || null,
        plating: parsed.plating || 'nickel',
        plating_alt: parsed.plating_alt || null,
        roller: parsed.roller || 'none',
        estimated_mm: Number(parsed.estimated_mm) || 25,
        confidenceScore: Number(parsed.confidenceScore) || 60
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // ========== HUD RENDERING (Preserves BuckleScanner DOM when active) ==========
  renderHUD(result) {
    if (!result || !result.ranked) return;
    // When full BuckleScanner UI is open, update only its live telemetry badges — never wipe shortlist/reticle DOM
    if (document.getElementById('bsc-shortlist-list')) {
      const top = result.ranked[0];
      const gem = result.gemini;
      const shapeVal = (gem && !gem._fallback ? gem.shape : top?.cat?.shape) || '';
      const platVal = (gem && !gem._fallback ? gem.plating : top?.cat?.plating) || '';
      const rollVal = (gem && !gem._fallback ? gem.roller : top?.cat?.roller) || 'none';
      const sEl = document.getElementById('hud-shape');
      const pEl = document.getElementById('hud-plating');
      const rEl = document.getElementById('hud-roller');
      if (sEl && shapeVal) sEl.innerHTML = `<span class="icon">📐</span> <strong>${String(shapeVal).toUpperCase()}</strong>`;
      if (pEl && platVal) pEl.innerHTML = `<span class="icon">✨</span> <strong>${String(platVal).toUpperCase()}</strong>`;
      if (rEl && rollVal) rEl.innerHTML = `<span class="icon">⚙️</span> <strong>${String(rollVal).toUpperCase()}</strong>`;
      return;
    }

    // Standalone fallback HUD
    const hud = document.getElementById('buckle-hud');
    const list = document.getElementById('buckle-shortlist');
    const top3 = result.ranked.slice(0, 3);
    if (hud && top3.length) {
      hud.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;"><b>BuckleVision V4.3</b><span>Top: ${top3[0].final}%</span></div>`;
    }
    if (list) {
      list.innerHTML = top3.map(r => `
        <div style="border:1px solid #e5e7eb;border-radius:12px;padding:10px;display:flex;gap:10px;align-items:center;background:#fff">
          <img src="${r.cat.photoUrl || 'icon.png'}" style="width:56px;height:56px;object-fit:contain;background:#f1f5f9;border-radius:8px;">
          <div style="flex:1;"><div style="font-weight:700;font-size:14px;">${r.cat.name || r.id}</div><div style="font-size:11px;opacity:0.7;">${r.cat.mm || '?'}mm • ${r.cat.plating}</div></div>
          <strong style="font-size:18px;color:#16a34a">${r.final}%</strong>
        </div>`).join('');
    }
  }
}
window.BuckleScannerV3 = BuckleScannerV3;
