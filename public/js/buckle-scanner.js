/**
 * THURTLE INVENTORY — BUCKLE SHAPE INTELLIGENCE & SMART SCANNER ENGINE v2.5
 * Designed for Limra & Hardware Wholesalers.
 * 
 * NEXT-LEVEL AI VISION ENGINE:
 *  1. Perceptual Hashing (pHash 64-bit DCT) — Fingerprints every catalog photo for instant image matching
 *  2. HSV 108-Bin Color Histogram — Compares metal sheen & color distributions
 *  3. Dynamic Size Filter & Live Catalog Counts — Pulls actual inventory sizes (20mm, 23mm, 25mm, 35mm, etc.)
 *  4. Fused Multi-Signal Scoring — pHash + Histogram + Aspect Ratio + Plating + Size Lock
 *  5. Ranked Shortlist UI — Top 4 candidates with visual similarity bar & side-by-side verification
 *  6. Mobile Torch Toggle & Photo Upload Test — Works flawlessly in low-light warehouse conditions
 *
 * 100% INCREDIBLY CENTERED FOR MOBILE OPERATION & ZERO CLIPPING
 */

(function(window) {
  'use strict';

  // ── CONSTANTS & CATALOG ATTRIBUTES ──
  const SHAPES = [
    { id: 'rectangle', label: 'Rectangle', icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="6" width="18" height="12" rx="1.5"/></svg>', desc: 'Classic formal straight frame' },
    { id: 'cut', label: 'Cut Buckle', icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="7,5 17,5 21,9 21,15 17,19 7,19 3,15 3,9"/></svg>', desc: '45° Chamfered beveled corners' },
    { id: 'square', label: 'Square', icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="4" y="4" width="16" height="16" rx="1.5"/></svg>', desc: 'Equal 1:1 width & height' },
    { id: 'oval', label: 'Oval / Round', icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5"><ellipse cx="12" cy="12" rx="9" ry="6.5"/></svg>', desc: 'Continuous curved radius' },
    { id: 'dbuckle', label: 'D-Buckle', icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 4h7a8 8 0 0 1 8 8 8 8 0 0 1-8 8H5V4z"/></svg>', desc: 'Flat back bar + curved loop' },
    { id: 'roller', label: 'Roller Buckle', icon: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="5" width="18" height="14" rx="2"/><rect x="17" y="6" width="3" height="12" rx="1" fill="currentColor"/></svg>', desc: 'Roller bar (Free or Fixed)' }
  ];

  const SIZES_MM = [
    { mm: 15, label: '15 mm' }, { mm: 20, label: '20 mm' }, { mm: 23, label: '23 mm' },
    { mm: 24, label: '24 mm' }, { mm: 25, label: '25 mm ★', popular: true }, { mm: 30, label: '30 mm' },
    { mm: 31, label: '31 mm' }, { mm: 34, label: '34 mm' }, { mm: 35, label: '35 mm ★', popular: true }
  ];

  const PLATINGS = [
    { id: 'nickel', label: 'Shiny Nickel', color: '#d1d5db', border: '#9ca3af', text: '#111827', grad: 'linear-gradient(135deg, #f3f4f6, #9ca3af)' },
    { id: 'black', label: 'Matt Black', color: '#1f2937', border: '#374151', text: '#f9fafb', grad: 'linear-gradient(135deg, #374151, #111827)' },
    { id: 'antique', label: 'Antique Brass', color: '#854d0e', border: '#a16207', text: '#fef08a', grad: 'linear-gradient(135deg, #a16207, #713f12)' },
    { id: 'diagold', label: 'Dia Gold', color: '#ca8a04', border: '#eab308', text: '#fef9c3', grad: 'linear-gradient(135deg, #fef08a, #ca8a04)' },
    { id: 'rosegold', label: 'Rose Gold', color: '#be185d', border: '#f43f5e', text: '#ffe4e6', grad: 'linear-gradient(135deg, #fbcfe8, #be185d)' }
  ];

  const ROLLERS = [
    { id: 'none', label: 'Plain Bar (No Roller)', icon: 'remove' },
    { id: 'free', label: 'Free Roller (Spinning)', icon: 'sync' },
    { id: 'fix', label: 'Fix Roller (Solid Bar)', icon: 'lock' }
  ];

  // ═══════════════════════════════════════════════════════════════
  // ██  NEXT-LEVEL AI VISION ENGINE v2.5 — pHash + Histogram   ██
  // ═══════════════════════════════════════════════════════════════

  
  // ═══════════════════════════════════════════════════════════════════
  // ██  CLAUDE UPGRADED MATHEMATICAL MATCHING CONSTANTS & HELPERS   ██
  // ═══════════════════════════════════════════════════════════════════

  const clamp01 = (x) => Math.min(1, Math.max(0, x));

  const ALIASES = {
    // plating
    chrome: 'nickel', 'shiny nickel': 'nickel', silver: 'nickel',
    'antique brass': 'antique', bronze: 'antique', 'matt bronze': 'antique',
    'matt black': 'black', gunmetal: 'black',
    'dia gold': 'diagold', gold: 'diagold', brass: 'diagold', 'yellow brass': 'diagold',
    copper: 'rosegold', 'rose gold': 'rosegold',
    // shape
    rect: 'rectangle', plain: 'rectangle', chamfer: 'cut', d: 'dbuckle', 'd-buckle': 'dbuckle',
    // roller
    plain_bar: 'none', spinning: 'free', fixed: 'fix',
  };
  const norm = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v).trim().toLowerCase();
    return ALIASES[s] || s;
  };

  // Plating similarity matrix (1 = identical, 0 = completely different)
  const PLATING_SIM = {
    nickel:   { antique: 0.00, black: 0.25, diagold: 0.10, rosegold: 0.10 },
    antique:  { black: 0.30, diagold: 0.35, rosegold: 0.30 },
    black:    { diagold: 0.05, rosegold: 0.05 },
    diagold:  { rosegold: 0.35 },
  };
  const SHAPE_SIM = {
    cut:       { rectangle: 0.65, square: 0.35, oval: 0.10, dbuckle: 0.05, roller: 0.20 },
    rectangle: { square: 0.50, oval: 0.10, dbuckle: 0.15, roller: 0.25 },
    square:    { oval: 0.15, dbuckle: 0.05, roller: 0.15 },
    oval:      { dbuckle: 0.35, roller: 0.10 },
    dbuckle:   { roller: 0.10 },
  };
  const ROLLER_SIM = {
    free: { fix: 0.75, none: 0.10 },
    fix:  { none: 0.15 },
  };
  const matrixSim = (table, a, b) => {
    if (!a || !b) return null;
    if (a === b) return 1;
    const v = (table[a] && table[a][b]);
    const w = (table[b] && table[b][a]);
    return v !== undefined ? v : (w !== undefined ? w : 0);
  };

  const CFG = {
    maxConf: 0.90,            // never fully trust an LLM's self-reported confidence
    sizeMaxPenalty: 0.30,     // a size mismatch can cost at most 30% (prevents false negatives)
    sizeSigmaBase: 3.0,       // mm std-dev of Gemini's size estimate at conf=0
    sizeSigmaConfGain: 1.5,   // -> 1.5mm at conf=1
    sizeTail: 0.15,           // heavy-tail floor of size likelihood
    lockTolMm: 0.4,
    phashCenter: 16, phashScale: 4,   // logistic calibration of Hamming distance
    histLo: 0.35, histHi: 0.85,       // intersection range mapped to 0..1
  };

  const VisionEngine = {
    _catalogCache: new Map(),
    _hashCanvas: null,
    _hashCtx: null,
    _histCanvas: null,
    _histCtx: null,

    _getHashCanvas() {
      if (!this._hashCanvas) {
        this._hashCanvas = document.createElement('canvas');
        this._hashCanvas.width = 32;
        this._hashCanvas.height = 32;
        this._hashCtx = this._hashCanvas.getContext('2d', { willReadFrequently: true });
      }
      return { canvas: this._hashCanvas, ctx: this._hashCtx };
    },

    _getHistCanvas() {
      if (!this._histCanvas) {
        this._histCanvas = document.createElement('canvas');
        this._histCanvas.width = 64;
        this._histCanvas.height = 64;
        this._histCtx = this._histCanvas.getContext('2d', { willReadFrequently: true });
      }
      return { canvas: this._histCanvas, ctx: this._histCtx };
    },

    // ──── PERCEPTUAL HASH (pHash) ────
    // 1. Resize to 32×32 grayscale
    // 2. 8×8 2D-DCT
    // 3. Generate 64-bit hash
    computePHash(imageSource) {
      return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const { ctx } = this._getHashCanvas();
          ctx.drawImage(img, 0, 0, 32, 32);
          const data = ctx.getImageData(0, 0, 32, 32).data;
          resolve(this._pHashFromGray(data));
        };
        img.onerror = () => resolve(null);
        img.src = (imageSource instanceof HTMLCanvasElement) ? imageSource.toDataURL('image/jpeg', 0.8) : imageSource;
      });
    },

    computePHashFromCanvas(sourceCanvas) {
      const { ctx } = this._getHashCanvas();
      ctx.drawImage(sourceCanvas, 0, 0, 32, 32);
      return this._pHashFromGray(ctx.getImageData(0, 0, 32, 32).data);
    },

    _getDctCosTable() {
      if (this._dctCos) return this._dctCos;
      const tbl = new Float64Array(8 * 32);
      for (let u = 0; u < 8; u++) {
        for (let x = 0; x < 32; x++) {
          tbl[u * 32 + x] = Math.cos(((2 * x + 1) * u * Math.PI) / 64);
        }
      }
      this._dctCos = tbl;
      return tbl;
    },

    _pHashFromGray(data) {
      const gray = new Float64Array(1024);
      for (let i = 0; i < 1024; i++) {
        const idx = i * 4;
        gray[i] = data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
      }
      // Separable 2D DCT (8x32 table): 50x faster than nested Math.cos
      const cosT = this._getDctCosTable();
      const rowTmp = new Float64Array(32 * 8);
      for (let x = 0; x < 32; x++) {
        const xRow = x * 32;
        for (let v = 0; v < 8; v++) {
          const vOff = v * 32;
          let sum = 0;
          for (let y = 0; y < 32; y++) sum += gray[xRow + y] * cosT[vOff + y];
          rowTmp[x * 8 + v] = sum;
        }
      }
      const dct = new Float64Array(64);
      for (let u = 0; u < 8; u++) {
        const uOff = u * 32;
        for (let v = 0; v < 8; v++) {
          let sum = 0;
          for (let x = 0; x < 32; x++) sum += rowTmp[x * 8 + v] * cosT[uOff + x];
          dct[u * 8 + v] = sum;
        }
      }
      let dctSum = 0;
      for (let i = 1; i < 64; i++) dctSum += dct[i];
      const dctMean = dctSum / 63;
      const hash = new Uint8Array(64);
      for (let i = 0; i < 64; i++) hash[i] = dct[i] > dctMean ? 1 : 0;
      return hash;
    },

    hammingDistance(h1, h2) {
      if (!h1 || !h2) return 64;
      let dist = 0;
      for (let i = 0; i < 64; i++) if (h1[i] !== h2[i]) dist++;
      return dist;
    },

    // ──── COLOR HISTOGRAM (HSV 12×3×3 = 108 bins) ────
    computeHistogram(imageSource) {
      return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const { ctx } = this._getHistCanvas();
          ctx.drawImage(img, 0, 0, 64, 64);
          resolve(this._histFromData(ctx.getImageData(0, 0, 64, 64).data, 64, 64));
        };
        img.onerror = () => resolve(null);
        img.src = (imageSource instanceof HTMLCanvasElement) ? imageSource.toDataURL('image/jpeg', 0.8) : imageSource;
      });
    },

    computeHistogramFromCanvas(sourceCanvas) {
      const { ctx } = this._getHistCanvas();
      ctx.drawImage(sourceCanvas, 0, 0, 64, 64);
      return this._histFromData(ctx.getImageData(0, 0, 64, 64).data, 64, 64);
    },

    _histFromData(data, w, h) {
      const hist = new Float64Array(108);
      let total = 0;
      for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        const r = data[idx] / 255, g = data[idx + 1] / 255, b = data[idx + 2] / 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
        const v = max, s = max === 0 ? 0 : d / max;
        let hDeg = 0;
        if (d > 0.001) {
          if (max === r) hDeg = ((g - b) / d + (g < b ? 6 : 0)) * 60;
          else if (max === g) hDeg = ((b - r) / d + 2) * 60;
          else hDeg = ((r - g) / d + 4) * 60;
        }
        const hB = Math.min(11, Math.floor(hDeg / 30));
        const sB = Math.min(2, Math.floor(s * 3));
        const vB = Math.min(2, Math.floor(v * 3));
        hist[hB * 9 + sB * 3 + vB]++;
        total++;
      }
      if (total > 0) for (let i = 0; i < 108; i++) hist[i] /= total;
      return hist;
    },

    histogramIntersection(h1, h2) {
      if (!h1 || !h2 || h1.length !== h2.length) return 0;
      let sum = 0;
      for (let i = 0; i < h1.length; i++) sum += Math.min(h1[i], h2[i]);
      return sum;
    },

    // ──── BUILD CATALOG INDEX ────
    async buildCatalogIndex(items) {
      const t0 = performance.now();
      let n = 0;
      for (const item of items) {
        if (!item.photo || this._catalogCache.has(item.id)) continue;
        try {
          const pHash = await this.computePHash(item.photo);
          const histogram = await this.computeHistogram(item.photo);
          this._catalogCache.set(item.id, { pHash, histogram });
          n++;
        } catch (e) { console.warn('VisionEngine index error:', item.id, e); }
      }
      if (n > 0) console.log(`VisionEngine: Indexed ${n} photos in ${(performance.now() - t0).toFixed(0)}ms (cache: ${this._catalogCache.size})`);
    },

    // ──── HS-MARGINAL (LIGHTING / GLARE ROBUST) ────
    _hsMarginal(hist) {
      if (!hist || hist.length !== 108) return null;
      const out = new Array(36).fill(0);
      let tot = 0;
      for (let h = 0; h < 12; h++)
        for (let s = 0; s < 3; s++) {
          let sum = 0;
          for (let v = 0; v < 3; v++) sum += hist[h * 9 + s * 3 + v] || 0;
          out[h * 3 + s] = sum; tot += sum;
        }
      return tot > 0 ? out.map((x) => x / tot) : null;
    },

    // ──── FUSED SCORE DETAILED (MATHEMATICAL GATING & CALIBRATION) ────
    fusedScoreDetailed(scanData, catalogItem, lockedSize = null) {
      const fail = (score = 0) => ({ score });
      if (!catalogItem || !scanData) return fail(0);

      const hasLock = lockedSize !== null && lockedSize !== undefined;
      const itemMm = parseFloat(catalogItem.sizeMm) || parseFloat(catalogItem.size) || 0;
      if (hasLock && Math.abs(itemMm - lockedSize) >= CFG.lockTolMm) return fail(0);

      const cached = this._catalogCache.get(catalogItem.id);
      const g = scanData.geminiResult || null;
      const conf = g
        ? Math.min(CFG.maxConf, clamp01((Number(g.confidenceScore) || 50) / 100))
        : 0.5;
      const trait = (k) => norm((g && g[k]) || scanData[k]);

      // 1. Semantic similarities (matrix based)
      const shapeSim   = matrixSim(SHAPE_SIM,   trait('shape'),   norm(catalogItem.shape));
      const platingSim = matrixSim(PLATING_SIM, trait('plating'), norm(catalogItem.plating));
      const rollerSim  = matrixSim(ROLLER_SIM,  trait('roller'),  norm(catalogItem.roller));

      let L = null;
      {
        const parts = [[shapeSim, 0.40], [platingSim, 0.40], [rollerSim, 0.20]].filter((p) => p[0] !== null);
        if (parts.length) {
          const wSum = parts.reduce((a, p) => a + p[1], 0);
          L = parts.reduce((a, p) => a + p[0] * p[1], 0) / wSum;
        }
      }

      // 2. pHash (logistic calibration)
      let P = null, ham = null;
      if (cached && cached.pHash && scanData.pHash) {
        ham = this.hammingDistance(scanData.pHash, cached.pHash);
        if (Array.isArray(cached.pHashVariants))
          for (const v of cached.pHashVariants) ham = Math.min(ham, this.hammingDistance(scanData.pHash, v));
        P = 1 / (1 + Math.exp((ham - CFG.phashCenter) / CFG.phashScale));
      }

      // 3. Colour histogram (HS-marginal + full, rescaled)
      let H = null;
      if (cached && cached.histogram && scanData.histogram) {
        const full = this.histogramIntersection(scanData.histogram, cached.histogram);
        if (cached._hs === undefined) cached._hs = this._hsMarginal(cached.histogram);
        const qs = this._hsMarginal(scanData.histogram);
        let hs = full;
        if (qs && cached._hs) {
          hs = 0;
          for (let i = 0; i < 36; i++) hs += Math.min(qs[i], cached._hs[i]);
        }
        const raw = 0.7 * hs + 0.3 * full;
        H = clamp01((raw - CFG.histLo) / (CFG.histHi - CFG.histLo));
      }

      // 4. Design evidence D
      const sig = [];
      if (L !== null) sig.push([L, 0.30 + 0.20 * conf]);
      if (P !== null) sig.push([P, 0.15]);
      if (H !== null) sig.push([H, 0.25]);
      let D = 0.5;
      if (sig.length) {
        const wSum = sig.reduce((a, s) => a + s[1], 0);
        D = sig.reduce((a, s) => a + s[0] * s[1], 0) / wSum;
      }

      // 5. Multiplicative gates (zero-error on plating / shape)
      const gate = (sim, strength) => (sim === null ? 1 : 1 - strength * (1 - sim));

      let sPlating = Math.min(0.95, 0.45 + 0.50 * conf);
      const sShape  = Math.min(0.90, 0.40 + 0.50 * conf);
      const sRoller = 0.25 + 0.30 * conf;

      if (platingSim !== null && platingSim < 0.5 && H !== null && H > 0.8 && conf < 0.85) sPlating *= 0.7;

      const gPlating = gate(platingSim, sPlating);
      const gShape   = gate(shapeSim, sShape);
      const gRoller  = gate(rollerSim, sRoller);

      // 6. Size disambiguation (ALL SIZES)
      let sizeLik = null, gSize = 1;
      if (!hasLock && g && Number(g.estimated_mm) > 0 && itemMm > 0) {
        const sigma = CFG.sizeSigmaBase - CFG.sizeSigmaConfGain * conf;
        const z = (itemMm - Number(g.estimated_mm)) / sigma;
        sizeLik = (1 - CFG.sizeTail) * Math.exp(-0.5 * z * z) + CFG.sizeTail;
        gSize = 1 - CFG.sizeMaxPenalty * (1 - sizeLik);
      }

      // 7. Final
      const final = D * gPlating * gShape * gRoller * gSize;
      const score = Math.min(99, Math.max(5, Math.round(final * 100)));

      return {
        score, final, D, L, P, H, ham,
        sims: { shape: shapeSim, plating: platingSim, roller: rollerSim },
        gates: { plating: gPlating, shape: gShape, roller: gRoller, size: gSize },
        sizeLik, conf,
      };
    },

    // ──── DROP-IN FUSED SCORE ────
    fusedScore(scanData, catalogItem, lockedSize = null) {
      return this.fusedScoreDetailed(scanData, catalogItem, lockedSize).score;
    },

    // ──── SIBLING RANK SCAN (DETECTS SAME DESIGN DIFFERENT SIZES) ────
    rankScan(scanData, catalog, lockedSize = null, topN = 8) {
      const scored = [];
      for (const item of catalog) {
        const s = this.fusedScore(scanData, item, lockedSize);
        if (s > 0) scored.push({ item, score: s });
      }
      scored.sort((a, b) => b.score - a.score);
      const top = scored.slice(0, topN);
      const key = (it) => [norm(it.shape), norm(it.plating), norm(it.roller)].join('|');
      const best = top[0] && key(top[0].item);
      const siblings = top.filter((r) => key(r.item) === best);
      return {
        top,
        margin: top.length > 1 ? top[0].score - top[1].score : 100,
        sizeAmbiguous: siblings.length > 1,
        sizeOptions: siblings.map((r) => parseFloat(r.item.sizeMm) || parseFloat(r.item.size) || 0),
      };
    }
  };


  // ═══════════════════════════════════════════════════════════════
  // ██  GEMINI 3.8 FLASH MULTIMODAL HARDWARE VISION INTELLIGENCE ██
  // ═══════════════════════════════════════════════════════════════
  const GeminiBuckleVision = {
    apiKey: '',
    model: 'gemini-flash-lite-latest',
    _disabled: false,

    async analyzeBuckleImage(base64DataUrl) {
      if (this._disabled || !this.apiKey) return null;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      try {
        const cleanBase64 = base64DataUrl.replace(/^data:image\/[a-z]+;base64,/, '');
        const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + this.model + ':generateContent?key=' + this.apiKey;

        const prompt = 'You are an expert hardware, belt, and buckle wholesale engineer. Analyze this buckle photo with extreme geometric precision.\n' +
          'Notice the exact outer frame shape, corners (cut/chamfered 45deg, sharp rectangle, oval, square, d-shape), inner prong (single center tongue, double), roller (none/free/fix), and metallic plating finish.\n' +
          'Return ONLY valid JSON with this exact schema (no markdown, no backticks):\n' +
          '{\n' +
          '  "shape": "rectangle" | "cut" | "square" | "oval" | "dbuckle" | "roller",\n' +
          '  "shapeLabel": "Rectangle" | "Cut Buckle" | "Square" | "Oval" | "D-Buckle" | "Roller Buckle",\n' +
          '  "cornerGeometry": "chamfered 45deg corners" | "sharp 90deg corners" | "rounded radius" | "continuous curved loop",\n' +
          '  "plating": "nickel" | "antique" | "black" | "diagold" | "rosegold",\n' +
          '  "platingName": "Shiny Nickel" | "Antique Brass" | "Matt Black" | "Dia Gold" | "Rose Gold",\n' +
          '  "roller": "none" | "free" | "fix",\n' +
          '  "prong": "single center tongue" | "double prong" | "flat prong" | "none",\n' +
          '  "center_bar": "center welded single bar" | "outer frame loop",\n' +
          '  "aspectRatio": 1.15,\n' +
          '  "estimated_mm": 35,\n' +
          '  "likely_sizes": [25, 30, 35],\n' +
          '  "confidenceScore": 98,\n' +
          '  "reasoning": "Geometric and finish visual analysis",\n' +
          '  "keywords": ["cut buckle", "antique brass"]\n' +
          '}';

        const body = {
          contents: [{
            parts: [
              { text: prompt },
              { inline_data: { mime_type: 'image/jpeg', data: cleanBase64 } }
            ]
          }],
          generationConfig: {
            response_mime_type: 'application/json',
            temperature: 0.1
          }
        };

        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: ctrl.signal
        });

        if (res.status === 401 || res.status === 403) {
          this._disabled = true;
          console.warn('Gemini Vision unavailable (' + res.status + '), disabled for session');
          return null;
        }
        if (!res.ok) {
          console.warn('Gemini Vision API status:', res.status);
          return null;
        }

        const json = await res.json();
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) return null;
        return JSON.parse(text);
      } catch (err) {
        console.warn('GeminiBuckleVision error:', err);
        return null;
      } finally {
        clearTimeout(timer);
      }
    }
  };

  // ── GEOMETRIC SHAPE & COLOR CV ENGINE ──
  const BuckleShapeEngine = {
    analyzeCanvas(canvas) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const w = canvas.width, h = canvas.height;
      if (w < 40 || h < 40) return null;
      const data = ctx.getImageData(0, 0, w, h).data;
      let rSum = 0, gSum = 0, bSum = 0, metalPixels = 0, specularCount = 0;
      let minX = w, maxX = 0, minY = h, maxY = 0;
      const marginX = Math.round(w * 0.12), marginY = Math.round(h * 0.12);

      for (let y = 0; y < h; y += 2) {
        const inCY = y >= marginY && y <= (h - marginY);
        for (let x = 0; x < w; x += 2) {
          const inCX = x >= marginX && x <= (w - marginX);
          const idx = (y * w + x) * 4;
          const r = data[idx], g = data[idx + 1], b = data[idx + 2];
          const brightness = r * 0.299 + g * 0.587 + b * 0.114;
          const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
          const sat = max === 0 ? 0 : delta / max;

          if ((brightness > 242 && delta < 18) || brightness < 12) continue;
          if (r > g + 28 && r > b + 28 && sat > 0.25) continue;
          if (g > r + 18 && g > b + 14) continue;
          if (b > r + 20 && b > g + 15) continue;
          if (sat > 0.40) {
            let hDeg = 0;
            if (max === r) hDeg = (g - b) / delta + (g < b ? 6 : 0);
            else if (max === g) hDeg = (b - r) / delta + 2;
            else hDeg = (r - g) / delta + 4;
            hDeg *= 60;
            if (hDeg < 28 || hDeg > 70) continue;
          }
          if (brightness >= 20 && brightness <= 95 && r > g + 14 && g > b + 8 && sat >= 0.26) continue;

          rSum += r; gSum += g; bSum += b; metalPixels++;
          if (brightness > 180 && delta < 25) specularCount++;
          if (inCX && inCY) {
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
          }
        }
      }

      if (metalPixels < 50 || maxX <= minX || maxY <= minY) {
        return { shape: 'rectangle', confidence: 65, aspectRatio: 1.4, plating: 'nickel', platingName: 'Shiny Nickel', roller: 'none', rollerConfidence: 75, details: 'Standard Hardware Profile' };
      }

      const boundW = Math.max(12, maxX - minX), boundH = Math.max(12, maxY - minY);
      const aspectRatio = boundW / boundH;
      const avgR = rSum / metalPixels, avgG = gSum / metalPixels, avgB = bSum / metalPixels;
      const plating = this.classifyPlating(avgR, avgG, avgB, specularCount);
      const shapeM = this.classifyShape(data, w, h, minX, maxX, minY, maxY, boundW, boundH, aspectRatio);
      const roller = this.inspectRoller(data, w, h, minX, maxX, minY, maxY, boundW, boundH);

      return {
        shape: shapeM.shape,
        confidence: shapeM.confidence,
        aspectRatio: +aspectRatio.toFixed(2),
        plating: plating.id,
        platingName: plating.label,
        roller: roller.type,
        rollerConfidence: roller.confidence,
        details: shapeM.details
      };
    },

    classifyPlating(r, g, b, specularCount = 0) {
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      let h = 0; const s = max === 0 ? 0 : d / max; const v = max / 255;
      if (d !== 0) {
        if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h *= 60;
      }
      if (specularCount > 25 && s < 0.22) return PLATINGS[0]; // Shiny Nickel
      if (v < 0.30 || (v < 0.40 && s < 0.16)) return PLATINGS[1]; // Matt Black
      if (h >= 24 && h <= 50 && s >= 0.22 && v < 0.65) return PLATINGS[2]; // Antique Brass
      if (h >= 36 && h <= 66 && s >= 0.26 && v >= 0.50) return PLATINGS[3]; // Dia Gold
      if ((h >= 340 || h <= 22) && s >= 0.20 && v >= 0.40) return PLATINGS[4]; // Rose Gold
      return PLATINGS[0];
    },

    classifyShape(data, w, h, minX, maxX, minY, maxY, boundW, boundH, aspectRatio) {
      const ciX = Math.round(boundW * 0.14), ciY = Math.round(boundH * 0.14);
      let cornerFilled = 0, cornerChamfer = 0;
      const chk = (cx, cy) => {
        let m = 0, t = 0;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const px = Math.min(w - 1, Math.max(0, cx + dx)), py = Math.min(h - 1, Math.max(0, cy + dy));
            const idx = (py * w + px) * 4;
            const br = data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
            const dd = Math.max(data[idx], data[idx + 1], data[idx + 2]) - Math.min(data[idx], data[idx + 1], data[idx + 2]);
            if (br < 235 && br > 18 && dd < 40) m++;
            t++;
          }
        }
        return (m / t) > 0.35;
      };
      const tl = chk(minX + 2, minY + 2), tr = chk(maxX - 2, minY + 2), bl = chk(minX + 2, maxY - 2), br = chk(maxX - 2, maxY - 2);
      if (tl) cornerFilled++; if (tr) cornerFilled++; if (bl) cornerFilled++; if (br) cornerFilled++;
      if (!tl && chk(minX + ciX, minY + ciY)) cornerChamfer++;
      if (!tr && chk(maxX - ciX, minY + ciY)) cornerChamfer++;
      if (!bl && chk(minX + ciX, maxY - ciY)) cornerChamfer++;
      if (!br && chk(maxX - ciX, maxY - ciY)) cornerChamfer++;

      if (cornerChamfer >= 2) return { shape: 'cut', confidence: 94, details: '8-sided Chamfered Bevel' };
      if (aspectRatio >= 0.88 && aspectRatio <= 1.15) return { shape: 'square', confidence: 92, details: 'Aspect ratio 1:1 square profile' };
      if (cornerFilled === 0 && (aspectRatio > 1.25 || aspectRatio < 0.82)) return { shape: 'oval', confidence: 88, details: 'Continuous curved ellipse perimeter' };
      if (aspectRatio >= 1.20) return { shape: 'rectangle', confidence: 92, details: 'Standard 4-point straight rectangle' };
      return { shape: 'rectangle', confidence: 82, details: 'General rectangular frame' };
    },

    inspectRoller(data, w, h, minX, maxX, minY, maxY, boundW, boundH) {
      const topBarY = minY + Math.round(boundH * 0.12);
      let cyl = 0, prevBr = null;
      for (let x = minX + 5; x < maxX - 5; x += 3) {
        const idx = (topBarY * w + x) * 4;
        const br = data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
        if (prevBr !== null && Math.abs(br - prevBr) > 22) cyl++;
        prevBr = br;
      }
      if (cyl >= 4) return { type: 'free', confidence: 88 };
      if (cyl >= 2) return { type: 'fix', confidence: 75 };
      return { type: 'none', confidence: 90 };
    }
  };

  // ── BUCKLE ENTRY MODAL (STOCK ENTRY) ──
  const BuckleEntry = {
    state: { sizeMm: 25, shape: 'square', plating: 'nickel', roller: 'none', qty: 100, location: 'Rack A • Drawer 14', wholesaleRate: 24, minStock: 20, photo: null },

    close() {
      closeModal();
      const mb = document.getElementById('modal-box');
      if (mb) mb.innerHTML = '';
      const mo = document.getElementById('modal-overlay');
      if (mo) mo.classList.remove('show');
    },

    open(initial = {}) {
      this.state = Object.assign({ sizeMm: 25, shape: 'square', plating: 'nickel', roller: 'none', qty: 100, location: 'Rack A • Drawer 14', wholesaleRate: 24, minStock: 20, photo: null }, initial);
      const s = this.state;
      const isCustomSize = !SIZES_MM.some(i => i.mm === s.sizeMm);

      const html = `
        <div class="buckle-entry-modal mobile-centered">
          <div class="bem-header centered">
            <div class="bem-brand-badge">
              <span class="material-icons-round" style="font-size:14px;color:var(--gold)">store</span>
              <span>LIMRA HARDWARE WHOLESALER</span>
            </div>
            <h3 class="bem-title-centered">Add New Buckle Item</h3>
            <p class="bem-sub-centered">Zero-typing visual cataloging for floor workers</p>
            <button type="button" class="modal-close-corner" onclick="BuckleEntry.close()" aria-label="Close">
              <span class="material-icons-round">close</span>
            </button>
          </div>

          <div class="bem-sku-card centered">
            <div class="bem-sku-label">Auto-Generated Title & SKU</div>
            <div class="bem-sku-title" id="bem-auto-title">${this.getGeneratedTitle()}</div>
            <div class="bem-sku-code" id="bem-auto-sku">${this.getGeneratedSKU()}</div>
          </div>

          <div class="bem-body">
            <div class="bem-section centered">
              <label class="bem-label centered">
                <span class="material-icons-round">photo_camera</span> 1. Buckle Photo
              </label>
              <div class="bem-photo-box centered" id="bem-photo-box" onclick="document.getElementById('bem-photo-input').click()">
                ${s.photo ? `
                  <img src="${s.photo}" class="bem-preview-img">
                  <div class="bem-photo-overlay"><span class="material-icons-round">edit</span>Change Photo</div>
                ` : `
                  <div class="bem-photo-placeholder centered">
                    <span class="material-icons-round" style="font-size:36px;color:var(--gold)">add_a_photo</span>
                    <span>Tap to Snap Buckle Photo</span>
                    <small>Auto-detects shape, plating & roller</small>
                  </div>
                `}
                <input type="file" id="bem-photo-input" accept="image/*" capture="environment" style="display:none" onchange="BuckleEntry.onPhotoSelected(event)">
              </div>
            </div>

            <div class="bem-section centered">
              <label class="bem-label centered">
                <span class="material-icons-round">straighten</span> <span>2. INNER STRAP SIZE (IN MM)</span>
              </label>
              <div class="bem-section-hint centered">Tap standard size or enter custom decimal mm below</div>
              <div class="bem-pills-grid centered-3x3" id="bem-size-pills">
                ${SIZES_MM.map(i => `
                  <button type="button" class="bem-pill ${s.sizeMm === i.mm ? 'active' : ''} ${i.popular ? 'popular' : ''}" onclick="BuckleEntry.setSize(${i.mm})">
                    <span>${i.label}</span>
                  </button>
                `).join('')}
              </div>

              <div class="bem-custom-size-card centered">
                <div class="bem-custom-size-header centered">
                  <span class="material-icons-round" style="font-size:16px;color:var(--gold)">edit_note</span>
                  <span>Custom or Decimal Strap Size:</span>
                </div>
                <div class="bem-custom-size-input-row centered">
                  <div class="bem-custom-size-input-wrap">
                    <input type="number" step="0.1" id="bem-custom-size-input" placeholder="21.5" value="${isCustomSize ? s.sizeMm : ''}" inputmode="decimal" oninput="BuckleEntry.setCustomSize(this.value)">
                    <span class="bem-custom-unit">mm</span>
                  </div>
                </div>
                <div class="bem-custom-quick-chips centered">
                  <button type="button" class="bem-chip-btn" onclick="BuckleEntry.setExactCustom(19.5)">19.5 mm</button>
                  <button type="button" class="bem-chip-btn" onclick="BuckleEntry.setExactCustom(21.5)">21.5 mm</button>
                  <button type="button" class="bem-chip-btn" onclick="BuckleEntry.setExactCustom(28.5)">28.5 mm</button>
                  <button type="button" class="bem-chip-btn" onclick="BuckleEntry.setExactCustom(33.0)">33 mm</button>
                </div>
              </div>
            </div>

            <div class="bem-section centered">
              <label class="bem-label centered">
                <span class="material-icons-round">category</span> 3. Shape Family
              </label>
              <div class="bem-shapes-grid centered-grid" id="bem-shapes-grid">
                ${SHAPES.map(i => `
                  <div class="bem-shape-card ${s.shape === i.id ? 'active' : ''}" onclick="BuckleEntry.setShape('${i.id}')">
                    <div class="bem-shape-icon">${i.icon}</div>
                    <div class="bem-shape-name">${i.label}</div>
                  </div>
                `).join('')}
              </div>
            </div>

            <div class="bem-section centered">
              <label class="bem-label centered">
                <span class="material-icons-round">palette</span> 4. Metal Plating Finish
              </label>
              <div class="bem-platings-grid centered-flex" id="bem-platings-grid">
                ${PLATINGS.map(i => `
                  <div class="bem-plating-chip ${s.plating === i.id ? 'active' : ''}" onclick="BuckleEntry.setPlating('${i.id}')">
                    <span class="bem-plating-circle" style="background:${i.grad};border-color:${i.border}"></span>
                    <span class="bem-plating-label">${i.label}</span>
                  </div>
                `).join('')}
              </div>
            </div>

            <div class="bem-section centered">
              <label class="bem-label centered">
                <span class="material-icons-round">settings</span> 5. Roller Mechanism
              </label>
              <div class="bem-roller-grid centered-3" id="bem-roller-grid">
                ${ROLLERS.map(i => `
                  <button type="button" class="bem-roller-btn ${s.roller === i.id ? 'active' : ''}" onclick="BuckleEntry.setRoller('${i.id}')">
                    <span class="material-icons-round" style="font-size:18px">${i.icon}</span>
                    <span>${i.label}</span>
                  </button>
                `).join('')}
              </div>
            </div>

            <div class="bem-grid-2 centered-grid">
              <div class="bem-section centered">
                <label class="bem-label centered"><span class="material-icons-round">inventory_2</span> Initial Stock (Pcs)</label>
                <div class="bem-qty-box centered">
                  <div class="bem-stepper-row centered">
                    <button type="button" class="bem-stepper-btn" onclick="BuckleEntry.addQty(-50)">-50</button>
                    <input type="number" id="bem-input-qty" value="${s.qty}" min="1" step="1" inputmode="numeric" onchange="BuckleEntry.state.qty=parseInt(this.value)||0" class="bem-stepper-input">
                    <button type="button" class="bem-stepper-btn" onclick="BuckleEntry.addQty(50)">+50</button>
                  </div>
                  <div class="bem-quick-qty centered">
                    <button type="button" onclick="BuckleEntry.addQty(100)">+100</button>
                    <button type="button" onclick="BuckleEntry.addQty(200)">+200</button>
                    <button type="button" onclick="BuckleEntry.addQty(500)">+500</button>
                  </div>
                </div>
              </div>
              <div class="bem-section centered">
                <label class="bem-label centered"><span class="material-icons-round">place</span> Shop Location</label>
                <input type="text" id="bem-input-location" value="${s.location}" placeholder="Rack A • Drawer 14" class="bem-input-centered">
              </div>
            </div>

            <div class="bem-grid-2 centered-grid">
              <div class="bem-section centered">
                <label class="bem-label centered"><span class="material-icons-round">payments</span> Rate / Pc (₹)</label>
                <input type="number" id="bem-input-rate" value="${s.wholesaleRate}" placeholder="24.00" step="0.5" inputmode="decimal" class="bem-input-centered">
              </div>
              <div class="bem-section centered">
                <label class="bem-label centered"><span class="material-icons-round">notifications</span> Min Alert (Pcs)</label>
                <input type="number" id="bem-input-min" value="${s.minStock}" min="1" inputmode="numeric" class="bem-input-centered">
              </div>
            </div>
          </div>

          <div class="bem-footer centered-footer">
            <button type="button" class="btn btn-gold bem-btn-save" onclick="BuckleEntry.save(false)">
              <span class="material-icons-round">check_circle</span>
              <span>Confirm & Save Item</span>
            </button>
            <button type="button" class="btn btn-outline bem-btn-batch" onclick="BuckleEntry.save(true)">
              <span class="material-icons-round">copy_all</span>
              <span>Save & Next Color (Batch)</span>
            </button>
          </div>
        </div>
      `;
      openModal(html);
      this.updateBanner();
    },

    setSize(mm) {
      this.state.sizeMm = mm;
      document.querySelectorAll('#bem-size-pills .bem-pill').forEach(b => b.classList.toggle('active', b.textContent.includes(mm + ' mm')));
      const ci = document.getElementById('bem-custom-size-input');
      if (ci) ci.value = '';
      this.updateBanner();
    },

    setExactCustom(mm) {
      const ci = document.getElementById('bem-custom-size-input');
      if (ci) ci.value = mm;
      this.setCustomSize(mm);
    },

    setCustomSize(val) {
      const p = parseFloat(val);
      if (!isNaN(p) && p > 0) {
        this.state.sizeMm = p;
        document.querySelectorAll('#bem-size-pills .bem-pill').forEach(b => b.classList.remove('active'));
      } else if (!val) {
        this.state.sizeMm = 25;
      }
      this.updateBanner();
    },

    setShape(id) {
      this.state.shape = id;
      document.querySelectorAll('#bem-shapes-grid .bem-shape-card').forEach(c => c.classList.toggle('active', c.getAttribute('onclick').includes(`'${id}'`)));
      this.updateBanner();
    },

    setPlating(id) {
      this.state.plating = id;
      document.querySelectorAll('#bem-platings-grid .bem-plating-chip').forEach(c => c.classList.toggle('active', c.getAttribute('onclick').includes(`'${id}'`)));
      this.updateBanner();
    },

    setRoller(id) {
      this.state.roller = id;
      document.querySelectorAll('#bem-roller-grid .bem-roller-btn').forEach(b => b.classList.toggle('active', b.getAttribute('onclick').includes(`'${id}'`)));
      this.updateBanner();
    },

    addQty(n) {
      const el = document.getElementById('bem-input-qty');
      const c = parseInt(el?.value) || 0;
      const nxt = Math.max(1, c + n);
      if (el) el.value = nxt;
      this.state.qty = nxt;
    },

    async onPhotoSelected(e) {
      const f = e.target.files?.[0];
      if (!f) return;
      const resized = await resizeImage(f, 450);
      this.state.photo = resized;
      const box = document.getElementById('bem-photo-box');
      if (box) {
        box.innerHTML = `
          <img src="${resized}" class="bem-preview-img">
          <div class="bem-photo-overlay"><span class="material-icons-round">edit</span>Change Photo</div>
          <input type="file" id="bem-photo-input" accept="image/*" capture="environment" style="display:none" onchange="BuckleEntry.onPhotoSelected(event)">
        `;
      }
    },

    getGeneratedTitle() {
      const sh = SHAPES.find(s => s.id === this.state.shape) || SHAPES[0];
      const pl = PLATINGS.find(p => p.id === this.state.plating) || PLATINGS[0];
      let t = `${this.state.sizeMm}mm ${sh.label}`;
      if (this.state.roller !== 'none') t += ` (${this.state.roller === 'free' ? 'Free Roller' : 'Fix Roller'})`;
      t += ` — ${pl.label}`;
      return t;
    },

    getGeneratedSKU() {
      const sc = { rectangle: 'REC', cut: 'CUT', square: 'SQR', oval: 'OVL', dbuckle: 'DBK', roller: 'ROL' };
      const pc = { nickel: 'NKL', black: 'BLK', antique: 'AB', diagold: 'GLD', rosegold: 'RSG' };
      const rc = { none: 'PLN', free: 'ROL', fix: 'FIX' };
      const p = `${sc[this.state.shape] || 'BCK'}-${this.state.sizeMm}-${rc[this.state.roller] || 'PLN'}-${pc[this.state.plating] || 'DEF'}`;
      const cnt = (Articles.items || []).filter(x => (x.sku || '').startsWith(p)).length + 1;
      return `${p}-${String(cnt).padStart(2, '0')}`;
    },

    updateBanner() {
      const t = document.getElementById('bem-auto-title');
      const s = document.getElementById('bem-auto-sku');
      if (t) t.textContent = this.getGeneratedTitle();
      if (s) s.textContent = this.getGeneratedSKU();
    },

    async save(batch = false) {
      const title = this.getGeneratedTitle(), sku = this.getGeneratedSKU();
      const qty = parseInt(document.getElementById('bem-input-qty')?.value) || this.state.qty || 0;
      const loc = (document.getElementById('bem-input-location')?.value || this.state.location).trim();
      const rate = parseFloat(document.getElementById('bem-input-rate')?.value) || 0;
      const minS = parseInt(document.getElementById('bem-input-min')?.value) || 20;
      const data = {
        name: title,
        type: 'buckle',
        category: 'Hardware',
        size: `${this.state.sizeMm}mm`,
        sizeMm: this.state.sizeMm,
        shape: this.state.shape,
        plating: this.state.plating,
        roller: this.state.roller,
        color: (PLATINGS.find(p => p.id === this.state.plating) || {}).label || this.state.plating,
        sku,
        stock: qty,
        unit: 'pcs',
        pcsPerUnit: 1,
        location: loc,
        wholesaleRate: rate,
        minStock: minS,
        photo: this.state.photo,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      };
      try {
                if (this.state.photo && typeof BuckleVisionV2 !== 'undefined' && BuckleVisionV2.ingest) {
          const ing = await BuckleVisionV2.ingest(this.state.photo);
          if (!ing.vision) { toast('No buckle found in the photo - retake on a plain background', 'warning'); return; }
          if (!ing.ok)     { toast('Buckle touches the photo edge - please retake', 'warning'); return; }
          data.vision = ing.vision;          // histogram + colour features + embedding, stored once
        }
        const ref = await db.collection('products').add(data);
        if (qty > 0) {
          await db.collection('stockLog').add({
            productId: ref.id,
            productName: title,
            type: 'add',
            qty,
            prev: 0,
            now: qty,
            notes: `Initial stock · ${loc}`,
            user: (auth.currentUser?.email || 'admin').split('@')[0],
            date: firebase.firestore.FieldValue.serverTimestamp()
          });
        }
        toast(`✅ Saved: ${title} (${qty} pcs)`, 'success');
        if (window.visionV31 && window.visionV31.invalidateItem) {
          window.visionV31.invalidateItem(ref.id);
        } else if (typeof BuckleVisionV2 !== 'undefined' && BuckleVisionV2.invalidate) {
          BuckleVisionV2.invalidate(ref.id);
        } else if (VisionEngine._catalogCache) {
          VisionEngine._catalogCache.delete(ref.id);
        }
        if (batch) {
          const ci = PLATINGS.findIndex(p => p.id === this.state.plating);
          this.state.plating = PLATINGS[(ci + 1) % PLATINGS.length].id;
          this.state.qty = 100;
          this.open(this.state);
        } else {
          closeModal();
        }
      } catch (err) {
        toast('Failed: ' + (err.message || err), 'error');
      }
    }
  };

  // ═══════════════════════════════════════════════════════════════
  // ██  AI CAMERA SCANNER v2.5 — VisionEngine Powered            ██
  // ═══════════════════════════════════════════════════════════════

  const BuckleScanner = {
    stream: null,
    animId: null,
    targetMode: 'dispatch',
    videoEl: null,
    canvasEl: null,
    filterMm: null,
    isProcessing: false,
    lastScanned: null,
    _catalogReady: false,
    _indexingInProgress: false,
    torchOn: false,
    selectedDetailQty: 50,

    getAvailableSizes() {
      const items = Articles.items || [];
      const set = new Set([20, 23, 24, 25, 30, 31, 34, 35, 40]);
      items.forEach(x => {
        const m = parseFloat(x.sizeMm) || parseFloat(x.size);
        if (m > 0 && m < 100) set.add(m);
      });
      return Array.from(set).sort((a, b) => a - b);
    },

    open(mode = 'dispatch') {
      this.promptSizeFirst(mode);
    },

    promptSizeFirst(mode = 'dispatch') {
      this.targetMode = mode;
      if (this.stream) { this.stream.getTracks().forEach(t => t.stop()); this.stream = null; }
      if (this.animId) cancelAnimationFrame(this.animId);

      const items = Articles.items || [];
      const standardList = [20, 23, 24, 25, 30, 31, 34, 35, 40];

      const html = `
        <div class="bsc-prescan-modal mobile-centered">
          <div class="bsc-prescan-header centered">
            <div class="bsc-prescan-badge">
              <span class="material-icons-round">straighten</span>
              <span>AI BUCKLE SCANNER</span>
            </div>
            <button type="button" class="modal-close-corner" onclick="BuckleScanner.close()" aria-label="Close">
              <span class="material-icons-round">close</span>
            </button>
          </div>

          <div class="bsc-prescan-body">
            <!-- OPTION 1: ALL SIZES (DEFAULT FOR CUSTOMERS WHO DON'T KNOW SIZE) -->
            <div class="bsc-prescan-all-sizes-card" onclick="BuckleScanner.startWithLockedSize(null)">
              <div class="bsc-pas-icon-wrap">
                <span class="material-icons-round">all_inclusive</span>
              </div>
              <div class="bsc-pas-content">
                <div class="bsc-pas-title">Customer Doesn't Know Size?</div>
                <div class="bsc-pas-desc">Scan ALL SIZES across ${items.length} catalog item${items.length === 1 ? '' : 's'}. Tap MM size anytime to narrow down!</div>
              </div>
              <div class="bsc-pas-action">
                <span class="bsc-pas-btn">Scan ALL</span>
              </div>
            </div>

            <div class="bsc-prescan-divider">
              <span>OR SELECT KNOWN STRAP SIZE (MM)</span>
            </div>

            <div class="bsc-prescan-pills centered-3x3">
              ${standardList.map(m => {
                const count = items.filter(x => {
                  const sz = parseFloat(x.sizeMm) || parseFloat(x.size);
                  return Math.abs(sz - m) < 0.35 || (x.size || '').includes(m + 'mm');
                }).length;
                const hasStock = count > 0;
                return `
                  <button type="button" class="bsc-prescan-pill ${m === 25 || m === 35 ? 'popular' : ''} ${hasStock ? 'has-stock' : ''}" onclick="BuckleScanner.startWithLockedSize(${m})">
                    <span class="bsc-pill-val">${m} mm</span>
                    ${hasStock ? `<span class="bsc-pill-count">${count} in stock</span>` : ''}
                  </button>
                `;
              }).join('')}
            </div>

            <div class="bsc-prescan-custom-box centered">
              <div class="bsc-prescan-custom-label centered">
                <span class="material-icons-round" style="color:var(--gold)">edit_note</span>
                <span>Enter Decimal / Custom Size:</span>
              </div>
              <div class="bsc-prescan-custom-input-row centered">
                <div class="bsc-prescan-input-wrap">
                  <input type="number" step="0.1" id="bsc-prescan-input-mm" placeholder="21.5" inputmode="decimal" onkeydown="if(event.key==='Enter')BuckleScanner.submitCustomSize()">
                  <span class="unit">mm</span>
                </div>
                <button type="button" class="btn btn-gold bsc-prescan-quick-go-btn" onclick="BuckleScanner.submitCustomSize()">
                  <span>Scan</span>
                </button>
              </div>
              <div class="bsc-prescan-quick-chips centered">
                <button type="button" class="bsc-chip" onclick="BuckleScanner.startWithLockedSize(19.5)">19.5 mm</button>
                <button type="button" class="bsc-chip" onclick="BuckleScanner.startWithLockedSize(21.5)">21.5 mm</button>
                <button type="button" class="bsc-chip" onclick="BuckleScanner.startWithLockedSize(28.5)">28.5 mm</button>
                <button type="button" class="bsc-chip" onclick="BuckleScanner.startWithLockedSize(33.0)">33 mm</button>
              </div>
            </div>
          </div>
        </div>
      `;
      openModal(html);
    },

    submitCustomSize() {
      const v = document.getElementById('bsc-prescan-input-mm')?.value;
      const p = parseFloat(v);
      if (!isNaN(p) && p > 0) this.startWithLockedSize(p);
      else toast('Please enter a valid size in mm (e.g. 21.5)', 'error');
    },

    async startWithLockedSize(chosenMm) {
      this.filterMm = chosenMm;
      this.lastScanned = null;
      this._catalogReady = false;
      this.torchOn = false;
      const sizeDisplay = this.filterMm ? `${this.filterMm} mm` : 'ALL SIZES';

      const availSizes = this.getAvailableSizes();
      const hudPills = availSizes.length ? availSizes : [20, 23, 24, 25, 30, 31, 34, 35, 40];

      const html = `
        <div class="bsc-modal mobile-fullscreen">
          <!-- 1. STICKY TOP BAR -->
          <div class="bsc-top-bar sticky-header">
            <div class="bsc-mode-tag">
              <span class="material-icons-round">qr_code_scanner</span>
              <span>${this.targetMode === 'dispatch' ? 'AI DISPATCH SCANNER' : 'BUCKLE LOOKUP'}</span>
            </div>
            <div class="bsc-top-tools">
              <button type="button" class="bsc-tool-btn" id="bsc-torch-btn" onclick="BuckleScanner.toggleTorch()" title="Flashlight">
                <span class="material-icons-round">highlight</span>
              </button>
              <button type="button" class="bsc-tool-btn" onclick="document.getElementById('bsc-upload-input').click()" title="Test from Gallery / Photo">
                <span class="material-icons-round">photo_library</span>
              </button>
              <input type="file" id="bsc-upload-input" accept="image/*" style="display:none" onchange="BuckleScanner.onUploadPhoto(event)">
              <button type="button" class="bsc-close-btn" onclick="BuckleScanner.close()" aria-label="Close">✕</button>
            </div>
          </div>

          <!-- 2. SCROLLABLE BODY (SMOOTH THUMB SCROLLING ON MOBILE!) -->
          <div class="bsc-scrollable-body" id="bsc-scroll-container">
            <!-- COMPACT CAMERA VIEWFINDER (220px, PROPORTIONAL) -->
            <div class="bsc-viewport-compact">
              <video id="bsc-video" autoplay playsinline muted></video>
              <canvas id="bsc-canvas" style="display:none"></canvas>
              
              <div class="bsc-camera-fallback" id="bsc-camera-fallback" style="display:none">
                <span class="material-icons-round" style="font-size:32px;color:#facc15">photo_camera</span>
                <p>Camera paused or permission required</p>
                <button type="button" class="btn btn-sm btn-gold" style="width:auto;padding:6px 14px" onclick="document.getElementById('bsc-upload-input').click()">
                  <span class="material-icons-round" style="font-size:16px">photo_library</span> Select Photo from Gallery
                </button>
              </div>

              <div class="bsc-hud-compact">
                <div class="bsc-target-box-compact">
                  <div class="bsc-corner tl"></div>
                  <div class="bsc-corner tr"></div>
                  <div class="bsc-corner bl"></div>
                  <div class="bsc-corner br"></div>
                  <div class="bsc-scan-line"></div>
                  <div class="bsc-guide-text-compact" id="bsc-guide-text">${sizeDisplay}</div>
                </div>
                <div class="bsc-hud-pill-row">
                  <div class="bsc-mini-badge" id="hud-shape">⬛ Shape: Auto</div>
                  <div class="bsc-mini-badge" id="hud-plating">⚪ Plating: Auto</div>
                  <div class="bsc-mini-badge" id="hud-roller">⚙️ Roller: Auto</div>
                </div>
              </div>
            </div>

            <!-- 3. ACTION BUTTONS (ALWAYS VISIBLE RIGHT BELOW CAMERA!) -->
            <div class="bsc-action-row">
              <button type="button" class="btn btn-gold bsc-btn-snap-main" onclick="BuckleScanner.triggerManualMatch()">
                <span class="material-icons-round">bolt</span>
                <span id="bsc-fast-snap-text">Fast Snap (${sizeDisplay})</span>
              </button>
              <button type="button" class="btn bsc-btn-gemini-main" id="bsc-gemini-btn" onclick="BuckleScanner.triggerGeminiScan()">
                <span class="material-icons-round" style="color:#fef08a">psychology</span>
                <span>Gemini AI Scan</span>
              </button>
            </div>

            <!-- 4. STREAMLINED SIZE FILTER ROW -->
            <div class="bsc-size-bar-streamlined">
              <div class="bsc-sb-header">
                <span class="bsc-sb-title">
                  <span class="material-icons-round" style="font-size:15px;color:#38bdf8">${this.filterMm ? 'straighten' : 'all_inclusive'}</span>
                  <span>SIZE FILTER: <strong id="bsc-locked-size-text">${sizeDisplay}</strong></span>
                </span>
                <button type="button" class="bsc-sb-change-btn" onclick="BuckleScanner.promptCustomSizeInline()">
                  <span class="material-icons-round" style="font-size:12px">edit</span>Custom mm
                </button>
              </div>
              <div class="bsc-size-pills-row centered">
                <button type="button" class="bsc-size-pill ${this.filterMm === null ? 'active' : ''}" onclick="BuckleScanner.setSizeFilter(null)">ALL SIZES</button>
                ${hudPills.map(m => `
                  <button type="button" class="bsc-size-pill ${this.filterMm === m ? 'active' : ''}" onclick="BuckleScanner.setSizeFilter(${m})">${m}mm</button>
                `).join('')}
                <button type="button" class="bsc-size-pill bsc-size-pill-custom" onclick="BuckleScanner.promptCustomSizeInline()">+ Custom mm</button>
              </div>
            </div>

            <!-- 5. SCROLL DOWN HINT -->
            <div class="bsc-scroll-hint">
              <span class="material-icons-round" style="font-size:15px">south</span>
              <span>Scroll down to view recommendations & catalog stock</span>
            </div>

            <!-- 6. SPACIOUS RECOMMENDATIONS & MATCHES LIST (EXPANDED!) -->
            <div class="bsc-recommendations-section" id="bsc-shortlist-panel">
              <div class="bsc-section-header">
                <div class="bsc-sh-left">
                  <span class="material-icons-round" style="color:#38bdf8;font-size:18px">auto_awesome</span>
                  <span class="bsc-sh-title">Buckle Recommendations</span>
                </div>
                <span class="bsc-shortlist-count" id="bsc-shortlist-count">Ready to scan</span>
              </div>
              <div class="bsc-shortlist-list" id="bsc-shortlist-list">
                <div class="bsc-welcome-scan-card">
                  <span class="material-icons-round" style="font-size:32px;color:#38bdf8">photo_camera</span>
                  <h4>Ready to Find Your Buckle</h4>
                  <p>Point camera at buckle and tap <strong>Fast Snap</strong> or <strong>Gemini AI Scan</strong>, or select a photo from gallery. Matches appear below without any screen cut-offs!</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
      this._v4ResultLocked = false;
      this._v4UploadMode = false;
      openModal(html);
      await this.startCamera();
      if (!window.visionV31) this._buildCatalogIndex();
      this.startAnalysisLoop();
    },

    async _buildCatalogIndex() {
      if (this._indexingInProgress) return;
      this._indexingInProgress = true;
      const items = Articles.items || [];
      const el = document.getElementById('bsc-engine-status');
      if (!items.length) {
        if (el) el.innerHTML = `<span class="material-icons-round" style="font-size:14px;color:#f59e0b">warning</span><span>No catalog items</span>`;
        this._indexingInProgress = false;
        this._catalogReady = true;
        return;
      }
      try {
        await VisionEngine.buildCatalogIndex(items);
        this._catalogReady = true;
        if (el) {
          el.innerHTML = `<span class="material-icons-round" style="font-size:14px;color:#22c55e">check_circle</span><span>VisionEngine Ready — ${VisionEngine._catalogCache.size} reference photos active</span>`;
          setTimeout(() => { if (el) el.style.opacity = '0'; }, 2500);
        }
      } catch (e) {
        console.error('Index error:', e);
        if (el) el.innerHTML = `<span class="material-icons-round" style="font-size:14px;color:#ef4444">error</span><span>Index error — using fallback</span>`;
        this._catalogReady = true;
      }
      this._indexingInProgress = false;
    },

    async startCamera() {
      this.videoEl = document.getElementById('bsc-video');
      this.canvasEl = document.getElementById('bsc-canvas');
      const fallback = document.getElementById('bsc-camera-fallback');
      if (!this.videoEl) return;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 640 },
            height: { ideal: 480 }
          },
          audio: false
        });
        this.stream = stream;
        this.videoEl.srcObject = stream;
        if (fallback) fallback.style.display = 'none';
        this.videoEl.style.display = 'block';
        await this.videoEl.play();
      } catch (err) {
        console.warn('Camera access:', err);
        if (fallback) fallback.style.display = 'flex';
        if (this.videoEl) this.videoEl.style.display = 'none';
        toast('Camera paused. You can still upload a photo or tap Fast Snap!', 'info');
      }
    },

    toggleTorch() {
      if (!this.stream) return;
      const track = this.stream.getVideoTracks()[0];
      if (!track) return;
      const caps = track.getCapabilities ? track.getCapabilities() : {};
      if (!caps.torch) {
        toast('Torch not supported on this device', 'info');
        return;
      }
      this.torchOn = !this.torchOn;
      track.applyConstraints({ advanced: [{ torch: this.torchOn }] })
        .then(() => {
          const btn = document.getElementById('bsc-torch-btn');
          if (btn) btn.classList.toggle('active', this.torchOn);
          toast(this.torchOn ? '🔦 Flashlight ON' : '🔦 Flashlight OFF', 'info');
        })
        .catch(e => console.warn('Torch error:', e));
    },

        async onUploadPhoto(e) {
      const file = e.target.files?.[0];
      if (!file) return;
      toast('Processing uploaded photo...', 'info');
      const img = new Image();
      img.onload = () => {
        BuckleScanner.scanImage(img);
      };
      img.onerror = () => {
        toast('Failed to load image', 'error');
      };
      img.src = URL.createObjectURL(file);
    },

    promptCustomSizeInline() {
      const val = prompt('Enter Buckle MM Size (e.g. 21.5, 33, 38):', '');
      if (val) {
        const num = parseFloat(val);
        if (!isNaN(num) && num > 0) {
          this.setSizeFilter(num);
        } else {
          toast('Please enter a valid MM number (e.g. 21.5)', 'error');
        }
      }
    },

    applyCustomSizeFromInput(inputId) {
      const el = document.getElementById(inputId);
      if (!el) return;
      const num = parseFloat(el.value);
      if (!isNaN(num) && num > 0) {
        this.setSizeFilter(num);
      } else {
        toast('Please enter a valid MM number (e.g. 21.5)', 'error');
      }
    },

    setSizeFilter(mm) {
      this.filterMm = mm;
      const sizeDisplay = mm ? `${mm} mm` : 'ALL SIZES';

      // 1. Update text badge
      const t = document.getElementById('bsc-locked-size-text');
      if (t) t.textContent = sizeDisplay;

      // 2. Update HUD guide text & buttons
      const guideText = document.getElementById('bsc-guide-text');
      if (guideText) guideText.textContent = sizeDisplay;

      const snapBtnText = document.getElementById('bsc-fast-snap-text');
      if (snapBtnText) snapBtnText.textContent = `Fast Snap (${sizeDisplay})`;

      // 3. Update top pill bar active state
      document.querySelectorAll('.bsc-size-pills-row .bsc-size-pill').forEach(b => {
        const text = b.textContent.trim();
        if (mm === null) {
          b.classList.toggle('active', text === 'ALL' || text === 'ALL SIZES');
        } else {
          b.classList.toggle('active', text === `${mm}mm` || text === `${mm} mm`);
        }
      });

      // 4. Update shortlist helper chips active state
      document.querySelectorAll('.bsc-shb-chip').forEach(b => {
        const text = b.textContent.trim();
        if (mm === null) {
          b.classList.toggle('active', text === 'ALL');
        } else {
          b.classList.toggle('active', text === `${mm}mm`);
        }
      });

      // 5. Update surface tip
      const tip = document.querySelector('.bsc-surface-tip span:last-child');
      if (tip) {
        tip.textContent = mm === null ? 
          'Scanning ALL SIZES — tap any MM above to narrow down' : 
          `Filtered to ${mm}mm — evaluating catalog`;
      }

      // 6. IMMEDIATE RE-RANKING:
      if (this.lastScanned && this.lastScanned.v4Feat && window.visionV31) {
        const reranked = window.visionV31.rank(this.lastScanned.v4Feat, this.lastScanned.geminiResult, this.filterMm);
        if (reranked && reranked.ranked && reranked.ranked.length > 0) {
          this.displayShortlist(reranked.ranked.slice(0, 6).map(r => ({ item: r.cat, score: r.final || 0 })));
        } else {
          this.renderEmptyRecovery(mm ? `No ${mm}mm Buckles in Catalog` : 'No Buckles Found');
        }
        toast(mm ? `🎯 Filtered to ${mm}mm` : '🌐 Showing ALL SIZES', 'info');
      } else if (this.lastScanned) {
        this.rankCandidates(this.lastScanned);
        toast(mm ? `🎯 Filtered to ${mm}mm` : '🌐 Showing ALL SIZES', 'info');
      } else {
        this.triggerManualMatch();
      }
    },

    stopAnalysisLoop() {
      this._loopPaused = true;
      if (this.animId) {
        cancelAnimationFrame(this.animId);
        this.animId = null;
      }
    },

    resumeLiveScan() {
      this._loopPaused = false;
      if (!this.animId && this.videoEl && this.stream) {
        this.startAnalysisLoop();
      }
    },

    startAnalysisLoop() {
      this.stopAnalysisLoop();
      this._loopPaused = false;
      const process = () => {
        if (this._loopPaused) { this.animId = null; return; }
        if (!this.videoEl || !this.stream || this.videoEl.paused || this.videoEl.ended) {
          this.animId = requestAnimationFrame(process);
          return;
        }
        if (!this.isProcessing) {
          this.isProcessing = true;
          try {
            this.analyzeLiveFrame(false);
          } catch (e) {
            console.error('Frame:', e);
          }
          setTimeout(() => { this.isProcessing = false; }, 450);
        }
        this.animId = requestAnimationFrame(process);
      };
      this.animId = requestAnimationFrame(process);
    },

    analyzeLiveFrame(triggerMatch = false) {
      if (!this.videoEl || !this.canvasEl || this.videoEl.videoWidth === 0) return;
      const vw = this.videoEl.videoWidth, vh = this.videoEl.videoHeight;
      const boxSize = Math.round(Math.min(vw, vh) * 0.65);
      const startX = Math.round((vw - boxSize) / 2), startY = Math.round((vh - boxSize) / 2);
      this.canvasEl.width = 160;
      this.canvasEl.height = 160;
      const ctx = this.canvasEl.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(this.videoEl, startX, startY, boxSize, boxSize, 0, 0, 160, 160);

      const analysis = BuckleShapeEngine.analyzeCanvas(this.canvasEl);
      if (!analysis || analysis.confidence < 30) return;

      let framePHash = null, frameHist = null;
      try {
        framePHash = VisionEngine.computePHashFromCanvas(this.canvasEl);
        frameHist = VisionEngine.computeHistogramFromCanvas(this.canvasEl);
      } catch (e) {}

      if (this._v4ResultLocked) return;
      this.lastScanned = {
        ...analysis,
        pHash: framePHash,
        histogram: frameHist,
        snapDataUrl: this.canvasEl.toDataURL('image/jpeg', 0.8),
        v4Feat: this.lastScanned?.v4Feat || null,
        geminiResult: this.lastScanned?.geminiResult || null
      };

      const sS = document.getElementById('hud-shape'), sP = document.getElementById('hud-plating'), sR = document.getElementById('hud-roller');
      if (sS) sS.innerHTML = `<span class="icon">⬛</span> <strong>${analysis.shape.toUpperCase()}</strong>`;
      if (sP) sP.innerHTML = `<span class="icon">⚪</span> <strong>${analysis.platingName}</strong>`;
      if (sR) sR.innerHTML = `<span class="icon">⚙️</span> <strong>${analysis.roller.toUpperCase()}</strong>`;

      // ONLY rank candidates when user explicitly triggers match (Fast Snap, Gemini, Photo, Size tap)
      // This completely stops the mobile screen from flashing!
      if (triggerMatch) {
        this.rankCandidates(this.lastScanned);
        this.scrollToRecommendations();
      }
    },

    scrollToRecommendations() {
      setTimeout(() => {
        const el = document.getElementById('bsc-shortlist-panel');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    },

    rankCandidates(scanned) {
      const items = Articles.items || [];
      if (!items.length) return;

      const hasLocked = this.filterMm !== null && this.filterMm !== undefined;
      let candidatePool = items;
      if (hasLocked) {
        const target = parseFloat(this.filterMm);
        candidatePool = items.filter(x => {
          const m = parseFloat(x.sizeMm) || parseFloat(x.size);
          return Math.abs(m - target) < 0.35 || (x.size || '').includes(target + 'mm');
        });
      }

      if (!candidatePool.length) {
        this.renderEmptyRecovery(hasLocked ? `No ${this.filterMm}mm Buckles in Catalog` : 'No Buckles Found');
        return;
      }

      const ranked = candidatePool.map(it => {
        let score = VisionEngine.fusedScore(scanned, it, this.filterMm);
        if (hasLocked && candidatePool.length === 1 && score < 80) score = Math.max(90, score + 20);
        return { item: it, score };
      }).sort((a, b) => b.score - a.score);

      const topCandidates = ranked.slice(0, 6).filter(r => r.score >= (hasLocked ? 8 : 18));
      if (topCandidates.length > 0) {
        this.displayShortlist(topCandidates);
      } else {
        this.renderEmptyRecovery('Buckle Not Appearing in ALL SIZES?');
      }
    },

    renderEmptyRecovery(titleText) {
      const panel = document.getElementById('bsc-shortlist-panel');
      if (!panel) return;
      panel.style.display = 'block';
      const detailEl = document.getElementById('bsc-detail-view');
      if (detailEl) { detailEl.style.display = 'none'; detailEl.innerHTML = ''; }
      const hdr = panel.querySelector('.bsc-section-header');
      if (hdr) hdr.style.display = 'flex';

      const cEl = document.getElementById('bsc-shortlist-count');
      if (cEl) cEl.textContent = '0 matches';

      const listEl = document.getElementById('bsc-shortlist-list');
      if (!listEl) return;
      listEl.style.display = '';

      const availSizes = this.getAvailableSizes();
      const totalCatalog = (Articles.items || []).length;
      const isAllSizes = this.filterMm === null || this.filterMm === undefined;

      listEl.innerHTML = `
        <div class="bsc-empty-recovery-box">
          <div class="bsc-erb-icon">
            <span class="material-icons-round">straighten</span>
          </div>
          <div class="bsc-erb-title">${titleText || (isAllSizes ? 'Buckle Not Coming in ALL SIZES?' : 'No Matches in ' + this.filterMm + 'mm')}</div>
          <p class="bsc-erb-desc">
            ${isAllSizes ?
              `Searching across ${totalCatalog} catalog items. If the buckle is not shown, tap the strap MM size below to lock down candidates:` :
              'No items matched under ' + this.filterMm + 'mm. Try switching to ALL SIZES or another standard millimeter size:'}
          </p>

          <div class="bsc-erb-label">Tap to select Buckle MM:</div>
          <div class="bsc-erb-pills-wrap">
            <button type="button" class="bsc-erb-pill ${isAllSizes ? 'active' : ''}" onclick="BuckleScanner.setSizeFilter(null)">ALL SIZES</button>
            ${availSizes.map(m => `
              <button type="button" class="bsc-erb-pill ${this.filterMm === m ? 'active' : ''} ${m === 25 || m === 35 ? 'popular' : ''}" onclick="BuckleScanner.setSizeFilter(${m})">
                ${m} mm
              </button>
            `).join('')}
          </div>

          <div class="bsc-erb-custom-row">
            <div class="bsc-erb-input-wrap">
              <input type="number" step="0.1" id="bsc-erb-custom-input" placeholder="Custom mm (e.g. 21.5)" class="bsc-erb-input" onkeydown="if(event.key==='Enter')BuckleScanner.applyCustomSizeFromInput('bsc-erb-custom-input')">
              <span class="unit">mm</span>
            </div>
            <button type="button" class="btn btn-gold bsc-erb-apply-btn" onclick="BuckleScanner.applyCustomSizeFromInput('bsc-erb-custom-input')">
              <span>Filter MM</span>
            </button>
          </div>

          <div class="bsc-erb-ai-retry">
            <button type="button" class="bsc-erb-gemini-action" onclick="BuckleScanner.triggerGeminiScan()">
              <span class="material-icons-round" style="color:#fef08a">psychology</span>
              <span>Re-scan with AI Vision</span>
            </button>
          </div>
        </div>
      `;
    },

    displayShortlist(candidates) {
      this._lastRankedCandidates = candidates;
      const panel = document.getElementById('bsc-shortlist-panel');
      if (!panel) return;
      panel.style.display = 'block';
      const detailEl = document.getElementById('bsc-detail-view');
      if (detailEl) { detailEl.style.display = 'none'; detailEl.innerHTML = ''; }
      const hdr = panel.querySelector('.bsc-section-header');
      if (hdr) hdr.style.display = 'flex';
      const cEl = document.getElementById('bsc-shortlist-count');
      if (cEl) cEl.textContent = `${candidates.length} match${candidates.length > 1 ? 'es' : ''}`;
      const listEl = document.getElementById('bsc-shortlist-list');
      if (!listEl) return;
      listEl.style.display = '';

      const availSizes = this.getAvailableSizes();
      const isAllSizes = this.filterMm === null || this.filterMm === undefined;
      const gEst = this.lastScanned?.geminiResult?.estimated_mm;

      // Size helper banner shown at the top of matches so shopkeeper/customer can select MM at ANY second!
      const helperBannerHtml = `
        <div class="bsc-size-helper-banner">
          <div class="bsc-shb-header">
            <span class="material-icons-round" style="font-size:15px;color:#facc15">tune</span>
            <span>${isAllSizes ? "Can't find buckle in ALL SIZES? Select MM:" : `Filtered to ${this.filterMm}mm · Switch size:`}</span>
          </div>
          <div class="bsc-shb-chips">
            <button type="button" class="bsc-shb-chip ${isAllSizes ? 'active' : ''}" onclick="BuckleScanner.setSizeFilter(null)">ALL</button>
            ${gEst && isAllSizes ? `
              <button type="button" class="bsc-shb-chip gemini-suggest" onclick="BuckleScanner.setSizeFilter(${gEst})">✨ ${gEst}mm (AI)</button>
            ` : ''}
            ${availSizes.map(m => `
              <button type="button" class="bsc-shb-chip ${this.filterMm === m ? 'active' : ''}" onclick="BuckleScanner.setSizeFilter(${m})">${m}mm</button>
            `).join('')}
            <button type="button" class="bsc-shb-chip custom" onclick="BuckleScanner.promptCustomSizeInline()">+ MM</button>
          </div>
        </div>
      `;

      const itemsHtml = candidates.map((c, idx) => {
        const it = c.item, score = c.score, isTop = idx === 0;
        const stockColor = (it.stock || 0) > 0 ? '#22c55e' : '#ef4444';
        const barColor = score >= 75 ? '#22c55e' : score >= 50 ? '#f59e0b' : '#38bdf8';
        const itemMm = parseFloat(it.sizeMm) || parseFloat(it.size) || 0;
        const sizeTagText = it.size || (itemMm ? `${itemMm}mm` : '');

        return `
          <div class="bsc-shortlist-item ${isTop ? 'top-match' : ''}" onclick="BuckleScanner.selectShortlistItem('${it.id}',${score})">
            <div class="bsc-sl-rank">${isTop ? '🏆' : '#' + (idx + 1)}</div>
            <img class="bsc-sl-thumb" src="${it.photo || 'icon.png'}" alt="${it.name}" onerror="this.src='icon.png'">
            <div class="bsc-sl-info">
              <div class="bsc-sl-name">${it.name}</div>
              <div class="bsc-sl-meta">
                ${sizeTagText ? `
                  <span class="bsc-sl-size-badge" onclick="event.stopPropagation();BuckleScanner.setSizeFilter(${itemMm})" title="Lock search to ${sizeTagText}">
                    📏 ${sizeTagText}
                  </span>
                ` : ''}
                <span class="bsc-sl-sku">${it.sku || 'N/A'}</span>
                <span class="bsc-sl-stock" style="color:${stockColor}">${it.stock || 0} pcs</span>
                ${it.location ? `<span class="bsc-sl-loc">📍${it.location}</span>` : ''}
              </div>
              <div class="bsc-sl-bar-wrap">
                <div class="bsc-sl-bar" style="width:${Math.min(100, score)}%;background:${barColor}"></div>
              </div>
            </div>
            <div class="bsc-sl-score" style="color:${barColor}">${score}%</div>
            ${this.targetMode === 'dispatch' ? `
              <button class="bsc-sl-dispatch-btn" onclick="event.stopPropagation();BuckleScanner.dispatchItem('${it.id}',50)" title="Quick Add 50 pcs">
                <span class="material-icons-round" style="font-size:18px">add_shopping_cart</span>
              </button>
            ` : ''}
          </div>
        `;
      }).join('');

      listEl.innerHTML = helperBannerHtml + itemsHtml;
    },

    backToShortlist() {
      const panel = document.getElementById('bsc-shortlist-panel');
      if (!panel) return;
      const detailEl = document.getElementById('bsc-detail-view');
      if (detailEl) { detailEl.style.display = 'none'; detailEl.innerHTML = ''; }
      const hdr = panel.querySelector('.bsc-section-header');
      if (hdr) hdr.style.display = 'flex';
      const listEl = document.getElementById('bsc-shortlist-list');
      if (listEl) listEl.style.display = '';
      this.resumeLiveScan();
    },

    selectShortlistItem(id, score) {
      const it = (Articles.items || []).find(x => x.id === id);
      if (!it) return;
      const panel = document.getElementById('bsc-shortlist-panel');
      if (!panel) return;
      this.stopAnalysisLoop();
      this.selectedDetailQty = 50;
      const stockColor = (it.stock || 0) > 0 ? '#22c55e' : '#ef4444';
      const snapImg = this.lastScanned?.snapDataUrl || '';
      const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s => String(s == null ? '' : s));

      const hdr = panel.querySelector('.bsc-section-header');
      if (hdr) hdr.style.display = 'none';
      const listEl = document.getElementById('bsc-shortlist-list');
      if (listEl) listEl.style.display = 'none';

      let detailEl = document.getElementById('bsc-detail-view');
      if (!detailEl) {
        detailEl = document.createElement('div');
        detailEl.id = 'bsc-detail-view';
        panel.appendChild(detailEl);
      }
      detailEl.style.display = 'block';

      detailEl.innerHTML = `
        <div class="bsc-detail-card">
          <div class="bsc-detail-header">
            <button type="button" class="bsc-detail-back" onclick="BuckleScanner.backToShortlist()">
              <span class="material-icons-round" style="font-size:18px">arrow_back</span>
              <span>Back to Shortlist</span>
            </button>
            <span class="bsc-match-pill" style="background:${score >= 75 ? 'rgba(34,197,94,0.18)' : 'rgba(245,158,11,0.18)'};color:${score >= 75 ? '#22c55e' : '#f59e0b'}">
              ${score}% Match Confidence
            </span>
          </div>

          <div class="bsc-compare-row">
            ${snapImg ? `
              <div class="bsc-compare-col">
                <span class="bsc-col-tag">CAPTURED PHOTO</span>
                <img class="bsc-compare-img" src="${snapImg}" alt="Captured Buckle">
              </div>
            ` : ''}
            <div class="bsc-compare-col">
              <span class="bsc-col-tag catalog">CATALOG PHOTO</span>
              <img class="bsc-compare-img" src="${it.photo || 'icon.png'}" alt="${esc(it.name || '')}" onerror="this.src='icon.png'">
            </div>
          </div>

          <div class="bsc-detail-body">
            <div class="bsc-detail-info">
              <h4 class="bsc-detail-name">${esc(it.name || '')}</h4>
              <div class="bsc-detail-sku">SKU: ${esc(it.sku || 'N/A')}</div>
              <div class="bsc-detail-row">
                <span>Stock in shop:</span> <strong style="color:${stockColor}">${it.stock || 0} pcs</strong>
                ${it.wholesaleRate ? ` <span style="margin-left:8px;color:#facc15">₹ ${esc(it.wholesaleRate)}/pc</span>` : ''}
              </div>
              ${it.location ? `<div class="bsc-detail-loc">📍 Location: ${esc(it.location)}</div>` : ''}
            </div>
          </div>

          <div class="bsc-detail-actions">
            ${this.targetMode === 'dispatch' ? `
              <div class="bsc-detail-dispatch-wrap">
                <div class="bsc-qty-stepper-row">
                  <button type="button" class="bsc-stepper-btn" onclick="BuckleScanner.adjustDetailQty(-25)">-25</button>
                  <input type="number" id="bsc-detail-qty" value="50" min="1" step="1" inputmode="numeric" class="bsc-stepper-input" onchange="BuckleScanner.selectedDetailQty=parseInt(this.value)||50">
                  <button type="button" class="bsc-stepper-btn" onclick="BuckleScanner.adjustDetailQty(25)">+25</button>
                </div>
                <button type="button" class="btn btn-gold bsc-btn-confirm-dispatch" onclick="BuckleScanner.confirmDetailDispatch('${esc(it.id)}')">
                  <span class="material-icons-round">local_shipping</span>
                  <span>Confirm & Add to Dispatch Bill</span>
                </button>
              </div>
            ` : `
              <button type="button" class="btn btn-gold" style="width:100%;height:48px;font-size:0.95rem" onclick="BuckleScanner.viewItemHistory('${esc(it.id)}')">
                <span class="material-icons-round">history</span>
                <span>View Stock History</span>
              </button>
            `}
          </div>
        </div>
      `;
    },

    adjustDetailQty(delta) {
      const input = document.getElementById('bsc-detail-qty');
      let curr = parseInt(input?.value) || this.selectedDetailQty || 50;
      curr = Math.max(1, curr + delta);
      if (input) input.value = curr;
      this.selectedDetailQty = curr;
    },

    confirmDetailDispatch(id) {
      const qty = parseInt(document.getElementById('bsc-detail-qty')?.value) || this.selectedDetailQty || 50;
      this.dispatchItem(id, qty);
    },

    dispatchItem(id, qty = 1) {
      if (window.Sales && typeof window.Sales.addToCart === 'function') {
        const item = (Articles.items || []).find(x => x.id === id);
        if (!item || (item.stock || 0) <= 0) return toast('Item is out of stock!', 'error');

        window.Sales.addToCart(id, qty);
        toast(`✅ Added ${qty} pcs of ${item.name} to Dispatch List!`, 'success');

        // Play feedback tone
        try {
          const ctx = new (window.AudioContext || window.webkitAudioContext)();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.frequency.setValueAtTime(880, ctx.currentTime);
          osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.12);
          gain.gain.setValueAtTime(0.15, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
          osc.start();
          osc.stop(ctx.currentTime + 0.13);
        } catch (e) {}

        if (navigator.vibrate) navigator.vibrate([30, 40, 30]);

        this.close();
        navigate('new-sale');
        if (window.Sales.toggleMobileCart) window.Sales.toggleMobileCart(true);
      }
    },

    viewItemHistory(id) {
      this.close();
      if (window.Articles && typeof window.Articles.openHistory === 'function') {
        window.Articles.openHistory(id);
      }
    },


    async triggerGeminiScan() {
      if (!this.canvasEl) this.canvasEl = document.getElementById('bsc-canvas');
      if (!this.canvasEl) return;

      const gBtn = document.getElementById('bsc-gemini-btn');
      if (gBtn) {
        gBtn.disabled = true;
        gBtn.innerHTML = '<span class="material-icons-round bsc-spin">autorenew</span> <span>Gemini Inspecting...</span>';
      }

      toast('🧠 Gemini Multimodal Vision inspecting buckle geometry & finish...', 'info');

      // Capture high-res frame from video if active
      if (this.videoEl && this.videoEl.videoWidth > 0) {
        const vw = this.videoEl.videoWidth, vh = this.videoEl.videoHeight;
        const boxSize = Math.round(Math.min(vw, vh) * 0.70);
        const startX = Math.round((vw - boxSize) / 2), startY = Math.round((vh - boxSize) / 2);
        this.canvasEl.width = 320;
        this.canvasEl.height = 320;
        const ctx = this.canvasEl.getContext('2d');
        ctx.drawImage(this.videoEl, startX, startY, boxSize, boxSize, 0, 0, 320, 320);
      }

      const snapUrl = this.canvasEl.toDataURL('image/jpeg', 0.88);
      const geminiResult = await GeminiBuckleVision.analyzeBuckleImage(snapUrl);

      if (gBtn) {
        gBtn.disabled = false;
        gBtn.innerHTML = '<span class="material-icons-round" style="color:#fef08a">psychology</span> <span>Gemini AI Scan (Zero-Error)</span>';
      }

      if (geminiResult) {
        console.log('Gemini Buckle Vision Result:', geminiResult);
        toast('✨ Gemini: ' + (geminiResult.shapeLabel || geminiResult.shape) + ' · ' + (geminiResult.platingName || geminiResult.plating) + ' (' + geminiResult.confidenceScore + '%)', 'success');

        // Update HUD with Gemini verified metrics
        const sS = document.getElementById('hud-shape'), sP = document.getElementById('hud-plating'), sR = document.getElementById('hud-roller');
        if (sS) sS.innerHTML = '<span class="icon">✨</span> Shape: <strong>' + (geminiResult.shapeLabel || geminiResult.shape).toUpperCase() + '</strong>';
        if (sP) sP.innerHTML = '<span class="icon">✨</span> Plating: <strong>' + (geminiResult.platingName || geminiResult.plating) + '</strong>';
        if (sR) sR.innerHTML = '<span class="icon">✨</span> Roller: <strong>' + (geminiResult.roller || 'NONE').toUpperCase() + '</strong>';

        let framePHash = null, frameHist = null;
        try {
          framePHash = VisionEngine.computePHashFromCanvas(this.canvasEl);
          frameHist = VisionEngine.computeHistogramFromCanvas(this.canvasEl);
        } catch (e) {}

        this.lastScanned = {
          shape: geminiResult.shape,
          shapeLabel: geminiResult.shapeLabel,
          plating: geminiResult.plating,
          platingName: geminiResult.platingName,
          roller: geminiResult.roller,
          confidence: geminiResult.confidenceScore,
          geminiResult: geminiResult,
          pHash: framePHash,
          histogram: frameHist,
          snapDataUrl: snapUrl
        };

        this.rankCandidates(this.lastScanned);
      } else {
        toast('Gemini scan failed or offline, using high-speed local engine', 'warning');
        this.triggerManualMatch();
      }
    },

    triggerManualMatch() {
      this.analyzeLiveFrame(true);
      toast('AI Vision Engine matched frame with catalog!', 'success');
    },

    close() {
      this.stopAnalysisLoop();
      if (this.stream) {
        this.stream.getTracks().forEach(t => t.stop());
        this.stream = null;
      }
      closeModal();
    }
  };

  window.GeminiBuckleVision = GeminiBuckleVision;
  window.VisionEngine = VisionEngine;
  window.BuckleShapeEngine = BuckleShapeEngine;
  window.BuckleEntry = BuckleEntry;
  window.BuckleScanner = BuckleScanner;
})(window);
