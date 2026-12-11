# Coura Deliveries - Complete Start & Network Access Guide

Everything runs on **ONE single port** bound to `0.0.0.0` (all network IPs) - serving the Backend API, real-time Socket.IO chat/GPS, Public Website (`/`), Business & Rider Portal (`/login`), and the separate Coura HQ Staff Portal (`/coura-hq`) together!

---

## Step-by-Step: How to Start on Any Personal Laptop

### Step 1 - Install Node.js (One Time Only)
Download and install **Node.js 22+** from https://nodejs.org/ (includes `npm` and built-in `node:sqlite`, so no extra database installation is needed).

### Step 2 - Open a Terminal in This Project Folder
```bash
cd path/to/nairobi-courier-platform
```

### Step 3 - Install Packages, Build & Start on One Port
- **Windows (PowerShell one-click)**:
  ```powershell
  .\setup.ps1
  ```
- **macOS / Linux (one-click)**:
  ```bash
  chmod +x setup.sh && ./setup.sh
  ```
- **Or run these 3 commands manually on any OS**:
  ```bash
  npm run install:all
  npm run build
  npm start
  ```

### Step 4 - Open From Your Laptop OR Any Phone/Laptop on the Same Wi-Fi / LAN
When `npm start` runs, it automatically binds to **`0.0.0.0`** on the first available free port (default `4000`, or automatically picks another free port like `4001`/`8080` if busy) and prints your exact URLs:
- **On this laptop**:
  - Public Site & Customer Login: `http://localhost:4000/`
  - Business & Rider Login: `http://localhost:4000/login`
  - Separate Coura HQ Admin & Staff Portal: `http://localhost:4000/coura-hq`
- **On phones, tablets, or other laptops on the same Wi-Fi / office network**:
  - Open `http://<YOUR_LAPTOP_LAN_IP>:4000/` (for example `http://192.168.1.103:4000/`)
  - Open `http://<YOUR_LAPTOP_LAN_IP>:4000/coura-hq` for Coura HQ Staff

> **Windows Firewall Tip (One-Time for LAN / Phone Access):**
> If a phone on the same Wi-Fi cannot reach `http://<YOUR_LAPTOP_IP>:4000`, open PowerShell as Administrator and allow the port once:
> ```powershell
> New-NetFirewallRule -DisplayName "Coura Deliveries Server" -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow
> ```

### Optional: Use a Specific Custom Port
- Windows PowerShell: `$env:PORT=8080; npm start`
- macOS / Linux: `PORT=8080 npm start`

---

## Demo Accounts (Password for All: `password123`)

### Coura HQ Staff Portal (`/coura-hq`)
| Staff | Email | Access Scope |
|---|---|---|
| **Bianca** | `bianca@couradeliveries.co.ke` | Super Admin & Technical Owner - ALL departments, Detailed Finance, Settlements, Dispatch, Social Media, SEO/Marketing, Registry, Audit & Technical Controls |
| **Branham** | `branham@couradeliveries.co.ke` | Marketing, Research & Detailed Financials - Detailed Finance & Expansion Hub, Rider Commission Ledger, Settlements View, SEO/Marketing & Research, Company Insights |
| **Patricia** | `patricia@couradeliveries.co.ke` | Social Media, Sales & Business Onboarding - Social Media Dept, SEO/Marketing, Business Onboarding Approvals, Company Insights & High-Level Finance Overview ONLY |

### Public Business & Rider Portal (`/login`)
- **Businesses**: `orders@glowbybee.co.ke` (**Glow by Bee**), `dispatch@naicomm.co.ke` (**Naicomm**), `hello@savannahroasters.co.ke` (**Savannah Roasters**), plus Pending **Jane Doe Essentials**
- **Riders**: `samuel.k@riders.couradeliveries.co.ke` (**Samuel K.**), `grace.w@riders.couradeliveries.co.ke` (**Grace W.**), plus Pending **John Doe**

---

## Deploying to Production & Packaging for iOS / Android
1. **Production Web Hosting**: Copy `.env.example` to `.env`, set a strong `JWT_SECRET` and `NODE_ENV=production`, then deploy with `npm run build && npm start` or `docker compose up -d --build`.
2. **iOS & Android Mobile App**:
   - **Instant PWA**: Visit the hosted or LAN URL on Android Chrome ("Install app") or iPhone Safari ("Add to Home Screen").
   - **Native App Store / Play Store Builds (Capacitor)**:
     ```bash
     cd client
     npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
     npm run build
     npx cap add android && npx cap add ios && npx cap sync
     ```
