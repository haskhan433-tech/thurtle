/* UnitedIQ Core v9 — High-Speed Offline-Ready & Accessible Engine */
const firebaseConfig = {
  apiKey: "AIzaSyCzrwh2OQ2A-7H4qekqpI3umAYWBvVKS0Q",
  authDomain: "thrutle-inventory.firebaseapp.com",
  projectId: "thrutle-inventory",
  storageBucket: "thrutle-inventory.firebasestorage.app",
  messagingSenderId: "502073456976",
  appId: "1:502073456976:web:ad876993a742088918d455"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const auth = firebase.auth();
try {
  db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
} catch (e) {}

/* ── Utilities ── */
function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}
window.escapeHtml = escapeHtml;

function toLocalDateKey(dt) {
  const d = dt && dt.toDate ? dt.toDate() : (dt ? new Date(dt) : new Date());
  if (isNaN(d.getTime())) return 'unknown';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
window.toLocalDateKey = toLocalDateKey;

function debounce(fn, ms=300) {
  let t; return function(...args) { clearTimeout(t); t = setTimeout(() => fn.apply(this, args), ms); };
}

function toast(msg, type='info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const icon = document.createElement('span');
  icon.className = 'material-icons-round';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = type === 'success' ? 'check_circle' : type === 'error' ? 'error' : type === 'warning' ? 'warning' : 'info';
  const txt = document.createElement('span');
  txt.textContent = String(msg ?? '');
  t.appendChild(icon);
  t.appendChild(txt);
  container.appendChild(t);
  setTimeout(() => { t.classList.add('fadeOut'); setTimeout(() => t.remove(), 300); }, 3200);
}

let _lastFocusedBeforeModal = null;
function openModal(html) {
  _lastFocusedBeforeModal = document.activeElement;
  const box = document.getElementById('modal-box');
  const ov = document.getElementById('modal-overlay');
  if (box) box.innerHTML = html;
  if (ov) {
    ov.classList.add('show');
    ov.setAttribute('aria-hidden', 'false');
    const focusTarget = box?.querySelector('input:not([type="hidden"]), button, select, textarea, [tabindex]');
    if (focusTarget) setTimeout(() => focusTarget.focus({ preventScroll: true }), 40);
  }
}
function closeModal() {
  const mo = document.getElementById('modal-overlay');
  if (mo && mo.querySelector('.bsc-modal, .bsc-prescan-modal') && window.BuckleScanner) {
    if (typeof window.BuckleScanner.stopAnalysisLoop === 'function') window.BuckleScanner.stopAnalysisLoop();
    if (window.BuckleScanner.stream) {
      try { window.BuckleScanner.stream.getTracks().forEach(t => t.stop()); } catch (_) {}
      window.BuckleScanner.stream = null;
    }
  }
  if (mo) {
    mo.classList.remove('show');
    mo.setAttribute('aria-hidden', 'true');
  }
  const mb = document.getElementById('modal-box');
  if (mb) mb.innerHTML = '';
  if (_lastFocusedBeforeModal && typeof _lastFocusedBeforeModal.focus === 'function' && document.body.contains(_lastFocusedBeforeModal)) {
    try { _lastFocusedBeforeModal.focus({ preventScroll: true }); } catch (e) {}
  }
  _lastFocusedBeforeModal = null;
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const waM = document.getElementById('wa-modal');
  if (waM && waM.classList.contains('show') && typeof window.closeWaModal === 'function') {
    window.closeWaModal(); return;
  }
  const pWaM = document.getElementById('party-wa-modal');
  if (pWaM && pWaM.classList.contains('show') && typeof window.closePartyModal === 'function') {
    window.closePartyModal(); return;
  }
  const linterM = document.getElementById('chl-linter-modal') || document.getElementById('linter-modal');
  if (linterM && linterM.style.display !== 'none') {
    linterM.remove(); return;
  }
  const mo = document.getElementById('modal-overlay');
  if (mo && mo.classList.contains('show')) {
    if (mo.querySelector('.bsc-modal, .bsc-prescan-modal') && window.BuckleScanner && typeof window.BuckleScanner.close === 'function') {
      window.BuckleScanner.close();
    } else {
      closeModal();
    }
    return;
  }
  const sidePop = document.getElementById('cb-side-popup');
  if (sidePop && sidePop.classList.contains('show') && window.ComebackProofEngine) {
    window.ComebackProofEngine.closeSidePopup();
  }
});

function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  sidebar.classList.toggle('open');
  if (sidebar.classList.contains('open')) {
    overlay.classList.add('show');
  } else {
    overlay.classList.remove('show');
  }
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebar-overlay').classList.remove('show');
}

/* Profile Dropdown */
function toggleProfileDropdown(e) {
  e.stopPropagation();
  const dd = document.getElementById('header-user-dropdown');
  dd.classList.toggle('show');
  // Close More menu if open
  const mm = document.getElementById('more-menu');
  if (mm) mm.classList.remove('show');
}
function closeProfileDropdown() {
  document.getElementById('header-user-dropdown').classList.remove('show');
}

/* More Menu (bottom nav) */
function toggleMoreMenu(e) {
  e.stopPropagation();
  const mm = document.getElementById('more-menu');
  mm.classList.toggle('show');
  // Close profile dropdown if open
  closeProfileDropdown();
}
function navigateFromMore(page, e) {
  e.stopPropagation();
  document.getElementById('more-menu').classList.remove('show');
  navigate(page);
}

/* Close dropdowns on click outside */
document.addEventListener('click', function(e) {
  const dd = document.getElementById('header-user-dropdown');
  const mm = document.getElementById('more-menu');
  if (dd && !e.target.closest('.header-profile-btn') && !e.target.closest('.header-user-dropdown')) {
    dd.classList.remove('show');
  }
  if (mm && !e.target.closest('#bnav-more') && !e.target.closest('#more-menu')) {
    mm.classList.remove('show');
  }
});

function formatDate(ts) { if (!ts) return ''; const d = ts.toDate ? ts.toDate() : new Date(ts); return d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}); }
function formatTime(ts) { if (!ts) return ''; const d = ts.toDate ? ts.toDate() : new Date(ts); return d.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}); }

function showLoading(el) {
  if (el) el.innerHTML = '<div class="spinner-overlay"><div class="spinner"></div><span style="color:var(--text-muted);font-size:.82rem">Loading...</span></div>';
}

