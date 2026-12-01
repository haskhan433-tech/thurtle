/**
 * BuckleVision V4.2 Engine - Production Hybrid CV Engine
 * Fast Separable Blur, Zero-Churn Connected Components, Compact Sig Cache & MM Locking
 */
class BuckleVisionV3 {
  constructor(firebase) {
    this.db = firebase.firestore();
    this.CFG = { segMaxSide: 280, gridSize: 32, tmplSize: 48, canonic: 128 };
    this.CACHE_KEY = 'buckle_v4.2_sig_cache';
    this.PLATING_PRIOR = {
      nickel:   { mu: [68, -0.5, 1.2, 11], sigma: [11, 2.8, 3.1, 5], N0: 8 },
      antique:  { mu: [46, 7.5, 17.5, 14], sigma: [9, 3.5, 5, 6], N0: 8 },
      black:    { mu: [14, 0.2, 0.5, 3.8], sigma: [6, 1.8, 1.9, 2.5], N0: 8 },
      diagold:  { mu: [71, 4.8, 34.5, 13], sigma: [10, 3.8, 6, 5], N0: 8 },
      rosegold: { mu: [56, 14.5, 11.5, 12], sigma: [10, 4.5, 4, 5], N0: 8 }
    };
    this.catalog = [];
    this.platingModel = {};
    this._loadingPromise = null;
  }

  _photoSig(url) {
    if (!url || typeof url !== 'string') return '';
    return url.length + ':' + url.slice(-32);
  }

  _readSigCache() {
    try {
      const raw = localStorage.getItem(this.CACHE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  _writeSigCache(map) {
    try {
      localStorage.setItem(this.CACHE_KEY, JSON.stringify(map));
    } catch (_) {
      try { localStorage.removeItem(this.CACHE_KEY); } catch (__) {}
    }
  }

  invalidateItem(id) {
    if (id) {
      this.catalog = this.catalog.filter(x => x.id !== id);
      const cache = this._readSigCache();
      if (cache[id]) {
        delete cache[id];
        this._writeSigCache(cache);
      }
    }
  }

  async loadCatalog(forceRefresh = false) {
    if (this._loadingPromise && !forceRefresh) return this._loadingPromise;
    this._loadingPromise = this._loadCatalogImpl(forceRefresh).finally(() => {
      this._loadingPromise = null;
    });
    return this._loadingPromise;
  }

  async _loadCatalogImpl(forceRefresh = false) {
    if (forceRefresh) {
      try {
        localStorage.removeItem('buckle_v3.1_index');
        localStorage.removeItem('buckle_v4.1_index');
        localStorage.removeItem(this.CACHE_KEY);
      } catch (_) {}
    }

    const sigCache = forceRefresh ? {} : this._readSigCache();
    let docs = [];

    if (typeof window !== 'undefined' && window.Articles?.items?.length) {
      docs = window.Articles.items.map(d => ({ id: d.id, data: d, ref: null }));
      this.collectionName = 'products';
    } else if (typeof auth !== 'undefined' && auth.currentUser) {
      try {
        const snap = await this.db.collection('products').get();
        this.collectionName = 'products';
        snap.docs.forEach(doc => docs.push({ id: doc.id, data: doc.data(), ref: doc.ref }));
      } catch (e) {
        console.warn('[BuckleVision] Catalog query failed:', e.message);
      }
    }

    const nextCatalog = [];
    const nextCache = {};
    let idxCount = 0;

    for (const { id, data } of docs) {
      if (data.type && data.type !== 'buckle') continue;
      const photoUrl = data.photoUrl || data.photo || data.imageUrl || '';
      if (!photoUrl) continue;

      const mm = Number(data.mm || data.sizeMm || data.size || data.widthMm || 0);
      const plating = (data.plating || data.finish || 'nickel').toLowerCase();
      const shape = (data.shape || 'rectangle').toLowerCase();
      const roller = data.roller || 'none';
      const pSig = this._photoSig(photoUrl);

      let feat = null;
      if (data.visionSig_v4_1 && data.visionSig_v4_1.contourFD) {
        feat = data.visionSig_v4_1;
      } else if (sigCache[id] && sigCache[id].sig === pSig && sigCache[id].feat?.contourFD) {
        feat = sigCache[id].feat;
      } else {
        try {
          feat = await this.indexImage(photoUrl);
        } catch (e) {
          console.warn('Index failed', id, e);
        }
        idxCount++;
        if (idxCount % 3 === 0) {
          await new Promise(r => setTimeout(r, 0));
        }
      }

      if (feat) {
        nextCache[id] = { sig: pSig, feat };
        nextCatalog.push({
          ...data,
          id,
          photoUrl,
          mm,
          plating,
          shape,
          roller,
          name: data.name || id,
          feat
        });
      }
    }

    this.catalog = nextCatalog;
    this._writeSigCache(nextCache);
    this.trainPlatingModel();
    return this.catalog;
  }

  async indexImage(url) {
    const img = await this.loadImage(url);
    const canvas = this.imageToCanvas(img, this.CFG.segMaxSide);
    const seg = this.segmentBuckle(canvas);
    if (!seg.mask || seg.mask.area < 40) return null;
    const theta = this.normalizeTilt(seg);
    const canonical = this.cropTo(canvas, seg, theta, this.CFG.canonic);
    return this.extractFeatures(canonical, seg);
  }

  segmentBuckle(canvas) {
    const w = canvas.width, h = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, w, h);
    this.fastBlur(imgData, w, h);
    this.fastBlur(imgData, w, h);
    const bg = this.estimateBackground(imgData, w, h);
    const D = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const p = i * 4;
      const dr = imgData.data[p] - bg[0];
      const dg = imgData.data[p + 1] - bg[1];
      const db = imgData.data[p + 2] - bg[2];
      D[i] = Math.sqrt(dr * dr + dg * dg + db * db) / 1.732;
    }
    const tau = Math.max(14, this.otsu(D));
    const E = this.sobelMagnitude(imgData, w, h);
    const edgeThresh = this.estimateEdgeThresh(E);
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) mask[i] = (D[i] > tau || E[i] > edgeThresh) ? 1 : 0;
    this.morphClose(mask, w, h, 3);
    let largest = this.largestComponent(mask, w, h);
    if (largest && largest.area < w * h * 0.012) {
      for (let i = 0; i < w * h; i++) mask[i] = E[i] > edgeThresh * 0.6 ? 1 : 0;
      this.morphClose(mask, w, h, 2);
      largest = this.largestComponent(mask, w, h);
    }
    return { mask: largest, w, h, bg, imgData };
  }

