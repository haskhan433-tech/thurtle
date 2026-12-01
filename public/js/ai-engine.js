// ── UNITEDIQ AI STOCK VELOCITY & REORDER RADAR ENGINE (Live Firestore Edition) ──
(function () {
  const esc = (v) => (typeof escapeHtml === 'function')
    ? escapeHtml(v)
    : String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  let INVENTORY_DATA = [];
  let PARTIES_DATA = [];
  let _salesDocsCache = null;
  let _lastSyncTs = 0;
  let _syncPromise = null;

  let currentMultiplier = 1.0;
  let activeFilter = 'all';
  let currentPartyFilter = 'all';
  let pendingOrderArticle = null;
  let selectedParty = null;

  // AI Brain Lab State
  let activeLabPartyId = '';
  let labElapsedDays = 0;
  let labWarehouseStock = 0;
  let labZScore = 1.96;
  let calculatedReorderQty = 50;

  function toTsMs(val) {
    if (!val) return 0;
    if (typeof val.toDate === 'function') return val.toDate().getTime();
    if (typeof val.seconds === 'number') return val.seconds * 1000;
    const ms = new Date(val).getTime();
    return Number.isFinite(ms) ? ms : 0;
  }

  function erf(x) {
    const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
    const sign = x >= 0 ? 1 : -1;
    x = Math.abs(x);
    const t = 1.0 / (1.0 + p * x);
    const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
    return sign * y;
  }

  function normalCDF(x, mean, std) {
    const safeStd = Math.max(0.5, std || 1);
    return 0.5 * (1 + erf((x - mean) / (safeStd * Math.sqrt(2))));
  }

  async function syncFromFirestore(force = false) {
    if (typeof db === 'undefined' || typeof auth === 'undefined' || !auth.currentUser) return false;
    const now = Date.now();
    if (!force && _salesDocsCache && (now - _lastSyncTs) < 60000 && INVENTORY_DATA.length) {
      return true;
    }
    if (_syncPromise) return _syncPromise;

    _syncPromise = (async () => {
      try {
        let products = (typeof Articles !== 'undefined' && Articles.items && Articles.items.length) ? Articles.items : [];
        let sales = [];

        if (typeof window.LedgerData !== 'undefined' && window.LedgerData.load) {
          const data = await window.LedgerData.load(force);
          if (!products.length) products = data.products || [];
          sales = data.sales || [];
        } else {
          if (!products.length) {
            const pSnap = await db.collection('products').orderBy('name').get();
            products = [];
            pSnap.forEach(d => products.push({ ...d.data(), id: d.id }));
          }
          const salesSnap = await db.collection('sales').orderBy('date', 'desc').get();
          salesSnap.forEach(d => sales.push({ ...d.data(), id: d.id }));
        }

        if (typeof window.ComebackProofEngine !== 'undefined' && window.ComebackProofEngine.analyze) {
          window.ComebackProofEngine.analyze(sales);
        }

        _salesDocsCache = sales;
        _lastSyncTs = Date.now();

        buildLiveDatasets(products, sales);
        return true;
      } catch (err) {
        console.warn('[AIEngine] Live sync warning:', err);
        return false;
      } finally {
        _syncPromise = null;
      }
    })();

    return _syncPromise;
  }

  function buildLiveDatasets(products, sales) {
    const nowMs = Date.now();
    const dayMs = 86400000;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayStartMs = todayStart.getTime();

    // Map productId -> 7-day sales array [d-6 ... today] & 30-day total & party demand
    const prodBuckets7d = new Map();
    const prodTotal30d = new Map();
    const partyMap = new Map();

    products.forEach(p => {
      prodBuckets7d.set(p.id, [0, 0, 0, 0, 0, 0, 0]);
      prodTotal30d.set(p.id, 0);
    });

    sales.forEach(s => {
      const sMs = toTsMs(s.date);
      if (!sMs) return;
      const dt = new Date(sMs);
      dt.setHours(0, 0, 0, 0);
      const dayDiff = Math.floor((todayStartMs - dt.getTime()) / dayMs);

      const sItems = s.items || [];
      let orderTotalPcs = 0;

      sItems.forEach(it => {
        const pid = it.productId;
        const pcs = Number(it.pcsDispatched || it.qty || 0);
        if (pcs <= 0) return;
        orderTotalPcs += pcs;
        if (pid) {
          if (dayDiff >= 0 && dayDiff < 7) {
            const arr = prodBuckets7d.get(pid) || [0, 0, 0, 0, 0, 0, 0];
            arr[6 - dayDiff] += pcs;
            prodBuckets7d.set(pid, arr);
          }
          if (dayDiff >= 0 && dayDiff < 30) {
            prodTotal30d.set(pid, (prodTotal30d.get(pid) || 0) + pcs);
          }
        }
      });

      const custRaw = (s.customer || '').trim();
      if (custRaw && orderTotalPcs > 0) {
        const key = custRaw.toLowerCase();
        if (!partyMap.has(key)) {
          partyMap.set(key, {
            key,
            name: custRaw,
            phone: (s.phone || '').trim(),
            orders: [],
            skuTotals: new Map()
          });
        }
        const entry = partyMap.get(key);
        if (!entry.phone && s.phone) entry.phone = String(s.phone).trim();
        entry.orders.push({ ms: sMs, totalPcs: orderTotalPcs });
        sItems.forEach(it => {
          const pcs = Number(it.pcsDispatched || it.qty || 0);
          if (pcs <= 0) return;
          const sid = it.productId || it.name;
          if (!entry.skuTotals.has(sid)) {
            entry.skuTotals.set(sid, { id: it.productId || '', name: it.name || 'Item', totalPcs: 0, count: 0 });
          }
          const st = entry.skuTotals.get(sid);
          st.totalPcs += pcs;
          st.count += 1;
        });
      }
    });

    INVENTORY_DATA = products.map(p => {
      const cat = p.type === 'belt' ? 'Belts' : p.type === 'buckle' ? 'Buckles' : 'Accessories';
      const icon = p.type === 'belt' ? 'style' : p.type === 'buckle' ? 'hardware' : 'redeem';
      const rawSales7d = prodBuckets7d.get(p.id) || [0, 0, 0, 0, 0, 0, 0];
      const descParts = [];
      if (p.size) descParts.push(`Size ${p.size}`);
      if (p.color) descParts.push(p.color);
      if (p.sku) descParts.push(p.sku);
      if (p.unit && p.unit !== 'pcs') descParts.push(`${p.unit} (${p.pcsPerUnit || 1} pcs)`);

      return {
        id: p.id,
        name: p.name || 'Unnamed Article',
        desc: descParts.join(' · ') || cat,
        cat,
        icon,
        stock: Number(p.stock) || 0,
        minStock: Number(p.minStock) || 5,
        unit: p.unit || 'pcs',
        pcsPerUnit: Number(p.pcsPerUnit) || 1,
        rawSales7d,
        total30d: prodTotal30d.get(p.id) || 0,
        leadTimeDays: 4,
        supplierPhone: '',
        supplierName: 'Factory / Workshop'
      };
    });

    // Build real Parties Dataset sorted by urgency/recency
    const builtParties = [];
    let partyIdx = 1;
    partyMap.forEach(entry => {
      entry.orders.sort((a, b) => a.ms - b.ms);
      const nOrders = entry.orders.length;
      const lastOrder = entry.orders[nOrders - 1];
      const daysSinceLast = Math.max(0, Math.round((nowMs - lastOrder.ms) / dayMs));

      const intervals = [];
      for (let i = 1; i < nOrders; i++) {
        const diff = Math.max(1, Math.round((entry.orders[i].ms - entry.orders[i - 1].ms) / dayMs));
        intervals.push(diff);
      }
      const effectiveIntervals = intervals.length ? intervals : [14];
      const meanCycleDays = effectiveIntervals.reduce((a, b) => a + b, 0) / effectiveIntervals.length;
      const variance = effectiveIntervals.length > 1
        ? effectiveIntervals.reduce((a, b) => a + Math.pow(b - meanCycleDays, 2), 0) / (effectiveIntervals.length - 1)
        : Math.pow(Math.max(2, meanCycleDays * 0.18), 2);
      const stdDevDays = Math.sqrt(variance);

      const expectedQty = Math.round(entry.orders.reduce((s, o) => s + o.totalPcs, 0) / nOrders);
      const skuList = Array.from(entry.skuTotals.values()).sort((a, b) => b.totalPcs - a.totalPcs);
      const topSku = skuList[0] || { id: INVENTORY_DATA[0]?.id || '', name: 'Assorted', totalPcs: expectedQty, count: 1 };
      const topSkuAvgOrder = Math.max(1, Math.round(topSku.totalPcs / Math.max(1, topSku.count)));

      let status = 'in_cycle';
      if (daysSinceLast > meanCycleDays + 3) status = 'overdue';
      else if (daysSinceLast >= meanCycleDays - 0.5) status = 'due_today';
      else if (daysSinceLast >= meanCycleDays - 3) status = 'due_soon';

      const pastLedger = entry.orders.slice(-4).map((o, idx, arr) => {
        const prevIdx = nOrders - arr.length + idx - 1;
        const interval = prevIdx >= 0 ? Math.max(1, Math.round((o.ms - entry.orders[prevIdx].ms) / dayMs)) : '—';
        const dStr = new Date(o.ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
        return { date: dStr, qty: o.totalPcs, interval };
      });

      const targetProd = INVENTORY_DATA.find(x => x.id === topSku.id);
      const stockAlert = targetProd
        ? (targetProd.stock < topSkuAvgOrder
          ? `⚠️ Shortfall risk: Current stock (${targetProd.stock} pcs) is below this party's avg order of ${topSkuAvgOrder} pcs.`
          : `🟢 Ready: ${targetProd.stock} pcs in stock vs ~${topSkuAvgOrder} pcs avg order.`)
        : 'ℹ️ Track stock levels ahead of next dispatch.';

      builtParties.push({
        id: 'party-' + (partyIdx++),
        name: entry.name,
        city: 'Active Party',
        contact: entry.phone || 'Dispatch History',
        phone: entry.phone,
        rawIntervals: effectiveIntervals,
        meanCycleDays: Number(meanCycleDays.toFixed(1)),
        stdDevDays: Number(stdDevDays.toFixed(2)),
        daysSinceLast,
        status,
        orderCount: nOrders,
        expectedQty,
        topSkuId: topSku.id,
        topSkuDemand: topSkuAvgOrder,
        topSkuName: topSku.name,
        regularItems: skuList.slice(0, 3).map(s => `${s.name} (~${Math.max(1, Math.round(s.totalPcs / s.count))} pcs)`),
        skuBreakdown: skuList,
        pastLedger,
        stockAlert
      });
    });

    const priorityRank = { due_today: 0, due_soon: 1, overdue: 2, in_cycle: 3 };
    builtParties.sort((a, b) => (priorityRank[a.status] - priorityRank[b.status]) || (b.expectedQty - a.expectedQty));
    PARTIES_DATA = builtParties.slice(0, 12);

    if (PARTIES_DATA.length && !PARTIES_DATA.some(p => p.id === activeLabPartyId)) {
      activeLabPartyId = PARTIES_DATA[0].id;
    }
  }

  function calculateQuantitativeMetrics(item, multiplier = 1.0) {
    const alpha = 0.38;
    const sales = item.rawSales7d.map(s => s * multiplier);

    let ewma = sales[0];
    for (let i = 1; i < sales.length; i++) {
      ewma = (alpha * sales[i]) + ((1 - alpha) * ewma);
    }
    // Blend 30-day average floor if 7-day window was quiet but item moved in last 30 days
    const avg30 = ((item.total30d || 0) / 30) * multiplier;
    if (ewma < avg30 * 0.5) ewma = avg30;

    const n = sales.length;
    const mean = sales.reduce((a, b) => a + b, 0) / n;
    const variance = sales.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / Math.max(1, n - 1);
    const stdDev = Math.sqrt(variance);

    const firstHalf = (sales[0] + sales[1] + sales[2] + sales[3]) / 4;
    const lastHalf = (sales[4] + sales[5] + sales[6]) / 3;
    const surgePercent = firstHalf > 0 ? Math.round(((lastHalf - firstHalf) / firstHalf) * 100) : (lastHalf > 0 ? 100 : 0);

    const daysLeft = ewma > 0.1 ? (item.stock / ewma) : 999;
    const Z = 1.96;
    const leadTime = item.leadTimeDays || 4;
    const safetyStock = Math.max(item.minStock || 5, Math.ceil(Z * stdDev * Math.sqrt(leadTime)));
    const cycleDemand = Math.ceil(ewma * 30);
    const optimalReorder = Math.max(20, (cycleDemand + safetyStock) - item.stock);

    let status = 'healthy';
    if (item.stock <= (item.minStock || 5) && ewma > 0) status = 'critical';
    else if (ewma <= 0.15 && item.stock > (item.minStock || 5)) status = 'stagnant';
    else if (daysLeft <= 4) status = 'critical';
    else if (daysLeft <= 7) status = 'warning';

    const runoutDate = new Date();
    runoutDate.setDate(runoutDate.getDate() + Math.min(365, Math.floor(daysLeft)));
    const dateString = daysLeft >= 365 ? '365d+' : runoutDate.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });

    return {
      rawSales: sales,
      arithmeticMean: mean.toFixed(2),
      ewmaVelocity: ewma.toFixed(2),
      stdDev: stdDev.toFixed(2),
      safetyStock,
      surgePercent,
      daysLeft: daysLeft >= 365 ? '365+' : daysLeft.toFixed(1),
      daysNum: daysLeft,
      status,
      reorderQty: Math.max(10, Math.round(optimalReorder / 10) * 10),
      runoutDate: dateString
    };
  }

  function renderDashboardBanner() {
    const badge = document.getElementById('dash-ai-badge');
    const sub = document.getElementById('dash-ai-subtext');
    if (!badge && !sub) return;

    if (!INVENTORY_DATA.length) {
      if (badge) badge.textContent = 'Live Scan Ready';
      if (sub) sub.textContent = 'Add articles & dispatches to see automated velocity, runout alerts & reorder forecasts.';
      return;
    }

    let criticalCount = 0;
    let warningCount = 0;
    let urgentItem = null;
    let minDays = Infinity;

    INVENTORY_DATA.forEach(item => {
      const m = calculateQuantitativeMetrics(item, 1.0);
      if (m.status === 'critical') criticalCount++;
      else if (m.status === 'warning') warningCount++;
      if ((m.status === 'critical' || m.status === 'warning') && m.daysNum < minDays) {
        minDays = m.daysNum;
        urgentItem = { item, m };
      }
    });

    const dueParties = PARTIES_DATA.filter(p => p.status === 'due_today' || p.status === 'due_soon').length;

    if (badge) {
      if (criticalCount > 0) badge.textContent = `${criticalCount} SKU${criticalCount > 1 ? 's' : ''} Critical`;
      else if (warningCount > 0) badge.textContent = `${warningCount} SKU${warningCount > 1 ? 's' : ''} Low Soon`;
      else badge.textContent = 'Stock Levels Healthy';
    }
    if (sub) {
      if (urgentItem) {
        sub.textContent = `${urgentItem.item.name} (~${urgentItem.m.daysLeft}d left at ${urgentItem.m.ewmaVelocity} pcs/d)${dueParties ? ` · ${dueParties} party due soon` : ''}`;
      } else if (dueParties) {
        sub.textContent = `${dueParties} regular part${dueParties > 1 ? 'ies are' : 'y is'} nearing reorder cycle · Stock buffer looks solid.`;
      } else {
        sub.textContent = `Tracking ${INVENTORY_DATA.length} live SKUs across recent dispatches — click to inspect velocity.`;
      }
    }
  }

  function renderAll() {
    renderKPIs();
    renderAlerts();
    renderParties();
    renderCollisionRadar();
    renderTable();
    updateBrainLabCalculations();
    renderDashboardBanner();
  }

  function renderKPIs() {
    let criticalCount = 0;
    let shortfallPcs = 0;
    let fastestItem = INVENTORY_DATA[0] || null;
    let maxVelocity = -1;

    INVENTORY_DATA.forEach(item => {
      const m = calculateQuantitativeMetrics(item, currentMultiplier);
      if (m.status === 'critical') {
        criticalCount++;
        shortfallPcs += Math.max(0, Math.ceil(parseFloat(m.ewmaVelocity) * 3) - item.stock);
      }
      const vNum = parseFloat(m.ewmaVelocity);
      if (vNum > maxVelocity) {
        maxVelocity = vNum;
        fastestItem = item;
      }
    });

    const kpiCrit = document.getElementById('kpi-critical-count');
    const kpiRev = document.getElementById('kpi-critical-revenue');
    const kpiSurgeVal = document.getElementById('kpi-surge-val');
    const kpiSurgeName = document.getElementById('kpi-surge-name');
    const kpiDue = document.getElementById('kpi-due-parties');
    const kpiOver = document.getElementById('kpi-overdue-val');

    if (kpiCrit) kpiCrit.textContent = `${criticalCount} SKU${criticalCount === 1 ? '' : 's'}`;
    if (kpiRev) kpiRev.textContent = shortfallPcs > 0
      ? `~${shortfallPcs} pcs projected gap (< 72h)`
      : (criticalCount ? 'Below min stock / < 4d buffer' : 'All tracked SKUs within safe buffer');

    if (fastestItem) {
      const fastestM = calculateQuantitativeMetrics(fastestItem, currentMultiplier);
      if (kpiSurgeVal) kpiSurgeVal.textContent = `${Math.max(0, maxVelocity).toFixed(1)} pcs/d`;
      if (kpiSurgeName) kpiSurgeName.textContent = `${fastestItem.name} (${fastestM.surgePercent >= 0 ? '+' : ''}${fastestM.surgePercent}% trend)`;
    } else {
      if (kpiSurgeVal) kpiSurgeVal.textContent = '0.0 pcs/d';
      if (kpiSurgeName) kpiSurgeName.textContent = 'No dispatches yet';
    }

    const dueParties = PARTIES_DATA.filter(p => p.status === 'due_today' || p.status === 'due_soon').length;
    const overdueParties = PARTIES_DATA.filter(p => p.status === 'overdue').length;
    if (kpiDue) kpiDue.textContent = `${dueParties} Part${dueParties === 1 ? 'y' : 'ies'}`;
    if (kpiOver) kpiOver.textContent = `${overdueParties} Part${overdueParties === 1 ? 'y' : 'ies'}`;
  }

  function renderAlerts() {
    const container = document.getElementById('alerts-feed');
    if (!container) return;
    container.innerHTML = '';

    const alertItems = INVENTORY_DATA.filter(item => {
      const m = calculateQuantitativeMetrics(item, currentMultiplier);
      if (activeFilter === 'critical') return m.status === 'critical';
      if (activeFilter === 'warning') return m.status === 'warning';
      if (activeFilter === 'surge') return m.surgePercent >= 20 && m.daysNum < 365;
      return m.status === 'critical' || m.status === 'warning';
    });

    if (alertItems.length === 0) {
      container.innerHTML = '<div style="background:#fff;padding:24px;border-radius:12px;text-align:center;color:var(--text-muted);border:1px solid var(--border-subtle);">No articles matching this alert filter under current dispatch speed.</div>';
      return;
    }

    alertItems.forEach(item => {
      const m = calculateQuantitativeMetrics(item, currentMultiplier);
      const isCritical = m.status === 'critical';
      const row = document.createElement('div');
      row.className = 'alert-row' + (isCritical ? '' : ' warning-row');
      row.innerHTML = `
        <div class="alert-main">
          <div class="article-avatar"><span class="material-icons-round">${esc(item.icon)}</span></div>
          <div class="article-details">
            <h4>${esc(item.name)}</h4>
            <span>${esc(item.desc)}</span>
          </div>
        </div>
        <div class="alert-metrics">
          <div class="metric-item"><span class="metric-label">Current Stock</span><span class="metric-val ${isCritical ? 'danger' : 'warning'}">${item.stock} pcs</span></div>
          <div class="metric-item"><span class="metric-label">Daily Velocity</span><span class="metric-val">🔥 ${m.ewmaVelocity} pcs/d</span></div>
          <div class="metric-item"><span class="metric-label">Depletion Timeline</span><span class="metric-val ${isCritical ? 'danger' : 'warning'}">${m.daysNum < 365 ? `Runs out in ${m.daysLeft}d (${m.runoutDate})` : 'Low velocity'}</span></div>
          <div class="metric-item"><span class="metric-label">Safety Buffer</span><span class="metric-val emerald">${m.safetyStock} pcs buffer</span></div>
        </div>
        <div class="action-btn-group">
          <button class="btn-wa-order" onclick="openWaModal('${esc(item.id)}')">
            <span class="material-icons-round" style="font-size:16px">local_shipping</span>
            Factory PO (${m.reorderQty} pcs)
          </button>
        </div>`;
      container.appendChild(row);
    });
  }

  function renderParties() {
    const container = document.getElementById('party-cards-container');
    if (!container) return;
    container.innerHTML = '';

    const filtered = PARTIES_DATA.filter(p => currentPartyFilter === 'all' || p.status === currentPartyFilter);
    if (!filtered.length) {
      container.innerHTML = '<div style="grid-column:1/-1;background:#fff;padding:24px;border-radius:12px;text-align:center;color:var(--text-muted);border:1px solid var(--border-subtle);">No party dispatches match this filter yet. Record dispatches to unlock party reorder forecasting.</div>';
      return;
    }

    filtered.forEach(p => {
      const percent = Math.min(100, Math.round((p.daysSinceLast / Math.max(1, p.meanCycleDays)) * 100));
      let badgeHtml = '';
      let barColor = 'green';
      let timingText = '';

      if (p.status === 'due_today') {
        badgeHtml = '<span class="party-status-badge badge-red">🔴 Expected Today</span>';
        barColor = 'red';
        timingText = `${p.daysSinceLast}d elapsed · Due window`;
      } else if (p.status === 'due_soon') {
        const daysLeft = Math.max(0, Math.round(p.meanCycleDays - p.daysSinceLast));
        badgeHtml = `<span class="party-status-badge badge-amber">🟡 Due in ~${daysLeft}d</span>`;
        barColor = 'amber';
        timingText = `Cycle ${percent}% elapsed`;
      } else if (p.status === 'overdue') {
        const over = Math.max(1, Math.round(p.daysSinceLast - p.meanCycleDays));
        badgeHtml = `<span class="party-status-badge badge-overdue">⚠️ ${over}d Overdue</span>`;
        barColor = 'red';
        timingText = `${over}d past ~${p.meanCycleDays}d cycle`;
      } else {
        const daysLeft = Math.max(1, Math.round(p.meanCycleDays - p.daysSinceLast));
        badgeHtml = '<span class="party-status-badge badge-green">🟢 In Cycle</span>';
        barColor = 'green';
        timingText = `Next order in ~${daysLeft}d`;
      }

      const card = document.createElement('div');
      card.className = `party-card ${p.status === 'due_today' ? 'due-today' : p.status === 'due_soon' ? 'due-soon' : ''}`;
      card.innerHTML = `
        <div>
          <div class="party-head">
            <div class="party-brand">
              <div class="party-avatar">${esc(p.name.charAt(0).toUpperCase())}</div>
              <div class="party-name">
                <h4>${esc(p.name)}</h4>
                <span><span class="material-icons-round" style="font-size:14px">receipt_long</span>${p.orderCount} dispatch${p.orderCount > 1 ? 'es' : ''}${p.phone ? ' • ' + esc(p.phone) : ''}</span>
              </div>
            </div>
            <div>${badgeHtml}</div>
          </div>

          <div class="cycle-meter-wrap" style="margin-top:14px;">
            <div class="cycle-labels">
              <span style="font-weight:700;color:var(--text-main);">Order Cadence: Every ~${p.meanCycleDays}d</span>
              <span style="color:var(--text-muted);font-family:var(--font-mono);font-weight:700">${timingText}</span>
            </div>
            <div class="cycle-bar-bg"><div class="cycle-bar-fill ${barColor}" style="width:${percent}%"></div></div>
          </div>

          <div style="margin-top:14px;">
            <div style="font-size:0.75rem;font-weight:700;color:var(--text-muted);text-transform:uppercase;margin-bottom:6px;">
              Usual Dispatch Mix (~${p.expectedQty} pcs avg):
            </div>
            <div class="party-items-taglist">
              ${p.regularItems.map(item => `<span class="item-pill highlight">${esc(item)}</span>`).join('')}
            </div>
          </div>

          <div style="margin-top:12px;">
            <div style="font-size:0.72rem;font-weight:700;color:var(--text-muted);text-transform:uppercase;margin-bottom:5px;">Recent Dispatches & Intervals:</div>
            <div style="display:flex;gap:4px;flex-wrap:wrap;">
              ${p.pastLedger.map(o => `<span style="font-family:var(--font-mono);font-size:0.72rem;background:#f1f5f9;color:var(--text-secondary);padding:2px 7px;border-radius:5px;border:1px solid #e2e8f0;">${esc(o.date)}: <strong>${o.qty} pcs</strong>${o.interval !== '—' ? ` (${o.interval}d)` : ''}</span>`).join('')}
            </div>
          </div>

          <div style="margin-top:12px;font-size:0.8rem;color:var(--text-secondary);background:#f8fafc;padding:8px 12px;border-radius:8px;border:1px dashed var(--border-subtle);">${esc(p.stockAlert)}</div>
          ${(() => {
            const pr = (typeof window.ComebackProofEngine !== 'undefined' && window.ComebackProofEngine.findProof) ? window.ComebackProofEngine.findProof(p.name) : null;
            if (!pr) return '';
            const cls = pr.verifiedDate ? 'good' : (pr.verifiedItem ? 'warn' : 'muted');
            return `<div style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><span class="proof-badge ${cls}">${esc(pr.proofBadge)}</span><span style="font-size:.72rem;color:var(--text-muted)">SD=${pr.sdGap !== null ? pr.sdGap + 'd' : '—'} · CV=${pr.cvGap !== null ? pr.cvGap : '—'}</span></div>`;
          })()}
        </div>

        <div class="party-card-actions">
          <button class="btn-inspect-math" onclick="window.ComebackProofEngine && window.ComebackProofEngine.openProofModal('${esc(p.name)}')" title="Inspect full historical dates, gaps, and item qty proof">
            <span class="material-icons-round" style="font-size:15px">fact_check</span>View Proof
          </button>
          <button class="btn-inspect-math" style="background:#f0f9ff;color:#0284c7;border-color:#bae6fd;" onclick="selectLabParty('${esc(p.id)}'); document.getElementById('brain-lab')?.scrollIntoView({behavior:'smooth'});">
            <span class="material-icons-round" style="font-size:15px">analytics</span>Simulate
          </button>
          <button class="btn-nudge-wa" onclick="openPartyModal('${esc(p.id)}')">
            <span class="material-icons-round" style="font-size:16px">chat</span>Pre-Book
          </button>
        </div>`;
      container.appendChild(card);
    });
  }

  function initBrainLab() {
    const tabsContainer = document.getElementById('brain-party-tabs');
    if (!tabsContainer) return;
    tabsContainer.innerHTML = '';

    if (!PARTIES_DATA.length) {
      tabsContainer.innerHTML = '<span style="font-size:0.8rem;color:#94a3b8;">Record customer dispatches to activate interactive Brain Lab party simulations.</span>';
      return;
    }

    PARTIES_DATA.slice(0, 6).forEach(p => {
      const btn = document.createElement('button');
      btn.className = 'party-tab-btn' + (p.id === activeLabPartyId ? ' active' : '');
      btn.innerHTML = `<span style="font-weight:800;">${esc(p.name)}</span><span style="font-family:var(--font-mono);font-size:0.7rem;opacity:0.85;">(~${p.meanCycleDays}d cycle)</span>`;
      btn.onclick = () => selectLabParty(p.id);
      tabsContainer.appendChild(btn);
    });

    const party = PARTIES_DATA.find(p => p.id === activeLabPartyId) || PARTIES_DATA[0];
    const targetItem = INVENTORY_DATA.find(i => i.id === party.topSkuId) || INVENTORY_DATA[0];
    labElapsedDays = party.daysSinceLast;
    labWarehouseStock = targetItem ? targetItem.stock : 0;

    const elapsedSlider = document.getElementById('lab-elapsed-slider');
    const stockSlider = document.getElementById('lab-stock-slider');
    if (elapsedSlider) {
      elapsedSlider.max = Math.max(45, Math.ceil(party.meanCycleDays * 2));
      elapsedSlider.value = labElapsedDays;
    }
    if (stockSlider) {
      stockSlider.max = Math.max(250, Math.ceil((labWarehouseStock + party.topSkuDemand) * 1.5));
      stockSlider.value = labWarehouseStock;
    }

    updateBrainLabCalculations();
  }

  function selectLabParty(id) {
    activeLabPartyId = id;
    const party = PARTIES_DATA.find(p => p.id === id);
    if (!party) return;
    const targetItem = INVENTORY_DATA.find(i => i.id === party.topSkuId) || INVENTORY_DATA[0];
    labElapsedDays = party.daysSinceLast;
    labWarehouseStock = targetItem ? targetItem.stock : 0;

    const elapsedSlider = document.getElementById('lab-elapsed-slider');
    const stockSlider = document.getElementById('lab-stock-slider');
    if (elapsedSlider) {
      elapsedSlider.max = Math.max(45, Math.ceil(party.meanCycleDays * 2));
      elapsedSlider.value = labElapsedDays;
    }
    if (stockSlider) {
      stockSlider.max = Math.max(250, Math.ceil((labWarehouseStock + party.topSkuDemand) * 1.5));
      stockSlider.value = labWarehouseStock;
    }

    const tabs = document.querySelectorAll('.party-tab-btn');
    PARTIES_DATA.slice(0, 6).forEach((p, idx) => {
      if (tabs[idx]) tabs[idx].classList.toggle('active', p.id === id);
    });
    updateBrainLabCalculations();
  }

  function handleLabElapsedChange(val) {
    labElapsedDays = parseInt(val, 10) || 0;
    updateBrainLabCalculations();
  }

  function handleLabStockChange(val) {
    labWarehouseStock = parseInt(val, 10) || 0;
    updateBrainLabCalculations();
  }

  function setLabConfidence(z, _serviceName, btn) {
    labZScore = z;
    if (btn && btn.parentElement) {
      btn.parentElement.querySelectorAll('.conf-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    }
    const zElem = document.getElementById('lab-zscore-display');
    if (zElem) {
      zElem.textContent = z === 1.65 ? 'Standard (90%)' : (z === 2.58 ? 'Maximum (99.5%)' : 'High (97.5%)');
    }
    updateBrainLabCalculations();
  }

  function updateBrainLabCalculations() {
    const party = PARTIES_DATA.find(p => p.id === activeLabPartyId) || PARTIES_DATA[0];
    if (!party) return;
    const targetItem = INVENTORY_DATA.find(i => i.id === party.topSkuId) || INVENTORY_DATA[0] || { leadTimeDays: 4, rawSales7d: [0, 0, 0, 0, 0, 0, 0], stock: 0 };
    const itemMetrics = calculateQuantitativeMetrics(targetItem, currentMultiplier);

    const elapsedElem = document.getElementById('lab-elapsed-display');
    const stockElem = document.getElementById('lab-stock-display');
    const meanMarker = document.getElementById('lab-cycle-mean-marker');

    if (elapsedElem) elapsedElem.textContent = `${labElapsedDays} Days`;
    if (stockElem) stockElem.textContent = `${labWarehouseStock} pcs`;
    if (meanMarker) meanMarker.textContent = `Regular: ${party.meanCycleDays} Days`;

    const intervals = party.rawIntervals;
    const meanInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    const variance = intervals.length > 1
      ? intervals.reduce((a, b) => a + Math.pow(b - meanInterval, 2), 0) / (intervals.length - 1)
      : Math.pow(Math.max(2, meanInterval * 0.18), 2);
    const stdDev = Math.sqrt(variance);
    const consistency = Math.max(10, Math.min(99.9, Math.round((1 - (stdDev / Math.max(1, meanInterval))) * 1000) / 10));

    const valIntervals = document.getElementById('lab-val-intervals');
    const detailsIntervals = document.getElementById('lab-details-intervals');
    if (valIntervals) valIntervals.textContent = `Every ${meanInterval.toFixed(0)} Days`;
    if (detailsIntervals) {
      detailsIntervals.innerHTML = `${intervals.length > 1 ? `Repeatability: <strong>${consistency}% Consistency</strong>` : 'Based on initial order cadence'}<br>Average between ${esc(party.name)} dispatches.`;
    }

    const prob = Math.round(normalCDF(labElapsedDays, meanInterval, stdDev) * 100);
    const probClamped = Math.max(1, Math.min(99, prob));

    let probColorClass = 'num-emerald';
    let probDiagnosis = `Normal buffer. Next order expected in ~${Math.max(0, Math.round(meanInterval - labElapsedDays))} days.`;
    if (labElapsedDays >= meanInterval + 3) {
      probColorClass = 'num-danger';
      probDiagnosis = `⚠️ Overdue by ${Math.round(labElapsedDays - meanInterval)} days past regular ${meanInterval.toFixed(0)}d cycle!`;
    } else if (probClamped >= 80) {
      probColorClass = 'num-danger';
      probDiagnosis = '🔴 High Window: Next order expected within 24–48 hours.';
    } else if (probClamped >= 50) {
      probColorClass = 'num-warning';
      probDiagnosis = '🟡 Entering active reorder window (next 2–3 days).';
    }

    const valProb = document.getElementById('lab-val-prob');
    const detailsProb = document.getElementById('lab-details-prob');
    if (valProb) { valProb.textContent = `${probClamped}%`; valProb.className = `brain-primary-number ${probColorClass}`; }
    if (detailsProb) detailsProb.innerHTML = `Elapsed: <strong>${labElapsedDays} Days</strong> since last dispatch<br>${probDiagnosis}`;

    const predictedDemand = party.topSkuDemand;
    const valVolume = document.getElementById('lab-val-volume');
    const detailsVolume = document.getElementById('lab-details-volume');
    if (valVolume) valVolume.textContent = `${predictedDemand} pcs`;
    if (detailsVolume) {
      detailsVolume.innerHTML = `<strong>${esc(party.topSkuName)}</strong><br>Total usual mix: <strong>~${party.expectedQty} pcs</strong> per trip`;
    }

    const deficit = labWarehouseStock - predictedDemand;
    const dailyBurn = parseFloat(itemMetrics.ewmaVelocity) || 0.5;
    const daysToEmpty = labWarehouseStock > 0 ? (labWarehouseStock / dailyBurn).toFixed(1) : '0.0';
    const leadTime = targetItem.leadTimeDays || 4;
    const safetyStock = Math.ceil(labZScore * parseFloat(itemMetrics.stdDev) * Math.sqrt(leadTime));
    const leadTimeDemand = Math.ceil(dailyBurn * leadTime);
    const rawReorder = leadTimeDemand + safetyStock + (deficit < 0 ? Math.abs(deficit) : 0);
    calculatedReorderQty = Math.max(20, Math.ceil(rawReorder / 10) * 10);

    const collisionElem = document.getElementById('lab-val-collision');
    const detailsCollision = document.getElementById('lab-details-collision');
    const impactText = document.getElementById('lab-impact-text');

    if (deficit < 0) {
      if (collisionElem) { collisionElem.textContent = `${deficit} pcs`; collisionElem.className = 'brain-primary-number num-danger'; }
      if (detailsCollision) detailsCollision.innerHTML = `🔴 <strong>SHORTFALL:</strong> Runs out in ${daysToEmpty}d!<br>Factory PO of <strong>${calculatedReorderQty} pcs</strong> recommended.`;
      if (impactText) impactText.innerHTML = `<strong>🚨 SHORTFALL ALERT:</strong> Current stock (${labWarehouseStock} pcs) is short by <strong>${Math.abs(deficit)} pcs</strong> for ${esc(party.name)}'s next batch.`;
    } else {
      if (collisionElem) { collisionElem.textContent = `+${deficit} pcs`; collisionElem.className = 'brain-primary-number num-emerald'; }
      if (detailsCollision) detailsCollision.innerHTML = `🟢 <strong>SURPLUS:</strong> +${deficit} pcs buffer remaining.<br>Runway: ~${daysToEmpty}d at ${dailyBurn.toFixed(1)} pcs/d.`;
      if (impactText) impactText.innerHTML = `<strong>✅ BUFFER ADEQUATE:</strong> Warehouse covers ${esc(party.name)}'s expected ${predictedDemand} pcs with +${deficit} pcs remaining.`;
    }

    const btnReorderQty = document.getElementById('lab-btn-reorder-qty');
    if (btnReorderQty) btnReorderQty.textContent = calculatedReorderQty;
  }

  function renderCollisionRadar() {
    const tbody = document.getElementById('collision-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    let rowCount = 0;
    INVENTORY_DATA.forEach(item => {
      const competing = [];
      PARTIES_DATA.forEach(p => {
        const match = (p.skuBreakdown || []).find(s => s.id === item.id || s.name === item.name);
        if (match) {
          competing.push({ party: p, qty: Math.max(1, Math.round(match.totalPcs / Math.max(1, match.count))) });
        }
      });
      if (!competing.length) return;
      rowCount++;

      let totalIncomingDemand = 0;
      const badges = competing.map(c => {
        totalIncomingDemand += c.qty;
        return `<span class="party-avatar-mini">${esc(c.party.name)}: <strong>${c.qty} pcs</strong></span>`;
      }).join('');

      const balance = item.stock - totalIncomingDemand;
      const isDeficit = balance < 0;
      const balanceBadge = isDeficit
        ? `<span class="collision-badge-deficit">${balance} pcs DEFICIT</span>`
        : `<span class="collision-badge-surplus">+${balance} pcs BUFFER</span>`;

      const actionHtml = isDeficit
        ? `<button class="btn-wa-order" style="padding:6px 10px;font-size:0.75rem;" onclick="openWaModal('${esc(item.id)}')"><span class="material-icons-round" style="font-size:14px">local_shipping</span> PO (${Math.ceil((Math.abs(balance) + 30) / 10) * 10} pcs)</button>`
        : '<span style="color:#059669;font-size:0.8rem;font-weight:700;">🟢 Buffer Adequate</span>';

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><div style="font-weight:700;color:var(--text-main);">${esc(item.name)}</div><div style="font-size:0.73rem;color:var(--text-muted);">${esc(item.desc)}</div></td>
        <td><strong style="font-family:var(--font-mono);font-size:0.95rem;">${item.stock}</strong> pcs</td>
        <td>${badges}</td>
        <td><strong style="font-family:var(--font-mono);font-size:0.95rem;color:var(--text-main);">${totalIncomingDemand} pcs</strong></td>
        <td>${balanceBadge}</td>
        <td><strong style="font-family:var(--font-mono);color:${isDeficit ? 'var(--danger-color)' : 'var(--text-muted)'};">${isDeficit ? Math.abs(balance) + ' pcs short' : '0 short'}</strong></td>
        <td>${actionHtml}</td>`;
      tbody.appendChild(tr);
    });

    if (!rowCount) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:20px;">No overlapping party article collisions detected across recent dispatches.</td></tr>';
    }
  }

  function renderTable() {
    const tbody = document.getElementById('velocity-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!INVENTORY_DATA.length) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:24px;">No inventory articles found.</td></tr>';
      return;
    }

    INVENTORY_DATA.forEach(item => {
      const m = calculateQuantitativeMetrics(item, currentMultiplier);
      let statusBadge = '<span style="color:#059669;font-weight:700">🟢 Safe (&gt;14d)</span>';
      let barClass = 'emerald';
      const daysNum = parseFloat(m.daysLeft) || 0;
      let barWidth = m.status === 'stagnant' ? 100 : Math.min(100, Math.max(10, (daysNum / 20) * 100));

      if (m.status === 'critical') {
        statusBadge = '<span style="color:#dc2626;font-weight:800">🔴 Critical (&lt; 4d)</span>';
        barClass = 'danger';
        barWidth = Math.max(8, (daysNum / 20) * 100);
      } else if (m.status === 'warning') {
        statusBadge = '<span style="color:#d97706;font-weight:700">🟡 Warning (4–7d)</span>';
        barClass = 'warning';
      } else if (m.status === 'stagnant') {
        statusBadge = '<span style="color:#64748b;font-weight:600">💤 Slow / Idle</span>';
        barClass = 'warning';
        barWidth = 100;
      }

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><div style="font-weight:700;color:var(--text-main)">${esc(item.name)}</div><div style="font-size:0.75rem;color:var(--text-muted)">${esc(item.desc)}</div></td>
        <td><span style="font-size:0.8rem;background:#f1f5f9;padding:2px 8px;border-radius:6px;font-weight:600">${esc(item.cat)}</span></td>
        <td><strong style="font-family:var(--font-mono);font-size:0.95rem">${item.stock}</strong> pcs</td>
        <td><div style="font-family:var(--font-mono);font-weight:700">🔥 ${m.ewmaVelocity} pcs/d</div><div style="font-size:0.72rem;color:var(--text-muted)">7d Trend: ${m.surgePercent >= 0 ? '+' : ''}${m.surgePercent}%</div></td>
        <td><div><strong>${m.daysLeft} days</strong> (${m.runoutDate})</div><div class="depletion-bar-wrap"><div class="depletion-bar ${barClass}" style="width:${barWidth}%"></div></div></td>
        <td>${statusBadge}</td>
        <td><strong style="font-family:var(--font-mono);color:var(--emerald-glow);font-size:0.95rem">${m.reorderQty} pcs</strong><div style="font-size:0.7rem;color:var(--text-muted)">Buffer: ${m.safetyStock} pcs</div></td>
        <td><button class="btn-wa-order" style="padding:6px 14px;font-size:0.75rem;" onclick="openWaModal('${esc(item.id)}')"><span class="material-icons-round" style="font-size:14px">local_shipping</span> Factory PO</button></td>`;
      tbody.appendChild(tr);
    });
  }

  function handleDemandSim(val) {
    currentMultiplier = (parseFloat(val) || 100) / 100;
    const surgePercent = Math.round((currentMultiplier - 1.0) * 100);
    const lbl = document.getElementById('slider-multiplier-label');
    const bdg = document.getElementById('sim-factor-badge');
    if (lbl) lbl.textContent = `${surgePercent >= 0 ? '+' : ''}${surgePercent}% Surge`;
    if (bdg) bdg.textContent = `${currentMultiplier.toFixed(2)}x ACCELERATION`;
    renderAll();
  }

  function filterAlerts(type, btn) {
    activeFilter = type;
    if (btn && btn.parentElement) {
      btn.parentElement.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
    }
    renderAlerts();
  }

  function filterParties(type, btn) {
    currentPartyFilter = type;
    if (btn && btn.parentElement) {
      btn.parentElement.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
    }
    renderParties();
  }

  function openLabPartyOutreach() {
    if (activeLabPartyId) openPartyModal(activeLabPartyId);
  }

  function openLabFactoryPO() {
    const party = PARTIES_DATA.find(p => p.id === activeLabPartyId) || PARTIES_DATA[0];
    const skuId = (party && party.topSkuId) || (INVENTORY_DATA[0] && INVENTORY_DATA[0].id);
    if (skuId) openWaModal(skuId);
  }

  function openWaModal(itemId) {
    const item = INVENTORY_DATA.find(x => x.id === itemId);
    if (!item) return;
    pendingOrderArticle = item;
    const m = calculateQuantitativeMetrics(item, currentMultiplier);

    const text =
`📦 *REAL MADRID / THRUTLE — FACTORY PURCHASE ORDER*
────────────────────────
*Article:* ${item.name} (${item.desc})
*Category:* ${item.cat}

*Current Stock:* ${item.stock} pcs
*Daily Dispatch Velocity:* ${m.ewmaVelocity} pcs/day
*Projected Stockout:* ${m.runoutDate} (${m.daysLeft} days)
*Safety Buffer:* ${m.safetyStock} pcs

👉 *REORDER QUANTITY: ${m.reorderQty} PCS*

Please confirm production / dispatch schedule.
────────────────────────
_Generated by Thrutle Inventory Velocity Radar_`;

    const el = document.getElementById('wa-preview-text');
    const modal = document.getElementById('wa-modal');
    if (el) el.textContent = text;
    if (modal) modal.classList.add('show');
  }

  function closeWaModal() {
    document.getElementById('wa-modal')?.classList.remove('show');
    pendingOrderArticle = null;
  }

  function sendWhatsAppOrder() {
    if (!pendingOrderArticle) return;
    const text = document.getElementById('wa-preview-text')?.textContent || '';
    const encoded = encodeURIComponent(text);
    const phone = (pendingOrderArticle.supplierPhone || '').replace(/[^0-9]/g, '');
    const url = phone.length >= 10
      ? `https://wa.me/${phone.length === 10 ? '91' + phone : phone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    closeWaModal();
  }

  function openPartyModal(id) {
    const p = PARTIES_DATA.find(x => x.id === id);
    if (!p) return;
    selectedParty = p;

    let timingContext = `Hope business is going great for ${p.name}!`;
    if (p.status === 'due_today') {
      timingContext = `As per your regular ~${p.meanCycleDays}-day cycle (${p.daysSinceLast} days since your last parcel), we wanted to check if you need fresh stock today.`;
    } else if (p.status === 'due_soon') {
      timingContext = `Just a quick heads-up — your ~${p.meanCycleDays}-day dispatch cycle is coming up in the next couple of days.`;
    } else if (p.status === 'overdue') {
      timingContext = `Checking in as it has been ${p.daysSinceLast} days since your last dispatch! Let us know if you need fresh stock sent out.`;
    }

    const text =
`Namaste ${p.name} ji!

${timingContext}

Based on your recent dispatches, here is your usual fast-moving selection:
📦 *Suggested Stock Mix:*
${p.regularItems.map(i => `• ${i}`).join('\n')}

Let us know the quantities you'd like reserved and we'll keep your parcel packed and ready!

Regards,
*Real Madrid / Thrutle Logistics*`;

    const el = document.getElementById('party-wa-text');
    const modal = document.getElementById('party-wa-modal');
    if (el) el.textContent = text;
    if (modal) modal.classList.add('show');
  }

  function closePartyModal() {
    document.getElementById('party-wa-modal')?.classList.remove('show');
    selectedParty = null;
  }

  function sendPartyWhatsApp() {
    if (!selectedParty) return;
    const text = document.getElementById('party-wa-text')?.textContent || '';
    const encoded = encodeURIComponent(text);
    const phone = (selectedParty.phone || '').replace(/[^0-9]/g, '');
    const url = phone.length >= 10
      ? `https://wa.me/${phone.length === 10 ? '91' + phone : phone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    closePartyModal();
  }

  window.AIEngineSync = {
    invalidate() {
      _salesDocsCache = null;
      _lastSyncTs = 0;
    },
    async refresh(force = false) {
      await syncFromFirestore(force);
      renderAll();
    }
  };

  window.updateDashboardAIBanner = async function () {
    if (typeof Articles !== 'undefined' && Articles.items && Articles.items.length) {
      if (!_salesDocsCache && typeof auth !== 'undefined' && auth.currentUser) {
        await syncFromFirestore(false);
      } else {
        buildLiveDatasets(Articles.items, _salesDocsCache || []);
      }
      renderDashboardBanner();
    }
  };

  window.initAIEngine = async function () {
    await syncFromFirestore(false);
    initBrainLab();
    renderAll();
  };

  window.handleDemandSim = handleDemandSim;
  window.filterAlerts = filterAlerts;
  window.filterParties = filterParties;
  window.selectLabParty = selectLabParty;
  window.handleLabElapsedChange = handleLabElapsedChange;
  window.handleLabStockChange = handleLabStockChange;
  window.setLabConfidence = setLabConfidence;
  window.openLabPartyOutreach = openLabPartyOutreach;
  window.openLabFactoryPO = openLabFactoryPO;
  window.openWaModal = openWaModal;
  window.closeWaModal = closeWaModal;
  window.sendWhatsAppOrder = sendWhatsAppOrder;
  window.openPartyModal = openPartyModal;
  window.closePartyModal = closePartyModal;
  window.sendPartyWhatsApp = sendPartyWhatsApp;
})();
