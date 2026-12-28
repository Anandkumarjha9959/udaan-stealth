<p align="center">
  <img src="src/assets/logo.svg" alt="UDAAN Stealth Logo" width="84" height="84" />
</p>

<h1 align="center">UDAAN Stealth</h1>
<p align="center"><strong>Your Location. Your Control.</strong></p>

<p align="center">
  A secure, original, zero-dependency Manifest V3 Chromium browser extension for <strong>virtual geolocation spoofing</strong> and <strong>WebRTC IP leak protection</strong>.<br />
  Built by <strong>Anand Kumar Jha</strong> as an independent product in the <strong>UDAAN</strong> digital ecosystem.
</p>

<p align="center">
  <a href="https://github.com/Anandkumarjha9959/udaan-stealth/releases/tag/v1.0.0"><strong>Download v1.0.0 Release ZIP</strong></a> ·
  <a href="https://www.instagram.com/anand.qk/">Instagram @anand.qk</a> ·
  <a href="./LICENSE">GPL-3.0-only</a>
</p>

---

## Highlights

- **Independent UDAAN Ecosystem Product:** Completely separate from **UDAAN Shield** (ad blocker & privacy protector) — detects and respects shared WebRTC policy control rather than silently overriding it.
- **Zero Runtime Dependencies:** 100% original HTML, CSS, and vanilla ES Modules. No bundled third-party JS, CSS, or font libraries.
- **Strong Privacy & Security:** Zero telemetry, zero analytics, zero ads, zero accounts, zero hidden background traffic, strict Content Security Policy (`script-src 'self'; style-src 'self'`), and local-only storage.

---

## Screenshots

### Browser Popup (Standby & Protected)

| Standby | Protected & Verified |
| :---: | :---: |
| ![UDAAN Stealth Popup Standby](docs/screenshots/popup-standby.png) | ![UDAAN Stealth Popup Protected](docs/screenshots/popup-protected.png) |

### Expanded Dashboard & Settings

| Privacy Status Dashboard | Geolocation & Interactive Map |
| :---: | :---: |
| ![Privacy Status Dashboard](docs/screenshots/options-dashboard.png) | ![Geolocation & Interactive Map](docs/screenshots/options-geolocation.png) |

| WebRTC IP Leak Protection | About & Branding |
| :---: | :---: |
| ![WebRTC Protection Levels](docs/screenshots/options-webrtc.png) | ![About UDAAN Stealth](docs/screenshots/options-about.png) |

---

## Features

### 1. Virtual Geolocation Spoofing
- **Search Location (Method A):** Worldwide search powered by free **OpenStreetMap Nominatim** with throttling, local caching, request timeouts, and automatic fallback to free **Open-Meteo Geocoding** (GeoNames, CC BY 4.0) — zero paid APIs or keys required.
- **Interactive Map:** Original zero-dependency Web Mercator slippy map with dark-mode styling, click-to-place pin, draggable golden marker, zoom/pan controls, accuracy radius ring, and offline coordinate-grid fallback.
- **Manual Coordinates (Method B):** Decimal latitude, longitude, and accuracy (metres) with strict range validation, reverse-geocoding lookup, and instant favourite location switching.
- **Full API Support:** `navigator.geolocation.getCurrentPosition()`, `watchPosition()`, and `clearWatch()` across main pages and nested frames in secure contexts.
- **Permission Honesty:** Never fabricates `navigator.permissions` states; respects `denied` and genuine browser `prompt` dialogs while discarding any real coordinates in memory.
- **Per-Website Exclusions:** Domain and subdomain exclusion list with one-click toggle right from the popup.
- **Instant Restore:** Switching **OFF** restores exact original browser geolocation behavior.

