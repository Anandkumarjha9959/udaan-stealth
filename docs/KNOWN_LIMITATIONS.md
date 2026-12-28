# Known Limitations — UDAAN Stealth v1.0.0

UDAAN Stealth prioritizes honesty and transparency about what a Chromium Manifest V3 extension can and cannot do:

1. **Does not change IP-based geolocation:** Websites that estimate your location from your public IP address (server-side GeoIP lookup) will still see your real ISP/VPN IP location. UDAAN Stealth controls browser `navigator.geolocation` APIs only.
2. **Does not modify OS-level GPS hardware:** Native desktop/mobile apps and operating-system location services outside Chromium are unaffected.
3. **WebRTC protection is not a VPN:** `chrome.privacy.network.webRTCIPHandlingPolicy` restricts how Chromium exposes network interfaces and UDP during WebRTC negotiation. It does **not** mask your public IP address from websites or replace a VPN.
4. **Compatibility trade-off in MAXIMUM WebRTC mode:** `disable_non_proxied_udp` disables direct UDP peer connections and may break or degrade some peer-to-peer video calls, voice chats, or file transfers. Switch to **ENHANCED** or **BALANCED** if needed.
5. **Restricted browser pages:** Chromium blocks content scripts on internal pages (`chrome://`, `edge://`, Chrome Web Store, New Tab). Virtual geolocation operates on `http://` and `https://` secure contexts (`https://`, `localhost`, `127.0.0.1`).
6. **Permission prompts are real:** UDAAN Stealth never fabricates `navigator.permissions` states. When testing on a site whose location permission is `prompt`, you must grant location permission in the browser first; when `denied`, the site correctly receives `PERMISSION_DENIED`.
7. **External geocoding & map tile availability:** Location search uses free public **OpenStreetMap Nominatim** with automatic fallback to **Open-Meteo Geocoding** (GeoNames, CC BY 4.0); map tiles use `tile.openstreetmap.org`. Offline mode, firewalls, or temporary rate limiting fall back gracefully to manual coordinates and the offline coordinate-grid canvas.
8. **Single-extension control over WebRTC policy:** Chromium allows only one extension to hold `chrome.privacy.network.webRTCIPHandlingPolicy` at a time. When another extension (e.g., UDAAN Shield) or enterprise policy controls it, UDAAN Stealth detects and reports the conflict instead of overriding it.
9. **Local ICE probe scope:** To avoid hidden network traffic, the built-in **Test WebRTC Protection** probe uses empty `iceServers: []` and checks policy enforcement plus local/host candidate exposure. External STUN server-reflexive (`srflx`) discovery is intentionally not performed.
