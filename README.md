<div align="center">
  <img src="docs/icon.png" alt="HyperOS Notification Fixer Icon" width="110" />
  <h1>HyperOS Notification Fixer</h1>
  <p><strong>Fix delayed notifications on Xiaomi, Redmi, and POCO devices running HyperOS / MIUI Chinese ROMs — no Root or unlocked Bootloader required.</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-4f8cff?style=flat-square" alt="Cross Platform" />
    <img src="https://img.shields.io/badge/Tauri-v2%20(Rust)-22c55e?style=flat-square" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square" alt="Node.js 18+" />
    <img src="https://img.shields.io/badge/License-MIT-94a3b8?style=flat-square" alt="MIT License" />
  </p>
</div>

---

## Why This Tool?

Devices running **Xiaomi HyperOS / MIUI China ROM** aggressively restrict non-Chinese apps in the background. As a result, push notifications (FCM) for apps like **WhatsApp, Telegram, Messenger, Discord, Gmail, and banking apps** are often delayed or never arrive until you manually open the app.

Normally, fixing this requires installing Android SDK Platform-Tools (`adb`), learning package names, and running terminal commands manually without accidentally wiping Xiaomi's built-in whitelist.

**HyperOS Notification Fixer** turns the entire process into a safe, visual, one-click experience — available both as a **lightweight standalone Desktop App (Tauri v2)** and as a **zero-dependency Local Web UI (Node.js)**.

---

## Preview

<div align="center">
  <img src="docs/screenshots/dashboard.png" alt="HyperOS Notification Fixer Dashboard" width="860" />
</div>

---

## Key Features

- **Live Connection Status:** Automatically detects ADB availability and USB-connected devices in real time (no manual refresh needed).
- **1-Click Automatic ADB Installer:** If `adb` is missing, click once to download official Google Platform-Tools for your OS with a **live progress bar** (MB downloaded, percentage, and extraction stage).
- **Color-Coded 3-Tier App Organizer:** Fetches installed apps and categorizes them visually so you never miss critical apps:
  - **Tier 1 (Amber):** Messaging, Banking, Delivery & Google Play Services (FCM)
  - **Tier 2 (Blue):** Social Media & Calendar
  - **Tier 3 (Slate):** Other installed apps & tools
- **Fast Search, Filter Pills & Collapsible Tiers:** Filter by *All*, *Selected*, *Whitelisted*, or *Not Whitelisted*, and collapse/expand any tier.
- **Safe Merge + Auto Backup & Restore:** Automatically backs up your existing `cloud_lowlatency_whitelist` before every change and merges your selection without erasing system entries.
- **Battery Whitelist & Quick App Settings:** Optionally applies `deviceidle whitelist` + `RUN_ANY_IN_BACKGROUND`, and includes an **"Open Settings on Phone"** button next to every app to quickly toggle Sound, Lock Screen, and Autostart.

---

## Getting Started

### Option 1: Standalone Desktop App (Tauri v2 + Rust)

Requires **Node.js 18+** and **Rust** (plus C++ build tools on Windows):

```bash
npm install
npm run tauri dev     # Run in development mode
npm run tauri build   # Build native installer (.exe / .msi / .dmg / .AppImage)
```

### Option 2: Local Web UI (Zero External Dependencies)

Requires **Node.js 18+** only:

- **Windows:** Double-click `start-windows.bat`
- **macOS / Linux:** Run `./start-mac-linux.sh`
- **Or via terminal:**
  ```bash
  npm start
  ```
  Then open `http://127.0.0.1:3456` in your browser.

---

## Phone Setup (USB Debugging)

1. Open **Settings** → **About Phone** and tap **OS Version / Build Number** 7 times.
2. Go to **Additional Settings** → **Developer Options** and enable **USB Debugging**.
3. Connect your phone via USB and tap **Allow** on the authorization prompt.

> [!NOTE]
> Updating `cloud_lowlatency_whitelist` and battery exemptions fixes **delayed background push delivery**. For apps like Discord, Instagram, or Messenger, also enable **Allow sound**, **Lock screen notifications**, **Floating notifications**, and **Autostart** inside each app's settings on your phone (use the **"Open Settings on Phone"** button in the app to jump straight there).

---

## License

MIT
