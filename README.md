<div align="center">
     <img src="Gemini_Generated_Image_v2agbxv2agbxv2ag.png" alt="x Diet z Banner" width="100%">
   </div>
<div align="center">

<br />

# `x` &nbsp;|&nbsp; **Diet** &nbsp;|&nbsp; `z`
### **PRECISION MACRO HUD & SCIENTIFIC INDIAN NUTRITION ENGINE**

*Stop guessing cooked roti calories. Stop handing your health data to tracking servers.*

<br />

[![Live Web App](https://img.shields.io/badge/LIVE_WEB_APP-xdietz.vercel.app-D41514?style=for-the-badge&logo=vercel&logoColor=white)](https://xdietz.vercel.app)
[![Download Android APK](https://img.shields.io/badge/DOWNLOAD_APK-LATEST_RELEASE-121216?style=for-the-badge&logo=android&logoColor=CDCBCA)](https://github.com/mohitkrnwd02-png/x-diet-z/releases/latest)
[![Privacy Architecture](https://img.shields.io/badge/PRIVACY-100%25_LOCAL--FIRST-080808?style=for-the-badge&logo=shield&logoColor=D41514)](#-zero-trust-privacy--security-architecture)

<br />

[Download Android APK](https://github.com/mohitkrnwd02-png/x-diet-z/releases/latest) &nbsp;&bull;&nbsp; [Launch Web HUD](https://xdietz.vercel.app) &nbsp;&bull;&nbsp; [Nutrition Science](#-scientific-indian-food-accuracy) &nbsp;&bull;&nbsp; [Security Audit](#-zero-trust-privacy--security-architecture)

</div>

---

## Why `x Diet z` Exists

Most calorie trackers fail Indian fitness enthusiasts in two critical ways: **they harvest your personal health data on remote servers**, and **they confuse raw ingredient weights with cooked Indian meals** (like calculating 150g of cooked chapati as 150g of dry wheat atta).

**`x Diet z`** is a stealth-grade, offline-first nutrition HUD engineered for **complete data ownership**, **transparent client-side security**, and **ICMR-NIN / INDB-grounded macro accuracy**.

| Feature | Typical Calorie Apps | `x` \| **Diet** \| `z` |
| :--- | :--- | :--- |
| **Where Your Data Lives** | Uploaded & mined on company cloud servers | **100% On-Device** (`IndexedDB` & `localStorage`) |
| **AI Food Scanning Cost** | Locked behind expensive monthly paywalls | **Free BYOK** (Your own Google Gemini API key) |
| **Photo Privacy** | Raw photos + GPS EXIF sent to third parties | **EXIF & GPS stripped on `<canvas>`** before scan |
| **Indian Food Accuracy** | Generic Western entries & raw/cooked errors | **ICMR-NIN IFCT 2017 & INDB** yield-adjusted math |
| **Offline Capability** | Breaks without internet | **100% Offline** logging, presets & JSON backups |
| **App Updates (APK)** | Manual hunt for new files | **Built-in GitHub Releases Update Checker** |

---

## Zero-Trust Privacy & Security Architecture

Your meals, body metrics, and API keys never pass through any middleman server. Everything runs directly between your device and Google's official API:

```text
+-------------------------------------------------------------------------+
|                        YOUR DEVICE (ANDROID / WEB)                      |
|                                                                         |
|  [ Food Photo ] ---> [ Offscreen HTML5 <canvas> ]                       |
|                            |-- Strips hidden GPS & EXIF metadata        |
|                            |-- Compresses cleanly in memory             |
|                                                                         |
|  [ Your Gemini Key ] -> [ Web Crypto AES-GCM Vault ]                    |
|                            |-- Encrypted at rest in local storage       |
|                            |-- Zero hardcoded developer keys            |
+------------------------------------+------------------------------------+
                                     |
                    Direct HTTPS (TLS) API Request
                 (No middleman server • Zero tracking)
                                     v
             +-----------------------------------------------+
             |   generativelanguage.googleapis.com (Google)  |
             +-----------------------------------------------+
```

<details>
<summary><strong>Click to Inspect Full Security Hardening Checklist</strong></summary>

<br />

- **Zero-Backend Architecture:** No central database exists to be breached or subpoenaed. Your profile, body metrics, and meal logs stay strictly inside your browser/APK sandbox.
- **Salted Slow-Hash Credential Vault:** Local account credentials use salted slow-hash derivation (zero plaintext passwords) paired with brute-force lockout protection.
- **Encrypted BYOK Storage:** Your personal Gemini API key is encrypted locally via Web Crypto (`AES-GCM`) and persisted across app restarts, logouts, and in-place APK updates.
- **Automatic EXIF Metadata Stripping:** Every camera or gallery photo is re-encoded onto an offscreen `<canvas>` prior to AI analysis—erasing camera serial numbers, timestamps, and GPS location tags.
- **Sanitized Inputs & Offline Backups:** Strict XSS filtering and prototype-pollution guards (`__proto__`, `constructor` stripping) protect all form inputs and portable JSON backup imports.
- **Hardened Production Headers:** Enforced `Content-Security-Policy (CSP)`, `Strict-Transport-Security (HSTS)`, `X-Frame-Options: DENY`, and `nosniff` policies.

</details>

---

## Scientific Indian Food Accuracy

`x Diet z` eliminates inflated and unverified food macros by anchoring its calculation engine to authoritative food composition tables:

1. **Primary Data Sources:**
   - **ICMR-NIN Indian Food Composition Tables (IFCT 2017):** Indian wheat flours, rice varieties, pulses/dals, dairy, eggs, meats, nuts, seeds, and cooking oils.
   - **Indian Nutrient Databank (INDB):** Standardized Indian household portions and cooked recipes.
   - **USDA FoodData Central:** Packaged products and international staples.
2. **Raw vs. Cooked Weight Precision:**
   - Cooked foods are never evaluated using dry/raw nutrient density (e.g., **100g dry wheat atta** vs. **100g cooked whole-wheat chapati**, **dry rice** vs. **boiled rice**, and **dry soya chunks** vs. **boiled & squeezed soya chunks**).
3. **Realistic Indian Cooking Oil & Ghee Accounting:**
   - Accounts for fat absorption during Indian preparation methods (tadka dal, parathas, omelettes) and validates calorie totals against Atwater factors (`4 kcal/g` Protein, `4 kcal/g` Carbs, `9 kcal/g` Fat).

> **Medical Disclaimer:** Nutritional calculations and AI vision estimates in `x Diet z` are provided for educational and personal fitness tracking purposes only and do not constitute medical or clinical dietary advice.

---

## Core Capabilities

- **AI Meal Vision Scanner:** Snap or upload a plate photo to detect Indian dishes, estimate realistic household gram (`g`) weights, and break down calories, protein, carbs, and fats.
- **Multi-Ingredient Combo Builder:** Log complex meals (e.g., *2-Egg Omelette + 3 Chapatis + 5g Ghee*) with live per-ingredient gram sliders and instant Atwater macro totals.
- **Planned vs. Completed Meal Queue:** Schedule your entire day's meals as **Planned** without inflating your consumed ring until you tap **Mark Complete** after eating.
- **Stealth HUD Experience:** Pure AMOLED Obsidian (`#080808`), Chrome Silver (`#CDCBCA`), and Laser Crimson (`#D41514`) interface engineered for high contrast, tactile haptics, and zero clutter.
- **Seamless In-App Updates:** Automatically checks GitHub Releases on launch and notifies you whenever a newer signed APK build is published.

---

## Quick Start & Installation

### Option 1: Install Android APK (Recommended)
1. Download the latest signed **`x-diet-z.apk`** from [**GitHub Releases**](https://github.com/mohitkrnwd02-png/x-diet-z/releases/latest).
2. Tap the downloaded APK on your Android phone (allow *"Install from this source"* if prompted—standard for open-source APKs outside Google Play).
3. *(Optional)* Grab a free API key from [**Google AI Studio**](https://aistudio.google.com/api-keys) and paste it once into the app to unlock AI Meal Scanning.

### Option 2: Use Instantly on Web / iOS
Open **[xdietz.vercel.app](https://xdietz.vercel.app)** in Chrome or Safari and tap **Add to Home Screen** for a full-screen PWA experience.

### Option 3: Run Locally from Source
```bash
# 1. Clone the repository
git clone https://github.com/mohitkrnwd02-png/x-diet-z.git
cd x-diet-z

# 2. Install dependencies
npm install

# 3. Start the local development server
npm run dev
```

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **UI & State** | React, TypeScript, Vite, Tailwind CSS |
| **Native Android Runtime** | Capacitor (`@capacitor/app`, Hardware Back-Button Guard) |
| **AI Vision Engine** | Google Gemini Multimodal REST API (Client-Side BYOK) |
| **Storage & Cryptography** | IndexedDB, Web Storage, Web Crypto API (`AES-GCM` & `PBKDF2`) |
| **CI/CD & Hosting** | GitHub Actions (Automated Signed APK Releases) & Vercel |

---

## Support & Contributing

If you value privacy-first, scientifically accurate fitness tools without subscriptions:
- **Star this repository** to help more people discover open-source Indian nutrition tracking.
- **Open an Issue** to suggest new regional Indian dishes, report macro discrepancies, or request features.

Licensed under the [GNU GPL v3.0](LICENSE).
