# Security Policy — UDAAN Stealth

**Product:** UDAAN Stealth  
**Developer:** Anand Kumar Jha  
**Instagram:** [@anand.qk](https://www.instagram.com/anand.qk/)  
**Version:** 1.0.0

## Security Design Principles

1. **Zero Telemetry & Zero Hidden Network Traffic** — No analytics, ads, trackers, social widgets, or background beacons.
2. **Local-Only Persistence** — All settings, favourites, exclusions, and geocode caches reside strictly inside `chrome.storage.local`.
3. **Strict Content Security Policy** —
   `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org; connect-src 'self' https://nominatim.openstreetmap.org https://geocoding-api.open-meteo.com; object-src 'none'; base-uri 'self'; form-action 'none';`
4. **Least-Privilege Bridge** — `geo-hook.js` (`MAIN` world) and `geo-bridge.js` (`ISOLATED` world) exchange minimal location payloads exclusively over a one-shot private `MessageChannel` port; handshake listeners are removed immediately.
5. **Sender & Payload Validation** — The background service worker rejects any message not originating from `chrome.runtime.id` and validates every coordinate, hostname, favorite, and privacy level.
6. **Zero Unsafe DOM Sinks** — No `innerHTML`, `outerHTML`, `document.write`, `insertAdjacentHTML`, `eval`, or `new Function`.
7. **Permission Honesty** — Real browser geolocation permissions are never fabricated. During genuine permission prompts, any hardware position returned is immediately discarded in memory.
8. **Conflict Safety** — WebRTC privacy controls never silently override another extension (such as UDAAN Shield) or enterprise policy.

## Reporting a Vulnerability

If you discover a security or privacy issue in UDAAN Stealth, please contact Anand Kumar Jha via Instagram (`@anand.qk`) or through the official UDAAN ecosystem channels. Do not share sensitive personal data publicly.