function friendlyError(err) {
  const map = {
    'permission-denied': 'You don\'t have permission for this action.',
    'unavailable': 'Service temporarily unavailable. Check your internet.',
    'not-found': 'The requested data was not found.',
    'deadline-exceeded': 'Request timed out. Please try again.',
    'resource-exhausted': 'Too many requests. Please wait a moment.',
    'unauthenticated': 'Please sign in again.',
    'already-exists': 'This record already exists.'
  };
  if (err && err.code) {
    const key = err.code.replace('firestore/', '').replace('auth/', '');
    if (map[key]) return map[key];
  }
  return err?.message || 'Something went wrong. Please try again.';
}

/* ── Password Visibility Toggle ── */
function togglePassword(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  if (btn) {
    const icon = btn.querySelector('.material-icons-round');
    if (icon) icon.textContent = show ? 'visibility_off' : 'visibility';
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    btn.setAttribute('aria-pressed', String(show));
  }
}

/* ── Custom Confirm Modal ── */
let _pendingConfirmAction = null;
function confirmAction(title, message, onConfirm, iconType='danger') {
  _pendingConfirmAction = onConfirm;
  openModal(`<div class="confirm-modal-body">
    <span class="material-icons-round confirm-icon ${iconType}">${iconType==='danger'?'delete_forever':'warning'}</span>
    <h3>${escapeHtml(title)}</h3>
    <p>${escapeHtml(message)}</p>
    <div class="confirm-actions">
      <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn btn-danger" id="confirm-btn" onclick="closeModal();if(_pendingConfirmAction)_pendingConfirmAction()"><span class="material-icons-round" style="font-size:16px">check</span>Confirm</button>
    </div>
  </div>`);
}