  normalizeTilt(seg) {
    const pts = this.maskToPoints(seg.mask, seg.w, seg.h);
    if (pts.length < 20) return 0;
    let sx = 0, sy = 0;
    for (let i = 0; i < pts.length; i++) { sx += pts[i][0]; sy += pts[i][1]; }
    const cx = sx / pts.length, cy = sy / pts.length;
    let bestTheta = 0, minArea = Infinity;
    for (let t = -45; t <= 45; t += 2) {
      const a = this.boundingArea(pts, cx, cy, t);
      if (a < minArea) { minArea = a; bestTheta = t; }
    }
    for (let d = -1.5; d <= 1.5; d += 0.5) {
      const t = bestTheta + d;
      const a = this.boundingArea(pts, cx, cy, t);
      if (a < minArea) { minArea = a; bestTheta = t; }
    }
    const dims = this.rotatedDims(pts, cx, cy, bestTheta);
    if (dims.h > dims.w) bestTheta += 90;
    return bestTheta;
  }

  cropTo(srcCanvas, seg, theta, size) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    const pts = this.maskToPoints(seg.mask, seg.w, seg.h);
    if (pts.length) {
      let sx = 0, sy = 0;
      for (let i = 0; i < pts.length; i++) { sx += pts[i][0]; sy += pts[i][1]; }
      const cx = sx / pts.length, cy = sy / pts.length;
      const scale = size / Math.max(seg.w, seg.h) * 0.85;
      ctx.translate(size / 2, size / 2);
      ctx.rotate(theta * Math.PI / 180);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);
      ctx.drawImage(srcCanvas, 0, 0);
    } else {
      ctx.drawImage(srcCanvas, 0, 0, size, size);
    }
    return c;
  }

  _toPlainArray(typed, decimals = 4) {
    const factor = 10 ** decimals;
    const out = new Array(typed.length);
    for (let i = 0; i < typed.length; i++) out[i] = Math.round(typed[i] * factor) / factor;
    return out;
  }

  extractFeatures(canonical, seg) {
    const ctx = canonical.getContext('2d', { willReadFrequently: true });
    const d = ctx.getImageData(0, 0, canonical.width, canonical.height);
    return {
      hist108: this._toPlainArray(this.hsvHist(d), 4),
      hs36: this._toPlainArray(this.hsMarginal(d), 4),
      metal: this._toPlainArray(this.cielabMetalVector(d), 3),
      grid: this._toPlainArray(this.densityGrid(seg, this.CFG.gridSize || 32), 4),
      tmpl: this._toPlainArray(this.edgeTemplate(canonical), 4),
      aspect: Math.round(this.calcAspect(seg) * 1000) / 1000
    };
  }

  cielabMetalVector(imgData) {
    const labs = [];
    for (let i = 0; i < imgData.data.length; i += 4) {
      if (imgData.data[i + 3] < 10) continue;
      labs.push(this.rgb2lab(imgData.data[i], imgData.data[i + 1], imgData.data[i + 2]));
    }
    if (!labs.length) return [50, 0, 0, 10];
    labs.sort((a, b) => a.L - b.L);
    const trim = Math.floor(labs.length * 0.1);
    const core = labs.slice(trim, labs.length - trim || labs.length);
    const L = core.reduce((s, p) => s + p.L, 0) / core.length;
    const a = core.reduce((s, p) => s + p.a, 0) / core.length;
    const b = core.reduce((s, p) => s + p.b, 0) / core.length;
    const sdL = Math.sqrt(core.reduce((s, p) => s + (p.L - L) ** 2, 0) / core.length);
    return [L, a, b, sdL];
  }

  trainPlatingModel() {
    for (const c in this.PLATING_PRIOR) {
      const samples = this.catalog.filter(x => x.plating === c && x.feat && x.feat.metal).map(x => x.feat.metal);
      const prior = this.PLATING_PRIOR[c];
      if (!samples.length) { this.platingModel[c] = prior; continue; }
      const mean = [0, 0, 0, 0];
      samples.forEach(s => s.forEach((v, i) => mean[i] += v));
      mean.forEach((_, i) => mean[i] /= samples.length);
      this.platingModel[c] = {
        mu: mean.map((m, i) => (samples.length * m + prior.N0 * prior.mu[i]) / (samples.length + prior.N0)),
        sigma: prior.sigma
      };
    }
  }

  buildTraitDist(g) {
    if (!g) g = {};
    const SIM = {
      shape: { square: { rectangle: 0.25 }, rectangle: { square: 0.25, oval: 0.1 }, oval: { rectangle: 0.1, round: 0.25 } },
      plating: { nickel: { antique: 0.05 }, rosegold: { diagold: 0.2 }, diagold: { rosegold: 0.2 }, black: { gunmetal: 0.3 } }
    };
    const leak = (p, a, m) => {
      const d = {};
      if (p) d[p] = 0.85;
      if (a && a !== p) d[a] = 0.12;
      for (const k in (m[p] || {})) d[k] = (d[k] || 0) + (m[p][k] * 0.15);
      return d;
    };
    return {
      shape: leak(g.shape, g.shape_alt, SIM.shape),
      plating: leak(g.plating, g.plating_alt, SIM.plating),
      roller: { [g.roller || 'none']: 0.9 }
    };
  }

  // Separable 3x3 box blur (1D horizontal + 1D vertical)
  fastBlur(d, w, h) {
    const src = d.data;
    const tmp = new Uint8ClampedArray(src.length);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const xl = x > 0 ? x - 1 : x;
        const xr = x < w - 1 ? x + 1 : x;
        const p = (row + x) * 4, pl = (row + xl) * 4, pr = (row + xr) * 4;
        tmp[p] = (src[pl] + src[p] + src[pr]) / 3;
        tmp[p + 1] = (src[pl + 1] + src[p + 1] + src[pr + 1]) / 3;
        tmp[p + 2] = (src[pl + 2] + src[p + 2] + src[pr + 2]) / 3;
        tmp[p + 3] = 255;
      }
    }
    for (let y = 0; y < h; y++) {
      const yu = y > 0 ? y - 1 : y;
      const yd = y < h - 1 ? y + 1 : y;
      const row = y * w, rowU = yu * w, rowD = yd * w;
      for (let x = 0; x < w; x++) {
        const p = (row + x) * 4, pu = (rowU + x) * 4, pd = (rowD + x) * 4;
        src[p] = (tmp[pu] + tmp[p] + tmp[pd]) / 3;
        src[p + 1] = (tmp[pu + 1] + tmp[p + 1] + tmp[pd + 1]) / 3;
        src[p + 2] = (tmp[pu + 2] + tmp[p + 2] + tmp[pd + 2]) / 3;
      }
    }
  }

  boxBlur(d, w, h) { this.fastBlur(d, w, h); }

  estimateBackground(d, w, h) {
    const bw = Math.max(1, Math.floor(w * 0.02)), bh = Math.max(1, Math.floor(h * 0.02));
    const rs = [], gs = [], bs = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (x < bw || x >= w - bw || y < bh || y >= h - bh) {
          const p = (y * w + x) * 4;
          rs.push(d.data[p]); gs.push(d.data[p + 1]); bs.push(d.data[p + 2]);
        }
      }
    }
    if (!rs.length) return [128, 128, 128];
    rs.sort((a, b) => a - b); gs.sort((a, b) => a - b); bs.sort((a, b) => a - b);
    const mid = rs.length >> 1;
    return [rs[mid], gs[mid], bs[mid]];
  }

  otsu(arr) {
    const h = new Int32Array(256);
    for (let i = 0; i < arr.length; i++) h[Math.min(255, Math.floor(arr[i] * 2))]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * h[i];
    let sumB = 0, wB = 0, maxV = 0, th = 0;
    for (let i = 0; i < 256; i++) {
      wB += h[i]; if (!wB) continue;
      const wF = arr.length - wB; if (!wF) break;
      sumB += i * h[i];
      const mB = sumB / wB, mF = (sum - sumB) / wF;
      const v = wB * wF * (mB - mF) ** 2;
      if (v > maxV) { maxV = v; th = i; }
    }
    return th / 2;
  }

  sobelMagnitude(d, w, h) {
    const g = new Float32Array(w * h), gray = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const p = i * 4;
      gray[i] = 0.299 * d.data[p] + 0.587 * d.data[p + 1] + 0.114 * d.data[p + 2];
    }
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const gx = -gray[idx - w - 1] - 2 * gray[idx - 1] - gray[idx + w - 1] + gray[idx - w + 1] + 2 * gray[idx + 1] + gray[idx + w + 1];
        const gy = -gray[idx - w - 1] - 2 * gray[idx - w] - gray[idx - w + 1] + gray[idx + w - 1] + 2 * gray[idx + w] + gray[idx + w + 1];
        g[idx] = Math.sqrt(gx * gx + gy * gy);
      }
    }
    return g;
  }

  estimateEdgeThresh(E) {
    const s = Float32Array.from(E).sort();
    return s[Math.floor(s.length * 0.92)] || 20;
  }

  morphClose(m, w, h, r) {
    const t = new Uint8Array(m);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!m[y * w + x]) {
          outer: for (let dy = -r; dy <= r; dy++) {
            const ny = y + dy; if (ny < 0 || ny >= h) continue;
            for (let dx = -r; dx <= r; dx++) {
              const nx = x + dx;
              if (nx >= 0 && nx < w && m[ny * w + nx]) { t[y * w + x] = 1; break outer; }
            }
          }
        }
      }
    }
    const o = new Uint8Array(t);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (t[y * w + x]) {
          for (let dy = -r; dy <= r; dy++) {
            const ny = y + dy; if (ny < 0 || ny >= h) continue;
            for (let dx = -r; dx <= r; dx++) {
              const nx = x + dx;
              if (nx >= 0 && nx < w) o[ny * w + nx] = 1;
            }
          }
        }
      }
    }
    m.set(o);
  }

  // Zero-churn connected components via single Int32Array labels + stack
  largestComponent(m, w, h) {
    const total = w * h;
    const labels = new Int32Array(total);
    const stack = new Int32Array(total);
    let labelId = 0, bestLabel = 0, bestArea = 0;

    for (let i = 0; i < total; i++) {
      if (m[i] && labels[i] === 0) {
        labelId++;
        let sp = 0, area = 0;
        stack[sp++] = i;
        labels[i] = labelId;
        while (sp > 0) {
          const c = stack[--sp];
          area++;
          const x = c % w, y = (c / w) | 0;
          const x0 = x > 0 ? x - 1 : 0, x1 = x < w - 1 ? x + 1 : w - 1;
          const y0 = y > 0 ? y - 1 : 0, y1 = y < h - 1 ? y + 1 : h - 1;
          for (let ny = y0; ny <= y1; ny++) {
            const row = ny * w;
            for (let nx = x0; nx <= x1; nx++) {
              const ni = row + nx;
              if (m[ni] && labels[ni] === 0) {
                labels[ni] = labelId;
                stack[sp++] = ni;
              }
            }
          }
        }
        if (area > bestArea) { bestArea = area; bestLabel = labelId; }
      }
    }

    const maskData = new Uint8Array(total);
    if (bestLabel > 0) {
      for (let i = 0; i < total; i++) if (labels[i] === bestLabel) maskData[i] = 1;
    }
    return { data: maskData, area: bestArea };
  }

  maskToPoints(mask, w, h) {
    const p = [];
    if (!mask || !mask.data) return p;
    for (let i = 0; i < w * h; i++) if (mask.data[i]) p.push([i % w, (i / w) | 0]);
    return p;
  }

  boundingArea(pts, cx, cy, th) {
    const rad = th * Math.PI / 180, c = Math.cos(rad), s = Math.sin(rad);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const dx = pts[i][0] - cx, dy = pts[i][1] - cy;
      const u = dx * c + dy * s, v = -dx * s + dy * c;
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
    return (maxU - minU) * (maxV - minV);
  }

  rotatedDims(pts, cx, cy, th) {
    const rad = th * Math.PI / 180, c = Math.cos(rad), s = Math.sin(rad);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const dx = pts[i][0] - cx, dy = pts[i][1] - cy;
      const u = dx * c + dy * s, v = -dx * s + dy * c;
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
    return { w: maxU - minU, h: maxV - minV };
  }

  calcAspect(seg) {
    if (!seg.mask) return 1.5;
    const pts = this.maskToPoints(seg.mask, seg.w, seg.h);
    if (!pts.length) return 1.5;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const x = pts[i][0], y = pts[i][1];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    return (maxX - minX) / (maxY - minY || 1);
  }

  weightedJaccard(a, b) {
    let mn = 0, mx = 0;
    const len = Math.min(a.length, b.length);
    for (let i = 0; i < len; i++) { mn += Math.min(a[i], b[i]); mx += Math.max(a[i], b[i]); }
    return mx ? mn / mx : 0;
  }

  pearson(a, b) {
    const n = Math.min(a.length, b.length);
    if (!n) return 0;
    let sA = 0, sB = 0;
    for (let i = 0; i < n; i++) { sA += a[i]; sB += b[i]; }
    const mA = sA / n, mB = sB / n;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) {
      const x = a[i] - mA, y = b[i] - mB;
      num += x * y; da += x * x; db += y * y;
    }
    return num / (Math.sqrt(da * db) || 1);
  }

  // Rotation-tolerant template similarity (0° and 180°)
  pearsonMax0And180(a, b) {
    const n = Math.min(a.length, b.length);
    if (!n) return 0;
    let sA = 0, sB = 0;
    for (let i = 0; i < n; i++) { sA += a[i]; sB += b[i]; }
    const mA = sA / n, mB = sB / n;
    let num0 = 0, num180 = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) {
      const x = a[i] - mA;
      const y0 = b[i] - mB;
      const y180 = b[n - 1 - i] - mB;
      num0 += x * y0;
      num180 += x * y180;
      da += x * x;
      db += y0 * y0;
    }
    const denom = Math.sqrt(da * db) || 1;
    return Math.max(num0 / denom, num180 / denom);
  }

  histIntersect(a, b) {
    let s = 0;
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) s += Math.min(a[i], b[i]);
    return s;
  }

  mahalanobis(f, catPlating) {
    const m = this.platingModel[catPlating] || this.PLATING_PRIOR.nickel;
    let d = 0;
    for (let i = 0; i < 4; i++) d += ((f[i] - m.mu[i]) / (m.sigma[i] || 1)) ** 2;
    return d;
  }

  rgb2lab(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    r = r > 0.04045 ? ((r + 0.055) / 1.055) ** 2.4 : r / 12.92;
    g = g > 0.04045 ? ((g + 0.055) / 1.055) ** 2.4 : g / 12.92;
    b = b > 0.04045 ? ((b + 0.055) / 1.055) ** 2.4 : b / 12.92;
    let x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
    let y = (r * 0.2126 + g * 0.7152 + b * 0.0722);
    let z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
    x = x > 0.008856 ? Math.cbrt(x) : (7.787 * x + 16 / 116);
    y = y > 0.008856 ? Math.cbrt(y) : (7.787 * y + 16 / 116);
    z = z > 0.008856 ? Math.cbrt(z) : (7.787 * z + 16 / 116);
    return { L: (116 * y) - 16, a: 500 * (x - y), b: 200 * (y - z) };
  }

  hsvHist(d) {
    const h = new Float32Array(108);
    let count = 0;
    for (let i = 0; i < d.data.length; i += 4) {
      const r = d.data[i] / 255, g = d.data[i + 1] / 255, b = d.data[i + 2] / 255;
      const max = Math.max(r, g, b), min = Math.min(r, g, b), dlt = max - min;
      let hv = 0; const s = max ? dlt / max : 0, v = max;
      if (dlt) {
        if (max === r) hv = ((g - b) / dlt) % 6;
        else if (max === g) hv = (b - r) / dlt + 2;
        else hv = (r - g) / dlt + 4;
        hv *= 60;
        if (hv < 0) hv += 360;
      }
      const hi = Math.floor(hv / 30) % 12, si = Math.min(2, Math.floor(s * 3)), vi = Math.min(2, Math.floor(v * 3));
      h[hi * 9 + si * 3 + vi]++;
      count++;
    }
    const inv = count > 0 ? 1 / count : 1;
    for (let i = 0; i < 108; i++) h[i] *= inv;
    return h;
  }

  hsMarginal(d) {
    const h108 = this.hsvHist(d), hs = new Float32Array(36);
    for (let hi = 0; hi < 12; hi++) {
      for (let si = 0; si < 3; si++) {
        for (let vi = 0; vi < 3; vi++) hs[hi * 3 + si] += h108[hi * 9 + si * 3 + vi];
      }
    }
    return hs;
  }

  densityGrid(seg, s) {
    const g = new Float32Array(s * s);
    if (!seg.mask || !seg.mask.data) return g;
    const pts = this.maskToPoints(seg.mask, seg.w, seg.h);
    if (!pts.length) return g;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const x = pts[i][0], y = pts[i][1];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    const w = maxX - minX || 1, h = maxY - minY || 1;
    for (let i = 0; i < pts.length; i++) {
      const gx = Math.min(s - 1, Math.max(0, Math.floor((pts[i][0] - minX) / w * s)));
      const gy = Math.min(s - 1, Math.max(0, Math.floor((pts[i][1] - minY) / h * s)));
      g[gy * s + gx] += 1;
    }
    let max = 0;
    for (let i = 0; i < g.length; i++) if (g[i] > max) max = g[i];
    if (max > 0) for (let i = 0; i < g.length; i++) g[i] /= max;
    const sm = new Float32Array(g);
    for (let y = 1; y < s - 1; y++) {
      for (let x = 1; x < s - 1; x++) {
        sm[y * s + x] = (g[(y - 1) * s + x - 1] + g[(y - 1) * s + x] + g[(y - 1) * s + x + 1] + g[y * s + x - 1] + g[y * s + x] + g[y * s + x + 1] + g[(y + 1) * s + x - 1] + g[(y + 1) * s + x] + g[(y + 1) * s + x + 1]) / 9;
      }
    }
    return sm;
  }

  edgeTemplate(c) {
    const w = this.CFG.tmplSize, h = this.CFG.tmplSize;
    const tmp = document.createElement('canvas');
    tmp.width = w; tmp.height = h;
    const tCtx = tmp.getContext('2d', { willReadFrequently: true });
    tCtx.drawImage(c, 0, 0, w, h);
    const d = tCtx.getImageData(0, 0, w, h).data, gray = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    const g = new Float32Array(w * h);
    let sum = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const gx = -gray[idx - w - 1] - 2 * gray[idx - 1] - gray[idx + w - 1] + gray[idx - w + 1] + 2 * gray[idx + 1] + gray[idx + w + 1];
        const gy = -gray[idx - w - 1] - 2 * gray[idx - w] - gray[idx - w + 1] + gray[idx + w - 1] + 2 * gray[idx + w] + gray[idx + w + 1];
        const mag = Math.sqrt(gx * gx + gy * gy);
        g[idx] = mag;
        sum += mag;
      }
    }
    const m = sum / g.length;
    let varSum = 0;
    for (let i = 0; i < g.length; i++) varSum += (g[i] - m) ** 2;
    const sd = Math.sqrt(varSum / g.length) || 1;
    for (let i = 0; i < g.length; i++) g[i] = (g[i] - m) / sd;
    return g;
  }

  loadImage(url) {
    return new Promise((res, rej) => {
      const i = new Image();
      i.crossOrigin = 'anonymous';
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
  }

  imageToCanvas(img, maxSide) {
    const w = img.width || img.naturalWidth || 320;
    const h = img.height || img.naturalHeight || 320;
    const s = Math.min(1, maxSide / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(16, Math.round(w * s));
    c.height = Math.max(16, Math.round(h * s));
    c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
}

class BuckleVisionV4 extends BuckleVisionV3 {
  constructor(firebase) {
    super(firebase);
    this.CFG.canonic = 128;
    this.CFG.tmplSize = 48;
    this.CFG.gridSize = 32;
    this.CACHE_KEY = 'buckle_v4.2_sig_cache';
  }

  extractFeatures(canonical, seg) {
    const base = super.extractFeatures(canonical, seg);
    const ctx = canonical.getContext('2d', { willReadFrequently: true });
    const d = ctx.getImageData(0, 0, canonical.width, canonical.height);
    return {
      ...base,
      cornerRadius: Math.round(this.estimateCornerRadius(seg) * 1000) / 1000,
      contourFD: this._toPlainArray(this.contourFourierDescriptor(seg, 16), 4),
      metalWB: this._toPlainArray(this.cielabMetalVectorWB(d, seg), 3),
      prongEnergy: Math.round(this.prongDescriptor(d) * 100) / 100,
      frameRatio: Math.round(this.estimateFrameRatio(seg) * 1000) / 1000
    };
  }

  estimateCornerRadius(seg) {
    if (!seg.mask?.data) return 0.5;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const pts = this.maskToPoints(seg.mask, seg.w, seg.h);
    for (let i = 0; i < pts.length; i++) {
      const x = pts[i][0], y = pts[i][1];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    const w = maxX - minX, h = maxY - minY;
    const bw = Math.max(4, Math.floor(Math.max(w, h) * 0.14));
    let fill = 0, total = 0;
    const m = seg.mask.data, W = seg.w;
    const test = (x0, y0) => {
      for (let y = y0; y < y0 + bw; y++) {
        for (let x = x0; x < x0 + bw; x++) {
          if (x >= 0 && x < W && y >= 0 && y < seg.h) { total++; if (m[y * W + x]) fill++; }
        }
      }
    };
    test(minX, minY); test(maxX - bw, minY); test(minX, maxY - bw); test(maxX - bw, maxY - bw);
    const ratio = fill / (total || 1);
    return Math.max(0, Math.min(1, (1 - ratio) * 4.2));
  }

  estimateFrameRatio(seg) {
    return Math.min(0.45, Math.max(0.05, seg.mask.area / (seg.w * seg.h)));
  }

  contourFourierDescriptor(seg, K) {
    const border = this.traceBorder(seg.mask, seg.w, seg.h);
    if (border.length < 40) return new Float32Array(K);
    const N = Math.min(256, border.length);
    const samp = [];
    for (let i = 0; i < N; i++) samp.push(border[Math.floor(i * border.length / N)]);
    let sx = 0, sy = 0;
    for (let i = 0; i < N; i++) { sx += samp[i][0]; sy += samp[i][1]; }
    const cx = sx / N, cy = sy / N;
    const r = samp.map(([x, y]) => Math.hypot(x - cx, y - cy));
    const fd = new Float32Array(K);
    for (let k = 0; k < K; k++) {
      let re = 0, im = 0;
      for (let n = 0; n < N; n++) { const ang = 2 * Math.PI * k * n / N; re += r[n] * Math.cos(ang); im += r[n] * Math.sin(ang); }
      fd[k] = Math.hypot(re, im) / N;
    }
    const norm = fd[1] || 1;
    for (let i = 0; i < K; i++) fd[i] /= norm;
    return fd;
  }

  traceBorder(mask, w, h) {
    const pts = []; const d = mask.data || mask;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (d[y * w + x] && (!d[(y - 1) * w + x] || !d[(y + 1) * w + x] || !d[y * w + x - 1] || !d[y * w + x + 1])) {
          pts.push([x, y]);
        }
      }
    }
    return pts;
  }

  prongDescriptor(imgData) {
    const W = imgData.width, H = imgData.height;
    const cy = H >> 1, band = 10;
    let e = 0, c = 0;
    for (let y = Math.max(0, cy - band); y < Math.min(H, cy + band); y++) {
      for (let x = 1; x < W; x++) {
        const i = (y * W + x) * 4;
        const g = 0.299 * imgData.data[i] + 0.587 * imgData.data[i + 1] + 0.114 * imgData.data[i + 2];
        const gp = 0.299 * imgData.data[i - 4] + 0.587 * imgData.data[i - 3] + 0.114 * imgData.data[i - 2];
        e += Math.abs(g - gp); c++;
      }
    }
    return e / (c || 1);
  }

  cielabMetalVectorWB(imgData, seg) {
    const bg = seg.bg || [128, 128, 128];
    const gR = 128 / (bg[0] || 128), gG = 128 / (bg[1] || 128), gB = 128 / (bg[2] || 128);
    const labs = [];
    for (let i = 0; i < imgData.data.length; i += 4) {
      if (imgData.data[i + 3] < 10) continue;
      if (Math.abs(imgData.data[i] - 128) < 5 && Math.abs(imgData.data[i + 1] - 128) < 5 && Math.abs(imgData.data[i + 2] - 128) < 5) continue;
      const r = Math.min(255, imgData.data[i] * gR);
      const g = Math.min(255, imgData.data[i + 1] * gG);
      const b = Math.min(255, imgData.data[i + 2] * gB);
      labs.push(this.rgb2lab(r, g, b));
    }
    if (!labs.length) return [50, 0, 0, 10];
    labs.sort((a, b) => a.L - b.L);
    const trim = Math.floor(labs.length * 0.12);
    const core = labs.slice(trim, labs.length - trim || labs.length);
    const L = core.reduce((s, p) => s + p.L, 0) / core.length;
    const a = core.reduce((s, p) => s + p.a, 0) / core.length;
    const b = core.reduce((s, p) => s + p.b, 0) / core.length;
    const sdL = Math.sqrt(core.reduce((s, p) => s + (p.L - L) ** 2, 0) / core.length);
    return [L, a, b, sdL];
  }

  rank(scanFeat, gemini, filterMm = null) {
    if (!this.catalog || !this.catalog.length) {
      return { ranked: [], state: 'none', top: null };
    }

    // Rehydrate live stock/meta from Articles.items when present
    const liveMap = new Map();
    if (typeof window !== 'undefined' && window.Articles?.items?.length) {
      window.Articles.items.forEach(x => liveMap.set(x.id, x));
    }

    let pool = this.catalog;
    if (filterMm !== null && filterMm !== undefined && !isNaN(Number(filterMm))) {
      const targetMm = Number(filterMm);
      pool = pool.filter(cat => {
        const live = liveMap.get(cat.id) || cat;
        const mmVal = Number(live.mm || live.sizeMm || parseFloat(live.size) || cat.mm || 0);
        return Math.abs(mmVal - targetMm) < 0.45;
      });
    }

    if (!pool.length) {
      return { ranked: [], state: 'none', top: null };
    }

    const useGeminiTraits = Boolean(gemini && !gemini._fallback);
    const conf = useGeminiTraits ? Math.min(1, Math.max(0.35, (gemini.confidenceScore || 60) / 100)) : 0.25;
    const traitDist = this.buildTraitDist(gemini);

    const scored = pool.map(rawCat => {
      const live = liveMap.get(rawCat.id);
      const cat = live ? { ...rawCat, stock: live.stock, sku: live.sku, name: live.name, photo: live.photo || rawCat.photoUrl } : rawCat;
      const G = this.weightedJaccard(scanFeat.grid, cat.feat.grid);
      const T = Math.max(0, this.pearsonMax0And180(scanFeat.tmpl, cat.feat.tmpl));
      const F = Math.exp(-0.5 * this.mahalanobisWB(scanFeat.metalWB || scanFeat.metal, cat.feat.metalWB || cat.feat.metal));
      const H = this.histIntersect(scanFeat.hs36, cat.feat.hs36);

      let dCorner = 0, dFourier = 0;
      if (scanFeat.cornerRadius !== undefined && cat.feat.cornerRadius !== undefined) {
        dCorner = Math.abs(scanFeat.cornerRadius - cat.feat.cornerRadius);
      }
      if (scanFeat.contourFD && cat.feat.contourFD) {
        let s = 0; for (let i = 2; i < 12; i++) s += (scanFeat.contourFD[i] - cat.feat.contourFD[i]) ** 2;
        dFourier = Math.sqrt(s);
      }
      const C = Math.exp(-0.5 * (dCorner / 0.12) ** 2);
      const FD = Math.exp(-dFourier * 7);
      const aspectPenalty = Math.exp(-0.5 * ((Math.log(scanFeat.aspect || 1.5) - Math.log(cat.feat.aspect || 1.5)) / 0.18) ** 2);

      const shapeScore = 0.55 * FD + 0.35 * C + 0.10 * G * aspectPenalty;
      const appScore = 0.50 * T + 0.30 * F + 0.20 * H;
      const D = 0.58 * shapeScore + 0.42 * appScore;

      let score01 = D;
      if (useGeminiTraits) {
        const L = (traitDist.plating[cat.plating] || 0.08) * (traitDist.shape[cat.shape] || 0.08) * 6;
        const D2 = D + (0.15 + 0.1 * conf) * L;
        const gP = 1 - 0.35 * conf * (1 - (traitDist.plating[cat.plating] || 0.08));
        const gS = 1 - 0.30 * conf * (1 - (traitDist.shape[cat.shape] || 0.08));
        const gZ = gemini.estimated_mm ? (0.80 + 0.20 * Math.exp(-0.5 * ((cat.mm - gemini.estimated_mm) / 6) ** 2)) : 1;
        score01 = D2 * gP * gS * gZ;
      }

      const final = Math.min(99, Math.max(8, Math.round(100 * score01)));
      return { id: cat.id, final, D: score01, G, T, F, H, FD, C, cat };
    }).sort((a, b) => b.final - a.final);

    let state = 'none';
    if (scored[0]?.final >= 62 && (scored[0].final - (scored[1]?.final || 0) >= 8)) state = 'confident';
    else if (scored[0]?.final >= 32) {
      if (scored[0].final - (scored[2]?.final || 0) < 6) state = 'ambiguous';
      else state = 'confident';
    }
    return { ranked: scored, state, top: scored[0] };
  }

  mahalanobisWB(f, catPlatingOrFeat) {
    if (Array.isArray(catPlatingOrFeat)) {
      let d = 0; for (let i = 0; i < 3; i++) d += ((f[i] - catPlatingOrFeat[i]) / 11) ** 2;
      return d;
    }
    return this.mahalanobis(f, catPlatingOrFeat);
  }
}

if (typeof window !== 'undefined') {
  window.BuckleVisionV4 = BuckleVisionV4;
  window.BuckleVisionV3 = BuckleVisionV4;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { BuckleVisionV3, BuckleVisionV4 };
}
