/**
 * CatalogLinter V4.2 - Production Catalog Health & Auto-Fix Engine
 * Connected to Firestore 'products' collection & BuckleVision V4.2 signatures
 */
class CatalogLinter {
  constructor(vision, options = {}) {
    this.vision = vision;
    this.db = vision.db;
    this.options = Object.assign({
      containerSelector: '#linter-container',
      modalSelector: '#linter-modal'
    }, options);
    this.issues = [];
  }

  _esc(v) {
    if (typeof escapeHtml === 'function') return escapeHtml(v);
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  _notify(msg, type = 'info') {
    if (typeof toast === 'function') toast(msg, type);
    else console.log('[CatalogLinter]', msg);
  }

  async open() {
    let modal = document.querySelector(this.options.modalSelector);
    if (!modal) {
      modal = document.createElement('div');
      modal.id = this.options.modalSelector.replace('#', '');
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.72);backdrop-filter:blur(4px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';
      modal.innerHTML = `
        <div style="background:#fff;border-radius:16px;max-width:900px;width:100%;max-height:90dvh;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 24px 60px rgba(0,0,0,0.35);">
          <div style="padding:16px 20px;border-bottom:1px solid #e5e7eb;display:flex;justify-content:space-between;align-items:center;">
            <h2 style="margin:0;font-size:18px;font-weight:800;">🔍 Catalog Health Linter</h2>
            <button type="button" onclick="window._linter && window._linter.close()" aria-label="Close" style="background:#ef4444;color:#fff;border:none;padding:6px 12px;border-radius:8px;cursor:pointer;font-weight:700;">✕ Close</button>
          </div>
          <div id="linter-body" style="padding:20px;overflow:auto;flex:1;">
            <div id="linter-progress" style="text-align:center;padding:40px;">Running audit... <span id="linter-pct">0%</span></div>
          </div>
          <div style="padding:12px 20px;border-top:1px solid #e5e7eb;display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;">
            <button type="button" id="linter-refix-btn" onclick="window._linter.fixAllColorMismatches()" style="background:#16a34a;color:#fff;border:none;padding:8px 16px;border-radius:8px;cursor:pointer;display:none;font-weight:700;">⚡ Auto-Fix All Color Mismatches</button>
            <button type="button" onclick="window._linter.runAudit()" style="background:#f3f4f6;border:1px solid #e5e7eb;padding:8px 16px;border-radius:8px;cursor:pointer;font-weight:600;margin-left:auto;">🔄 Re-Run Audit</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      window._linter = this;
    }
    modal.style.display = 'flex';
    if (!this.vision.catalog || !this.vision.catalog.length) {
      const body = document.getElementById('linter-body');
      if (body) body.innerHTML = '<div style="text-align:center;padding:40px;">Loading buckle catalog signatures...</div>';
      await this.vision.loadCatalog();
    }
    await this.runAudit();
  }

  close() {
    const m = document.querySelector(this.options.modalSelector);
    if (m) m.style.display = 'none';
  }

  async runAudit() {
    const body = document.getElementById('linter-body');
    const fixBtn = document.getElementById('linter-refix-btn');
    if (fixBtn) fixBtn.style.display = 'none';

    this.issues = [];
    const catalog = this.vision.catalog || [];
    if (!catalog.length) {
      if (body) body.innerHTML = `<div style="text-align:center;padding:40px;color:#ef4444;">No buckle articles with photos found in catalog.</div>`;
      return;
    }

    let done = 0;
    for (const item of catalog) {
      const result = await this.auditItem(item);
      if (result.issues.length) this.issues.push({ item, ...result });
      done++;
      if (body && done % 5 === 0) {
        body.innerHTML = `<div style="text-align:center;padding:40px;">Auditing ${done}/${catalog.length}... <b>${this._esc(item.name || item.id)}</b></div>`;
      }
    }

    this.renderResults(body, fixBtn);
  }

  async auditItem(item) {
    const issues = [];
    const feat = item.feat;
    if (!feat) {
      issues.push({ type: 'NO_SIGNATURE', severity: 'high', msg: 'No V4.2 signature — missing or unreadable photo', fix: 'replace_photo' });
      return { issues };
    }

    const aspect = feat.aspect || 1.5;
    if (aspect > 2.4 || aspect < 0.45) {
      issues.push({
        type: 'ASPECT_ANOMALY',
        severity: 'high',
        msg: `Aspect ${aspect.toFixed(2)} — Expected ~1.2–1.8. Check crop/framing`,
        fix: 'replace_photo'
      });
    }

    const L = feat.metal ? feat.metal[0] : 50;
    if (item.plating === 'nickel' && L < 18.5) {
      issues.push({
        type: 'COLOR_MISMATCH',
        severity: 'critical',
        msg: `Tagged "Nickel" but image luminance L=${L.toFixed(1)} is very dark — looks like Matt Black`,
        fix: 'fix_plating',
        suggested: 'black'
      });
    }
    if (item.plating === 'black' && L > 55) {
      issues.push({
        type: 'COLOR_MISMATCH',
        severity: 'critical',
        msg: `Tagged "Matt Black" but image luminance L=${L.toFixed(1)} is bright — looks like Nickel`,
        fix: 'fix_plating',
        suggested: 'nickel'
      });
    }

    if (feat.hs36) {
      const maxBin = Math.max(...feat.hs36);
      if (maxBin < 0.12) {
        issues.push({
          type: 'BUSY_BACKGROUND',
          severity: 'medium',
          msg: `Diffuse HS histogram (max ${(maxBin * 100).toFixed(1)}%) — textured/busy background`,
          fix: 'replace_photo'
        });
      }
    }

    if (feat.grid && feat.grid.length) {
      const s = this.vision.CFG?.gridSize || Math.round(Math.sqrt(feat.grid.length)) || 32;
      let edgeMass = 0, centerMass = 0;
      for (let y = 0; y < s; y++) {
        for (let x = 0; x < s; x++) {
          const v = feat.grid[y * s + x] || 0;
          if (x < 2 || x >= s - 2 || y < 2 || y >= s - 2) edgeMass += v;
          else centerMass += v;
        }
      }
      if (edgeMass > centerMass * 0.65) {
        issues.push({
          type: 'CUT_OFF',
          severity: 'medium',
          msg: `High edge density — buckle touches or is clipped at frame border`,
          fix: 'replace_photo'
        });
      }
      let totalMass = 0;
      for (let i = 0; i < feat.grid.length; i++) totalMass += feat.grid[i];
      if (totalMass < 5) {
        issues.push({
          type: 'SEGMENTATION_FAIL',
          severity: 'high',
          msg: `Silhouette mass low (${totalMass.toFixed(1)}) — retake on plain contrasting surface`,
          fix: 'replace_photo'
        });
      }
    }

    if (feat.tmpl && feat.tmpl.length) {
      let varSum = 0;
      for (let i = 0; i < feat.tmpl.length; i++) varSum += feat.tmpl[i] * feat.tmpl[i];
      const variance = varSum / feat.tmpl.length;
      if (variance < 0.3) {
        issues.push({
          type: 'BLURRY_PHOTO',
          severity: 'low',
          msg: `Low edge sharpness (${variance.toFixed(2)}) — blurry or low-contrast photo`,
          fix: 'replace_photo'
        });
      }
    }

    return { issues };
  }

  renderResults(body, fixBtn) {
    if (!body) return;
    if (this.issues.length === 0) {
      body.innerHTML = `
        <div style="text-align:center;padding:40px;">
          <div style="font-size:48px;">✅</div>
          <h3 style="color:#16a34a;margin:8px 0;">All Clear!</h3>
          <p style="opacity:0.7;">${this.vision.catalog.length} buckle photos audited — catalog visual quality looks healthy.</p>
        </div>
      `;
      return;
    }

    const critical = this.issues.filter(i => i.issues.some(x => x.severity === 'critical')).length;
    const hasFixable = this.issues.some(i => i.issues.some(x => x.fix === 'fix_plating'));
    if (hasFixable && fixBtn) fixBtn.style.display = 'inline-block';

    body.innerHTML = `
      <div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:8px;padding:12px;margin-bottom:16px;">
        <b>⚠️ ${this.issues.length} / ${this.vision.catalog.length} items need attention</b>
        ${critical ? `<span style="background:#ef4444;color:#fff;padding:2px 8px;border-radius:999px;font-size:11px;margin-left:8px;">${critical} CRITICAL</span>` : ''}
      </div>
      <div style="display:flex;flex-direction:column;gap:12px;">
        ${this.issues.map(({ item, issues }) => `
          <div style="border:1px solid #e5e7eb;border-radius:12px;padding:12px;display:flex;gap:12px;align-items:flex-start;">
            <img src="${this._esc(item.photoUrl || 'icon.png')}" style="width:76px;height:76px;object-fit:contain;background:#f1f5f9;border-radius:8px;flex-shrink:0;">
            <div style="flex:1;min-width:0;">
              <div style="font-weight:700;">${this._esc(item.name || item.id)} <span style="font-weight:400;opacity:0.6;font-size:12px;">${item.mm || '?'}mm • ${this._esc(item.plating)} • ${this._esc(item.shape)}</span></div>
              <div style="margin-top:6px;display:flex;flex-direction:column;gap:6px;">
                ${issues.map(iss => `
                  <div style="font-size:12px;padding:6px 8px;border-radius:6px;background:${iss.severity === 'critical' ? '#fef2f2' : iss.severity === 'high' ? '#fffbeb' : '#f9fafb'};border:1px solid ${iss.severity === 'critical' ? '#fecaca' : iss.severity === 'high' ? '#fde68a' : '#e5e7eb'}">
                    <b>[${this._esc(iss.type)}]</b> ${this._esc(iss.msg)}
                    <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                      ${iss.fix === 'fix_plating' ? `<button type="button" onclick="window._linter.fixPlating('${this._esc(item.id)}','${this._esc(iss.suggested)}')" style="background:#16a34a;color:#fff;border:none;padding:4px 10px;border-radius:6px;cursor:pointer;font-size:11px;font-weight:600;">⚡ Fix → ${this._esc(iss.suggested.toUpperCase())}</button>` : ''}
                      ${iss.fix === 'replace_photo' ? `<label style="background:#2563eb;color:#fff;padding:4px 10px;border-radius:6px;cursor:pointer;font-size:11px;font-weight:600;"><input type="file" accept="image/*" style="display:none;" onchange="window._linter.handlePhotoUpload(event,'${this._esc(item.id)}')">📷 Replace Photo</label>` : ''}
                      ${iss.severity === 'critical' ? `<span style="font-size:10px;opacity:0.6;padding:2px 4px;">L=${item.feat?.metal?.[0]?.toFixed(1) || '?'}</span>` : ''}
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  async fixPlating(docId, correctPlating) {
    try {
      await this.db.collection('products').doc(docId).update({ plating: correctPlating, finish: correctPlating });
      const item = this.vision.catalog.find(x => x.id === docId);
      if (item) item.plating = correctPlating;
      this.vision.trainPlatingModel();
      this.vision.invalidateItem?.(docId);
      this._notify(`Updated plating → ${correctPlating}`, 'success');
      this.runAudit();
    } catch (e) {
      this._notify('Fix failed: ' + e.message, 'error');
    }
  }

  async fixAllColorMismatches() {
    const fixable = this.issues.filter(i => i.issues.some(x => x.fix === 'fix_plating'));
    if (!fixable.length) return;
    try {
      const batch = this.db.batch();
      for (const { item, issues } of fixable) {
        const fix = issues.find(x => x.fix === 'fix_plating');
        if (fix) {
          batch.update(this.db.collection('products').doc(item.id), { plating: fix.suggested, finish: fix.suggested });
          item.plating = fix.suggested;
        }
      }
      await batch.commit();
      this.vision.trainPlatingModel();
      this._notify(`Fixed ${fixable.length} plating mismatch${fixable.length > 1 ? 'es' : ''}`, 'success');
      this.runAudit();
    } catch (e) {
      this._notify('Batch fix failed: ' + e.message, 'error');
    }
  }

  async handlePhotoUpload(event, docId) {
    const file = event.target?.files?.[0];
    if (!file) return;
    this._notify(`Updating photo for item...`, 'info');
    try {
      const photoUrl = (typeof resizeImage === 'function')
        ? await resizeImage(file, 450)
        : await new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(r.result);
            r.onerror = rej;
            r.readAsDataURL(file);
          });

      const feat = await this.vision.indexImage(photoUrl);
      if (!feat) throw new Error('Could not segment buckle — retake on a clean contrasting surface');

      await this.db.collection('products').doc(docId).update({
        photo: photoUrl,
        visionSig_v4_1: feat,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });

      const item = this.vision.catalog.find(x => x.id === docId);
      if (item) { item.photoUrl = photoUrl; item.photo = photoUrl; item.feat = feat; }
      this.vision.trainPlatingModel();
      this._notify('Photo & signature updated!', 'success');
      this.runAudit();
    } catch (e) {
      this._notify('Failed: ' + e.message, 'error');
    }
  }
}

window.CatalogLinter = CatalogLinter;
