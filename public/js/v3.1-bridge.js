// V4.1 Bridge (Synchronizes BuckleScanner UI + BuckleVisionV4 + MM Locking)
window.visionV31 = null;
window.scannerV31 = null;
window.linterV31 = null;
window.vision = null;
window.scanner = null;

async function initV31() {
  if (typeof auth !== 'undefined' && !auth.currentUser) return null;
  if (window.visionV31) return window.visionV31;

  if (typeof BuckleVisionV4 !== 'undefined') {
    window.visionV31 = new BuckleVisionV4(firebase);
  } else if (typeof BuckleVisionV3 !== 'undefined') {
    window.visionV31 = new BuckleVisionV3(firebase);
  }
  window.vision = window.visionV31;

  if (typeof BuckleScannerV3 !== 'undefined' && window.visionV31) {
    const cfgKey = (typeof firebaseConfig !== 'undefined' && firebaseConfig.apiKey) ? firebaseConfig.apiKey : '';
    const gemKey = window.GEMINI_API_KEY || cfgKey;
    // Skip Gemini API calls upfront if key equals standard Firebase Web API key known to lack Generative Language scope
    if (!window.GEMINI_API_KEY || window.GEMINI_API_KEY === cfgKey) {
      BuckleScannerV3._geminiDisabled = true;
    }
    window.scannerV31 = new BuckleScannerV3(
      window.visionV31,
      gemKey,
      {
        hudSelector: '#buckle-hud',
        shortlistSelector: '#buckle-shortlist'
      }
    );
    window.scanner = window.scannerV31;
  }

  if (typeof CatalogLinter !== 'undefined' && window.visionV31) {
    window.linterV31 = new CatalogLinter(window.visionV31);
    window.CatalogLinter = { open: () => window.linterV31.open() };
  }

  if (typeof BuckleScanner !== 'undefined' && typeof BuckleScanner.promptSizeFirst === 'function') {
    const origOpen = BuckleScanner.open ? BuckleScanner.open.bind(BuckleScanner) : null;
    BuckleScanner.open = function (mode = 'dispatch') {
      if (window.visionV31 && window.visionV31.catalog.length === 0) {
        window.visionV31.loadCatalog().catch(e => console.warn('Catalog load:', e));
      }
      if (origOpen) {
        origOpen(mode);
      } else {
        this.promptSizeFirst(mode);
      }
    };

    const syncScannedResult = function (scannerInst, result) {
      if (!result || !result.ranked) return;
      const topCat = result.ranked[0]?.cat;
      scannerInst.lastScanned = {
        shape: (result.gemini && !result.gemini._fallback ? result.gemini.shape : topCat?.shape) || 'rectangle',
        plating: (result.gemini && !result.gemini._fallback ? result.gemini.plating : topCat?.plating) || 'nickel',
        roller: (result.gemini && !result.gemini._fallback ? result.gemini.roller : topCat?.roller) || 'none',
        confidence: result.ranked[0]?.final || 50,
        geminiResult: result.gemini || null,
        v4Feat: result.feat || null,
        snapDataUrl: result.snapDataUrl || scannerInst.lastScanned?.snapDataUrl || ''
      };
    };

    BuckleScanner.triggerManualMatch = async function () {
      const toastFn = typeof toast === 'function' ? toast : console.log;
      if (typeof this.resumeLiveScan === 'function') this.resumeLiveScan();
      const vid = document.getElementById('bsc-video') || this.videoEl;
      if (vid && vid.videoWidth > 0 && window.scannerV31) {
        try {
          if (window.visionV31.catalog.length === 0) await window.visionV31.loadCatalog();
          toastFn('Matching frame with BuckleVision V4.1...', 'info');
          const result = await window.scannerV31.scan(vid, null, this.filterMm, false);
          if (result) {
            syncScannedResult(this, result);
            if (result.ranked.length > 0) {
              const mapped = result.ranked.slice(0, 6).map(r => ({ item: r.cat, score: r.final || 0 }));
              this.displayShortlist(mapped);
              this.scrollToRecommendations();
              toastFn(`Matched ${mapped.length} buckle${mapped.length > 1 ? 's' : ''}`, 'success');
            } else {
              this.renderEmptyRecovery('No Matches in ' + (this.filterMm ? this.filterMm + 'mm' : 'Catalog'));
            }
            return;
          }
        } catch (err) {
          console.warn('[V4.1] Live scan fallback:', err);
        }
      }
      if (typeof this.analyzeLiveFrame === 'function') {
        this.analyzeLiveFrame(true);
      }
    };

    BuckleScanner.triggerGeminiScan = async function () {
      const toastFn = typeof toast === 'function' ? toast : console.log;
      const vid = document.getElementById('bsc-video') || this.videoEl;
      if (vid && vid.videoWidth > 0 && window.scannerV31) {
        try {
          if (window.visionV31.catalog.length === 0) await window.visionV31.loadCatalog();
          const useGemini = !BuckleScannerV3._geminiDisabled;
          toastFn(useGemini ? '🧠 Analyzing with Gemini AI + V4.1...' : '⚡ Matching with V4.1 Shape & Metal CV...', 'info');
          const result = await window.scannerV31.scan(vid, null, this.filterMm, useGemini);
          if (result) {
            syncScannedResult(this, result);
            if (result.ranked.length > 0) {
              const mapped = result.ranked.slice(0, 6).map(r => ({ item: r.cat, score: r.final || 0 }));
              this.displayShortlist(mapped);
              this.scrollToRecommendations();
              if (result.gemini && !result.gemini._fallback) {
                toastFn(`AI identified: ${result.gemini.shape || ''} ~${result.gemini.estimated_mm || ''}mm`, 'success');
              } else {
                toastFn(`Matched top ${mapped.length} buckles via V4.1 CV`, 'success');
              }
            } else {
              this.renderEmptyRecovery('No Matches in ' + (this.filterMm ? this.filterMm + 'mm' : 'Catalog'));
            }
            return;
          }
        } catch (err) {
          console.warn('[V4.1] AI scan fallback:', err);
        }
      }
      if (typeof this.analyzeLiveFrame === 'function') {
        this.analyzeLiveFrame(true);
      }
    };

    BuckleScanner.onUploadPhoto = async function (e) {
      const file = e.target?.files?.[0];
      if (!file) return;
      if (e.target) e.target.value = '';
      if (typeof this.stopAnalysisLoop === 'function') this.stopAnalysisLoop();
      const toastFn = typeof toast === 'function' ? toast : console.log;
      if (window.scannerV31) {
        try {
          if (window.visionV31.catalog.length === 0) await window.visionV31.loadCatalog();
          toastFn('Analyzing uploaded photo with V4.1...', 'info');
          const result = await window.scannerV31.scanImage(file, this.filterMm, !BuckleScannerV3._geminiDisabled);
          if (result) {
            syncScannedResult(this, result);
            if (result.ranked.length > 0) {
              const mapped = result.ranked.slice(0, 6).map(r => ({ item: r.cat, score: r.final || 0 }));
              this.displayShortlist(mapped);
              this.scrollToRecommendations();
              toastFn(`Found ${mapped.length} match${mapped.length > 1 ? 'es' : ''} for photo`, 'success');
            } else {
              this.renderEmptyRecovery('No Matches in ' + (this.filterMm ? this.filterMm + 'mm' : 'Catalog'));
            }
            return;
          }
        } catch (err) {
          console.warn('[V4.1] Upload scan fallback:', err);
        }
      }
      // Fallback to native pHash/hist image scan
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => { URL.revokeObjectURL(url); BuckleScanner.scanImage(img); };
      img.onerror = () => { URL.revokeObjectURL(url); toastFn('Failed to load image', 'error'); };
      img.src = url;
    };
  }

  return window.visionV31;
}

window.initV31 = initV31;

document.addEventListener('DOMContentLoaded', () => {
  if (typeof auth !== 'undefined' && auth.currentUser) initV31();
});
if (document.readyState === 'complete' || document.readyState === 'interactive') {
  if (typeof auth !== 'undefined' && auth.currentUser) initV31();
}