/* ── CSV Export Helper ── */
function downloadCSV(filename, headers, rows) {
  const escape = (v) => '"' + String(v || '').replace(/"/g, '""') + '"';
  let csv = headers.map(escape).join(',') + '\n';
  rows.forEach(r => { csv += r.map(escape).join(',') + '\n'; });
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
  toast('Downloaded ' + filename, 'success');
}

/* ── Print ── */
function printContent(title, bodyHtml, subtitle) {
  const win = window.open('', '_blank', 'width=800,height=600');
  if (!win) return toast('Please allow pop-ups to print', 'warning');
  win.document.write(`<!DOCTYPE html><html><head><title>${escapeHtml(title)}</title>
    <style>
      *{box-sizing:border-box;margin:0;padding:0}
      body{font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1a1a2e;padding:24px 32px;font-size:13px}
      .print-header{text-align:center;border-bottom:2px solid #b8860b;padding-bottom:16px;margin-bottom:20px}
      .print-header h1{font-size:20px;font-weight:800;color:#b8860b;margin-bottom:2px}
      .print-header .subtitle{font-size:12px;color:#666;margin-top:4px}
      .print-header .date{font-size:11px;color:#999;margin-top:4px}
      table{width:100%;border-collapse:collapse;margin:12px 0}
      th{text-align:left;padding:8px 10px;font-size:11px;font-weight:700;text-transform:uppercase;color:#666;border-bottom:2px solid #e5e5e5;letter-spacing:.5px}
      td{padding:8px 10px;font-size:12px;border-bottom:1px solid #eee}
      tr:last-child td{border-bottom:none}
      .section-title{font-size:14px;font-weight:700;margin:18px 0 8px;padding:6px 0;border-bottom:1px solid #ddd}
      .info-row{display:flex;justify-content:space-between;padding:4px 0;font-size:12px}
      .info-row .label{color:#666}
      .info-row .value{font-weight:700}
      .total-row{font-size:14px;font-weight:800;padding:10px 0;border-top:2px solid #1a1a2e;margin-top:8px}
      .badge{display:inline-block;padding:2px 8px;border-radius:10px;font-size:10px;font-weight:700;text-transform:uppercase}
      .badge-low{background:#fee2e2;color:#dc2626}
      .badge-ok{background:#d1fae5;color:#059669}
      .notes{font-size:11px;color:#666;font-style:italic;margin-top:8px;padding:8px;background:#f9f9f9;border-radius:6px}
      .footer{text-align:center;margin-top:24px;padding-top:12px;border-top:1px solid #ddd;font-size:10px;color:#999}
      .signature-area{display:flex;justify-content:space-between;margin-top:48px;padding-top:12px}
      .sig-box{text-align:center;width:40%}
      .sig-line{border-top:1px solid #333;padding-top:6px;font-size:11px;color:#666}
      @media print{body{padding:16px}@page{margin:12mm}}
    </style>
  </head><body>
    <div class="print-header">
      <h1>Real Madrid</h1>
      ${subtitle ? '<div class="subtitle">'+escapeHtml(subtitle)+'</div>' : ''}
      <div class="date">${new Date().toLocaleDateString('en-IN',{weekday:'long',day:'2-digit',month:'short',year:'numeric'})} · ${new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}</div>
    </div>
    ${bodyHtml}
    <div class="footer">Generated by Thrutle Inventory · thrutle-inventory.web.app</div>
  </body></html>`);
  win.document.close();
  win.onload = () => { win.print(); };
}

function formatStock(stock, unit, pcsPerUnit) {
  stock = stock || 0; unit = unit || 'pcs'; pcsPerUnit = pcsPerUnit || 1;
  if (unit === 'pcs' || pcsPerUnit <= 1) return `${stock} pcs`;
  if (stock === 0) return `0 ${unit}`;
  const boxes = Math.floor(stock / pcsPerUnit);
  const remainder = stock % pcsPerUnit;
  if (boxes === 0) return `${remainder} pcs`;
  let result = `${boxes} ${unit}`;
  if (remainder > 0) result += ` + ${remainder} pcs`;
  return result;
}

/* ── Navigation ── */
let _activePage = 'dashboard';
function navigate(page) {
  _activePage = page;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const targetPage = document.getElementById('page-' + page);
  if (targetPage) targetPage.classList.add('active');
  document.querySelectorAll('.nav-item,.bnav-item').forEach(n => n.classList.toggle('active', n.dataset.page === page));
  // Also highlight More button if navigating to a More menu page
  const morePages = ['stock-log','reports','users','analytics','returns','ai-predictions','dead-stock'];
  const moreBtn = document.getElementById('bnav-more');
  if (moreBtn) {
    moreBtn.classList.toggle('active', morePages.includes(page));
  }
  // Update More menu item active states
  document.querySelectorAll('.more-menu-item').forEach(n => n.classList.toggle('active', n.dataset.page === page));
  const names = {dashboard:'Dashboard',articles:'Articles',inventory:'Stock Update','new-sale':'New Dispatch',history:'Dispatch History','stock-log':'Stock Log',reports:'WhatsApp Reports',users:'User Management',analytics:'Analytics',returns:'Returns','ai-predictions':'AI Stock & Reorder Radar','dead-stock':'Dead Stock & Aging Finder'};
  const pageTitle = names[page] || page;
  document.getElementById('page-name').textContent = pageTitle;
  document.title = `${pageTitle} — Real Madrid`;
  if (page==='dashboard' && typeof Dashboard !== 'undefined') Dashboard.load();
  if (page==='articles') Articles.render();
  if (page==='inventory' && typeof Inventory !== 'undefined') Inventory.render();
  if (page==='new-sale' && typeof Sales !== 'undefined') Sales.loadProducts();
  if (page==='history' && typeof Sales !== 'undefined') Sales.loadHistory();
  if (page==='stock-log' && typeof StockLog !== 'undefined') StockLog.load();
  if (page==='reports' && typeof WhatsApp !== 'undefined') WhatsApp.loadPage();
  if (page==='users') { UserMgmt.loadUsers(); if (typeof AdminTools !== 'undefined' && AdminTools.loadArchiveStats) AdminTools.loadArchiveStats(); }
  if (page==='analytics' && typeof Analytics !== 'undefined') Analytics.load();
  if (page==='returns' && typeof Returns !== 'undefined') Returns.load();
  if (page==='ai-predictions' && window.initAIEngine) window.initAIEngine();
  if (page==='dead-stock' && typeof DeadStock !== 'undefined') DeadStock.load();
  if (window.innerWidth < 768) closeSidebar();
  // Close any open menus
  closeProfileDropdown();
  const mm = document.getElementById('more-menu');
  if (mm) mm.classList.remove('show');
}

/* ── Image Resize ── */
function resizeImage(file, maxW=400) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ratio = Math.min(maxW / img.width, maxW / img.height, 1);
        canvas.width = img.width * ratio; canvas.height = img.height * ratio;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function userIdToEmail(userId) {
  return userId.trim().toLowerCase() + '@unitediq.app';
}

let _isAdmin = false;

/* ── Auth ── */
const Auth = {
  _initialized: false,
  init() {
    if (this._initialized) return;
    this._initialized = true;
    // Failsafe in case network stalls completely
    const splashTimer = setTimeout(() => {
      document.getElementById('splash-screen')?.classList.add('hide');
    }, 4500);

    auth.onAuthStateChanged(async user => {
      clearTimeout(splashTimer);
      document.getElementById('splash-screen')?.classList.add('hide');
      if (user) {
        try {
          // Use cached token for instant zero-latency UI unlock; refresh claims async in background
          const token = await user.getIdTokenResult(false);
          _isAdmin = token.claims.admin === true || user.email === 'ekaduss@unitediq.app';
          user.getIdTokenResult(true).then(fresh => {
            const freshAdmin = fresh.claims.admin === true || user.email === 'ekaduss@unitediq.app';
            if (freshAdmin !== _isAdmin) {
              _isAdmin = freshAdmin;
              Auth._applyAdminUI(_isAdmin);
            }
          }).catch(() => {});
        } catch(e) {
          _isAdmin = false;
          await auth.signOut();
          toast('Your account has been disabled. Contact admin.', 'error');
          return;
        }
        document.getElementById('auth-section').style.display = 'none';
        document.getElementById('app-section').style.display = 'block';
        const name = user.displayName || user.email.split('@')[0];
        const initial = name.charAt(0).toUpperCase();
        document.getElementById('user-name').textContent = name;
        document.getElementById('user-avatar').textContent = initial;
        const headerAvatarEl = document.getElementById('header-avatar-letter');
        const dropdownAvatarEl = document.getElementById('dropdown-avatar-letter');
        const dropdownNameEl = document.getElementById('dropdown-user-name');
        const dropdownRoleEl = document.getElementById('dropdown-user-role');
        if (headerAvatarEl) headerAvatarEl.textContent = initial;
        if (dropdownAvatarEl) dropdownAvatarEl.textContent = initial;
        if (dropdownNameEl) dropdownNameEl.textContent = name;
        if (dropdownRoleEl) dropdownRoleEl.textContent = _isAdmin ? 'Admin' : 'Staff';
        Auth._applyAdminUI(_isAdmin);
        Articles.listen();
        if (typeof Dashboard !== 'undefined') Dashboard.load();
        if (typeof window.initV31 === 'function') window.initV31();
        if (typeof window.ComebackProofEngine !== 'undefined' && window.ComebackProofEngine.showLoginSidePopup) {
          setTimeout(() => window.ComebackProofEngine.showLoginSidePopup(true), 850);
        }
      } else {
        if (typeof window.ComebackProofEngine !== 'undefined' && window.ComebackProofEngine.resetLoginPopup) {
          window.ComebackProofEngine.resetLoginPopup();
        }
        document.getElementById('auth-section').style.display = 'flex';
        document.getElementById('app-section').style.display = 'none';
        _isAdmin = false;
      }
    });
    document.getElementById('login-form').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = e.target.querySelector('button[type="submit"]');
      const userId = document.getElementById('login-userid').value.trim();
      const password = document.getElementById('login-password').value;
      if (!userId) return toast('Please enter your User ID', 'error');
      btn.classList.add('loading'); btn.disabled = true;
      try {
        await auth.signInWithEmailAndPassword(userIdToEmail(userId), password);
        toast('Welcome back!','success');
      } catch(err) {
        if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password') {
          toast('Invalid User ID or Password', 'error');
        } else {
          toast(friendlyError(err), 'error');
        }
      } finally {
        btn.classList.remove('loading'); btn.disabled = false;
      }
    });
  },
  _applyAdminUI(isAdmin) {
    const navUsers = document.getElementById('nav-users');
    if (navUsers) navUsers.style.display = isAdmin ? '' : 'none';
    const dropdownUsersLink = document.getElementById('dropdown-users-link');
    if (dropdownUsersLink) dropdownUsersLink.style.display = isAdmin ? '' : 'none';
    const bnavMoreUsers = document.getElementById('bnav-more-users');
    if (bnavMoreUsers) bnavMoreUsers.style.display = isAdmin ? '' : 'none';
  },
  logout() { auth.signOut(); toast('Signed out','info'); }
};

