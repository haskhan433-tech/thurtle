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
    if (!gemKey) {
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

    const origResume = BuckleScanner.resumeLiveScan;
    if (typeof origResume === 'function' && !BuckleScanner._v4ResumePatched) {
      BuckleScanner._v4ResumePatched = true;
      BuckleScanner.resumeLiveScan = function (...args) {
        if (this._v4UploadMode) return;
        this._v4ResultLocked = false;
        return origResume.apply(this, args);
      };
    }

    const syncScannedResult = function (scannerInst, result, isUpload = false) {
      if (!result || !result.ranked) return;
      const topCat = result.ranked[0]?.cat;
      scannerInst._v4ResultLocked = true;
      scannerInst._v4UploadMode = Boolean(isUpload);
      if (typeof scannerInst.stopAnalysisLoop === 'function') scannerInst.stopAnalysisLoop();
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

    const renderRankedToScanner = function (scannerInst, result, successMsg) {
      const toastFn = typeof toast === 'function' ? toast : console.log;
      if (result.ranked.length > 0) {
        const mapped = result.ranked.slice(0, 6).map(r => ({ item: r.cat, score: r.final || 0 }));
        scannerInst.displayShortlist(mapped);
        scannerInst.scrollToRecommendations();
        toastFn(successMsg(mapped.length), 'success');
      } else {
        scannerInst.renderEmptyRecovery('No Matches in ' + (scannerInst.filterMm ? scannerInst.filterMm + 'mm' : 'Catalog'));
      }
    };

    const executeVideoScan = async function (scannerInst, allowGemini) {
      const toastFn = typeof toast === 'function' ? toast : console.log;
      scannerInst._v4UploadMode = false;
      scannerInst._v4ResultLocked = false;
      if (typeof scannerInst.resumeLiveScan === 'function') scannerInst.resumeLiveScan();
      const vid = document.getElementById('bsc-video') || scannerInst.videoEl;
      if (!vid || vid.videoWidth <= 0) {
        toastFn('Camera not active — allow camera access or tap Photo Library to upload a buckle photo', 'warning');
        return;
      }
      if (!window.scannerV31) {
        if (typeof scannerInst.analyzeLiveFrame === 'function') scannerInst.analyzeLiveFrame(true);
        return;
      }
      try {
        if (window.visionV31.catalog.length === 0) await window.visionV31.loadCatalog();
        const useGemini = Boolean(allowGemini && !BuckleScannerV3._geminiDisabled);
        toastFn(useGemini ? '🧠 Analyzing with Gemini AI + V4.3...' : 'Matching frame with BuckleVision V4.3...', 'info');
        const onProgress = (stage, stageRes) => {
          if (stage === 'stage1' && stageRes) {
            syncScannedResult(scannerInst, stageRes, false);
            if (stageRes.ranked?.length > 0) {
              scannerInst.displayShortlist(stageRes.ranked.slice(0, 6).map(r => ({ item: r.cat, score: r.final || 0 })));
              if (!useGemini) scannerInst.scrollToRecommendations();
            }
          }
        };
        const result = await window.scannerV31.scan(vid, onProgress, scannerInst.filterMm, useGemini);
        if (!result) return;
        if (result.stage === 2 || !useGemini || !result.ranked?.length) {
          syncScannedResult(scannerInst, result, false);
          renderRankedToScanner(scannerInst, result, (n) => (
            result.gemini && !result.gemini._fallback
              ? `AI identified: ${result.gemini.shape || ''} ~${result.gemini.estimated_mm || ''}mm`
              : `Matched top ${n} buckle${n > 1 ? 's' : ''} via V4.3 CV`
          ));
        } else {
          syncScannedResult(scannerInst, result, false);
          toastFn(`Matched top ${Math.min(6, result.ranked.length)} buckle${result.ranked.length > 1 ? 's' : ''} via V4.3 CV`, 'success');
        }
      } catch (err) {
        console.warn('[V4.3] Live scan failed:', err);
        toastFn(err?.message || 'No buckle detected — center buckle in box', 'warning');
        if (typeof scannerInst.renderEmptyRecovery === 'function') {
          scannerInst.renderEmptyRecovery(err?.message || 'Center buckle in frame');
        }
      }
    };

    BuckleScanner.triggerManualMatch = function () {
      return executeVideoScan(this, false);
    };

    BuckleScanner.triggerGeminiScan = function () {
      return executeVideoScan(this, true);
    };

    BuckleScanner.onUploadPhoto = async function (e) {
      const file = e.target?.files?.[0];
      if (!file) return;
      if (e.target) e.target.value = '';
      this._v4UploadMode = true;
      this._v4ResultLocked = true;
      if (typeof this.stopAnalysisLoop === 'function') this.stopAnalysisLoop();
      const toastFn = typeof toast === 'function' ? toast : console.log;
      if (window.scannerV31) {
        try {
          if (window.visionV31.catalog.length === 0) await window.visionV31.loadCatalog();
          toastFn('Analyzing uploaded photo with V4.3...', 'info');
          const result = await window.scannerV31.scanImage(file, this.filterMm, !BuckleScannerV3._geminiDisabled);
          if (result) {
            syncScannedResult(this, result, true);
            renderRankedToScanner(this, result, (n) => `Found ${n} match${n > 1 ? 'es' : ''} for photo`);
            return;
          }
        } catch (err) {
          console.warn('[V4.3] Upload scan failed:', err);
          toastFn(err?.message || 'Could not detect buckle in photo — try better lighting/framing', 'warning');
          if (typeof this.renderEmptyRecovery === 'function') {
            this.renderEmptyRecovery(err?.message || 'Could not detect buckle in photo');
          }
          return;
        }
      }
      toastFn('Scanner engine still loading — please try again in a moment', 'warning');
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
