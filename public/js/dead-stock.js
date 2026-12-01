/* ── Dead-Stock & Slow-Mover Aging Finder + Verified Statistical Comeback Proof Engine ── */
(function (window) {
  'use strict';

  const DAY_MS = 86400000;
  const esc = (v) => (typeof escapeHtml === 'function')
    ? escapeHtml(v)
    : String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  function toMs(val) {
    if (!val) return 0;
    if (typeof val.toDate === 'function') return val.toDate().getTime();
    if (typeof val.seconds === 'number') return val.seconds * 1000;
    const m = new Date(val).getTime();
    return Number.isFinite(m) ? m : 0;
  }

  function fmtDateShort(ms) {
    if (!ms) return 'Never';
    return new Date(ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
  }

  function istParts(ms) {
    const dt = new Date(ms);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short'
    }).formatToParts(dt);
    const g = (k) => (parts.find(p => p.type === k) || {}).value || '';
    return {
      ms,
      dateKey: `${g('year')}-${g('month')}-${g('day')}`,
      dom: Number(g('day')) || 1,
      weekday: g('weekday')
    };
  }

  // Normalize customer spelling: collapses case, extra spaces, dots/hyphens so M.K. kolkata === MK kolkata
  function canonicalPartyKey(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
  }

  // Tightest circular 6-day window across DISTINCT calendar months AND share of ALL visits
  function bestDomWindowPct(visits) {
    if (!visits || !visits.length) return { pct: 0, visitPct: 0, start: 1, end: 6, monthsHit: 0, totalMonths: 0 };
    const monthDomMap = new Map();
    visits.forEach(v => {
      const ym = v.dateKey.slice(0, 7);
      if (!monthDomMap.has(ym)) monthDomMap.set(ym, new Set());
      monthDomMap.get(ym).add(v.dom);
    });
    const uniqueMonths = Array.from(monthDomMap.values());
    const totalMonths = uniqueMonths.length;
    if (!totalMonths) return { pct: 0, visitPct: 0, start: 1, end: 6, monthsHit: 0, totalMonths: 0 };
    let bestScore = -1, bestMonths = 0, bestVisits = 0, bestStart = 1;
    for (let start = 1; start <= 31; start++) {
      let mHit = 0, vHit = 0;
      for (let i = 0; i < totalMonths; i++) {
        if (Array.from(uniqueMonths[i]).some(dm => ((dm - start + 31) % 31) <= 5)) mHit++;
      }
      for (let i = 0; i < visits.length; i++) {
        if (((visits[i].dom - start + 31) % 31) <= 5) vHit++;
      }
      const score = mHit * 100 + vHit;
      if (score > bestScore) { bestScore = score; bestMonths = mHit; bestVisits = vHit; bestStart = start; }
    }
    const end = ((bestStart - 1 + 5) % 31) + 1;
    return {
      pct: Math.round((bestMonths / totalMonths) * 100),
      visitPct: Math.round((bestVisits / visits.length) * 100),
      start: bestStart,
      end,
      monthsHit: bestMonths,
      totalMonths
    };
  }

  /* ── Shared Cached Firestore Loader (reads full sales + stockLog once per 60s) ── */
  const LedgerData = {
    _cache: null,
    _ts: 0,
    _pending: null,
    invalidate() { this._cache = null; this._ts = 0; },
    async load(force = false) {
      if (typeof db === 'undefined' || typeof auth === 'undefined' || !auth.currentUser) {
        return { products: [], sales: [], stockLog: [] };
      }
      const now = Date.now();
      if (!force && this._cache && (now - this._ts) < 60000) {
        // Keep products live from Articles.items if available
        const prods = (typeof Articles !== 'undefined' && Articles.items?.length) ? Articles.items : this._cache.products;
        return { ...this._cache, products: prods };
      }
      if (this._pending) return this._pending;
      this._pending = (async () => {
        try {
          let products = (typeof Articles !== 'undefined' && Articles.items?.length) ? Articles.items : [];
          const [prodSnap, salesSnap, logSnap] = await Promise.all([
            products.length ? Promise.resolve(null) : db.collection('products').orderBy('name').get(),
            db.collection('sales').orderBy('date', 'desc').get(),
            db.collection('stockLog').orderBy('date', 'desc').limit(800).get()
          ]);
          if (prodSnap) {
            products = [];
            prodSnap.forEach(d => products.push({ ...d.data(), id: d.id }));
          }
          const sales = [];
          salesSnap.forEach(d => sales.push({ ...d.data(), id: d.id }));
          const stockLog = [];
          logSnap.forEach(d => stockLog.push({ ...d.data(), id: d.id }));
          this._cache = { products, sales, stockLog };
          this._ts = Date.now();
          return this._cache;
        } catch (err) {
          console.warn('[LedgerData] load error:', err);
          return this._cache || { products: [], sales: [], stockLog: [] };
        } finally {
          this._pending = null;
        }
      })();
      return this._pending;
    }
  };

  /* ── Statistical Comeback Proof Engine ── */
  const ComebackProofEngine = {
    _parties: [],
    _byKey: new Map(),
    _checkedAutoPopup: false,

    analyze(sales) {
      const nowMs = Date.now();
      const rawMap = new Map();

      (sales || []).forEach(s => {
        const rawCust = (s.customer || '').trim();
        if (!rawCust) return;
        const ms = toMs(s.date);
        if (!ms) return;
        const key = canonicalPartyKey(rawCust);
        if (!key) return;
        const ist = istParts(ms);

        if (!rawMap.has(key)) {
          rawMap.set(key, {
            key,
            aliases: new Set(),
            phone: '',
            visitsMap: new Map(),
            itemsMap: new Map(),
            billCount: 0,
            lastMs: 0
          });
        }
        const entry = rawMap.get(key);
        entry.billCount++;
        entry.aliases.add(rawCust);
        if (!entry.phone && s.phone) entry.phone = String(s.phone).trim();
        if (ms > entry.lastMs) entry.lastMs = ms;

        if (!entry.visitsMap.has(ist.dateKey)) {
          entry.visitsMap.set(ist.dateKey, {
            dateKey: ist.dateKey,
            dom: ist.dom,
            weekday: ist.weekday,
            ms,
            totalPcs: 0,
            items: []
          });
        }
        const v = entry.visitsMap.get(ist.dateKey);
        (s.items || []).forEach(it => {
          const pcs = Number(it.pcsDispatched || it.qty || 0);
          if (pcs <= 0) return;
          v.totalPcs += pcs;
          const label = (it.name || 'Item').trim();
          const unit = (it.unit && it.unit !== 'pcs') ? it.unit : 'pcs';
          v.items.push({ productId: it.productId || '', name: label, qty: Number(it.qty) || pcs, unit, pcs });

          const iKey = `${label.toLowerCase()}::${unit}`;
          if (!entry.itemsMap.has(iKey)) {
            entry.itemsMap.set(iKey, {
              productId: it.productId || '',
              name: label,
              unit,
              visits: new Set(),
              qtys: [],
              pcsList: []
            });
          }
          const im = entry.itemsMap.get(iKey);
          if (!im.productId && it.productId) im.productId = it.productId;
          im.visits.add(ist.dateKey);
          im.qtys.push(Number(it.qty) || pcs);
          im.pcsList.push(pcs);
        });
      });

      const list = [];
      const byKey = new Map();

      rawMap.forEach(entry => {
        const visits = Array.from(entry.visitsMap.values()).sort((a, b) => a.ms - b.ms);
        const visitDays = visits.length;
        const gaps = [];
        for (let i = 1; i < visitDays; i++) {
          gaps.push(Math.max(1, Math.round((visits[i].ms - visits[i - 1].ms) / DAY_MS)));
        }

        const meanGap = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null;
        const sortedGaps = gaps.slice().sort((a, b) => a - b);
        const medianGap = gaps.length ? sortedGaps[Math.floor(sortedGaps.length / 2)] : null;
        const sdGap = gaps.length > 1
          ? Math.sqrt(gaps.reduce((s, g) => s + Math.pow(g - meanGap, 2), 0) / (gaps.length - 1))
          : null;
        const cvGap = (meanGap && sdGap !== null) ? (sdGap / meanGap) : null;

        const domArc = bestDomWindowPct(visits);

        const wdCounts = {};
        visits.forEach(v => { wdCounts[v.weekday] = (wdCounts[v.weekday] || 0) + 1; });
        const topWd = Object.entries(wdCounts).sort((a, b) => b[1] - a[1])[0] || ['—', 0];
        const topWdPct = visitDays ? Math.round((topWd[1] / visitDays) * 100) : 0;

        const lastVisit = visits[visits.length - 1];
        const daysSinceLast = Math.max(0, Math.round((nowMs - lastVisit.ms) / DAY_MS));

        // Per-item statistical repeat proof
        const itemStats = Array.from(entry.itemsMap.values()).map(im => {
          const n = im.qtys.length;
          const meanPcs = im.pcsList.reduce((a, b) => a + b, 0) / n;
          const meanQty = im.qtys.reduce((a, b) => a + b, 0) / n;
          const sdQty = n > 1 ? Math.sqrt(im.qtys.reduce((s, q) => s + Math.pow(q - meanQty, 2), 0) / (n - 1)) : 0;
          const cvQty = meanQty > 0 ? sdQty / meanQty : 0;
          const qtyFreq = {};
          im.qtys.forEach(q => { qtyFreq[q] = (qtyFreq[q] || 0) + 1; });
          const [modeQtyStr, modeCount] = Object.entries(qtyFreq).sort((a, b) => b[1] - a[1])[0];
          const modeQty = Number(modeQtyStr);
          const modePct = Math.round((modeCount / n) * 100);
          const visitPct = Math.round((im.visits.size / visitDays) * 100);

          const hasQtyProof = im.visits.size >= 3 && (modePct >= 60 || cvQty <= 0.25);
          return {
            productId: im.productId,
            name: im.name,
            unit: im.unit,
            visitCount: im.visits.size,
            visitPct,
            orderCount: n,
            modeQty,
            modeCount,
            modePct,
            meanPcs: Math.round(meanPcs),
            cvQty: Number(cvQty.toFixed(2)),
            qtysHistory: im.qtys.slice(-8),
            hasQtyProof
          };
        }).sort((a, b) => (b.visitCount - a.visitCount) || (b.modePct - a.modePct));

        const provenItems = itemStats.filter(x => x.hasQtyProof);

        // STRICT STATISTICAL DATE PROOF CRITERIA (Zero False Claims!)
        const maxGap = gaps.length ? Math.max(...gaps) : 999;
        const tightCadenceProof = visitDays >= 4 && cvGap !== null && cvGap <= 0.35 && sdGap !== null && sdGap <= 5.0;
        const fixedDomProof = visitDays >= 4 && domArc.totalMonths >= 3 && domArc.monthsHit >= 3 && domArc.pct >= 75 && domArc.visitPct >= 75 && maxGap <= 38;
        const fixedWeekdayProof = visitDays >= 4 && topWdPct >= 75 && maxGap <= 21;
        const activeHighFreqProof = visitDays >= 8 && medianGap !== null && medianGap <= 5 && daysSinceLast <= 21;
        const verifiedDate = tightCadenceProof || fixedDomProof || fixedWeekdayProof || activeHighFreqProof;
        const verifiedItem = provenItems.length > 0;

        let proofTier = 'insufficient';
        let proofBadge = 'No Date Proof';
        let proofReason = '';
        if (verifiedDate && verifiedItem) {
          proofTier = 'full';
          proofBadge = '✅ Verified Date + Item Proof';
          proofReason = tightCadenceProof
            ? `Returns reliably every ~${meanGap.toFixed(1)}d (±${sdGap.toFixed(1)}d, CV ${cvGap.toFixed(2)}) and repeats ${provenItems[0].name} × ${provenItems[0].modeQty} ${provenItems[0].unit}.`
            : fixedDomProof
            ? `${domArc.visitPct}% of ${visitDays} visits across ${domArc.totalMonths} consecutive months hit day ${domArc.start}–${domArc.end}, ordering ${provenItems[0].name}.`
            : fixedWeekdayProof
            ? `${topWdPct}% of ${visitDays} visits land on ${topWd[0]}s (max gap ${maxGap}d), ordering ${provenItems[0].name}.`
            : `High-frequency active buyer (${visitDays} visits, median ${medianGap}d) repeating ${provenItems[0].name}.`;
        } else if (verifiedDate) {
          proofTier = 'date_only';
          proofBadge = '📅 Verified Date Proof';
          proofReason = tightCadenceProof
            ? `Consistent interval ~${meanGap.toFixed(1)}d (SD ${sdGap.toFixed(1)}d, CV ${cvGap.toFixed(2)}), though SKU mix varies.`
            : fixedDomProof
            ? `${domArc.visitPct}% of ${visitDays} visits hit day ${domArc.start}–${domArc.end} of month.`
            : `${topWdPct}% of visits occur on ${topWd[0]}s.`;
        } else if (verifiedItem) {
          proofTier = 'item_only';
          proofBadge = '🧪 Item/Qty Proof Only';
          proofReason = visitDays < 4
            ? `Repeats ${provenItems[0].name} × ${provenItems[0].modeQty} ${provenItems[0].unit} (${provenItems[0].modeCount}/${provenItems[0].orderCount}x), but needs ≥4 visits for date proof (has ${visitDays}).`
            : `Repeats ${provenItems[0].name} × ${provenItems[0].modeQty} ${provenItems[0].unit} (${provenItems[0].modeCount}/${provenItems[0].orderCount}x), but return dates vary widely (gaps ${Math.min(...gaps)}–${maxGap}d, CV ${cvGap.toFixed(2)}).`;
        } else {
          proofTier = 'none';
          proofBadge = visitDays >= 3 ? '⚠️ Irregular Dates' : 'Limited History';
          proofReason = visitDays < 4
            ? `Only ${visitDays} visit date${visitDays === 1 ? '' : 's'} recorded — minimum 4 needed to prove a calendar/cadence rule.`
            : `Gaps range from ${Math.min(...gaps)}d to ${maxGap}d (SD ${sdGap.toFixed(1)}d, CV ${cvGap.toFixed(2)}) with varied items.`;
        }

        // Next predicted date check ONLY when verifiedDate === true AND party is still active
        let nextDueMs = null, dueStatus = 'none', isDuePopupWindow = false;
        const stillActive = meanGap ? daysSinceLast <= Math.max(40, meanGap * 1.8) : false;
        if (verifiedDate && meanGap && stillActive) {
          if (fixedDomProof && !tightCadenceProof) {
            const todayDom = istParts(nowMs).dom;
            const dFromStart = (todayDom - domArc.start + 31) % 31;
            const dToStart = (domArc.start - todayDom + 31) % 31;
            isDuePopupWindow = dFromStart <= 5 || dToStart <= 2;
            dueStatus = isDuePopupWindow ? 'due_window' : 'waiting';
          } else {
            nextDueMs = lastVisit.ms + Math.round(meanGap * DAY_MS);
            const diffDays = Math.round((nowMs - nextDueMs) / DAY_MS);
            if (diffDays >= -2 && diffDays <= 4) {
              dueStatus = 'due_window';
              isDuePopupWindow = true;
            } else if (diffDays > 4) {
              dueStatus = 'overdue';
            } else {
              dueStatus = 'in_cycle';
            }
          }
        }

        const primaryName = Array.from(entry.aliases)[0];
        const obj = {
          key: entry.key,
          name: primaryName,
          aliases: Array.from(entry.aliases),
          phone: entry.phone,
          visitDays,
          billCount: entry.billCount,
          visits,
          gaps,
          meanGap: meanGap !== null ? Number(meanGap.toFixed(1)) : null,
          medianGap,
          sdGap: sdGap !== null ? Number(sdGap.toFixed(1)) : null,
          cvGap: cvGap !== null ? Number(cvGap.toFixed(2)) : null,
          domArc,
          topWeekday: { day: topWd[0], count: topWd[1], pct: topWdPct },
          lastVisit,
          daysSinceLast,
          itemStats,
          provenItems,
          verifiedDate,
          verifiedItem,
          proofTier,
          proofBadge,
          proofReason,
          nextDueMs,
          dueStatus,
          isDuePopupWindow
        };
        list.push(obj);
        byKey.set(entry.key, obj);
      });

      const rankWeight = { full: 0, date_only: 1, item_only: 2, none: 3 };
      list.sort((a, b) => (rankWeight[a.proofTier] - rankWeight[b.proofTier]) || (b.visitDays - a.visitDays));

      this._parties = list;
      this._byKey = byKey;
      return list;
    },

    findProof(nameOrKey) {
      if (!nameOrKey) return null;
      return this._byKey.get(nameOrKey) || this._byKey.get(canonicalPartyKey(nameOrKey)) || null;
    },

    _sideSlides: [],
    _sideIdx: 0,
    _shownThisLogin: false,

    resetLoginPopup() {
      this._shownThisLogin = false;
      this.closeSidePopup();
    },

    _findStockLeftForParty(p, products) {
      const list = products || [];
      const topItem = p.provenItems[0] || p.itemStats[0];
      if (!topItem) {
        const total = list.reduce((s, x) => s + (Number(x.stock) || 0), 0);
        return { itemName: 'Warehouse Stock', pcsLeft: total, fmtLeft: total + ' pcs', expectedPcs: 0, expectedTxt: `${p.visitDays} past orders`, matchType: 'catalog', low: total <= 10 };
      }

      // 1. Direct active SKU match by productId or exact name
      const exact = list.find(x => x.id === topItem.productId || (x.name || '').trim().toLowerCase() === topItem.name.trim().toLowerCase());
      const expectedPcs = topItem.modeQty ? (topItem.meanPcs || topItem.modeQty) : 0;
      const expectedTxt = `Usually ${topItem.modeQty} ${topItem.unit}`;

      if (exact) {
        const stockPcs = Number(exact.stock) || 0;
        const fmt = typeof formatStock === 'function' ? formatStock(stockPcs, exact.unit, exact.pcsPerUnit) : `${stockPcs} pcs`;
        return {
          itemName: exact.name,
          pcsLeft: stockPcs,
          fmtLeft: `${fmt} left`,
          expectedPcs,
          expectedTxt,
          matchType: 'exact',
          low: stockPcs < Math.max(expectedPcs, exact.minStock || 5)
        };
      }

      // 2. Match by strap size mm in current active warehouse catalog (e.g. "35mm")
      const mmMatch = topItem.name.match(/(\d+(?:\.\d+)?)\s*mm/i);
      if (mmMatch) {
        const targetMm = Number(mmMatch[1]);
        const sameMm = list.filter(x => {
          const m = parseFloat(x.sizeMm || x.size || '');
          return Math.abs(m - targetMm) < 0.45 || (x.name || '').toLowerCase().includes(targetMm + 'mm');
        });
        if (sameMm.length) {
          const sumPcs = sameMm.reduce((s, x) => s + (Number(x.stock) || 0), 0);
          return {
            itemName: `${topItem.name} (${sameMm.length} × ${targetMm}mm active SKUs)`,
            pcsLeft: sumPcs,
            fmtLeft: `${sumPcs} pcs left`,
            expectedPcs,
            expectedTxt,
            matchType: 'size',
            low: sumPcs < expectedPcs
          };
        }
      }

      // 3. Past historical SKU with zero matching active catalog item
      return {
        itemName: topItem.name,
        pcsLeft: 0,
        fmtLeft: '0 left (old SKU)',
        expectedPcs,
        expectedTxt,
        matchType: 'none',
        low: true
      };
    },

    buildSideAlerts(products, sales) {
      const parties = this.analyze(sales);
      const slides = [];
      const usedKeys = new Set();

      // Priority 1: Strictly Verified Expected Comebacks in Due Window
      parties.filter(p => p.verifiedDate && p.isDuePopupWindow).slice(0, 2).forEach(p => {
        usedKeys.add(p.key);
        const st = this._findStockLeftForParty(p, products);
        slides.push({
          kind: 'verified',
          dotCls: '',
          kicker: '🔔 Verified Comeback Soon',
          headline: `${p.name} coming soon (~${p.meanGap || '?'}d cycle)`,
          sub: `${p.visitDays} past visits · ${p.daysSinceLast}d since last dispatch`,
          stock: st,
          partyKey: p.key,
          ctaPage: null
        });
      });

      // Priority 2: Recent Active Buyers (last 14 days, e.g. latest real customer dispatch + exact stock left!)
      parties.filter(p => !usedKeys.has(p.key) && p.daysSinceLast <= 14).slice(0, 2).forEach(p => {
        usedKeys.add(p.key);
        const st = this._findStockLeftForParty(p, products);
        const lastPcs = p.lastVisit ? p.lastVisit.totalPcs : st.expectedPcs;
        slides.push({
          kind: 'recent',
          dotCls: 'info',
          kicker: '📦 Active Buyer · Stock Watch',
          headline: `${p.name} ordered ${p.daysSinceLast === 0 ? 'today' : p.daysSinceLast + 'd ago'} (${lastPcs} pcs)`,
          sub: p.provenItems.length ? p.proofBadge : `${p.visitDays} dispatch date${p.visitDays > 1 ? 's' : ''} in ledger`,
          stock: st,
          partyKey: p.key,
          ctaPage: null
        });
      });

      // Priority 3: Verified Item/Qty Repeat Buyers whose size or SKU exists in warehouse
      parties.filter(p => !usedKeys.has(p.key) && p.verifiedItem).slice(0, 2).forEach(p => {
        usedKeys.add(p.key);
        const st = this._findStockLeftForParty(p, products);
        slides.push({
          kind: 'habit',
          dotCls: 'warn',
          kicker: `🧪 Proven Habit · ${p.visitDays} Visits`,
          headline: `${p.name} repeats exact qty`,
          sub: `Last order: ${p.lastVisit.dateKey} (${p.daysSinceLast}d ago)`,
          stock: st,
          partyKey: p.key,
          ctaPage: null
        });
      });

      // Priority 4: Summary slide of Dead / Untouched Stock in warehouse
      const activeUntouched = (products || []).filter(pr => (Number(pr.stock) || 0) > 0);
      if (activeUntouched.length) {
        const outIds = new Set();
        (sales || []).forEach(s => (s.items || []).forEach(i => { if (i.productId) outIds.add(i.productId); }));
        const untouched = activeUntouched.filter(pr => !outIds.has(pr.id));
        if (untouched.length) {
          const idlePcs = untouched.reduce((s, x) => s + (Number(x.stock) || 0), 0);
          slides.push({
            kind: 'dead',
            dotCls: 'warn',
            kicker: '🧊 Slow / Untouched Stock Alert',
            headline: `${untouched.length} articles have 0 dispatches`,
            sub: `${idlePcs.toLocaleString('en-IN')} pcs sitting idle — match buyers to clear`,
            stock: {
              itemName: 'Untouched Warehouse Inventory',
              pcsLeft: idlePcs,
              fmtLeft: `${idlePcs} pcs idle`,
              expectedPcs: 0,
              expectedTxt: `${untouched.length} SKUs ready to push`,
              matchType: 'size',
              low: true
            },
            partyKey: null,
            ctaPage: 'dead-stock'
          });
        }
      }

      this._sideSlides = slides;
      this._sideIdx = 0;
      return slides;
    },

    async showLoginSidePopup(forceOnLogin = false) {
      if (typeof auth === 'undefined' || !auth.currentUser) return;
      if (this._shownThisLogin && !forceOnLogin) return;
      this._shownThisLogin = true;

      const { products, sales } = await LedgerData.load(false);
      const slides = this.buildSideAlerts(products, sales);
      if (!slides.length) return;
      this._renderSidePopup();
    },

    checkAutoPopup() {
      return this.showLoginSidePopup(false);
    },

    nextSideSlide() {
      if (!this._sideSlides.length) return;
      this._sideIdx = (this._sideIdx + 1) % this._sideSlides.length;
      this._renderSidePopup();
    },

    prevSideSlide() {
      if (!this._sideSlides.length) return;
      this._sideIdx = (this._sideIdx - 1 + this._sideSlides.length) % this._sideSlides.length;
      this._renderSidePopup();
    },

    closeSidePopup() {
      const el = document.getElementById('cb-side-popup');
      if (el) el.classList.remove('show');
    },

    _renderSidePopup() {
      if (!this._sideSlides.length) return;
      let box = document.getElementById('cb-side-popup');
      if (!box) {
        box = document.createElement('aside');
        box.id = 'cb-side-popup';
        box.className = 'cb-side-popup';
        box.setAttribute('aria-live', 'polite');
        box.setAttribute('aria-label', 'Party and stock summary alert');
        document.body.appendChild(box);
      }
      const sl = this._sideSlides[this._sideIdx] || this._sideSlides[0];
      const st = sl.stock;
      const pillCls = st.matchType === 'none' || st.low ? 'low' : (st.matchType === 'exact' ? 'ok' : 'match');
      const countTxt = `${this._sideIdx + 1}/${this._sideSlides.length}`;

      box.innerHTML = `
        <div class="cb-side-head">
          <div class="cb-side-title-wrap">
            <span class="cb-side-dot ${esc(sl.dotCls)}"></span>
            <span class="cb-side-kicker">${esc(sl.kicker)}</span>
          </div>
          <div class="cb-side-nav">
            ${this._sideSlides.length > 1 ? `
              <button type="button" class="cb-side-nav-btn" onclick="ComebackProofEngine.prevSideSlide()" aria-label="Previous alert">‹</button>
              <span class="cb-side-counter">${countTxt}</span>
              <button type="button" class="cb-side-nav-btn" onclick="ComebackProofEngine.nextSideSlide()" aria-label="Next alert">›</button>
            ` : ''}
            <button type="button" class="cb-side-nav-btn" onclick="ComebackProofEngine.closeSidePopup()" aria-label="Close popup">✕</button>
          </div>
        </div>
        <div class="cb-side-body">
          <div class="cb-side-party">${esc(sl.headline)}</div>
          <div class="cb-side-sub">${esc(sl.sub)}</div>
          <div class="cb-side-stock-box">
            <div class="cb-side-item-col">
              <div class="cb-side-item-name" title="${esc(st.itemName)}">${esc(st.itemName)}</div>
              <div class="cb-side-item-need">${esc(st.expectedTxt)}</div>
            </div>
            <div class="cb-side-qty-pill ${pillCls}">${esc(st.fmtLeft)}</div>
          </div>
          <div class="cb-side-actions">
            ${sl.partyKey ? `
              <button type="button" class="btn btn-gold" onclick="ComebackProofEngine.closeSidePopup();ComebackProofEngine.prefillDispatch('${esc(sl.partyKey)}')"><span class="material-icons-round" style="font-size:15px">local_shipping</span>Pre-Fill</button>
              <button type="button" class="btn btn-outline" onclick="ComebackProofEngine.openProofModal('${esc(sl.partyKey)}')"><span class="material-icons-round" style="font-size:15px">fact_check</span>Proof</button>
              <button type="button" class="btn btn-outline" onclick="ComebackProofEngine.whatsappPartyOffer('${esc(sl.partyKey)}')"><span class="material-icons-round" style="font-size:15px">chat</span>Msg</button>
            ` : `
              <button type="button" class="btn btn-gold" onclick="ComebackProofEngine.closeSidePopup();navigate('${esc(sl.ctaPage || 'dead-stock')}')"><span class="material-icons-round" style="font-size:15px">hourglass_empty</span>Open Dead Stock Finder</button>
            `}
          </div>
        </div>
      `;

      requestAnimationFrame(() => box.classList.add('show'));
    },

    dismissPopup24h(key) {
      this.closeSidePopup();
      if (typeof closeModal === 'function') closeModal();
    },

    showVerifiedComebackPopup(p) {
      if (!p || typeof openModal !== 'function') return;
      const topProven = p.provenItems.slice(0, 4);
      const recentRows = p.visits.slice(-6).reverse().map((v, idx, arr) => {
        const nextOlder = arr[idx + 1];
        const gap = nextOlder ? Math.round((v.ms - nextOlder.ms) / DAY_MS) + 'd' : '—';
        const itemsTxt = v.items.slice(0, 3).map(it => `${esc(it.name)} × ${it.qty} ${esc(it.unit)}`).join(', ') + (v.items.length > 3 ? ` +${v.items.length - 3}` : '');
        return `<tr><td><strong>${esc(v.dateKey)}</strong></td><td>${gap}</td><td>${itemsTxt}</td><td><strong>${v.totalPcs} pcs</strong></td></tr>`;
      }).join('');

      openModal(`
        <div class="modal-header" style="background:linear-gradient(135deg,#064e3b,#059669);color:#fff;">
          <div>
            <div style="font-size:.7rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;opacity:.9">🔔 VERIFIED COMEBACK ALERT</div>
            <h3 style="margin:2px 0 0;color:#fff">${esc(p.name)}</h3>
          </div>
          <button class="modal-close" style="color:#fff" onclick="closeModal()" aria-label="Close">
            <span class="material-icons-round">close</span>
          </button>
        </div>
        <div class="modal-body">
          <div class="proof-callout proof-callout-success">
            <strong>${esc(p.proofBadge)}</strong>
            <p>${esc(p.proofReason)}</p>
          </div>
          ${topProven.length ? `
            <div style="margin-bottom:14px">
              <div class="proof-subhead">Verified Expected Articles &amp; Quantities</div>
              <div class="proof-chips-list">
                ${topProven.map(it => `<span class="proof-item-chip">📦 <strong>${esc(it.name)}</strong> · Mode ${it.modeQty} ${esc(it.unit)} (${it.modeCount}/${it.orderCount}x)</span>`).join('')}
              </div>
            </div>` : ''}
          <div class="proof-subhead">Historical Proof Ledger (Recent Visits)</div>
          <div class="table-scroll-wrap">
            <table class="data-table"><thead><tr><th>Date</th><th>Gap</th><th>Dispatched Items</th><th>Total</th></tr></thead><tbody>${recentRows}</tbody></table>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px">
            <button type="button" class="btn btn-gold" style="flex:1;min-width:160px" onclick="ComebackProofEngine.prefillDispatch('${esc(p.key)}')"><span class="material-icons-round">local_shipping</span>Pre-Fill Dispatch</button>
            <button type="button" class="btn btn-outline" style="flex:1;min-width:140px" onclick="ComebackProofEngine.openProofModal('${esc(p.key)}')"><span class="material-icons-round">fact_check</span>Full Statistical Proof</button>
            <button type="button" class="btn btn-outline" onclick="ComebackProofEngine.dismissPopup24h('${esc(p.key)}')">Snooze 24h</button>
          </div>
        </div>
      `);
    },

    openProofModal(partyKey) {
      const p = this.findProof(partyKey);
      if (!p || typeof openModal !== 'function') return toast('No proof record found for this party', 'warning');

      const aliasText = p.aliases.length > 1 ? `Merged aliases in ledger: ${p.aliases.map(esc).join(', ')}` : 'Single canonical party name in ledger';
      const toneClass = p.verifiedDate ? 'proof-callout-success' : (p.verifiedItem ? 'proof-callout-warn' : 'proof-callout-muted');

      const itemRows = p.itemStats.slice(0, 8).map(it => `
        <tr>
          <td><strong>${esc(it.name)}</strong><br><small style="color:var(--text-muted)">Qtys: [${it.qtysHistory.join(', ')}] ${esc(it.unit)}</small></td>
          <td>${it.visitCount}/${p.visitDays} (${it.visitPct}%)</td>
          <td><strong>${it.modeQty} ${esc(it.unit)}</strong> <small>(${it.modeCount}/${it.orderCount}x)</small></td>
          <td>${it.hasQtyProof ? '<span style="color:var(--success);font-weight:700">✅ Proven</span>' : '<span style="color:var(--text-muted)">Varied</span>'}</td>
        </tr>`).join('');

      const visitRows = p.visits.slice(-10).reverse().map((v, idx, arr) => {
        const nextOlder = arr[idx + 1];
        const gap = nextOlder ? Math.round((v.ms - nextOlder.ms) / DAY_MS) + 'd' : '—';
        return `<tr>
          <td><strong>${esc(v.dateKey)}</strong> <small style="color:var(--text-muted)">(${esc(v.weekday)})</small></td>
          <td>${gap}</td>
          <td>${v.items.slice(0, 3).map(it => `${esc(it.name)} × ${it.qty}`).join(', ')}${v.items.length > 3 ? ` +${v.items.length - 3}` : ''}</td>
          <td><strong>${v.totalPcs} pcs</strong></td>
        </tr>`;
      }).join('');

      openModal(`
        <div class="modal-header">
          <div>
            <h3>📊 Comeback Proof — ${esc(p.name)}</h3>
            <div style="font-size:.75rem;color:var(--text-muted);margin-top:2px">${aliasText}</div>
          </div>
          <button class="modal-close" onclick="closeModal()" aria-label="Close"><span class="material-icons-round">close</span></button>
        </div>
        <div class="modal-body">
          <div class="proof-callout ${toneClass}">
            <div style="font-weight:800;font-size:.9rem;margin-bottom:4px">${esc(p.proofBadge)}</div>
            <div style="font-size:.82rem;line-height:1.45">${esc(p.proofReason)}</div>
          </div>

          <div class="proof-stats-grid">
            <div class="proof-stat-box"><span>Unique Visit Days</span><strong>${p.visitDays} (${p.billCount} bills)</strong></div>
            <div class="proof-stat-box"><span>Interval Mean / Median</span><strong>${p.meanGap !== null ? `${p.meanGap}d / ${p.medianGap}d` : 'Need ≥2 visits'}</strong></div>
            <div class="proof-stat-box"><span>Timing Consistency (CV)</span><strong>${p.cvGap !== null ? `${p.cvGap} (SD ${p.sdGap}d)` : '—'}</strong><small>${p.verifiedDate ? 'Strict ≤ 0.35 passed' : 'Target ≤ 0.35 for clockwork proof'}</small></div>
            <div class="proof-stat-box"><span>Calendar Arc (${p.domArc.start}–${p.domArc.end})</span><strong>${p.domArc.pct}% of visits</strong><small>Top weekday: ${esc(p.topWeekday.day)} (${p.topWeekday.pct}%)</small></div>
          </div>

          <div class="proof-subhead" style="margin-top:14px">Per-Article Repeatability &amp; Carton Qty Consistency</div>
          <div class="table-scroll-wrap">
            <table class="data-table"><thead><tr><th>Article &amp; Qty Sequence</th><th>Visits</th><th>Mode Qty</th><th>Qty Proof</th></tr></thead><tbody>${itemRows || '<tr><td colspan="4">No item breakdown</td></tr>'}</tbody></table>
          </div>

          <div class="proof-subhead" style="margin-top:16px">Recent Chronological Visit Dates (${Math.min(10, p.visits.length)} shown of ${p.visitDays})</div>
          <div class="table-scroll-wrap">
            <table class="data-table"><thead><tr><th>IST Date</th><th>Gap</th><th>Items</th><th>Total</th></tr></thead><tbody>${visitRows}</tbody></table>
          </div>

          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px">
            <button type="button" class="btn btn-gold" style="flex:1" onclick="ComebackProofEngine.prefillDispatch('${esc(p.key)}')"><span class="material-icons-round">local_shipping</span>Pre-Fill Party &amp; Items in Dispatch</button>
            <button type="button" class="btn btn-outline" onclick="ComebackProofEngine.whatsappPartyOffer('${esc(p.key)}')"><span class="material-icons-round">chat</span>WhatsApp Check-In</button>
          </div>
        </div>
      `);
    },

    prefillDispatch(partyKey) {
      const p = this.findProof(partyKey);
      if (!p) return;
      if (typeof closeModal === 'function') closeModal();
      if (typeof navigate === 'function') navigate('new-sale');
      setTimeout(() => {
        const nameEl = document.getElementById('cust-name');
        const phoneEl = document.getElementById('cust-phone');
        if (nameEl) nameEl.value = p.name;
        if (phoneEl && p.phone) phoneEl.value = p.phone;
        let added = 0;
        if (typeof Sales !== 'undefined' && typeof Articles !== 'undefined') {
          p.provenItems.forEach(pi => {
            const match = Articles.items.find(a => a.id === pi.productId || (a.name || '').toLowerCase() === pi.name.toLowerCase());
            if (match && (match.stock || 0) > 0) {
              Sales.addToCart(match.id, Math.max(1, pi.modeQty || 1));
              added++;
            }
          });
        }
        toast(added > 0 ? `Pre-filled ${p.name} + ${added} proven item(s) into Dispatch` : `Selected party ${p.name} — add in-stock items to dispatch`, 'success');
      }, 120);
    },

    whatsappPartyOffer(partyKey, suggestedSkuName = '') {
      const p = this.findProof(partyKey);
      if (!p) return;
      const lines = [
        `Namaste ${p.name} ji!`,
        '',
        suggestedSkuName
          ? `Fresh stock is ready at the shop for *${suggestedSkuName}* — matches the size/finish you regularly order.`
          : `Checking in ahead of your usual dispatch cycle!`,
        ...(p.provenItems.slice(0, 3).map(it => `• ${it.name} (~${it.modeQty} ${it.unit})`)),
        '',
        'Let us know if we should pack a parcel for you today. — *Real Madrid / Thrutle*'
      ];
      const cleanPhone = (p.phone || '').replace(/[^0-9]/g, '');
      const url = cleanPhone.length >= 10
        ? `https://wa.me/${cleanPhone.length === 10 ? '91' + cleanPhone : cleanPhone}?text=${encodeURIComponent(lines.join('\n'))}`
        : `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  /* ── Dead-Stock & Slow-Mover Aging Analyzer ── */
  const DeadStock = {
    _filter: 'all',
    _rows: [],
    _historicalDead: [],
    _showHistorical: false,

    setFilter(bucket, el) {
      this._filter = bucket;
      document.querySelectorAll('#ds-filter-chips .chip').forEach(c => c.classList.remove('active'));
      if (el) el.classList.add('active');
      this.render();
    },

    toggleHistorical() {
      this._showHistorical = !this._showHistorical;
      this.render();
    },

    async load(force = false) {
      const listEl = document.getElementById('ds-products-list');
      if (listEl && typeof showLoading === 'function') showLoading(listEl);

      const { products, sales, stockLog } = await LedgerData.load(force);
      const parties = ComebackProofEngine.analyze(sales);
      const nowMs = Date.now();

      // Index outbound dispatches per product ID & normalized name
      const prodOut = new Map();
      const histSkuOut = new Map();
      sales.forEach(s => {
        const ms = toMs(s.date);
        const cust = (s.customer || '').trim();
        (s.items || []).forEach(it => {
          const pcs = Number(it.pcsDispatched || it.qty || 0);
          if (pcs <= 0) return;
          if (it.productId) {
            const cur = prodOut.get(it.productId) || { lastMs: 0, countAll: 0, count30: 0, count90: 0, pcsAll: 0, pcs90: 0, buyers: new Set() };
            cur.countAll++;
            cur.pcsAll += pcs;
            if (ms > cur.lastMs) cur.lastMs = ms;
            if ((nowMs - ms) <= 30 * DAY_MS) cur.count30++;
            if ((nowMs - ms) <= 90 * DAY_MS) { cur.count90++; cur.pcs90 += pcs; }
            if (cust) cur.buyers.add(cust);
            prodOut.set(it.productId, cur);
          }
          const hKey = (it.name || '').trim().toLowerCase();
          if (hKey) {
            const h = histSkuOut.get(hKey) || { name: (it.name || '').trim(), lastMs: 0, count: 0, totalPcs: 0, buyers: new Set() };
            h.count++;
            h.totalPcs += pcs;
            if (ms > h.lastMs) h.lastMs = ms;
            if (cust) h.buyers.add(cust);
            histSkuOut.set(hKey, h);
          }
        });
      });

      // Index stock-in dates per product from stockLog
      const prodStockIn = new Map();
      stockLog.forEach(l => {
        if (!l.productId) return;
        const ms = toMs(l.date);
        const cur = prodStockIn.get(l.productId) || { firstAddMs: Infinity, lastAddMs: 0 };
        if (l.type === 'add' && ms) {
          if (ms < cur.firstAddMs) cur.firstAddMs = ms;
          if (ms > cur.lastAddMs) cur.lastAddMs = ms;
        }
        prodStockIn.set(l.productId, cur);
      });

      // Evaluate every active catalog item in products
      const rows = (products || []).map(p => {
        const stockPcs = Number(p.stock) || 0;
        const out = prodOut.get(p.id) || { lastMs: 0, countAll: 0, count30: 0, count90: 0, pcsAll: 0, pcs90: 0, buyers: new Set() };
        const logInfo = prodStockIn.get(p.id);
        const createdMs = toMs(p.createdAt) || (logInfo && Number.isFinite(logInfo.firstAddMs) ? logInfo.firstAddMs : 0) || toMs(p.updatedAt);

        const daysSinceOut = out.lastMs ? Math.max(0, Math.round((nowMs - out.lastMs) / DAY_MS)) : null;
        const ageDays = createdMs ? Math.max(0, Math.round((nowMs - createdMs) / DAY_MS)) : 0;
        const effectiveIdleDays = daysSinceOut !== null ? daysSinceOut : ageDays;
        const turnover90 = Math.round((out.pcs90 / Math.max(1, stockPcs + out.pcs90)) * 100);

        let bucket = 'active';
        let bucketLabel = 'Healthy Rotation';
        if (stockPcs <= 0) {
          bucket = 'empty';
          bucketLabel = 'Zero Stock';
        } else if ((daysSinceOut !== null && daysSinceOut >= 60) || (daysSinceOut === null && ageDays >= 45)) {
          bucket = 'dead';
          bucketLabel = daysSinceOut === null ? `Zero Sales (${ageDays}d held)` : `Dead Stock (${daysSinceOut}d idle)`;
        } else if ((daysSinceOut !== null && daysSinceOut >= 30) || (daysSinceOut === null && ageDays >= 20)) {
          bucket = 'aging';
          bucketLabel = `Aging (${effectiveIdleDays}d idle)`;
        } else if (out.count90 <= 2 || turnover90 < 15) {
          bucket = 'slow';
          bucketLabel = `Slow-Mover (${out.count90} order${out.count90 === 1 ? '' : 's'}/90d)`;
        }

        // Match potential buyers from party sales history using size mm / shape / finish tokens
        const tokens = [];
        const mmMatch = String(p.sizeMm || p.size || p.name || '').match(/(\d+(?:\.\d+)?)\s*mm/i);
        if (mmMatch) tokens.push(mmMatch[1] + 'mm');
        ['black', 'nickel', 'chrome', 'gold', 'rose', 'roller', 'cut', 'oval', 'square', 'd-buckle'].forEach(t => {
          if ((p.name || '').toLowerCase().includes(t) || (p.color || '').toLowerCase().includes(t) || (p.plating || '').toLowerCase().includes(t)) {
            tokens.push(t);
          }
        });

        const matchedBuyers = [];
        if (tokens.length) {
          parties.forEach(pt => {
            let hits = 0;
            pt.itemStats.forEach(it => {
              const nm = it.name.toLowerCase();
              const matchedToks = tokens.filter(tk => nm.includes(tk)).length;
              if (matchedToks > 0) hits += matchedToks * it.orderCount;
            });
            if (hits > 0) matchedBuyers.push({ key: pt.key, name: pt.name, phone: pt.phone, score: hits, visits: pt.visitDays });
          });
          matchedBuyers.sort((a, b) => b.score - a.score);
        }

        return {
          p,
          stockPcs,
          stockFmt: typeof formatStock === 'function' ? formatStock(stockPcs, p.unit, p.pcsPerUnit) : `${stockPcs} pcs`,
          lastOutMs: out.lastMs,
          createdMs,
          daysSinceOut,
          ageDays,
          effectiveIdleDays,
          countAll: out.countAll,
          count90: out.count90,
          pcsAll: out.pcsAll,
          pcs90: out.pcs90,
          turnover90,
          bucket,
          bucketLabel,
          matchedBuyers: matchedBuyers.slice(0, 3)
        };
      });

      const bucketOrder = { dead: 0, aging: 1, slow: 2, active: 3, empty: 4 };
      rows.sort((a, b) => (bucketOrder[a.bucket] - bucketOrder[b.bucket]) || (b.effectiveIdleDays - a.effectiveIdleDays) || (b.stockPcs - a.stockPcs));
      this._rows = rows;

      // Historical ledger SKUs (formerly active items in sales no longer in products)
      const activeNames = new Set(products.map(p => (p.name || '').trim().toLowerCase()));
      this._historicalDead = Array.from(histSkuOut.values())
        .filter(h => !activeNames.has(h.name.toLowerCase()) && (nowMs - h.lastMs) >= 45 * DAY_MS)
        .map(h => ({ ...h, idleDays: Math.round((nowMs - h.lastMs) / DAY_MS), buyerCount: h.buyers.size }))
        .sort((a, b) => b.totalPcs - a.totalPcs)
        .slice(0, 20);

      this.render();
    },

    render() {
      const deadRows = this._rows.filter(r => r.bucket === 'dead');
      const agingRows = this._rows.filter(r => r.bucket === 'aging');
      const slowRows = this._rows.filter(r => r.bucket === 'slow');
      const frozenPcs = [...deadRows, ...agingRows].reduce((s, r) => s + r.stockPcs, 0);

      const elDead = document.getElementById('ds-kpi-dead');
      const elAging = document.getElementById('ds-kpi-aging');
      const elSlow = document.getElementById('ds-kpi-slow');
      const elFrozen = document.getElementById('ds-kpi-frozen');
      if (elDead) elDead.textContent = deadRows.length;
      if (elAging) elAging.textContent = agingRows.length;
      if (elSlow) elSlow.textContent = slowRows.length;
      if (elFrozen) elFrozen.textContent = frozenPcs + ' pcs';

      // Proof summary bar
      const proofEl = document.getElementById('ds-proof-summary');
      if (proofEl) {
        const parties = ComebackProofEngine._parties;
        const verifiedDate = parties.filter(p => p.verifiedDate);
        const verifiedItem = parties.filter(p => p.verifiedItem);
        const recurrent = parties.filter(p => p.visitDays >= 3).slice(0, 12);

        proofEl.innerHTML = `
          <div class="proof-callout ${verifiedDate.length ? 'proof-callout-success' : 'proof-callout-warn'}" style="margin-bottom:14px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
              <div>
                <strong>🔍 Deep Ledger Comeback Proof Audit (${parties.length} total parties scanned):</strong>
                <div style="font-size:.82rem;margin-top:3px">
                  • <strong>${verifiedDate.length}</strong> part${verifiedDate.length === 1 ? 'y passes' : 'ies pass'} strict Date/Cadence Proof (CV ≤ 0.35 or ≥75% fixed monthly date) — auto-popup triggers only when proven parties enter their due window.<br>
                  • <strong>${verifiedItem.length}</strong> part${verifiedItem.length === 1 ? 'y passes' : 'ies pass'} strict <strong>Repeat Article + Carton Qty Proof</strong> (exact same item &amp; pcs repeated ≥3 times).
                </div>
              </div>
              <span class="proof-badge ${verifiedDate.length ? 'good' : 'muted'}">${verifiedDate.length ? `${verifiedDate.length} Auto-Popup Armed` : 'Strict Gate: 0 False Popups'}</span>
            </div>
          </div>
          ${recurrent.length ? `
            <div class="table-scroll-wrap">
              <table class="data-table">
                <thead><tr><th>Party Name (Normalized)</th><th>Visits</th><th>Cadence / Gaps</th><th>Repeat Item &amp; Qty Proof</th><th>Status</th><th>Proof</th></tr></thead>
                <tbody>
                  ${recurrent.map(p => {
                    const topIt = p.provenItems[0] || p.itemStats[0];
                    const itemSummary = topIt ? `${esc(topIt.name)} · Mode ${topIt.modeQty} ${esc(topIt.unit)} (${topIt.visitCount}/${p.visitDays}x)` : 'Varied mix';
                    return `<tr>
                      <td><strong>${esc(p.name)}</strong>${p.aliases.length > 1 ? `<br><small style="color:var(--text-muted)">${p.aliases.length} spellings merged</small>` : ''}</td>
                      <td>${p.visitDays}d (${p.billCount} bills)</td>
                      <td>${p.meanGap ? `~${p.meanGap}d (SD ${p.sdGap}d, CV ${p.cvGap})` : '—'}<br><small style="color:var(--text-muted)">Last: ${esc(p.lastVisit.dateKey)} (${p.daysSinceLast}d ago)</small></td>
                      <td style="font-size:.8rem">${itemSummary}</td>
                      <td><span class="proof-badge ${p.verifiedDate ? 'good' : (p.verifiedItem ? 'warn' : 'muted')}">${esc(p.proofBadge)}</span></td>
                      <td><button type="button" class="btn btn-sm btn-outline" onclick="ComebackProofEngine.openProofModal('${esc(p.key)}')"><span class="material-icons-round" style="font-size:15px">fact_check</span>View Proof</button></td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>` : '<p style="color:var(--text-muted);font-size:.85rem">No parties with ≥3 visit dates recorded yet.</p>'}
        `;
      }

      // Render aging cards
      const search = (document.getElementById('ds-search')?.value || '').trim().toLowerCase();
      const filtered = this._rows.filter(r => {
        if (this._filter !== 'all' && r.bucket !== this._filter) return false;
        if (this._filter === 'all' && r.bucket === 'empty') return false;
        if (!search) return true;
        return (r.p.name || '').toLowerCase().includes(search) ||
               (r.p.size || '').toLowerCase().includes(search) ||
               (r.p.color || '').toLowerCase().includes(search) ||
               (r.p.sku || '').toLowerCase().includes(search);
      });

      const listEl = document.getElementById('ds-products-list');
      if (listEl) {
        if (!filtered.length) {
          listEl.innerHTML = '<div class="empty-state"><span class="material-icons-round">inventory_2</span><p>No items match this aging filter.</p></div>';
        } else {
          listEl.innerHTML = filtered.map(r => {
            const p = r.p;
            const photo = p.photo && (p.photo.startsWith('data:image/') || p.photo.startsWith('https://'))
              ? `<img src="${p.photo}" alt="${esc(p.name)}" class="ds-thumb" loading="lazy">`
              : `<div class="ds-thumb ds-thumb-empty"><span class="material-icons-round">style</span></div>`;
            const badgeCls = r.bucket === 'dead' ? 'aging-dead' : r.bucket === 'aging' ? 'aging-warn' : r.bucket === 'slow' ? 'aging-slow' : 'aging-active';
            const buyersHtml = r.matchedBuyers.length
              ? r.matchedBuyers.map(b => `<button type="button" class="ds-buyer-chip" onclick="ComebackProofEngine.whatsappPartyOffer('${esc(b.key)}','${esc(p.name)}')" title="WhatsApp clearance offer to ${esc(b.name)}">💬 ${esc(b.name)} (${b.visits} visits)</button>`).join('')
              : '<span style="font-size:.76rem;color:var(--text-muted)">No exact mm/finish match in past buyer ledger yet</span>';

            return `
              <div class="ds-item-card">
                <div class="ds-item-left">
                  ${photo}
                  <div class="ds-item-info">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                      <strong>${esc(p.name)}</strong>
                      <span class="aging-badge ${badgeCls}">${esc(r.bucketLabel)}</span>
                    </div>
                    <div class="ds-item-meta">
                      ${p.size ? `Size: ${esc(p.size)} · ` : ''}${p.color ? esc(p.color) + ' · ' : ''}Stock: <strong>${esc(r.stockFmt)}</strong> · Last Out: <strong>${r.lastOutMs ? fmtDateShort(r.lastOutMs) : 'Never Sold'}</strong> (Added ${r.createdMs ? fmtDateShort(r.createdMs) : '—'})
                    </div>
                    <div class="ds-buyers-row">
                      <span style="font-size:.72rem;font-weight:700;color:var(--text-muted);text-transform:uppercase">Potential Buyers:</span>
                      ${buyersHtml}
                    </div>
                  </div>
                </div>
                <div class="ds-item-actions">
                  <button type="button" class="btn btn-sm btn-outline" onclick="Articles.openHistory('${esc(p.id)}')"><span class="material-icons-round" style="font-size:15px">history</span>History</button>
                  <button type="button" class="btn btn-sm btn-gold" onclick="Sales.addToCart('${esc(p.id)}',1);navigate('new-sale')"><span class="material-icons-round" style="font-size:15px">local_shipping</span>Dispatch</button>
                </div>
              </div>`;
          }).join('');
        }
      }

      // Render historical stopped SKUs
      const histEl = document.getElementById('ds-historical-list');
      if (histEl) {
        if (!this._showHistorical) {
          histEl.innerHTML = `<button type="button" class="btn btn-sm btn-outline" onclick="DeadStock.toggleHistorical()"><span class="material-icons-round" style="font-size:16px">expand_more</span>Show ${this._historicalDead.length} Past Ledger SKUs Stopped Selling (45+ days idle)</button>`;
        } else {
          histEl.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
              <strong style="font-size:.85rem">Past Ledger SKUs Not Dispatched Recently (45+ days idle)</strong>
              <button type="button" class="btn btn-sm btn-outline" onclick="DeadStock.toggleHistorical()">Hide</button>
            </div>
            <div class="table-scroll-wrap">
              <table class="data-table"><thead><tr><th>Past SKU Name</th><th>Orders</th><th>Historical Pcs Sold</th><th>Buyers</th><th>Last Dispatched</th><th>Idle</th></tr></thead><tbody>
                ${this._historicalDead.map(h => `<tr><td><strong>${esc(h.name)}</strong></td><td>${h.count}</td><td>${h.totalPcs.toLocaleString('en-IN')} pcs</td><td>${h.buyerCount}</td><td>${fmtDateShort(h.lastMs)}</td><td><span class="aging-badge aging-dead">${h.idleDays}d idle</span></td></tr>`).join('')}
              </tbody></table>
            </div>`;
        }
      }
    },

    exportCSV() {
      if (!this._rows.length) return toast('No aging data loaded yet', 'warning');
      const headers = ['Article', 'Type', 'Size', 'Color', 'Stock Pcs', 'Display Stock', 'Bucket', 'Idle Days', '90d Orders', '90d Pcs Out', 'Last Dispatch', 'Suggested Buyers'];
      const rows = this._rows.filter(r => r.bucket !== 'empty').map(r => [
        r.p.name || '', r.p.type || '', r.p.size || '', r.p.color || '',
        r.stockPcs, r.stockFmt, r.bucketLabel, r.effectiveIdleDays,
        r.count90, r.pcs90, r.lastOutMs ? fmtDateShort(r.lastOutMs) : 'Never',
        r.matchedBuyers.map(b => b.name).join(' / ')
      ]);
      if (typeof downloadCSV === 'function') downloadCSV('dead_stock_aging_report.csv', headers, rows);
    },

    printReport() {
      if (!this._rows.length) return toast('No aging data to print', 'warning');
      let html = `<table><thead><tr><th>Article</th><th>Stock</th><th>Status</th><th>Idle Days</th><th>Last Sold</th><th>Buyer Leads</th></tr></thead><tbody>`;
      this._rows.filter(r => r.bucket !== 'empty').forEach(r => {
        html += `<tr><td><strong>${esc(r.p.name || '')}</strong></td><td>${esc(r.stockFmt)}</td><td>${esc(r.bucketLabel)}</td><td>${r.effectiveIdleDays}d</td><td>${r.lastOutMs ? fmtDateShort(r.lastOutMs) : 'Never'}</td><td>${esc(r.matchedBuyers.map(b => b.name).join(', ') || '—')}</td></tr>`;
      });
      html += '</tbody></table>';
      if (typeof printContent === 'function') printContent('Dead-Stock & Slow-Mover Report — Real Madrid', html, 'Stock Aging & Buyer Recovery Audit');
    }
  };

  window.LedgerData = LedgerData;
  window.ComebackProofEngine = ComebackProofEngine;
  window.DeadStock = DeadStock;
})(window);