/* ── User Management ── */
const UserMgmt = {
  async createUser(e) {
    e.preventDefault();
    if (!_isAdmin) return toast('Only admins can create users', 'error');
    const name = document.getElementById('new-user-name').value.trim();
    const userId = document.getElementById('new-user-id').value.trim();
    const password = document.getElementById('new-user-pass').value;
    if (!name || !userId || !password) return toast('Fill all fields', 'error');
    if (/\s/.test(userId)) return toast('User ID cannot contain spaces', 'error');
    if (!/^[a-zA-Z0-9_.\-]+$/.test(userId)) return toast('Invalid User ID format', 'error');
    if (password.length < 6) return toast('Password must be at least 6 characters', 'error');
    const adminUser = auth.currentUser;
    const adminEmail = adminUser.email;
    try {
      const newEmail = userIdToEmail(userId);
      const cred = await auth.createUserWithEmailAndPassword(newEmail, password);
      await cred.user.updateProfile({ displayName: name });
      await db.collection('users').doc(cred.user.uid).set({
        userId: userId.toLowerCase(),
        name: name,
        email: newEmail,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        createdBy: adminEmail
      });
      await auth.signOut();
      toast('User "' + userId + '" created! Please sign back in as admin.', 'success');
      document.getElementById('new-user-name').value = '';
      document.getElementById('new-user-id').value = '';
      document.getElementById('new-user-pass').value = '';
    } catch(err) {
      if (err.code === 'auth/email-already-in-use') {
        toast('User ID "' + userId + '" is already taken!', 'error');
      } else {
        toast(friendlyError(err), 'error');
      }
    }
  },
  async loadUsers() {
    const el = document.getElementById('users-list');
    if (!el) return;
    showLoading(el);
    try {
      const snap = await db.collection('users').orderBy('createdAt', 'desc').get();
      if (snap.empty) {
        el.innerHTML = '<div class="empty-state"><span class="material-icons-round">group</span><p>No users created yet</p></div>';
        return;
      }
      el.innerHTML = '';
      snap.forEach(d => {
        const u = d.data();
        el.innerHTML += `<div class="history-item"><div class="hi-left"><div class="hi-icon" style="background:rgba(37,99,235,.08);color:var(--info)"><span class="material-icons-round">person</span></div><div class="hi-info"><div class="hi-title">${escapeHtml(u.name || 'Unknown')}</div><div class="hi-sub">ID: <strong>${escapeHtml(u.userId || '—')}</strong> · Created ${u.createdAt ? formatDate(u.createdAt) : '—'} · by ${escapeHtml(u.createdBy || '—')}</div></div></div></div>`;
      });
    } catch(err) { toast(friendlyError(err), 'error'); }
  }
};

