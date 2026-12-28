# Functional Testing Report — UDAAN Stealth v1.0.0

All automated unit and real Chromium end-to-end tests were executed directly against the final source build (`src/`) using Node.js 22 (`node:test`) and Playwright + Chromium (Chrome for Testing).

## Summary

| Suite | Passed | Failed | Untested |
| :--- | :---: | :---: | :---: |
| Static MV3 & Security Validator (`scripts/validate-extension.mjs`) | 1 | 0 | 0 |
| Unit Tests (`npm run test:unit`) | 13 | 0 | 0 |
| Real Chromium E2E Tests (`tests/e2e/run_e2e.py`) | 31 | 0 | 0 |

## Real Chromium E2E Test Results (Verbatim Summary)

| # | Test Case | Status | Observed Result |
| :---: | :--- | :---: | :--- |
| 1 | Extension loads cleanly (MV3 service worker) | PASS | `ID=plfpneeffhmlibphjhfddjdjdednifhb` |
| 2 | Popup branding & Instagram `@anand.qk` link | PASS | `href=https://www.instagram.com/anand.qk/, target=_blank` |
| 3 | Invalid manual latitude rejected with clear error | PASS | `Latitude must be between -90 and 90.` |
| 4 | Valid manual coordinates applied & displayed | PASS | `32.23960° N, 77.18870° E · ±15m` |
| 5 | Interactive map click updates coordinates | PASS | `32.23960° N, 77.18870° E` → `32.24645° N, 77.15900° E` |
| 6 | Popup Geolocation ON toggle works | PASS | `aria-pressed="true"` |
| 7 | `getCurrentPosition()` returns spoofed Manali coords | PASS | `{"lat": 32.2396, "lng": 77.1887, "acc": 15}` |
| 8 | Child iframe receives virtual geolocation | PASS | `{"lat": 32.2396, "lng": 77.1887}` |
| 9 | `watchPosition()` live-updates on coordinate change | PASS | `[32.2396, 77.1887 (15m)]` → `[35.6762, 139.6503 (40m)]` |
| 10 | `clearWatch()` stops further callbacks | PASS | Event count unchanged after location update |
| 11 | Multiple tabs & page reload keep virtual location | PASS | `{"lat": 32.2396, "lng": 77.1887}` |
| 12 | Dashboard Test Virtual Location verifies live tab | PASS | `Verified on 127.0.0.1: site received virtual coordinates (32.2396, 77.1887).` |
| 13 | Permission DENIED is respected (never fabricated) | PASS | `{"ok": false, "code": 1, "message": "User denied Geolocation"}` |
| 14 | Per-website exclusion restores real browser location | PASS | Returned underlying Mumbai coords `{"lat": 19.076, "lng": 72.8777}` |
| 15 | Removing exclusion resumes virtual location | PASS | Returned Manali coords |
| 16 | Geolocation OFF restores real browser behavior | PASS | Returned underlying Mumbai coords `{"lat": 19.076, "lng": 72.8777}` |
| 17 | WebRTC level `BALANCED` sets Chromium policy | PASS | `default_public_and_private_interfaces` |
| 18 | WebRTC level `ENHANCED` sets Chromium policy | PASS | `default_public_interface_only` |
| 19 | WebRTC level `MAXIMUM` sets Chromium policy | PASS | `disable_non_proxied_udp` |
| 20 | Test WebRTC Protection verifies live policy & ICE probe | PASS | `VERIFIED` |
| 21 | WebRTC `OFF` restores original browser policy | PASS | `default` |
| 22 | Changing WebRTC level clears stale verification badge | PASS | Badge resets cleanly to `UNVERIFIED` |
| 23 | Options Dashboard renders live state accurately | PASS | Live metrics matched state |
| 24 | Options favourite add & delete works | PASS | Added & removed `"Test Manali Pin"` |
| 25 | Options exclusion add normalizes URL to domain | PASS | `https://example.org/test` → `example.org` |
| 26 | About tab contains all required branding & notices | PASS | All required fields present |
| 27 | Live geocoding search (`"Manali"`) & selection updates coords | PASS | `6 result(s) from Open-Meteo. -> Manali, Kullu, Himachal Pradesh, India` |
| 28 | Full browser restart persistence (geo, WebRTC, exclusions) | PASS | All settings survived full browser close & reopen |
| 29 | Reset Settings restores defaults & WebRTC policy | PASS | `enabled=false`, `level=off`, policy=`default` |
| 30 | WebRTC conflict detection catches other extension & refuses override | PASS | Detected `controlled_by_other_extensions` and refused overwrite |
| 31 | Zero console/CSP/page errors | PASS | 0 JS errors, 0 page errors, 0 CSP violations |

## Explicitly Untested Items (Honest Disclosure)

- **Real-world Google Meet / Zoom / Discord video-call compatibility:** Not testable inside an automated headless sandbox with no camera/microphone/TURN account. Policy behavior matches official Chromium specifications; compatibility guidance is displayed directly in the UI.
- **Physical mobile/laptop hardware GPS & VPN tunnel interaction:** Not applicable in a cloud VM; underlying test coordinates were provided via Chromium's native geolocation emulation (`set_geolocation`).
- **Street-address Nominatim primary path from this cloud IP:** Nominatim returned Varnish HTTP `629` against this VM's egress IP; the free Open-Meteo fallback answered successfully and populated live suggestions. Nominatim remains primary for residential user browsers so street addresses and landmarks work natively where Nominatim permits access.
