/* UnitedIQ Modules v9 — Atomic Batches, Local Timezone Dates, Sanitized HTML & Filterable Views */

function parseLocalDateInput(dateVal, endOfDay = false) {
  const parts = String(dateVal || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const [y, m, d] = parts;
  return endOfDay ? new Date(y, m - 1, d, 23, 59, 59, 999) : new Date(y, m - 1, d, 0, 0, 0, 0);
}

function safePhotoSrc(url) {
  return (typeof url === 'string' && (url.startsWith('data:image/') || url.startsWith('https://'))) ? url : '';
}

/* ── Dashboard (uses cached Articles.items) ── */
const Dashboard = {
  async load() {
    try {
      let items = Articles.items.length ? Articles.items : [];
      let totalStock = 0, lowCount = 0;
      const lowItems = [];

      if (!items.length) {
        const snap = await db.collection('products').get();
        items = [];
        snap.forEach(d => items.push({ ...d.data(), id: d.id }));
      }

      items.forEach(p => {
        totalStock += (p.stock || 0);
        if ((p.stock || 0) <= (p.minStock || 5)) { lowCount++; lowItems.push(p); }
      });

      const sp = document.getElementById('s-products'); if (sp) sp.textContent = items.length;
      const ss = document.getElementById('s-stock'); if (ss) ss.textContent = totalStock;
      const sl = document.getElementById('s-low'); if (sl) sl.textContent = lowCount;

      // Article stock summary table (horizontally scrollable on mobile)
      const sumEl = document.getElementById('article-summary');
      if (sumEl) {
        if (items.length) {
          sumEl.innerHTML = '<div class="table-scroll-wrap"><table class="data-table"><thead><tr><th>Article</th><th>Type</th><th>Size</th><th>Stock</th><th>Status</th></tr></thead><tbody>' +
            items.map(p => {
              const low = (p.stock || 0) <= (p.minStock || 5);
              const sd = formatStock(p.stock, p.unit, p.pcsPerUnit);
              const badgeCls = p.type === 'belt' ? 'badge-belt' : p.type === 'buckle' ? 'badge-buckle' : 'badge-accessory';
              return `<tr><td style="font-weight:600">${escapeHtml(p.name || 'Unnamed')}</td><td><span class="product-type-badge ${badgeCls}" style="font-size:.65rem">${escapeHtml(p.type || '')}</span></td><td>${escapeHtml(p.size || '—')}</td><td style="font-weight:700;${low ? 'color:var(--danger)' : ''}">${escapeHtml(sd)}</td><td>${low ? '<span style="color:var(--danger);font-weight:600">⚠ Low</span>' : '<span style="color:var(--success)">✓ OK</span>'}</td></tr>`;
            }).join('') + '</tbody></table></div>';
        } else {
          sumEl.innerHTML = '<div class="empty-state"><span class="material-icons-round">inventory_2</span><p>No articles yet</p></div>';
        }
      }

      // Today dispatches (local midnight)
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const salesSnap = await db.collection('sales').where('date', '>=', firebase.firestore.Timestamp.fromDate(today)).get();
      let dispatchCount = 0;
      const recentSales = [];
      salesSnap.forEach(d => { const s = d.data(); dispatchCount++; recentSales.push({ ...s, id: d.id }); });
      recentSales.sort((a, b) => {
        const ta = a.date ? (a.date.toDate ? a.date.toDate().getTime() : new Date(a.date).getTime()) : 0;
        const tb = b.date ? (b.date.toDate ? b.date.toDate().getTime() : new Date(b.date).getTime()) : 0;
        return tb - ta;
      });
      const sSalesEl = document.getElementById('s-sales'); if (sSalesEl) sSalesEl.textContent = dispatchCount;

      const rsEl = document.getElementById('recent-sales');
      if (rsEl) {
        if (!recentSales.length) {
          rsEl.innerHTML = '<div class="empty-state"><span class="material-icons-round">receipt_long</span><p>No dispatches today</p></div>';
        } else {
          rsEl.innerHTML = '<div class="table-scroll-wrap"><table class="data-table"><thead><tr><th>Time</th><th>Party</th><th>Articles</th><th>Total Pcs</th></tr></thead><tbody>' +
            recentSales.slice(0, 8).map(s => {
              let totalPcs = 0; (s.items || []).forEach(i => totalPcs += (i.pcsDispatched || i.qty || 0));
              return `<tr><td>${formatTime(s.date)}</td><td style="font-weight:600">${escapeHtml(s.customer || '—')}</td><td>${(s.items || []).length}</td><td style="font-weight:700">${totalPcs} pcs</td></tr>`;
            }).join('') + '</tbody></table></div>';
        }
      }

      const lsEl = document.getElementById('low-stock-list');
      if (lsEl) {
        if (!lowItems.length) {
          lsEl.innerHTML = '<div class="empty-state"><span class="material-icons-round">check_circle</span><p>All stock levels OK</p></div>';
        } else {
          lsEl.innerHTML = lowItems.slice(0, 6).map(p =>
            `<div class="history-item"><div class="hi-left"><div class="hi-icon" style="background:rgba(220,38,38,.08);color:var(--danger)"><span class="material-icons-round">warning</span></div><div class="hi-info"><div class="hi-title">${escapeHtml(p.name || '')}</div><div class="hi-sub">${escapeHtml(p.type || '')} · ${escapeHtml(p.size || '')}</div></div></div><div class="hi-amount negative">${p.stock || 0} pcs</div></div>`
          ).join('');
        }
      }

      if (typeof window.updateDashboardAIBanner === 'function') {
        window.updateDashboardAIBanner();
      }
    } catch (err) { console.error(err); }
  },
  printSummary() {
    const table = document.getElementById('article-summary')?.innerHTML || '';
    if (!table) return toast('No data to print', 'error');
    const stats = `<div style="display:flex;gap:24px;margin-bottom:16px">
      <div><span style="font-size:11px;color:#666;text-transform:uppercase">Total Articles</span><br><strong style="font-size:18px">${document.getElementById('s-products').textContent}</strong></div>
      <div><span style="font-size:11px;color:#666;text-transform:uppercase">Total Stock</span><br><strong style="font-size:18px">${document.getElementById('s-stock').textContent} pcs</strong></div>
      <div><span style="font-size:11px;color:#666;text-transform:uppercase">Low Stock</span><br><strong style="font-size:18px;color:#dc2626">${document.getElementById('s-low').textContent}</strong></div>
      <div><span style="font-size:11px;color:#666;text-transform:uppercase">Today Dispatches</span><br><strong style="font-size:18px">${document.getElementById('s-sales').textContent}</strong></div>
    </div>`;
    printContent('Stock Summary — Real Madrid', stats + table, 'Stock Summary Report');
  }
};

/* ── Inventory ── */
const Inventory = {
  viewMode: 'grid',
  activeType: 'all',
  lowOnly: false,
  _updating: false,
  setView(mode, el) {
    this.viewMode = mode;
    document.querySelectorAll('#inv-view-toggle .view-btn').forEach(b => b.classList.remove('active'));
    if (el) el.classList.add('active');
    this.render();
  },
  filterType(el) {
    document.querySelectorAll('#inv-filter-chips .chip[data-type]').forEach(c => c.classList.remove('active'));
    if (el) { el.classList.add('active'); this.activeType = el.dataset.type || 'all'; }
    this.render();
  },
  toggleLowOnly(el) {
    this.lowOnly = !this.lowOnly;
    if (el) el.classList.toggle('active', this.lowOnly);
    this.render();
  },
  render() {
    const search = (document.getElementById('inv-search')?.value || '').trim().toLowerCase();
    const list = Articles.items.filter(p => {
      if (this.activeType !== 'all' && p.type !== this.activeType) return false;
      if (this.lowOnly && (p.stock || 0) > (p.minStock || 5)) return false;
      if (!search) return true;
      return (p.name || '').toLowerCase().includes(search) ||
             (p.sku || '').toLowerCase().includes(search) ||
             (p.size || '').toLowerCase().includes(search) ||
             (p.color || '').toLowerCase().includes(search);
    });
    const pill = document.getElementById('inv-count-pill');
    if (pill) pill.textContent = list.length === Articles.items.length ? `${Articles.items.length} items` : `${list.length} of ${Articles.items.length}`;
    const grid = document.getElementById('products-grid');
    if (!grid) return;
    grid.classList.toggle('list-view', this.viewMode === 'list');
    if (!list.length) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><span class="material-icons-round">inventory_2</span><p>No articles match your filter.</p></div>';
      return;
    }
    const frag = document.createDocumentFragment();
    list.forEach(p => {
      const safeName = escapeHtml(p.name || 'Unnamed');
      const badge = p.type === 'belt' ? 'badge-belt' : p.type === 'buckle' ? 'badge-buckle' : 'badge-accessory';
      const low = (p.stock || 0) <= (p.minStock || 5);
      const src = safePhotoSrc(p.photo);
      const imgHtml = src
        ? `<img src="${src}" alt="${safeName}" loading="lazy" decoding="async">`
        : `<span class="material-icons-round" style="font-size:40px;color:var(--text-muted);opacity:.3">image</span>`;
      const div = document.createElement('div');
      div.className = 'product-card';
      div.onclick = () => Inventory.openStock(p.id);
      const meta = `${p.size ? 'Size: ' + escapeHtml(p.size) + ' · ' : ''}${escapeHtml(p.color || '')}`;
      div.innerHTML = `<div class="product-card-img">${imgHtml}</div><div class="product-card-body"><span class="product-type-badge ${badge}">${escapeHtml(p.type || '')}</span><h4>${safeName}</h4><div class="product-meta">${meta}</div><div class="product-stock"><span class="stock-count ${low ? 'low' : ''}">${escapeHtml(formatStock(p.stock, p.unit, p.pcsPerUnit))}</span></div></div>`;
      frag.appendChild(div);
    });
    grid.innerHTML = '';
    grid.appendChild(frag);
  },
  quickAddQty(n) {
    const input = document.getElementById('stock-qty');
    if (input) {
      const cur = parseInt(input.value, 10) || 0;
      input.value = cur + n;
    }
  },
  openStock(id) {
    const p = Articles.items.find(x => x.id === id); if (!p) return;
    const unit = p.unit || 'pcs', ppu = p.pcsPerUnit || 1;
    const unitLabel = unit === 'pcs' ? 'Pieces' : escapeHtml(unit.charAt(0).toUpperCase() + unit.slice(1)) + '(s) — ' + ppu + ' pcs each';
    const src = safePhotoSrc(p.photo);
    const imgHtml = src ? `<img src="${src}" alt="${escapeHtml(p.name || '')}" style="width:100%;height:120px;object-fit:cover;border-radius:10px;margin-bottom:12px">` : '';
    openModal(`<div class="modal-header"><h3>Update Stock — ${escapeHtml(p.name || '')}</h3><button class="modal-close" onclick="closeModal()" aria-label="Close"><span class="material-icons-round">close</span></button></div>
      <div class="modal-body">${imgHtml}<p style="color:var(--text-muted);margin-bottom:16px">Current: <strong style="font-size:1.2rem">${escapeHtml(formatStock(p.stock, unit, ppu))}</strong></p>
        <div class="form-group"><label for="stock-action">Action</label><select id="stock-action"><option value="add">➕ Add Stock</option><option value="remove">➖ Remove Stock</option></select></div>
        <div class="form-group">
          <label for="stock-qty">Quantity (in ${unitLabel})</label>
          <input type="number" id="stock-qty" placeholder="0" min="1" inputmode="numeric" pattern="[0-9]*" required style="font-size:16px">
          <div class="quick-steppers">
            <button type="button" class="quick-stepper-btn" onclick="Inventory.quickAddQty(10)">+10</button>
            <button type="button" class="quick-stepper-btn" onclick="Inventory.quickAddQty(25)">+25</button>
            <button type="button" class="quick-stepper-btn" onclick="Inventory.quickAddQty(50)">+50</button>
            <button type="button" class="quick-stepper-btn" onclick="Inventory.quickAddQty(100)">+100</button>
          </div>
        </div>
        ${unit !== 'pcs' ? '<p style="color:var(--text-muted);font-size:.78rem;margin-bottom:8px">Each ' + escapeHtml(unit) + ' = ' + ppu + ' pcs</p>' : ''}
        <div class="modal-footer" style="padding:16px 0 0"><button type="button" id="stock-update-btn" class="btn btn-gold" onclick="Inventory.updateStock('${escapeHtml(id)}')">Update Stock</button></div></div>`);
  },
  async updateStock(id) {
    if (this._updating) return;
    const inputQty = parseInt(document.getElementById('stock-qty')?.value, 10) || 0;
    const action = document.getElementById('stock-action')?.value || 'add';
    if (inputQty <= 0) return toast('Enter a valid quantity', 'error');
    const p = Articles.items.find(x => x.id === id);
    if (!p) return toast('Article not found', 'error');
    const ppu = p.pcsPerUnit || 1;
    const qty = inputQty * ppu;
    const prev = p.stock || 0;
    if (action === 'remove' && qty > prev) return toast('Cannot remove more than current stock', 'error');
    const delta = action === 'add' ? qty : -qty;
    const btn = document.getElementById('stock-update-btn');
    this._updating = true;
    if (btn) { btn.classList.add('loading'); btn.disabled = true; }
    try {
      const batch = db.batch();
      batch.update(db.collection('products').doc(id), {
        stock: firebase.firestore.FieldValue.increment(delta),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      batch.set(db.collection('stockLog').doc(), {
        productId: id,
        productName: p.name,
        type: action,
        qty,
        prev,
        now: prev + delta,
        date: firebase.firestore.FieldValue.serverTimestamp(),
        user: auth.currentUser.email
      });
      await batch.commit();
      toast(`${action === 'add' ? 'Added' : 'Removed'} ${inputQty} ${p.unit || 'pcs'} ${action === 'add' ? 'to' : 'from'} ${p.name}`, 'success');
      closeModal();
    } catch (err) { toast(friendlyError(err), 'error'); }
    finally {
      this._updating = false;
      if (btn) { btn.classList.remove('loading'); btn.disabled = false; }
    }
  }
};

/* ── Sales / Dispatch ── */
const Sales = {
  cart: [],
  _submitting: false,
  toggleMobileCart(show) {
    const cs = document.getElementById('cart-section');
    if (!cs) return;
    if (show) {
      cs.classList.add('mobile-drawer-open');
      document.body.style.overflow = 'hidden';
    } else {
      cs.classList.remove('mobile-drawer-open');
      document.body.style.overflow = '';
    }
  },
  loadProducts() {
    const list = document.getElementById('sale-product-list');
    if (!list) return;
    const search = (document.getElementById('sale-search')?.value || '').trim().toLowerCase();
    const prods = Articles.items.filter(p => {
      if ((p.stock || 0) <= 0) return false;
      if (!search) return true;
      return (p.name || '').toLowerCase().includes(search) ||
             (p.sku || '').toLowerCase().includes(search) ||
             (p.size || '').toLowerCase().includes(search) ||
             (p.color || '').toLowerCase().includes(search);
    });
    if (!prods.length) {
      list.innerHTML = '<div class="empty-state"><span class="material-icons-round">inventory_2</span><p>No articles in stock</p></div>';
      return;
    }
    const frag = document.createDocumentFragment();
    prods.forEach(p => {
      const safeName = escapeHtml(p.name || 'Unnamed');
      const src = safePhotoSrc(p.photo);
      const imgTag = src
        ? `<img class="sp-img" src="${src}" alt="${safeName}" loading="lazy" decoding="async">`
        : `<div class="sp-img" style="display:flex;align-items:center;justify-content:center;background:var(--bg-input)"><span class="material-icons-round" style="font-size:20px;color:var(--text-muted)">image</span></div>`;
      const div = document.createElement('div');
      div.className = 'sale-product-item';
      div.onclick = () => Sales.addToCart(p.id, 1);
      div.innerHTML = `${imgTag}<div style="flex:1"><div class="sp-name">${safeName}</div><div class="sp-detail">${escapeHtml(p.type || '')} · ${escapeHtml(p.size || '')} · ${escapeHtml(p.color || '')}</div></div><div style="text-align:right;font-weight:600">${escapeHtml(formatStock(p.stock, p.unit, p.pcsPerUnit))}</div>`;
      frag.appendChild(div);
    });
    list.innerHTML = '';
    list.appendChild(frag);
  },
  filterProducts() { this.loadProducts(); },
  addToCart(id, qtyToAdd = 1) {
    const qty = Math.max(1, parseInt(qtyToAdd, 10) || 1);
    const p = Articles.items.find(x => x.id === id);
    if (!p || (p.stock || 0) <= 0) return toast('Out of stock', 'error');
    const ppu = p.pcsPerUnit || 1;
    const ex = this.cart.find(c => c.id === id);
    if (ex) {
      ex.maxStockPcs = p.stock;
      const nextQty = ex.qty + qty;
      if (nextQty * ex.ppu > p.stock) {
        const maxAllowed = Math.floor(p.stock / ex.ppu);
        if (maxAllowed > ex.qty) {
          ex.qty = maxAllowed;
          toast(`Added up to max available stock (${maxAllowed} ${ex.unit})`, 'warning');
        } else {
          return toast('Max stock reached', 'error');
        }
      } else {
        ex.qty = nextQty;
      }
    } else {
      const clampedQty = (qty * ppu > p.stock) ? Math.max(1, Math.floor(p.stock / ppu)) : qty;
      if (clampedQty * ppu > p.stock) return toast('Insufficient stock for 1 full unit', 'error');
      this.cart.push({ id, name: p.name, qty: clampedQty, maxStockPcs: p.stock, unit: p.unit || 'pcs', ppu });
      if (clampedQty < qty) toast(`Added max available stock (${clampedQty} ${p.unit || 'pcs'})`, 'warning');
    }
    this.renderCart();
  },
  renderCart() {
    const el = document.getElementById('cart-items'), countEl = document.getElementById('cart-count');
    const mBar = document.getElementById('mobile-cart-bar');
    const mText = document.getElementById('mobile-cart-badge-text');
    if (!el) return;

    if (!this.cart.length) {
      el.innerHTML = '<div class="empty-state" style="padding:24px"><span class="material-icons-round">add_shopping_cart</span><p>Add articles to dispatch</p></div>';
      if (countEl) countEl.textContent = '0 items';
      if (mBar) {
        mBar.classList.remove('show');
        this.toggleMobileCart(false);
      }
      return;
    }

    const totalPcs = this.cart.reduce((s, c) => s + (c.qty * c.ppu), 0);

    if (mBar && mText) {
      mText.textContent = `${this.cart.length} Article${this.cart.length > 1 ? 's' : ''} (${totalPcs} pcs)`;
      mBar.classList.add('show');
    }

    el.innerHTML = this.cart.map((c, i) => {
      const unitLabel = (c.unit && c.unit !== 'pcs') ? escapeHtml(c.unit) : 'pc';
      const itemTotalPcs = c.qty * c.ppu;
      return `<div class="cart-item">
        <div>
          <div class="ci-name">${escapeHtml(c.name)}</div>
          <div class="ci-price">${c.qty} ${unitLabel}${c.ppu > 1 ? ' (' + itemTotalPcs + ' pcs)' : ''}</div>
        </div>
        <div class="qty-control">
          <button type="button" onclick="Sales.changeQty(${i},-1)" aria-label="Decrease quantity">−</button>
          <input type="number" inputmode="numeric" pattern="[0-9]*" value="${c.qty}" min="1" onchange="Sales.setQty(${i},this.value)" onclick="this.select()" aria-label="Quantity for ${escapeHtml(c.name)}" style="width:52px;text-align:center;border:1px solid var(--border);border-radius:8px;padding:4px 2px;font-size:16px;font-weight:700;background:var(--bg-input);color:var(--text-primary);-moz-appearance:textfield;" onkeydown="if(event.key==='Enter')this.blur()">
          <button type="button" onclick="Sales.changeQty(${i},1)" aria-label="Increase quantity">+</button>
        </div>
      </div>`;
    }).join('');
    if (countEl) countEl.textContent = this.cart.length + ' items';
  },
  setQty(i, val) {
    const c = this.cart[i]; if (!c) return;
    const live = Articles.items.find(x => x.id === c.id);
    if (live) c.maxStockPcs = live.stock || 0;
    const n = parseInt(val, 10) || 0;
    if (n <= 0) { this.cart.splice(i, 1); }
    else if (n * c.ppu > c.maxStockPcs) { toast('Max stock reached', 'error'); }
    else { c.qty = n; }
    this.renderCart();
  },
  changeQty(i, d) {
    const c = this.cart[i]; if (!c) return;
    const live = Articles.items.find(x => x.id === c.id);
    if (live) c.maxStockPcs = live.stock || 0;
    c.qty += d;
    if (c.qty <= 0) this.cart.splice(i, 1);
    else if (c.qty * c.ppu > c.maxStockPcs) { c.qty -= d; toast('Max stock reached', 'error'); }
    this.renderCart();
  },
  async completeSale() {
    if (this._submitting) return;
    if (!this.cart.length) return toast('Add articles first', 'error');
    const customer = (document.getElementById('cust-name')?.value || '').trim();
    if (!customer) return toast('Enter party/customer name', 'error');

    // Live stock validation before committing
    for (const c of this.cart) {
      const live = Articles.items.find(x => x.id === c.id);
      const avail = live ? (live.stock || 0) : 0;
      if (c.qty * c.ppu > avail) {
        return toast(`Insufficient stock for ${c.name} (${avail} pcs left)`, 'error');
      }
    }

    const phone = (document.getElementById('cust-phone')?.value || '').trim();
    const notes = (document.getElementById('dispatch-notes')?.value || '').trim();
    const items = this.cart.map(c => ({ productId: c.id, name: c.name, qty: c.qty, unit: c.unit, ppu: c.ppu, pcsDispatched: c.qty * c.ppu }));
    const totalPcs = items.reduce((s, i) => s + i.pcsDispatched, 0);

    const submitBtn = document.querySelector('#cart-section .btn-gold');
    this._submitting = true;
    if (submitBtn) { submitBtn.classList.add('loading'); submitBtn.disabled = true; }

    try {
      const batch = db.batch();
      const saleRef = db.collection('sales').doc();
      batch.set(saleRef, {
        items,
        totalPcs,
        customer,
        phone,
        notes,
        date: firebase.firestore.FieldValue.serverTimestamp(),
        user: auth.currentUser.email
      });
      for (const c of this.cart) {
        const pcs = c.qty * c.ppu;
        const p = Articles.items.find(x => x.id === c.id);
        batch.update(db.collection('products').doc(c.id), {
          stock: firebase.firestore.FieldValue.increment(-pcs),
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        batch.set(db.collection('stockLog').doc(), {
          productId: c.id,
          productName: c.name,
          type: 'sale',
          qty: pcs,
          prev: p ? (p.stock || 0) : 0,
          now: p ? ((p.stock || 0) - pcs) : 0,
          date: firebase.firestore.FieldValue.serverTimestamp(),
          user: auth.currentUser.email
        });
      }
      await batch.commit();

      if (typeof Articles.invalidateSalesCache === 'function') Articles.invalidateSalesCache();
      if (typeof window.LedgerData !== 'undefined' && window.LedgerData.invalidate) window.LedgerData.invalidate();
      if (typeof window.AIEngineSync !== 'undefined' && window.AIEngineSync.invalidate) window.AIEngineSync.invalidate();
      if (typeof window.updateDashboardAIBanner === 'function') window.updateDashboardAIBanner();

      toast(`Dispatched ${totalPcs} pcs to ${customer}!`, 'success');
      Sales._lastDispatch = { customer, phone, notes, items, totalPcs, date: new Date(), user: auth.currentUser.email };
      openModal(`<div class="modal-header"><h3>✅ Dispatch Successful</h3><button class="modal-close" onclick="closeModal()" aria-label="Close"><span class="material-icons-round">close</span></button></div>
        <div class="modal-body" style="text-align:center;padding:24px">
          <span class="material-icons-round" style="font-size:56px;color:var(--success);margin-bottom:12px">check_circle</span>
          <h3 style="margin-bottom:4px">${totalPcs} pcs dispatched to ${escapeHtml(customer)}</h3>
          <p style="color:var(--text-muted);font-size:.85rem;margin-bottom:20px">${items.length} article${items.length > 1 ? 's' : ''}</p>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
            <button class="btn btn-gold" style="width:auto" onclick="Sales.printLastDispatch();closeModal()"><span class="material-icons-round">print</span>Print Slip</button>
            <button class="btn btn-outline" style="width:auto;color:#15803d;border-color:rgba(21,128,61,.35)" onclick="Sales.shareLastDispatchWhatsApp()"><span class="material-icons-round">share</span>WhatsApp Slip</button>
            <button class="btn btn-outline" style="width:auto" onclick="closeModal()"><span class="material-icons-round">close</span>Close</button>
          </div>
        </div>`);
      this.cart = []; this.renderCart();
      document.getElementById('cust-name').value = '';
      document.getElementById('cust-phone').value = '';
      if (document.getElementById('dispatch-notes')) document.getElementById('dispatch-notes').value = '';
      this.loadProducts();
    } catch (err) { toast(friendlyError(err), 'error'); }
    finally {
      this._submitting = false;
      if (submitBtn) { submitBtn.classList.remove('loading'); submitBtn.disabled = false; }
    }
  },
  _lastDispatch: null,
  printLastDispatch() {
    const d = this._lastDispatch; if (!d) return toast('No dispatch to print', 'error');
    this.printDispatchSlip(d);
  },
  shareLastDispatchWhatsApp() {
    const d = this._lastDispatch; if (!d) return toast('No dispatch to share', 'error');
    const lines = [
      `📦 *DISPATCH SLIP — Real Madrid*`,
      `Party: *${d.customer || 'Walk-in'}*`,
      ...(d.items || []).map((it, idx) => `${idx + 1}. ${it.name} — ${it.qty} ${it.unit && it.unit !== 'pcs' ? it.unit : 'pcs'} (${it.pcsDispatched || it.qty} pcs)`),
      `Total: *${d.totalPcs || 0} pcs*`
    ];
    if (d.notes) lines.push(`Notes: ${d.notes}`);
    const cleanPhone = (d.phone || '').replace(/[^0-9]/g, '');
    const waUrl = cleanPhone.length >= 10
      ? `https://wa.me/${cleanPhone.length === 10 ? '91' + cleanPhone : cleanPhone}?text=${encodeURIComponent(lines.join('\n'))}`
      : `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  },
  printDispatchSlip(d) {
    const dt = d.date ? (d.date.toDate ? d.date.toDate() : new Date(d.date)) : null;
    const dateStr = dt ? dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
    const timeStr = dt ? dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—';
    let html = `<div class="info-row"><span class="label">Party / Customer</span><span class="value">${escapeHtml(d.customer || 'Walk-in')}</span></div>`;
    if (d.phone) html += `<div class="info-row"><span class="label">Phone</span><span class="value">${escapeHtml(d.phone)}</span></div>`;
    html += `<div class="info-row"><span class="label">Date</span><span class="value">${dateStr} · ${timeStr}</span></div>`;
    html += `<div class="info-row"><span class="label">Dispatched By</span><span class="value">${escapeHtml(d.user || '—')}</span></div>`;
    html += `<div class="section-title">Items Dispatched</div>`;
    html += `<table><thead><tr><th>#</th><th>Article</th><th>Qty</th><th>Unit</th><th>Total Pcs</th></tr></thead><tbody>`;
    (d.items || []).forEach((it, idx) => {
      const pcs = it.pcsDispatched || it.qty || 0;
      const unitLabel = (it.unit && it.unit !== 'pcs') ? escapeHtml(it.unit) : 'pcs';
      html += `<tr><td>${idx + 1}</td><td style="font-weight:600">${escapeHtml(it.name || '')}</td><td style="font-weight:700">${it.qty}</td><td>${unitLabel}</td><td style="font-weight:700">${pcs} pcs</td></tr>`;
    });
    html += `</tbody></table>`;
    html += `<div class="total-row">Total: ${d.totalPcs || 0} pcs</div>`;
    if (d.notes) html += `<div class="notes">📝 ${escapeHtml(d.notes)}</div>`;
    html += `<div class="signature-area"><div class="sig-box"><div class="sig-line">Sender Signature</div></div><div class="sig-box"><div class="sig-line">Receiver Signature</div></div></div>`;
    printContent('Dispatch Slip — ' + (d.customer || 'Walk-in'), html, 'Dispatch Slip / Challan');
  },
  _historyData: [],
  async loadHistory() {
    const dateVal = document.getElementById('history-date')?.value || '', el = document.getElementById('history-list');
    if (!el) return;
    showLoading(el);
    try {
      let q = db.collection('sales').orderBy('date', 'desc').limit(50);
      if (dateVal) {
        const s = parseLocalDateInput(dateVal, false);
        const e = parseLocalDateInput(dateVal, true);
        if (s && e) {
          q = db.collection('sales').where('date', '>=', firebase.firestore.Timestamp.fromDate(s)).where('date', '<=', firebase.firestore.Timestamp.fromDate(e)).orderBy('date', 'desc');
        }
      }
      const snap = await q.get();
      this._historyData = [];
      if (snap.empty) { el.innerHTML = '<div class="empty-state"><span class="material-icons-round">receipt_long</span><p>No dispatches found</p></div>'; return; }
      const frag = document.createDocumentFragment();
      snap.forEach(d => {
        const s = d.data(); const saleId = d.id; const items = s.items || [];
        this._historyData.push({ ...s, _id: saleId });
        let totalPcs = 0; items.forEach(i => totalPcs += (i.pcsDispatched || i.qty || 0));
        const detailRows = items.map(i => {
          const unitLabel = (i.unit && i.unit !== 'pcs') ? escapeHtml(i.unit) : 'pcs';
          const pcs = i.pcsDispatched || i.qty || 0;
          return `<div style="display:flex;justify-content:space-between;padding:4px 0;font-size:.8rem;color:var(--text-secondary)"><span>• ${escapeHtml(i.name || '')}</span><span style="font-weight:600">${i.qty} ${unitLabel}${i.ppu && i.ppu > 1 ? ' (' + pcs + ' pcs)' : ''}</span></div>`;
        }).join('');
        const idx = this._historyData.length - 1;
        const div = document.createElement('div');
        div.style.cssText = 'border-bottom:1px solid var(--border);padding:14px 20px';
        div.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;gap:8px;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:12px"><div class="hi-icon" style="background:rgba(13,159,110,.08);color:var(--success);width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center"><span class="material-icons-round">local_shipping</span></div>
              <div><div style="font-weight:700;font-size:.92rem">${escapeHtml(s.customer || 'Walk-in')}</div><div style="font-size:.75rem;color:var(--text-muted)">${formatDate(s.date)} ${formatTime(s.date)} · by ${escapeHtml(s.user || '')}</div></div></div>
            <div style="display:flex;align-items:center;gap:10px;margin-left:auto">
              <button class="btn btn-sm btn-outline" onclick="event.stopPropagation();Sales.printDispatchSlip(Sales._historyData[${idx}])" title="Print Slip" aria-label="Print Slip" style="padding:6px 8px"><span class="material-icons-round" style="font-size:16px">print</span></button>
              ${_isAdmin ? `<button class="btn btn-sm btn-danger" onclick="event.stopPropagation();Sales.deleteDispatch('${escapeHtml(saleId)}',${idx})" title="Delete" aria-label="Delete Dispatch" style="padding:6px 8px"><span class="material-icons-round" style="font-size:16px">delete</span></button>` : ''}
              <div style="text-align:right"><div style="font-weight:800;font-size:1rem">${totalPcs} pcs</div><div style="font-size:.72rem;color:var(--text-muted)">${items.length} article${items.length > 1 ? 's' : ''}</div></div>
            </div></div>
          <div style="background:var(--bg-input);border-radius:8px;padding:8px 12px;margin-top:4px">${detailRows}</div>
          ${s.notes ? '<div style="font-size:.78rem;color:var(--text-muted);margin-top:6px;font-style:italic">📝 ' + escapeHtml(s.notes) + '</div>' : ''}
          ${s.phone ? '<div style="font-size:.75rem;color:var(--text-muted);margin-top:2px">📞 ' + escapeHtml(s.phone) + '</div>' : ''}`;
        frag.appendChild(div);
      });
      el.innerHTML = '';
      el.appendChild(frag);
    } catch (err) { toast(friendlyError(err), 'error'); }
  },
  _pendingDeleteSaleId: null,
  deleteDispatch(saleId, idx) {
    if (!_isAdmin) return toast('Only admins can delete dispatches', 'error');
    Sales._pendingDeleteSaleId = saleId;
    confirmAction('Delete Dispatch?', 'This will remove this dispatch from active views and safely store it in your database archive vault for recovery.', async () => {
      try {
        const id = Sales._pendingDeleteSaleId;
        const ref = db.collection('sales').doc(id);
        const snap = await ref.get();
        const batch = db.batch();
        if (snap.exists) {
          batch.set(db.collection('archive_sales').doc(id), {
            ...snap.data(),
            _archivedAt: firebase.firestore.FieldValue.serverTimestamp(),
            _archivedBy: (auth.currentUser && auth.currentUser.email) ? auth.currentUser.email : 'admin'
          });
        }
        batch.delete(ref);
        await batch.commit();
        if (typeof Articles.invalidateSalesCache === 'function') Articles.invalidateSalesCache();
        if (typeof window.LedgerData !== 'undefined' && window.LedgerData.invalidate) window.LedgerData.invalidate();
        if (typeof window.AIEngineSync !== 'undefined' && window.AIEngineSync.invalidate) window.AIEngineSync.invalidate();
        toast('Dispatch safely moved to archive vault', 'info');
        if (typeof AdminTools !== 'undefined' && AdminTools.loadArchiveStats) AdminTools.loadArchiveStats();
        Sales.loadHistory();
        Dashboard.load();
      } catch (err) { toast(friendlyError(err), 'error'); }
    });
  },
  exportCSV() {
    if (!this._historyData.length) return toast('No data to export', 'error');
    const headers = ['Date', 'Time', 'Customer', 'Phone', 'Article', 'Qty', 'Unit', 'Pcs', 'Notes', 'By'];
    const rows = [];
    this._historyData.forEach(s => {
      const dt = s.date ? (s.date.toDate ? s.date.toDate() : new Date(s.date)) : null;
      const dateStr = dt ? dt.toLocaleDateString('en-IN') : '';
      const timeStr = dt ? dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '';
      (s.items || []).forEach(i => {
        rows.push([dateStr, timeStr, s.customer || '', s.phone || '', i.name, i.qty, (i.unit && i.unit !== 'pcs') ? i.unit : 'pcs', i.pcsDispatched || i.qty || 0, s.notes || '', (s.user || '').split('@')[0]]);
      });
    });
    const dateLabel = document.getElementById('history-date')?.value || 'all';
    downloadCSV(`dispatches_${dateLabel}.csv`, headers, rows);
  },
  printAllHistory() {
    if (!this._historyData.length) return toast('No dispatches to print', 'error');
    let html = '';
    let grandTotal = 0;
    this._historyData.forEach((s, idx) => {
      const items = s.items || [];
      let totalPcs = 0; items.forEach(i => totalPcs += (i.pcsDispatched || i.qty || 0));
      grandTotal += totalPcs;
      html += `<div class="section-title">${idx + 1}. ${escapeHtml(s.customer || 'Walk-in')} — ${formatDate(s.date)} ${formatTime(s.date)}</div>`;
      html += `<table><thead><tr><th>Article</th><th>Qty</th><th>Unit</th><th>Pcs</th></tr></thead><tbody>`;
      items.forEach(i => {
        const pcs = i.pcsDispatched || i.qty || 0;
        html += `<tr><td>${escapeHtml(i.name || '')}</td><td style="font-weight:700">${i.qty}</td><td>${escapeHtml((i.unit && i.unit !== 'pcs') ? i.unit : 'pcs')}</td><td style="font-weight:700">${pcs}</td></tr>`;
      });
      html += `</tbody></table>`;
      html += `<div style="text-align:right;font-weight:700;font-size:12px;margin-bottom:12px">Subtotal: ${totalPcs} pcs</div>`;
    });
    html += `<div class="total-row">Grand Total: ${grandTotal} pcs · ${this._historyData.length} dispatch${this._historyData.length > 1 ? 'es' : ''}</div>`;
    const dateLabel = document.getElementById('history-date')?.value || 'All Recent';
    printContent('Dispatch History — Real Madrid', html, 'Dispatch History — ' + dateLabel);
  }
};

/* ── Stock Log (with filters) ── */
const StockLog = {
  _logData: [],
  async load() {
    const el = document.getElementById('stock-log-list');
    if (!el) return;
    showLoading(el);
    try {
      const dateVal = document.getElementById('log-date')?.value || '';
      const searchVal = (document.getElementById('log-search')?.value || '').trim().toLowerCase();
      const typeVal = document.getElementById('log-type')?.value || '';

      let q;
      if (dateVal) {
        const s = parseLocalDateInput(dateVal, false);
        const e = parseLocalDateInput(dateVal, true);
        q = (s && e)
          ? db.collection('stockLog').where('date', '>=', firebase.firestore.Timestamp.fromDate(s)).where('date', '<=', firebase.firestore.Timestamp.fromDate(e)).orderBy('date', 'desc')
          : db.collection('stockLog').orderBy('date', 'desc').limit(100);
      } else {
        q = db.collection('stockLog').orderBy('date', 'desc').limit(100);
      }
      const snap = await q.get();
      this._logData = [];
      let allLogs = [];
      snap.forEach(d => allLogs.push({ ...d.data(), _id: d.id }));

      if (searchVal) {
        allLogs = allLogs.filter(l =>
          (l.productName || '').toLowerCase().includes(searchVal) ||
          (l.user || '').toLowerCase().includes(searchVal)
        );
      }
      if (typeVal) allLogs = allLogs.filter(l => l.type === typeVal);

      if (!allLogs.length) { el.innerHTML = '<div class="empty-state"><span class="material-icons-round">assignment</span><p>No stock changes found</p></div>'; return; }

      this._logData = allLogs;
      const frag = document.createDocumentFragment();
      allLogs.forEach(l => {
        const isSale = l.type === 'sale';
        const isRemove = l.type === 'remove';
        const isReturn = l.type === 'return';
        const iconClass = isReturn ? 'add' : isSale ? 'sale' : isRemove ? 'sale' : 'add';
        const icon = isReturn ? 'assignment_return' : isSale ? 'local_shipping' : isRemove ? 'remove_circle' : 'add_circle';
        const typeLabel = isReturn ? 'Returned' : isSale ? 'Dispatched' : isRemove ? 'Removed' : l.type === 'add' ? 'Added' : escapeHtml(l.type || '');
        const div = document.createElement('div');
        div.className = 'history-item';
        const prod = (typeof Articles !== 'undefined' && Articles.items) ? Articles.items.find(x => x.id === l.productId) : null;
        const prodHasUnit = prod && prod.unit && prod.unit !== 'pcs' && (prod.pcsPerUnit || 1) > 1;
        const sign = isReturn ? '+' : (isSale || isRemove) ? '-' : '+';
        const amtClass = isReturn ? 'positive' : (isSale || isRemove) ? 'negative' : 'positive';
        let amtHtml = '';
        if (prodHasUnit) {
          amtHtml = `<div style="text-align:right"><div class="hi-amount ${amtClass}">${sign}${escapeHtml(formatStock(l.qty, prod.unit, prod.pcsPerUnit))}</div><div style="font-size:.72rem;color:var(--text-muted);font-weight:600">${sign}${l.qty} pcs</div></div>`;
        } else {
          amtHtml = `<div class="hi-amount ${amtClass}">${sign}${l.qty} pcs</div>`;
        }
        div.innerHTML = `<div class="hi-left"><div class="hi-icon ${iconClass}"><span class="material-icons-round">${icon}</span></div><div class="hi-info"><div class="hi-title">${escapeHtml(l.productName || 'Product')}</div><div class="hi-sub">${formatDate(l.date)} ${formatTime(l.date)} · ${typeLabel} · ${escapeHtml((l.user || '').split('@')[0])}</div></div></div><div style="display:flex;align-items:center;gap:10px">${amtHtml}${_isAdmin ? `<button class="btn btn-sm btn-danger" onclick="event.stopPropagation();StockLog.deleteEntry('${escapeHtml(l._id)}')" aria-label="Delete log entry" style="padding:4px 6px"><span class="material-icons-round" style="font-size:14px">delete</span></button>` : ''}</div>`;
        frag.appendChild(div);
      });
      el.innerHTML = '';
      el.appendChild(frag);
    } catch (err) { toast(friendlyError(err), 'error'); }
  },
  _pendingDeleteId: null,
  deleteEntry(logId) {
    if (!_isAdmin) return toast('Only admins can delete log entries', 'error');
    StockLog._pendingDeleteId = logId;
    confirmAction('Delete Log Entry?', 'This will remove this stock log entry. It will not affect current stock levels.', async () => {
      try {
        await db.collection('stockLog').doc(StockLog._pendingDeleteId).delete();
        toast('Log entry deleted', 'info');
        StockLog.load();
      } catch (err) { toast(friendlyError(err), 'error'); }
    });
  },
  exportCSV() {
    if (!this._logData.length) return toast('No data to export', 'error');
    const headers = ['Date', 'Time', 'Article', 'Type', 'Qty (pcs)', 'Before', 'After', 'By'];
    const rows = this._logData.map(l => {
      const dt = l.date ? (l.date.toDate ? l.date.toDate() : new Date(l.date)) : null;
      return [
        dt ? dt.toLocaleDateString('en-IN') : '',
        dt ? dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '',
        l.productName || '', l.type || '',
        ((l.type === 'sale' || l.type === 'remove') ? '-' : '+') + l.qty,
        l.prev != null ? l.prev : '', l.now != null ? l.now : '',
        (l.user || '').split('@')[0]
      ];
    });
    downloadCSV('stock_log.csv', headers, rows);
  },
  printLog() {
    if (!this._logData.length) return toast('No stock log to print', 'error');
    let html = `<table><thead><tr><th>Article</th><th>Type</th><th>Qty</th><th>Before</th><th>After</th><th>Date</th><th>By</th></tr></thead><tbody>`;
    this._logData.forEach(l => {
      const isSale = l.type === 'sale' || l.type === 'remove';
      const dateStr = l.date ? (l.date.toDate ? l.date.toDate() : new Date(l.date)).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—';
      html += `<tr><td style="font-weight:600">${escapeHtml(l.productName || '—')}</td><td><span class="badge ${isSale ? 'badge-low' : 'badge-ok'}">${escapeHtml(l.type || '')}</span></td><td style="font-weight:700;color:${isSale ? '#dc2626' : '#059669'}">${isSale ? '-' : '+'}${l.qty}</td><td>${l.prev != null ? l.prev : '—'}</td><td style="font-weight:600">${l.now != null ? l.now : '—'}</td><td>${dateStr}</td><td style="font-size:11px">${escapeHtml((l.user || '').split('@')[0])}</td></tr>`;
    });
    html += `</tbody></table>`;
    printContent('Stock Log — Real Madrid', html, 'Stock Movement Log');
  }
};

/* ── WhatsApp Reports ── */
const WhatsApp = {
  _report: '',
  async loadPage() {
    try {
      const doc = await db.collection('settings').doc('whatsapp').get();
      if (doc.exists) {
        const d = doc.data();
        const n = document.getElementById('wa-number'); const s = document.getElementById('wa-shop');
        if (n) n.value = d.number || ''; if (s) s.value = d.shopName || '';
      }
    } catch (e) { }
    this.loadHistory();
  },
  async saveSettings() {
    const number = (document.getElementById('wa-number').value || '').trim().replace(/[^0-9]/g, '');
    const shopName = (document.getElementById('wa-shop').value || '').trim();
    if (!number || number.length < 10) return toast('Enter valid WhatsApp number', 'error');
    try {
      await db.collection('settings').doc('whatsapp').set({ number, shopName, updatedAt: firebase.firestore.FieldValue.serverTimestamp(), updatedBy: auth.currentUser.email }, { merge: true });
      toast('Settings saved!', 'success');
    } catch (e) { toast(friendlyError(e), 'error'); }
  },
  async generateReport() {
    const preview = document.getElementById('report-preview'); if (preview) preview.textContent = 'Generating...';
    try {
      const settDoc = await db.collection('settings').doc('whatsapp').get(); const shopName = settDoc.exists ? (settDoc.data().shopName || 'UnitedIQ') : 'UnitedIQ';
      const today = new Date(); today.setHours(0, 0, 0, 0); const todayEnd = new Date(); todayEnd.setHours(23, 59, 59, 999);
      const tsS = firebase.firestore.Timestamp.fromDate(today), tsE = firebase.firestore.Timestamp.fromDate(todayEnd);
      const salesSnap = await db.collection('sales').where('date', '>=', tsS).where('date', '<=', tsE).orderBy('date', 'desc').get();
      let totalPcsDispatched = 0; const dispatchBreakdown = [];
      salesSnap.forEach(d => { const s = d.data(); (s.items || []).forEach(i => { const pcs = i.pcsDispatched || i.qty || 0; totalPcsDispatched += pcs; dispatchBreakdown.push({ name: i.name, qty: i.qty, unit: i.unit || 'pcs', pcs, customer: s.customer || 'Walk-in' }); }); });
      const stockSnap = await db.collection('stockLog').where('date', '>=', tsS).where('date', '<=', tsE).orderBy('date', 'desc').get();
      let totalIn = 0; const inItems = [];
      stockSnap.forEach(d => { const l = d.data(); if (l.type === 'add') { totalIn += (l.qty || 0); inItems.push({ name: l.productName, qty: l.qty }); } });
      const items = Articles.items.length ? Articles.items : [];
      let totalArticles = items.length, totalStock = 0, lowItems = [];
      if (items.length) {
        items.forEach(p => { totalStock += (p.stock || 0); if ((p.stock || 0) <= (p.minStock || 5)) lowItems.push({ name: p.name, stock: p.stock || 0 }); });
      } else {
        const prodSnap = await db.collection('products').get();
        prodSnap.forEach(d => { const p = d.data(); totalArticles++; totalStock += (p.stock || 0); if ((p.stock || 0) <= (p.minStock || 5)) lowItems.push({ name: p.name, stock: p.stock || 0 }); });
      }
      const dateStr = today.toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' });
      const timeStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
      let msg = `━━━━━━━━━━━━━━━━━━━━\n📊 *${shopName} — Daily Report*\n📅 ${dateStr}\n🕐 Generated at ${timeStr}\n━━━━━━━━━━━━━━━━━━━━\n\n`;
      msg += `📦 *DISPATCH SUMMARY*\n├ Total Dispatched: ${totalPcsDispatched} pcs\n├ Transactions: ${salesSnap.size}\n`;
      if (dispatchBreakdown.length) { msg += `\n📋 *Dispatched Items:*\n`; const grouped = {}; dispatchBreakdown.forEach(s => { const key = s.name + ' → ' + s.customer; if (!grouped[key]) grouped[key] = { pcs: 0 }; grouped[key].pcs += s.pcs; }); Object.entries(grouped).forEach(([key, data]) => { msg += `  • ${key} — ${data.pcs} pcs\n`; }); }
      msg += `\n📦 *STOCK RECEIVED*\n├ Total In: ${totalIn} pcs\n`;
      if (inItems.length) { const g = {}; inItems.forEach(s => { g[s.name] = (g[s.name] || 0) + s.qty; }); Object.entries(g).forEach(([n, q]) => { msg += `  • ${n} — +${q} pcs\n`; }); } else msg += `└ No stock received\n`;
      msg += `\n🏪 *INVENTORY SNAPSHOT*\n├ Total Articles: ${totalArticles}\n├ Total Stock: ${totalStock} pcs\n└ Low Stock Alerts: ${lowItems.length}\n`;
      if (lowItems.length) { msg += `\n⚠️ *LOW STOCK:*\n`; lowItems.forEach(i => { msg += `  🔴 ${i.name} — ${i.stock} pcs\n`; }); }
      msg += `\n━━━━━━━━━━━━━━━━━━━━\n_Sent via UnitedIQ_`;
      this._report = msg; if (preview) preview.textContent = msg; toast('Report generated!', 'success');
    } catch (err) { console.error(err); if (preview) preview.textContent = 'Error: ' + err.message; toast('Failed', 'error'); }
  },
  async sendReport() {
    if (!this._report) { await this.generateReport(); if (!this._report) return; }
    let number = ''; try { const doc = await db.collection('settings').doc('whatsapp').get(); if (doc.exists) number = doc.data().number || ''; } catch (e) { }
    if (!number) number = (document.getElementById('wa-number').value || '').trim().replace(/[^0-9]/g, '');
    if (!number) return toast('Set WhatsApp number first!', 'error');
    window.open(`https://wa.me/${number}?text=${encodeURIComponent(this._report)}`, '_blank', 'noopener,noreferrer');
    try { await db.collection('reportHistory').add({ sentTo: number, reportText: this._report, sentAt: firebase.firestore.FieldValue.serverTimestamp(), sentBy: auth.currentUser.email }); toast('Opened in WhatsApp!', 'success'); this.loadHistory(); } catch (e) { }
  },
  async loadHistory() {
    const el = document.getElementById('report-history'); if (!el) return;
    try {
      const snap = await db.collection('reportHistory').orderBy('sentAt', 'desc').limit(20).get();
      if (snap.empty) { el.innerHTML = '<div class="empty-state"><span class="material-icons-round">history</span><p>No reports sent</p></div>'; return; }
      el.innerHTML = '';
      snap.forEach(d => {
        const r = d.data();
        el.innerHTML += `<div class="history-item"><div class="hi-left"><div class="hi-icon" style="background:rgba(37,99,235,.08);color:var(--info)"><span class="material-icons-round">send</span></div><div class="hi-info"><div class="hi-title">Report → ${escapeHtml(r.sentTo || '')}</div><div class="hi-sub">${r.sentAt ? formatDate(r.sentAt) + ' ' + formatTime(r.sentAt) : ''} · ${escapeHtml(r.sentBy || '')}</div></div></div><button class="btn btn-sm btn-outline" onclick="WhatsApp.resendReport('${escapeHtml(d.id)}')"><span class="material-icons-round" style="font-size:14px">replay</span>Resend</button></div>`;
      });
    } catch (e) { }
  },
  async resendReport(id) {
    try {
      const doc = await db.collection('reportHistory').doc(id).get();
      if (!doc.exists) return toast('Not found', 'error');
      window.open(`https://wa.me/${doc.data().sentTo}?text=${encodeURIComponent(doc.data().reportText || '')}`, '_blank', 'noopener,noreferrer');
      toast('Reopened!', 'success');
    } catch (e) { toast(friendlyError(e), 'error'); }
  }
};

/* ── Analytics ── */
const Analytics = {
  _period: 'week',
  setPeriod(period, el) {
    this._period = period;
    document.querySelectorAll('.analytics-period-chips .chip').forEach(c => c.classList.remove('active'));
    if (el) el.classList.add('active');
    this.load();
  },
  _getDateRange() {
    const now = new Date();
    if (this._period === 'week') {
      const s = new Date(now); s.setDate(s.getDate() - s.getDay()); s.setHours(0, 0, 0, 0);
      return s;
    } else if (this._period === 'month') {
      return new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (this._period === '30days') {
      const s = new Date(now); s.setDate(s.getDate() - 30); s.setHours(0, 0, 0, 0);
      return s;
    }
    return null;
  },
  async load() {
    try {
      const startDate = this._getDateRange();
      let salesQuery = db.collection('sales').orderBy('date', 'desc');
      if (startDate) salesQuery = salesQuery.where('date', '>=', firebase.firestore.Timestamp.fromDate(startDate));
      let logQuery = db.collection('stockLog').orderBy('date', 'desc');
      if (startDate) logQuery = logQuery.where('date', '>=', firebase.firestore.Timestamp.fromDate(startDate));
      const [salesSnap, logSnap] = await Promise.all([salesQuery.get(), logQuery.get()]);

      let totalDispatched = 0;
      const customers = new Set();
      const articleMap = {};
      const customerMap = {};
      const dailyMap = {};

      salesSnap.forEach(d => {
        const s = d.data();
        if (s.customer) customers.add(s.customer);
        const dt = s.date ? (s.date.toDate ? s.date.toDate() : new Date(s.date)) : null;
        const dayKey = dt ? toLocalDateKey(dt) : 'unknown';
        (s.items || []).forEach(i => {
          const pcs = i.pcsDispatched || i.qty || 0;
          totalDispatched += pcs;
          const aName = i.name || 'Unknown';
          articleMap[aName] = (articleMap[aName] || 0) + pcs;
          const cName = s.customer || 'Walk-in';
          customerMap[cName] = (customerMap[cName] || 0) + pcs;
          dailyMap[dayKey] = (dailyMap[dayKey] || 0) + pcs;
        });
      });

      let totalStockIn = 0, totalReturns = 0;
      logSnap.forEach(d => {
        const l = d.data();
        if (l.type === 'add') totalStockIn += (l.qty || 0);
        if (l.type === 'return') totalReturns += (l.qty || 0);
      });

      document.getElementById('an-dispatched').textContent = totalDispatched;
      document.getElementById('an-stockin').textContent = totalStockIn;
      document.getElementById('an-returns').textContent = totalReturns;
      document.getElementById('an-customers').textContent = customers.size;

      const topArticles = Object.entries(articleMap).sort((a, b) => b[1] - a[1]).slice(0, 10);
      const artEl = document.getElementById('analytics-top-articles');
      if (!topArticles.length) {
        artEl.innerHTML = '<div class="empty-state"><span class="material-icons-round">insights</span><p>No dispatch data</p></div>';
      } else {
        const maxArt = topArticles[0][1];
        artEl.innerHTML = topArticles.map((a, i) => {
          const pct = Math.round((a[1] / maxArt) * 100);
          return `<div class="analytics-bar-row"><div class="analytics-bar-label"><span class="analytics-bar-rank">${i + 1}</span><span class="analytics-bar-name">${escapeHtml(a[0])}</span></div><div class="analytics-bar-track"><div class="analytics-bar-fill" style="width:${pct}%"></div></div><span class="analytics-bar-value">${a[1]} pcs</span></div>`;
        }).join('');
      }

      const topCustomers = Object.entries(customerMap).sort((a, b) => b[1] - a[1]).slice(0, 10);
      const custEl = document.getElementById('analytics-top-customers');
      if (!topCustomers.length) {
        custEl.innerHTML = '<div class="empty-state"><span class="material-icons-round">insights</span><p>No dispatch data</p></div>';
      } else {
        const maxCust = topCustomers[0][1];
        custEl.innerHTML = topCustomers.map((c, i) => {
          const pct = Math.round((c[1] / maxCust) * 100);
          return `<div class="analytics-bar-row"><div class="analytics-bar-label"><span class="analytics-bar-rank">${i + 1}</span><span class="analytics-bar-name">${escapeHtml(c[0])}</span></div><div class="analytics-bar-track"><div class="analytics-bar-fill customer" style="width:${pct}%"></div></div><span class="analytics-bar-value">${c[1]} pcs</span></div>`;
        }).join('');
      }

      const trendEl = document.getElementById('analytics-trend');
      const days = this._period === 'week' ? 7 : 30;
      const trendData = [];
      const now = new Date();
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(now); d.setDate(d.getDate() - i);
        const key = toLocalDateKey(d);
        const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
        trendData.push({ key, label, pcs: dailyMap[key] || 0 });
      }
      const maxDay = Math.max(...trendData.map(d => d.pcs), 1);
      if (!trendData.some(d => d.pcs > 0)) {
        trendEl.innerHTML = '<div class="empty-state"><span class="material-icons-round">insights</span><p>No dispatch data for this period</p></div>';
      } else {
        trendEl.innerHTML = '<div class="analytics-trend-chart">' + trendData.map(d => {
          const h = Math.max(Math.round((d.pcs / maxDay) * 100), d.pcs > 0 ? 4 : 0);
          return `<div class="analytics-trend-col"><div class="analytics-trend-val">${d.pcs || ''}</div><div class="analytics-trend-bar" style="height:${h}%"></div><div class="analytics-trend-label">${d.label}</div></div>`;
        }).join('') + '</div>';
      }
    } catch (err) { console.error(err); toast(friendlyError(err), 'error'); }
  }
};

/* ── Returns ── */
const Returns = {
  _submitting: false,
  async load() {
    this.populateArticles();
    this.loadHistory();
  },
  populateArticles() {
    const search = (document.getElementById('return-art-search')?.value || '').trim().toLowerCase();
    const sel = document.getElementById('return-article');
    if (!sel) return;
    const current = sel.value;
    sel.innerHTML = '<option value="">— Select article —</option>';
    Articles.items.filter(p => !search || (p.name || '').toLowerCase().includes(search)).forEach(p => {
      sel.innerHTML += `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name || '')} (${escapeHtml(formatStock(p.stock, p.unit, p.pcsPerUnit))})</option>`;
    });
    if (current) sel.value = current;
  },
  filterArticles() { this.populateArticles(); },
  async submit() {
    if (this._submitting) return;
    const productId = document.getElementById('return-article')?.value;
    if (!productId) return toast('Select an article', 'error');
    const qty = parseInt(document.getElementById('return-qty')?.value, 10) || 0;
    if (qty <= 0) return toast('Enter a valid quantity', 'error');
    const customer = (document.getElementById('return-customer')?.value || '').trim();
    if (!customer) return toast('Enter customer name', 'error');
    const reason = (document.getElementById('return-reason')?.value || '').trim();
    const p = Articles.items.find(x => x.id === productId);
    if (!p) return toast('Article not found', 'error');

    const btn = document.querySelector('#page-returns .btn-gold');
    this._submitting = true;
    if (btn) { btn.classList.add('loading'); btn.disabled = true; }
    try {
      const batch = db.batch();
      batch.update(db.collection('products').doc(productId), {
        stock: firebase.firestore.FieldValue.increment(qty),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      batch.set(db.collection('stockLog').doc(), {
        productId,
        productName: p.name,
        type: 'return',
        qty,
        prev: p.stock || 0,
        now: (p.stock || 0) + qty,
        date: firebase.firestore.FieldValue.serverTimestamp(),
        user: auth.currentUser.email
      });
      batch.set(db.collection('returns').doc(), {
        productId,
        productName: p.name,
        qty,
        customer,
        reason,
        date: firebase.firestore.FieldValue.serverTimestamp(),
        user: auth.currentUser.email
      });
      await batch.commit();

      if (typeof Articles.invalidateSalesCache === 'function') Articles.invalidateSalesCache();
      toast(`Returned ${qty} pcs of ${p.name}`, 'success');
      document.getElementById('return-qty').value = '';
      document.getElementById('return-customer').value = '';
      if (document.getElementById('return-reason')) document.getElementById('return-reason').value = '';
      document.getElementById('return-article').value = '';
      this.loadHistory();
    } catch (err) { toast(friendlyError(err), 'error'); }
    finally {
      this._submitting = false;
      if (btn) { btn.classList.remove('loading'); btn.disabled = false; }
    }
  },
  async loadHistory() {
    const el = document.getElementById('returns-list');
    if (!el) return;
    showLoading(el);
    try {
      const snap = await db.collection('returns').orderBy('date', 'desc').limit(50).get();
      if (snap.empty) {
        el.innerHTML = '<div class="empty-state"><span class="material-icons-round">assignment_return</span><p>No returns recorded yet</p></div>';
        return;
      }
      const frag = document.createDocumentFragment();
      snap.forEach(d => {
        const r = d.data();
        const div = document.createElement('div');
        div.className = 'history-item';
        const prod = (typeof Articles !== 'undefined' && Articles.items) ? Articles.items.find(x => x.id === r.productId) : null;
        const prodHasUnit = prod && prod.unit && prod.unit !== 'pcs' && (prod.pcsPerUnit || 1) > 1;
        const retAmtHtml = prodHasUnit
          ? `<div style="text-align:right"><div class="hi-amount positive">+${escapeHtml(formatStock(r.qty, prod.unit, prod.pcsPerUnit))}</div><div style="font-size:.72rem;color:var(--text-muted);font-weight:600">+${r.qty} pcs</div></div>`
          : `<div class="hi-amount positive">+${r.qty} pcs</div>`;
        div.innerHTML = `<div class="hi-left"><div class="hi-icon" style="background:rgba(37,99,235,.08);color:var(--info)"><span class="material-icons-round">assignment_return</span></div><div class="hi-info"><div class="hi-title">${escapeHtml(r.productName || 'Product')}</div><div class="hi-sub">${formatDate(r.date)} ${formatTime(r.date)} · ${escapeHtml(r.customer || '—')} · ${escapeHtml((r.user || '').split('@')[0])}${r.reason ? ' · ' + escapeHtml(r.reason) : ''}</div></div></div>${retAmtHtml}`;
        frag.appendChild(div);
      });
      el.innerHTML = '';
      el.appendChild(frag);
    } catch (err) { toast(friendlyError(err), 'error'); }
  }
};