/* ── Admin Tools — Archive Vault & Disaster Recovery ── */
const AdminTools = {
  // Safely archives each document to archive_<collection> before removing from active view
  async _archiveAndClearCollection(collectionName) {
    let count = 0;
    const batchSize = 100;
    const archiveCollection = 'archive_' + collectionName;
    while (true) {
      const snap = await db.collection(collectionName).limit(batchSize).get();
      if (snap.empty) break;
      const batch = db.batch();
      snap.forEach(doc => {
        const archiveRef = db.collection(archiveCollection).doc(doc.id);
        const data = doc.data();
        batch.set(archiveRef, {
          ...data,
          _archivedAt: firebase.firestore.FieldValue.serverTimestamp(),
          _archivedBy: (auth.currentUser && auth.currentUser.email) ? auth.currentUser.email : 'admin',
          _originalId: doc.id,
          _originalCollection: collectionName
        });
        batch.delete(doc.ref);
        count++;
      });
      await batch.commit();
    }
    return count;
  },

  // Clears active history but safely archives it in the database for 100% data preservation
  clearHistory(collection) {
    if (!_isAdmin) return toast('Only admins can do this', 'error');
    const labels = { sales: 'Dispatch History', stockLog: 'Stock Log', reportHistory: 'Report History' };
    const label = labels[collection] || collection;
    confirmAction(
      `Clear ${label}?`,
      `This will remove records from active views and SAFELY STORE them in your database recovery vault. You can restore them anytime with zero data loss.`,
      async () => {
        toast('Archiving and clearing ' + label + '...', 'info');
        try {
          const count = await AdminTools._archiveAndClearCollection(collection);
          toast(`Safely archived and cleared ${count} records from ${label}! Recoverable anytime.`, 'success');
          AdminTools.loadArchiveStats();
          if (collection === 'sales') Sales.loadHistory();
          if (collection === 'stockLog') StockLog.load();
          if (collection === 'reportHistory') WhatsApp.loadPage();
          Dashboard.load();
        } catch(err) { toast(friendlyError(err), 'error'); }
      }
    );
  },

  clearAllHistory() {
    if (!_isAdmin) return toast('Only admins can do this', 'error');
    confirmAction(
      'Clear ALL Active History?',
      'This will clear dispatches, stock logs, and report history from the app and SAFELY PRESERVE all records inside your database archive vault. Article data and stock levels remain intact. You can restore everything anytime.',
      async () => {
        toast('Safely archiving all history to vault...', 'info');
        try {
          const c1 = await AdminTools._archiveAndClearCollection('sales');
          const c2 = await AdminTools._archiveAndClearCollection('stockLog');
          const c3 = await AdminTools._archiveAndClearCollection('reportHistory');
          toast(`Safely archived ${c1 + c2 + c3} records to vault! Active history cleared.`, 'success');
          AdminTools.loadArchiveStats();
          if (typeof Sales !== 'undefined' && Sales.loadHistory) Sales.loadHistory();
          if (typeof StockLog !== 'undefined' && StockLog.load) StockLog.load();
          Dashboard.load();
        } catch(err) { toast(friendlyError(err), 'error'); }
      }
    );
  },

  // 1-Click Restoration from Archive Vault back to active app
  async restoreFromArchive(collectionName) {
    if (!_isAdmin) return toast('Only admins can restore data', 'error');
    const labels = { sales: 'Dispatches', stockLog: 'Stock Logs', reportHistory: 'Reports' };
    const label = labels[collectionName] || collectionName;
    const archiveCollection = 'archive_' + collectionName;

    confirmAction(
      `Restore ${label}?`,
      `This will recover all archived ${label} from the database vault back into active history.`,
      async () => {
        toast(`Restoring ${label} from vault...`, 'info');
        try {
          let restored = 0;
          const batchSize = 100;
          while (true) {
            const snap = await db.collection(archiveCollection).limit(batchSize).get();
            if (snap.empty) break;
            const batch = db.batch();
            snap.forEach(doc => {
              const data = doc.data();
              delete data._archivedAt;
              delete data._archivedBy;
              delete data._originalId;
              delete data._originalCollection;
              const targetRef = db.collection(collectionName).doc(doc.id);
              batch.set(targetRef, data);
              batch.delete(doc.ref);
              restored++;
            });
            await batch.commit();
          }
          toast(`Successfully restored ${restored} ${label} back to app!`, 'success');
          AdminTools.loadArchiveStats();
          if (collectionName === 'sales' && typeof Sales !== 'undefined' && Sales.loadHistory) Sales.loadHistory();
          if (collectionName === 'stockLog' && typeof StockLog !== 'undefined' && StockLog.load) StockLog.load();
          if (collectionName === 'reportHistory' && typeof WhatsApp !== 'undefined' && WhatsApp.loadPage) WhatsApp.loadPage();
          Dashboard.load();
        } catch(err) { toast(friendlyError(err), 'error'); }
      }
    );
  },

  async restoreAllFromArchive() {
    if (!_isAdmin) return toast('Only admins can restore data', 'error');
    confirmAction(
      'Restore ALL Archived History?',
      'This will recover all safely archived dispatches, stock logs, and reports back into the active application.',
      async () => {
        toast('Restoring all history from vault...', 'info');
        try {
          let totalRestored = 0;
          const collections = ['sales', 'stockLog', 'reportHistory'];
          for (const col of collections) {
            const archiveCollection = 'archive_' + col;
            while (true) {
              const snap = await db.collection(archiveCollection).limit(100).get();
              if (snap.empty) break;
              const batch = db.batch();
              snap.forEach(doc => {
                const data = doc.data();
                delete data._archivedAt;
                delete data._archivedBy;
                delete data._originalId;
                delete data._originalCollection;
                batch.set(db.collection(col).doc(doc.id), data);
                batch.delete(doc.ref);
                totalRestored++;
              });
              await batch.commit();
            }
          }
          toast(`Disaster recovery complete! Restored ${totalRestored} total records to app.`, 'success');
          AdminTools.loadArchiveStats();
          if (typeof Sales !== 'undefined' && Sales.loadHistory) Sales.loadHistory();
          if (typeof StockLog !== 'undefined' && StockLog.load) StockLog.load();
          Dashboard.load();
        } catch(err) { toast(friendlyError(err), 'error'); }
      }
    );
  },

  // Inspect the vault and show current archived record counts
  async loadArchiveStats() {
    try {
      const [sSnap, lSnap, rSnap] = await Promise.all([
        db.collection('archive_sales').limit(500).get().catch(() => ({ size: 0 })),
        db.collection('archive_stockLog').limit(500).get().catch(() => ({ size: 0 })),
        db.collection('archive_reportHistory').limit(500).get().catch(() => ({ size: 0 }))
      ]);
      const sEl = document.getElementById('vault-count-sales');
      const lEl = document.getElementById('vault-count-stockLog');
      const rEl = document.getElementById('vault-count-reports');
      if (sEl) sEl.textContent = sSnap.size + (sSnap.size === 500 ? '+' : '');
      if (lEl) lEl.textContent = lSnap.size + (lSnap.size === 500 ? '+' : '');
      if (rEl) rEl.textContent = rSnap.size + (rSnap.size === 500 ? '+' : '');
    } catch (e) {
      console.warn('Archive stats check:', e);
    }
  }
};

