# Installation Instructions — UDAAN Stealth v1.0.0

## Compatible Browsers

- Google Chrome 116+
- Microsoft Edge 116+
- Other Chromium-based browsers supporting Manifest V3 `world: "MAIN"` content scripts (Brave, Vivaldi, Opera, Arc, etc.)

## Option A — Install From the Ready-to-Install Unpacked Folder

1. Locate the generated unpacked folder:
   `udaan-stealth/dist/udaan-stealth/`
   *(Verify it contains `manifest.json` directly inside.)*
2. Open your browser's extensions page:
   - **Google Chrome:** `chrome://extensions`
   - **Microsoft Edge:** `edge://extensions`
3. Enable **Developer mode** (toggle in the top-right corner on Chrome, or left sidebar on Edge).
4. Click **Load unpacked**.
5. Select the folder `udaan-stealth/dist/udaan-stealth/`.
6. Click the puzzle-piece **Extensions** icon in your toolbar and **Pin** **UDAAN Stealth**.

## Option B — Install From the ZIP Deliverable

1. Extract `udaan-stealth/dist/UDAAN-Stealth-v1.0.0.zip` into a permanent folder on your computer (for example, `Documents/UDAAN-Stealth`).
2. Follow steps 2–6 above, choosing the extracted folder containing `manifest.json`.

## First-Time Usage Tips

- Open any **HTTPS** website (or `http://localhost` / `http://127.0.0.1`) to use virtual geolocation — browsers block `navigator.geolocation` on insecure `http://` pages.
- After toggling Geolocation **ON** or **OFF**, reload any already-open tab that may have cached its previous position.
- If you also use **UDAAN Shield** (or another privacy/VPN extension) with WebRTC protection enabled, UDAAN Stealth will display a conflict warning rather than silently overriding the other extension. To manage WebRTC through UDAAN Stealth instead, disable WebRTC control in the other extension first.
