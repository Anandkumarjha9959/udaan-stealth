# Architecture Overview — UDAAN Stealth v1.0.0

## High-Level Component Architecture

```text
┌────────────────────────────────────────────────────────────────────┐
│  Extension UI Pages (strict CSP: script-src 'self'; style-src 'self')
│  • popup/popup.html + popup.js    (Compact 392px control center)
│  • options/options.html + .js     (Expanded dashboard & settings)
│  • ui/map-widget.js               (Original Web Mercator slippy map)
│  • shared/geocoding.js            (Nominatim + Open-Meteo fallback, cached)
│  • shared/webrtc-probe.js         (Local-only ICE candidate probe)
└───────────────────────────┬────────────────────────────────────────┘
                            │ chrome.runtime.sendMessage (validated sender)
                            ▼
┌────────────────────────────────────────────────────────────────────┐
│  MV3 Background Service Worker (background/service-worker.js)
│  • Single source of truth for settings & toolbar badge
│  • Strict validation via shared/validation.js
│  • Official chrome.privacy.network.webRTCIPHandlingPolicy control
│  • Conflict detection (controlled_by_other_extensions / policy)
│  • User-initiated active-tab geolocation verification
└───────────────────────────┬────────────────────────────────────────┘
                            │ chrome.storage.local (schema-normalized)
                            ▼
┌────────────────────────────────────────────────────────────────────┐
│  Web Page Content Scripts (run_at: document_start, all_frames: true)
│  • content/geo-bridge.js (ISOLATED world)
│      Reads minimal config from storage, checks domain exclusions
│      (including subdomains & nested frames), syncs live on change.
│                 ▲  One-shot private MessageChannel port
│                 ▼  (window listeners removed after handshake)
│  • content/geo-hook.js (MAIN world)
│      Wraps navigator.geolocation.{getCurrentPosition, watchPosition,
│      clearWatch}. Respects real permissions via navigator.permissions.
│      Discards hardware coords from prompt checks. Zero global leaks.
└────────────────────────────────────────────────────────────────────┘
```

## Key Design Decisions

1. **Zero-dependency interactive map (`ui/map-widget.js`):** Standard Web Mercator projection over free OpenStreetMap tiles with dark-mode CSS tinting, draggable marker, click-to-place pin, scroll zoom, accuracy circle overlay, and offline coordinate-grid canvas fallback.
2. **Race-free private `MessageChannel` bridge:** Either `geo-hook.js` or `geo-bridge.js` may execute first at `document_start`; the two-way handshake establishes a private `MessagePort` immediately and detaches both `window` message listeners so page scripts cannot spoof or hijack updates.
3. **Startup call queue with safety timeout:** If a page calls `getCurrentPosition()` during the first few milliseconds before storage responds, the call is queued and executed as soon as initial config arrives (falling back to native API after 1.5s so pages never hang).
4. **Honest verification states:** Clearly distinguishes `verified`, `unverified`, `unsupported`, and `failed` across both geolocation and WebRTC checks.