/* ── Articles ── */
let _tempPhoto = '';
const Articles = {
  items: [], activeType: 'all', unsub: null, viewMode: 'grid', _salesCache: null,
  invalidateSalesCache() { this._salesCache = null; },
  listen() {
    if (this.unsub) this.unsub();
    this.unsub = db.collection('products').orderBy('name').onSnapshot(snap => {
      this.items = []; snap.forEach(d => this.items.push({...d.data(), id: d.id}));
      if (_activePage === 'articles') this.render();
      else if (_activePage === 'inventory' && typeof Inventory !== 'undefined') Inventory.render();
      else if (_activePage === 'new-sale' && typeof Sales !== 'undefined') Sales.filterProducts();
      else if (_activePage === 'returns' && typeof Returns !== 'undefined') Returns.filterArticles();
      else if (_activePage === 'dashboard' && typeof Dashboard !== 'undefined') Dashboard.load();
      if (typeof window.updateDashboardAIBanner === 'function') window.updateDashboardAIBanner();
    });
  },
  setView(mode, el) {
    this.viewMode = mode;
    document.querySelectorAll('#art-view-toggle .view-btn').forEach(b => b.classList.remove('active'));
    el.classList.add('active'); this.render();
  },
  filterType(el) {
    document.querySelectorAll('#page-articles .chip').forEach(c => c.classList.remove('active'));
    el.classList.add('active'); this.activeType = el.dataset.type; this.render();
  },
  render() {
    const search = (document.getElementById('art-search')?.value || '').trim().toLowerCase();
    const list = this.items.filter(p => {
      if (this.activeType !== 'all' && p.type !== this.activeType) return false;
      if (!search) return true;
      return (p.name || '').toLowerCase().includes(search) ||
             (p.sku || '').toLowerCase().includes(search) ||
             (p.size || '').toLowerCase().includes(search) ||
             (p.color || '').toLowerCase().includes(search);
    });
    const pill = document.getElementById('art-count-pill');
    if (pill) pill.textContent = list.length === this.items.length ? `${this.items.length} articles` : `${list.length} of ${this.items.length}`;
    const grid = document.getElementById('articles-grid');
    if (!grid) return;
    grid.classList.toggle('list-view', this.viewMode === 'list');
    if (!list.length) { grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><span class="material-icons-round">style</span><p>No articles match your filter.</p></div>'; return; }
    const frag = document.createDocumentFragment();
    list.forEach(p => {
      const safeName = escapeHtml(p.name || 'Unnamed');
      const safeType = escapeHtml(p.type || 'buckle');
      const badge = p.type==='belt'?'badge-belt':p.type==='buckle'?'badge-buckle':'badge-accessory';
      const low = (p.stock||0) <= (p.minStock||5);
      const safePhoto = p.photo && (p.photo.startsWith('data:image/') || p.photo.startsWith('https://')) ? p.photo : '';
      const imgHtml = safePhoto ? `<img src="${safePhoto}" alt="${safeName}" loading="lazy" decoding="async">` : `<span class="material-icons-round" style="font-size:40px;color:var(--text-muted);opacity:.3">image</span>`;
      const stockDisplay = formatStock(p.stock, p.unit, p.pcsPerUnit);
      const div = document.createElement('div');
      div.className = 'product-card';
      const metaParts = [];
      if (p.size) metaParts.push('Size: ' + escapeHtml(p.size));
      if (p.color) metaParts.push(escapeHtml(p.color));
      if (p.sku) metaParts.push(escapeHtml(p.sku));
      if (p.unit && p.unit !== 'pcs') metaParts.push(`${escapeHtml(p.unit)}(${Number(p.pcsPerUnit)||1} pcs)`);
      div.innerHTML = `
        <div class="product-card-img" onclick="Articles.openHistory('${escapeHtml(p.id)}')" style="cursor:pointer">${imgHtml}</div>
        <div class="product-card-body" onclick="Articles.openHistory('${escapeHtml(p.id)}')" style="cursor:pointer">
          <span class="product-type-badge ${badge}">${safeType}</span>
          <h4>${safeName}</h4>
          <div class="product-meta">${metaParts.join(' · ')}</div>
          <div class="product-stock"><span class="stock-count ${low?'low':''}">${escapeHtml(stockDisplay)}</span></div>
        </div>
        <div class="product-actions">
          <button class="btn btn-sm btn-outline" onclick="Articles.openHistory('${escapeHtml(p.id)}')"><span class="material-icons-round" style="font-size:14px">history</span>History</button>
          <button class="btn btn-sm btn-outline" onclick="Articles.openEdit('${escapeHtml(p.id)}')"><span class="material-icons-round" style="font-size:14px">edit</span>Edit</button>
          <button class="btn btn-sm btn-danger" onclick="Articles.del('${escapeHtml(p.id)}')" aria-label="Delete ${safeName}"><span class="material-icons-round" style="font-size:14px">delete</span></button>
        </div>`;
      frag.appendChild(div);
    });
    grid.innerHTML = '';
    grid.appendChild(frag);
  },
  openAdd() {
    if (window.BuckleEntry && typeof window.BuckleEntry.open === "function") { return window.BuckleEntry.open(); }

    _tempPhoto = '';
    openModal(`<div class="modal-header"><h3>New Article</h3><button class="modal-close" onclick="closeModal()" aria-label="Close"><span class="material-icons-round">close</span></button></div>
      <div class="modal-body"><form id="art-form" onsubmit="Articles.save(event)">
        <div class="form-group"><label>Photo</label>
          <div class="photo-upload" id="photo-box" onclick="document.getElementById('photo-input').click()">
            <span class="material-icons-round">add_a_photo</span><span class="label">Tap to add photo</span>
            <input type="file" id="photo-input" accept="image/*" onchange="Articles.onPhoto(event)">
          </div></div>
        <div class="form-group"><label>Article Name</label><input type="text" id="pf-name" required placeholder="e.g. Classic Leather Belt" style="font-size:16px"></div>
        <div class="form-group"><label>Type</label><select id="pf-type" style="font-size:16px"><option value="buckle">Buckle</option><option value="belt">Belt</option><option value="accessory">Accessory</option></select></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <div class="form-group"><label>Size</label><input type="text" id="pf-size" placeholder="e.g. 32, Free" style="font-size:16px"></div>
          <div class="form-group"><label>Color</label><input type="text" id="pf-color" placeholder="e.g. Brown" style="font-size:16px"></div></div>
        <div class="form-group"><label>SKU</label><input type="text" id="pf-sku" placeholder="e.g. BLT-001" style="font-size:16px"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <div class="form-group"><label>Stock Unit</label><select id="pf-unit" onchange="Articles.onUnitChange()" style="font-size:16px">
            <option value="pcs">Pieces (pcs)</option><option value="box">Box</option><option value="dozen">Dozen</option><option value="bundle">Bundle</option><option value="pack">Pack</option><option value="Ctn">Ctn (Carton)</option>
          </select></div>
          <div class="form-group" id="pf-pcsPerUnit-group"><label>Pcs per Unit</label><input type="number" id="pf-pcsPerUnit" placeholder="e.g. 300" min="1" value="1" inputmode="numeric" pattern="[0-9]*" style="font-size:16px"></div>
        </div>
        <div class="form-group"><label>Min Stock Alert</label><input type="number" id="pf-min" placeholder="5" min="0" inputmode="numeric" pattern="[0-9]*" style="font-size:16px"></div>
        <input type="hidden" id="pf-id" value="">
        <div class="modal-footer" style="padding:16px 0 0"><button type="submit" class="btn btn-gold" style="min-height:46px;width:100%">Save Article</button></div>
      </form></div>`);
    Articles.onUnitChange();
  },
  onUnitChange() {
    const unit = document.getElementById('pf-unit')?.value || 'pcs';
    const group = document.getElementById('pf-pcsPerUnit-group');
    if (group) group.style.display = unit === 'pcs' ? 'none' : '';
  },
  async onPhoto(e) {
    const file = e.target.files[0]; if (!file) return;
    _tempPhoto = await resizeImage(file);
    document.getElementById('photo-box').innerHTML = `<img src="${_tempPhoto}" alt="preview"><input type="file" id="photo-input" accept="image/*" onchange="Articles.onPhoto(event)">`;
  },
  openEdit(id) {
    const p = this.items.find(x => x.id === id); if (!p) return;
    this.openAdd(); _tempPhoto = p.photo || '';
    document.querySelector('.modal-header h3').textContent = 'Edit Article';
    document.getElementById('pf-id').value = id;
    document.getElementById('pf-name').value = p.name||'';
    document.getElementById('pf-type').value = p.type||'buckle';
    document.getElementById('pf-size').value = p.size||'';
    document.getElementById('pf-color').value = p.color||'';
    document.getElementById('pf-sku').value = p.sku||'';
    document.getElementById('pf-min').value = p.minStock||5;
    document.getElementById('pf-unit').value = p.unit||'pcs';
    document.getElementById('pf-pcsPerUnit').value = p.pcsPerUnit||1;
    Articles.onUnitChange();
    if (p.photo) document.getElementById('photo-box').innerHTML = `<img src="${p.photo}" alt="preview"><input type="file" id="photo-input" accept="image/*" onchange="Articles.onPhoto(event)">`;
  },
  async save(e) {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    if (btn.disabled) return;
    btn.classList.add('loading'); btn.disabled = true;
    const id = document.getElementById('pf-id').value;
    const unit = document.getElementById('pf-unit').value;
    const pcsPerUnit = unit === 'pcs' ? 1 : (parseInt(document.getElementById('pf-pcsPerUnit').value) || 1);
    const data = {
      name: document.getElementById('pf-name').value.trim(),
      type: document.getElementById('pf-type').value,
      size: document.getElementById('pf-size').value.trim(),
      color: document.getElementById('pf-color').value.trim(),
      sku: document.getElementById('pf-sku').value.trim(),
      minStock: parseInt(document.getElementById('pf-min').value)||5,
      unit, pcsPerUnit, photo: _tempPhoto,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    try {
      let targetId = id;
      if (id) {
        await db.collection('products').doc(id).update(data);
        toast('Article updated!','success');
      } else {
        data.stock = 0;
        data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
        const ref = await db.collection('products').add(data);
        targetId = ref.id;
        toast('Article created!','success');
      }
      if (targetId && typeof window.visionV31 !== 'undefined' && window.visionV31.invalidateItem) {
        window.visionV31.invalidateItem(targetId);
      }
      if (typeof VisionEngine !== 'undefined' && VisionEngine._catalogCache) VisionEngine._catalogCache.clear();
      try {
        localStorage.removeItem('buckle_v4.2_sig_cache');
        localStorage.removeItem('buckle_v4.3_sig_cache');
      } catch(_) {}
      closeModal();
    } catch(err) { toast(friendlyError(err),'error'); }
    finally { btn.classList.remove('loading'); btn.disabled = false; }
  },
  async del(id) {
    confirmAction('Delete Article?', 'This will permanently delete this article and cannot be undone.', async () => {
      try {
        await db.collection('products').doc(id).delete();
        if (typeof window.visionV31 !== 'undefined' && window.visionV31.invalidateItem) window.visionV31.invalidateItem(id);
        toast('Deleted','info');
      } catch(err) { toast(friendlyError(err),'error'); }
    });
  },
  async openHistory(id) {
    const p = this.items.find(x => x.id === id); if (!p) return;
    const safeName = escapeHtml(p.name || '');
    const safePhoto = p.photo && (p.photo.startsWith('data:image/') || p.photo.startsWith('https://')) ? p.photo : '';
    const imgHtml = safePhoto ? `<img src="${safePhoto}" alt="${safeName}" style="width:100%;height:120px;object-fit:cover;border-radius:10px;margin-bottom:12px">` : '';
    const low = (p.stock||0) <= (p.minStock||5);
    const badge = p.type==='belt'?'badge-belt':p.type==='buckle'?'badge-buckle':'badge-accessory';
    openModal(`<div class="modal-header"><h3>${safeName}</h3><button class="modal-close" onclick="closeModal()" aria-label="Close"><span class="material-icons-round">close</span></button></div>
      <div class="modal-body">${imgHtml}
        <div style="display:flex;gap:12px;align-items:center;margin-bottom:16px;flex-wrap:wrap">
          <span class="product-type-badge ${badge}">${escapeHtml(p.type||'')}</span>
          <span style="font-size:.82rem;color:var(--text-muted)">${p.size?'Size: '+escapeHtml(p.size)+' · ':''}${escapeHtml(p.color||'')}${p.sku?' · SKU: '+escapeHtml(p.sku):''}</span>
          <span style="font-weight:800;font-size:1.1rem;margin-left:auto;${low?'color:var(--danger)':''}">${escapeHtml(formatStock(p.stock, p.unit, p.pcsPerUnit))}</span>
        </div>
        <div id="history-modal-content"><div class="spinner-overlay"><div class="spinner"></div><span style="color:var(--text-muted);font-size:.82rem">Loading history...</span></div></div>
      </div>`);
    try {
      const now = Date.now();
      const logPromise = db.collection('stockLog').where('productId','==',id).orderBy('date','desc').limit(100).get();
      const salesPromise = (this._salesCache && (now - this._salesCache.ts) < 30000)
        ? Promise.resolve(this._salesCache.docs)
        : db.collection('sales').orderBy('date','desc').limit(200).get().then(snap => {
            const docs = []; snap.forEach(d => docs.push(d.data()));
            this._salesCache = { ts: Date.now(), docs };
            return docs;
          });
      const [logSnap, salesDocs] = await Promise.all([logPromise, salesPromise]);
      const timeline = [];
      logSnap.forEach(d => { const l = d.data(); if (l.type === 'sale') return; timeline.push({ type: l.type, qty: l.qty, prev: l.prev, now: l.now, date: l.date, user: l.user, source: 'log' }); });
      salesDocs.forEach(s => { (s.items||[]).forEach(i => { if (i.productId === id) { timeline.push({ type:'dispatch', qty: i.pcsDispatched||i.qty||0, customer: s.customer, date: s.date, user: s.user, unit: i.unit, unitQty: i.qty, source:'sale' }); } }); });
      timeline.sort((a,b) => { const ta = a.date?(a.date.toDate?a.date.toDate():new Date(a.date)):new Date(0); const tb = b.date?(b.date.toDate?b.date.toDate():new Date(b.date)):new Date(0); return tb-ta; });
      const el = document.getElementById('history-modal-content');
      if (!el) return;
      if (!timeline.length) { el.innerHTML = '<div class="empty-state"><span class="material-icons-round">history</span><p>No history yet for this article</p></div>'; return; }
      let totalIn=0, totalOut=0;
      timeline.forEach(e => { if(e.type==='add'||e.type==='return') totalIn+=e.qty; else totalOut+=e.qty; });
      const hasUnit = p.unit && p.unit !== 'pcs' && (p.pcsPerUnit||1) > 1;
      let html = `<div style="display:flex;gap:16px;margin-bottom:16px;flex-wrap:wrap">
        <div style="flex:1;min-width:100px;background:rgba(13,159,110,.06);border-radius:10px;padding:12px;text-align:center">
          <div style="font-size:.7rem;color:var(--success);font-weight:700;text-transform:uppercase">Total In</div>
          <div style="font-size:1.15rem;font-weight:800;color:var(--success)">+${escapeHtml(hasUnit ? formatStock(totalIn, p.unit, p.pcsPerUnit) : totalIn + ' pcs')}</div>
          ${hasUnit ? `<div style="font-size:.72rem;color:var(--success);font-weight:600;opacity:.85;margin-top:2px">(+${totalIn} pcs)</div>` : ''}
        </div>
        <div style="flex:1;min-width:100px;background:rgba(220,38,38,.06);border-radius:10px;padding:12px;text-align:center">
          <div style="font-size:.7rem;color:var(--danger);font-weight:700;text-transform:uppercase">Total Out</div>
          <div style="font-size:1.15rem;font-weight:800;color:var(--danger)">-${escapeHtml(hasUnit ? formatStock(totalOut, p.unit, p.pcsPerUnit) : totalOut + ' pcs')}</div>
          ${hasUnit ? `<div style="font-size:.72rem;color:var(--danger);font-weight:600;opacity:.85;margin-top:2px">(-${totalOut} pcs)</div>` : ''}
        </div>
        <div style="flex:1;min-width:100px;background:rgba(37,99,235,.06);border-radius:10px;padding:12px;text-align:center">
          <div style="font-size:.7rem;color:var(--info);font-weight:700;text-transform:uppercase">Transactions</div>
          <div style="font-size:1.15rem;font-weight:800;color:var(--info);margin-top:${hasUnit?'8px':'0'}">${timeline.length}</div>
        </div>
      </div>`;
      html += '<div style="max-height:350px;overflow-y:auto">';
      timeline.forEach(e => {
        const isIn = e.type==='add' || e.type==='return';
        const isDispatch = e.type==='dispatch';
        const isRemove = e.type==='remove';
        const isReturn = e.type==='return';
        const icon = isDispatch?'local_shipping':isReturn?'assignment_return':isRemove?'remove_circle':'add_circle';
        const iconBg = isIn?'rgba(13,159,110,.08)':'rgba(220,38,38,.08)';
        const iconColor = isIn?'var(--success)':'var(--danger)';
        const custStr = e.customer ? escapeHtml(e.customer) : '';
        const label = isDispatch?'Dispatched'+(custStr?' → '+custStr:''):isReturn?'Returned'+(custStr?' ← '+custStr:''):isRemove?'Stock Removed':'Stock Added';
        const sign = isIn ? '+' : '-';
        const qtyColor = isIn ? 'var(--success)' : 'var(--danger)';
        const dateStr = e.date ? formatDate(e.date) + ' ' + formatTime(e.date) : '—';
        const userStr = escapeHtml((e.user || '').split('@')[0]);

        const itemUnit = e.unit || p.unit || 'pcs';
        const itemPpu = e.ppu || p.pcsPerUnit || 1;
        const itemHasUnit = itemUnit !== 'pcs' && itemPpu > 1;

        let primaryTally = '';
        let secondaryTally = '';

        if (itemHasUnit) {
          if (e.unitQty != null && e.unit && e.unit !== 'pcs') {
            primaryTally = `${sign}${e.unitQty} ${escapeHtml(e.unit)}`;
          } else {
            primaryTally = `${sign}${escapeHtml(formatStock(e.qty, itemUnit, itemPpu))}`;
          }
          secondaryTally = `${sign}${e.qty} pcs`;
        } else {
          primaryTally = `${sign}${e.qty} pcs`;
        }

        let stockInfo = '';
        if (e.source === 'log' && e.prev != null) {
          if (hasUnit) {
            stockInfo = ` · Stock: ${escapeHtml(formatStock(e.prev, p.unit, p.pcsPerUnit))} → ${escapeHtml(formatStock(e.now, p.unit, p.pcsPerUnit))}`;
          } else {
            stockInfo = ` · Stock: ${e.prev} → ${e.now}`;
          }
        }

        html += `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--border)">
          <div style="width:34px;height:34px;border-radius:9px;background:${iconBg};color:${iconColor};display:flex;align-items:center;justify-content:center;flex-shrink:0"><span class="material-icons-round" style="font-size:18px">${icon}</span></div>
          <div style="flex:1;min-width:0">
            <div style="font-weight:600;font-size:.85rem">${label}</div>
            <div style="font-size:.73rem;color:var(--text-muted)">${dateStr} · ${userStr}${stockInfo}</div>
          </div>
          <div style="text-align:right;flex-shrink:0">
            <div style="font-weight:800;font-size:.95rem;color:${qtyColor}">${primaryTally}</div>
            ${secondaryTally ? `<div style="font-size:.72rem;color:var(--text-muted);font-weight:600">${secondaryTally}</div>` : ''}
          </div>
        </div>`;
      });
      html += '</div>';
      el.innerHTML = html;
    } catch(err) {
      const el = document.getElementById('history-modal-content');
      if (el) el.innerHTML = '<div class="empty-state"><span class="material-icons-round">error</span><p>'+escapeHtml(friendlyError(err))+'</p></div>';
    }
  }
};

/* ── Search Clear Helper ── */
function bindSearchClear(inputId, clearBtnId, onRender) {
  const input = document.getElementById(inputId);
  const btn = document.getElementById(clearBtnId);
  if (!input) return;
  const syncClear = () => { if (btn) btn.classList.toggle('show', Boolean(input.value)); };
  const debouncedRender = debounce(onRender, 220);
  input.addEventListener('input', () => { syncClear(); debouncedRender(); });
  if (btn) {
    btn.addEventListener('click', () => {
      input.value = '';
      syncClear();
      onRender();
      input.focus();
    });
  }
  syncClear();
}

/* ── Debounced Search Bindings ── */
document.addEventListener('DOMContentLoaded', () => {
  bindSearchClear('art-search', 'art-search-clear', () => Articles.render());
  bindSearchClear('inv-search', 'inv-search-clear', () => Inventory.render());
  bindSearchClear('sale-search', 'sale-search-clear', () => Sales.filterProducts());
  bindSearchClear('log-search', 'log-search-clear', () => StockLog.load());
  bindSearchClear('return-art-search', 'return-art-search-clear', () => Returns.filterArticles());
  bindSearchClear('ds-search', 'ds-search-clear', () => typeof DeadStock !== 'undefined' && DeadStock.render());
});

document.querySelectorAll('.nav-item').forEach(item => item.addEventListener('click', () => navigate(item.dataset.page)));
Auth.init();
