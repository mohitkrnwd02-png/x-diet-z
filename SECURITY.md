[x_diet_z_security_policy_security_md.md](https://github.com/user-attachments/files/36272776/x_diet_z_security_policy_security_md.md)
# Security Policy

## Supported Versions

Security patches and dependency updates are applied exclusively to the latest release branch and the most recent signed Android build. Users running older APK versions should update via the in-app release notifier or download the latest binary from [GitHub Releases](https://github.com/mohitkrnwd02-png/x-diet-z/releases/latest).

| Version | Supported |
| ------- | --------- |
| `v1.0.x` (Latest Release) | Yes |
| `< v1.0.8` | No |

---

## Reporting a Vulnerability

**Do not open a public GitHub Issue for security vulnerabilities.** Publicly disclosing an unpatched flaw puts active users at risk before a fix can be shipped.

### Preferred Channel: GitHub Private Vulnerability Reporting
1. Navigate to the [**Security** tab](https://github.com/mohitkrnwd02-png/x-diet-z/security) of this repository.
2. Select **Advisories** -> **Report a vulnerability**.
3. Provide a clear summary of the issue, affected component (Web PWA, Android Capacitor wrapper, crypto/storage layer, or CSP configuration), and step-by-step reproduction details or a minimal proof-of-concept.

### Response Timeline
This project is maintained independently. Every valid report goes through the following triage process:
- **Initial Acknowledgement:** Within 48 to 72 hours of submission.
- **Assessment & Reproduction:** Within 7 days, including severity classification and confirmation of scope.
- **Patch & Release:** Critical client-side or cryptographic flaws are prioritized for the next immediate release build (`xdietz.vercel.app` and signed `x-diet-z.apk`).

Once a fix is published, credit will be included in the release notes if requested.

---

## Security Architecture & Threat Model

`x Diet z` is built on a **zero-backend, local-first architecture**. There is no central application server storing user accounts, dietary logs, body metrics, or API keys.

### 1. Local Credential & API Key Storage
- **Credential Derivation:** Local profile passwords are never stored in plaintext. Authentication relies on salted slow-hash derivation (`PBKDF2` / `SHA-256`) paired with client-side attempt throttling against automated brute-force guessing.
- **BYOK Encryption at Rest:** User-supplied Google Gemini API keys are encrypted locally using the Web Crypto API (`AES-GCM`) before persistence in browser/WebView storage. No developer API keys are embedded in the client bundle.

### 2. Image Sanitization & Metadata Stripping
- Before any meal photo is transmitted to Google's Generative Language API, it is decoded and re-encoded onto an offscreen HTML5 `<canvas>` element in memory.
- This step strips EXIF headers, GPS coordinates, timestamps, and camera hardware identifiers from user photos.

### 3. Input & Backup Hardening
- All user-entered text fields and imported JSON backup files undergo strict sanitization to prevent Cross-Site Scripting (XSS) and prototype pollution (`__proto__`, `constructor`, and `prototype` keys are stripped during parsing).

### 4. Network & Deployment Controls
- **Direct Client-to-API Communication:** Network requests are restricted strictly to `generativelanguage.googleapis.com` (for optional AI meal analysis) and `api.github.com` (for checking latest public releases).
- **HTTP Security Headers:** Production web deployments enforce a strict `Content-Security-Policy (CSP)`, `Strict-Transport-Security (HSTS)`, `X-Frame-Options: DENY`, and `X-Content-Type-Options: nosniff`.
- **Binary Provenance:** Official Android APKs (`x-diet-z.apk`) are built via automated CI workflows and signed with a dedicated release keystore. Always verify that downloads originate directly from `github.com/mohitkrnwd02-png/x-diet-z/releases`.

---

## Scope & Exclusions

### In Scope
- Cross-Site Scripting (XSS) or DOM injection within the web app or Android WebView.
- Cryptographic weaknesses in local key/credential storage (`AES-GCM` / `PBKDF2` implementation).
- Bypass of EXIF/metadata stripping on uploaded images.
- Prototype pollution or arbitrary code execution via malformed JSON backup imports.
- Content Security Policy (CSP) bypasses on `xdietz.vercel.app`.

### Out of Scope
- Attacks requiring physical access to an unlocked device, rooted Android environment, or open browser DevTools console.
- Compromise of a user's personal Google AI Studio API key caused by external leakage or phishing outside this application.
- Rate limits, availability issues, or upstream behavior of third-party services (Google Gemini API, GitHub Releases API, Vercel edge network).
- Automated scanner output lacking a working reproduction or demonstrable security impact.

---

## Safe Harbor

Good-faith security research conducted in accordance with this policy—without accessing other users' data, disrupting external APIs, or degrading service availability—is welcomed and will not be met with legal action.