### 2. WebRTC IP Leak Protection
Powered by Chromium's official `chrome.privacy.network.webRTCIPHandlingPolicy` API:
- **OFF:** Restores the previously captured browser WebRTC policy.
- **BALANCED (`default_public_and_private_interfaces`):** Prioritizes video call compatibility on the default HTTP route.
- **ENHANCED (`default_public_interface_only`):** Blocks exposure of local/private LAN IP addresses while keeping most video calls working.
- **MAXIMUM (`disable_non_proxied_udp`):** Strongest supported Chromium restriction (warns about possible P2P call impact).
- **Conflict Detection:** Detects `controlled_by_other_extensions` (e.g., UDAAN Shield or a VPN extension) and enterprise policies instead of silently overriding them.

### 3. Integrated Privacy Status Dashboard
- Real observable states (`Verified`, `Unverified`, `Unsupported`, `Failed`) — never fabricated security scores.
- Verification badges automatically reset to `Unverified` whenever geolocation or WebRTC settings change.
- **Test Virtual Location**, **Test WebRTC Protection** (local-only `iceServers: []` ICE probe with zero hidden STUN traffic), **Enable All**, **Disable All**, and **Reset Settings** with confirmation modal.

---

## Installation (Windows / macOS / Linux)

1. Download **`UDAAN-Stealth-v1.0.0.zip`** from the [v1.0.0 Release Page](https://github.com/Anandkumarjha9959/udaan-stealth/releases/tag/v1.0.0).
2. Extract the ZIP into a permanent folder on your computer (make sure `manifest.json` is directly inside the extracted folder).
3. Open your Chromium browser's extensions page:
   - **Google Chrome:** `chrome://extensions`
   - **Microsoft Edge:** `edge://extensions`
4. Enable **Developer mode** (toggle in top-right on Chrome, or left sidebar on Edge).
5. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
6. Pin **UDAAN Stealth** to your toolbar.

See [`docs/INSTALLATION.md`](./docs/INSTALLATION.md) for more details.

### Verify Download Integrity (SHA-256)

```text
File:    UDAAN-Stealth-v1.0.0.zip
SHA-256: 200f5c0d4fefe09004e489468f527a8e47a280dc499b5a8cc38d2b96e9fd3bcf
```

---

## Development & Verification Scripts

```bash
npm run icons      # Regenerate original SVG logo & PNG icons (16/32/48/128)
npm run validate   # Run static MV3, CSP, permission, and security scanner
npm run test:unit  # Run 13 Node.js unit tests
npm run check      # Validate + unit tests
npm run test:e2e   # Run 31 real Chromium E2E tests via Playwright
npm run build      # Generate dist/udaan-stealth/ and dist/UDAAN-Stealth-v1.0.0.zip
```

## Documentation

- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)
- [`docs/INSTALLATION.md`](./docs/INSTALLATION.md)
- [`docs/FUNCTIONAL_TEST_REPORT.md`](./docs/FUNCTIONAL_TEST_REPORT.md)
- [`docs/SECURITY_AUDIT_REPORT.md`](./docs/SECURITY_AUDIT_REPORT.md)
- [`docs/DEPENDENCIES_AND_LICENSES.md`](./docs/DEPENDENCIES_AND_LICENSES.md)
- [`docs/PERMISSIONS.md`](./docs/PERMISSIONS.md)
- [`docs/KNOWN_LIMITATIONS.md`](./docs/KNOWN_LIMITATIONS.md)
- [`SECURITY.md`](./SECURITY.md)
- [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)

## Important Disclaimer

UDAAN Stealth controls browser-level geolocation APIs and Chromium WebRTC IP-handling policies only. It does **not** modify OS GPS hardware, change your public IP address, or act as a VPN or complete anonymity solution.

---

<p align="center">
  Developed by <strong>Anand Kumar Jha</strong> · <strong>UDAAN</strong> ·
  <a href="https://www.instagram.com/anand.qk/">@anand.qk</a><br />
  Copyright &copy; 2026 Anand Kumar Jha · Licensed under GNU GPL-3.0-only
</p>
