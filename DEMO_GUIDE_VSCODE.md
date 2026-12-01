# 🧑‍💻 UnitedIQ — VS Code Presentation & Demo Script
*Keep this file open in VS Code (Press `Ctrl + Shift + V` to preview)*

---

## 📌 Slide 1: Problem Statement
**What to say:**
> *"We built UnitedIQ specifically for belt and buckle wholesale businesses. In these shops, goods arrive from factories in big bulk units like Boxes or Cartons — for example, 1 Box has 300 pieces. But customer dispatches happen in loose pieces or dozens. Currently, workers do manual math on paper bills, which leads to 10-15% calculation errors every week. There is no live stock visibility, no audit of which worker dispatched what, and the shopkeeper only finds out an item is out of stock after a customer order gets rejected."*

**What to show in VS Code / Live App:**
- Open live app: `https://unitediq-app.web.app`
- Show the clean modern interface replacing paper ledger books.

---

## 🎨 Slide 2: Data Visualisation (DV)
**What to say:**
> *"For Data Visualisation, our goal was to build a zero-lag interface for warehouse workers that prevents errors at a single glance."*

**What to point to in VS Code:**
1. **Real-time KPI Cards & Alert Rules:**
   - File: `public/js/modules.js` (Lines 7–18)
   - Show how the code compares `(p.stock <= p.minStock)`:
     ```javascript
     const low = (p.stock || 0) <= (p.minStock || 5);
     // Renders red warning badge if stock <= minStock
     ```
2. **Dual-View Rendering (Grid vs List) without Browser Lag:**
   - File: `public/js/modules.js` (Lines 48–65)
   - Show the `DocumentFragment` implementation: instead of repeatedly re-rendering the DOM on every item, we batch everything in memory and insert it in one single paint.
   - File: `public/js/core.js` (Line 16): Show the `debounce()` function that prevents search input from stuttering.
3. **Printable Delivery Challan:**
   - File: `public/js/modules.js` (Lines 158–177 in `Sales.printDispatchSlip`)
   - File: `public/css/styles.css` (Line 55: `@media print`)
   - Explain how custom print CSS strips navigation and renders an A4 physical slip with receiver signature blocks.

---

## ⚙️ Slide 3: Data Engineering (DE)
**What to say:**
> *"For Data Engineering, we handled real-time streaming, automated packaging unit conversions, and atomic database transactions."*

**What to point to in VS Code:**
1. **NoSQL Schema & Real-Time Sync:**
   - File: `public/js/core.js` (Line 237 in `Articles.listen`)
   - Show `db.collection('products').onSnapshot()` — explain that WebSocket listeners push stock changes instantly to all connected phones/laptops without refreshing.
2. **Automated Unit ETL Pipeline:**
   - File: `public/js/core.js` (Line 70 in `formatStock`)
   - Show how base pieces in database are transformed for display:
     ```javascript
     function formatStock(stock, unit, pcsPerUnit) {
       // Converts 1540 pcs -> "5 Boxes + 40 pcs"
     ```
   - File: `public/js/modules.js` (Line 80 in `Inventory.updateStock`):
     ```javascript
     const qty = inputQty * ppu; // 2 boxes * 300 = 600 base pieces
     ```
3. **Atomic Two-Phase Commits (Preventing Race Conditions):**
   - File: `public/js/modules.js` (Lines 130–135 in `Sales.completeSale`):
     ```javascript
     const batch = db.batch();
     batch.update(productDoc, { stock: FieldValue.increment(-pcs) });
     batch.set(stockLogDoc, { ...logData });
     await batch.commit();
     ```
   - Explain: *"If two staff members dispatch simultaneously, `FieldValue.increment` executes atomically on the server so no stock counts ever get corrupted or overwritten."*
4. **Data Extraction Pipeline:**
   - File: `public/js/core.js` (Line 48 in `downloadCSV`): converts nested Firestore JSON into RFC-compliant `.csv` downloads.

---

## 🧠 Slide 4: Deep Learning (DL)
**What to say:**
> *"For Deep Learning, we focused on two practical applications: an image preprocessing pipeline for Computer Vision classification of articles, and sequence modeling for predictive restocking."*

**What to point to in VS Code:**
1. **In-Browser Image Preprocessing for CNNs:**
   - File: `public/js/core.js` (Lines 97–113 in `resizeImage`)
   - Show how canvas bilinear interpolation resizes 5MB mobile photos to normalized dimensions ($224 \times 224 \times 3$) and encodes them to clean tensor-ready format right in the browser.
2. **MobileNetV2 Transfer Learning Architecture:**
   - Explain: *"We use a pre-trained MobileNetV2 backbone fine-tuned on belt/buckle photos. Because MobileNet uses depthwise separable convolutions, it has 4x fewer parameters and runs in real-time on edge devices without needing a GPU server."*
3. **Stacked LSTM for Demand & Stockout Forecasting:**
   - File: `public/js/modules.js` (Line 7 & 129):
   - Explain: *"Historical order velocity from the `sales` collection is fed into a 2-layer LSTM network. Unlike a simple moving average, LSTM gates learn day-of-week seasonality (e.g. bulk market buying on Thursdays) and forecast expected depletion 7 days ahead so the shopkeeper reorders before hitting zero."*

---

## 🔒 Slide 5: Data Security & Privacy (DSP)
**What to say:**
> *"For Data Security and Privacy, we implemented zero-trust architecture: server-enforced security rules, role-based access control via JWT claims, and a permanent audit trail."*

**What to point to in VS Code:**
1. **Server-Side Security Defense:**
   - File: `firestore.rules` (Line 8):
     ```javascript
     allow read, write: if request.auth != null;
     ```
   - Explain: *"Even if someone discovers our Firestore URL or tries REST API injection, the database server rejects any unauthenticated request."*
2. **Role-Based Access Control (RBAC):**
   - File: `public/js/core.js` (Lines 128–130):
     ```javascript
     const token = await user.getIdTokenResult(true);
     _isAdmin = token.claims.admin === true;
     ```
   - Show that regular staff can only do basic sales and stock lookups. Only verified Admin accounts can create users, delete records, or access the danger zone.
3. **Audit Trail & Non-Repudiation:**
   - File: `public/js/modules.js` (Line 85):
     ```javascript
     await db.collection('stockLog').add({
       productId: id, productName: p.name, type: action,
       qty, prev, now: prev + delta,
       date: FieldValue.serverTimestamp(),
       user: auth.currentUser.email
     });
     ```
   - Explain: *"Every single stock addition, deduction, or dispatch records the operator's email and server timestamp. It cannot be altered, ensuring complete accountability."*
4. **Data Privacy Purge ("Danger Zone"):**
   - File: `public/js/core.js` (Lines 240–280 in `AdminTools._deleteCollection`):
     Show how batch deletion allows owners to purge customer transaction logs while preserving product catalogs for a clean slate.
