# UnitedIQ (Thurtle Inventory)

**Smart Inventory, Dispatch & Buckle Vision System**

> A lightweight, mobile-first inventory tracking platform built for live belt & buckle manufacturing and wholesale operations. Centralises stock visibility, automates threshold monitoring, predicts wholesale reorders, detects dead stock, and enables visual buckle scanning.

🔗 **Live App:** [thrutle-inventory.web.app](https://thrutle-inventory.web.app/)

---

## Project Structure

```text
├── public/                     # Static PWA frontend (served by Firebase Hosting)
│   ├── index.html              # App shell, pages & modals
│   ├── maintenance.html        # Standby maintenance page (toggled via scripts)
│   ├── manifest.json           # PWA manifest
│   ├── sw.js                   # Service worker for offline caching
│   ├── icon.png                # App icon
│   ├── css/
│   │   ├── styles.css          # Core app layout, components & print styles
│   │   ├── ai-radar.css        # AI Reorder Radar styles
│   │   └── buckle-system.css   # Buckle Vision & scanner UI styles
│   └── js/
│       ├── core.js             # Firebase config, auth, utilities & admin tools
│       ├── modules.js          # Articles, Stock Update, Dispatch, History, Logs, Reports, Analytics, Returns
│       ├── dead-stock.js       # Dead stock & slow-mover analysis engine
│       ├── ai-engine.js        # AI stock velocity & wholesale reorder radar
│       ├── buckle-vision-v3.1.js       # Hybrid client-side buckle CV engine
│       ├── buckle-scanner.js           # Camera scanner UI & burst capture
│       ├── buckle-scanner-patch-v3.1.js# Scanner scoring & Gemini Flash integration
│       ├── catalog-linter-v3.1.js      # Catalog photo health audit tool
│       └── v3.1-bridge.js              # Bridge wiring scanner + vision modules
├── scripts/
│   └── toggle-maintenance.js   # CLI script to switch between live app & maintenance page
├── firebase.json               # Firebase Hosting headers, rewrites & Firestore config
├── firestore.rules             # Role-based Firestore security rules
├── firestore.indexes.json      # Firestore composite indexes
├── package.json                # Maintenance CLI scripts & Firebase SDK deps
└── BUCKLE_SCANNER_TECHNICAL_DOCUMENTATION.md
```

---

## Developer Setup (Getting Started)

No build step or bundler is required—this app runs on pure Vanilla HTML, CSS, and JavaScript.

### 1. Run Locally
Open a terminal in the project root and run any static server, or use Firebase Hosting:

```bash
# Option A: Quick local static server
npx serve public -l 5000

# Option B: Firebase Hosting local server (requires Firebase CLI login)
npx firebase-tools serve --only hosting
```

Then open `http://localhost:5000` in your browser.

> **Important Note on Live Data:**  
> `public/js/core.js` points to the production Firebase project (`thrutle-inventory`). When testing new features or schema changes, **avoid modifying or deleting live inventory data**.
> - To test safely in isolation, create your own free Firebase project (enable **Authentication → Email/Password** and **Firestore**), then temporarily replace `firebaseConfig` in `public/js/core.js` and the project ID in `.firebaserc` (do not commit personal test keys to `main`).
> - Note on Service Worker: During local CSS/JS edits, enable **"Bypass for network"** in Chrome DevTools (`Application → Service Workers`) or hard-refresh (`Ctrl+Shift+R`) so `sw.js` doesn't serve cached files.

### 2. Collaboration Workflow (Git & Preview Channels)
1. Create a feature branch before editing:
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. If you are added as an Editor on the Firebase project, you can deploy an isolated temporary preview URL without touching the live site:
   ```bash
   npx firebase-tools hosting:channel:deploy dev-preview
   ```
3. To deploy to production (only after review/approval):
   ```bash
   npx firebase-tools deploy --only hosting
   ```

### 3. Maintenance Mode Controls
To temporarily put the live site into maintenance mode (using `public/maintenance.html`):
```bash
npm run status            # Check current hosting mode
npm run maintenance:on    # Switch rewrite to /maintenance.html and deploy
npm run maintenance:off   # Restore /index.html and deploy
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend UI** | Vanilla JS, HTML5, CSS3 (PWA with Service Worker) |
| **Database** | Google Cloud Firestore (Real-time `onSnapshot` listeners + offline persistence) |
| **Auth** | Firebase Authentication (Email/Password + `admin` custom claim) |
| **Hosting** | Firebase Hosting |
| **Computer Vision** | Client-side Canvas CV (`BuckleVision`) + optional Gemini Flash |

---

## Author

**Hasnain Khan** — [LinkedIn](https://www.linkedin.com/in/hasnain-khan-487345307/)

*Developed as a bespoke operational tool under the Thurtle ecosystem.*
