# Browser Permissions Explanation

UDAAN Stealth requests only the minimal Manifest V3 permissions required to deliver its core features:

| Permission | Why It Is Required | What It Does **Not** Do |
| :--- | :--- | :--- |
| `storage` | Persists your virtual location, ON/OFF states, favourite locations, website exclusions, WebRTC privacy level, and cached OpenStreetMap search results locally in `chrome.storage.local`. | Never syncs data to external servers or collects browsing history. |
| `privacy` | Reads and configures Chromium's official `chrome.privacy.network.webRTCIPHandlingPolicy` API and detects when another extension or enterprise policy controls it. | Does not alter proxy/VPN settings, DNS, cookies, or browser history. |
| `scripting` | Runs the user-initiated **Test Virtual Location** check on the active HTTPS/localhost tab when you explicitly click the test button. | Never injects remote code or runs background scraping scripts. |
| `http://*/*`, `https://*/*` (`host_permissions` & `content_scripts`) | Registers the Manifest V3 `document_start` geolocation hook (`geo-hook.js` + `geo-bridge.js`) on web pages and nested frames so virtual geolocation applies reliably before site scripts run (respecting per-website exclusions). | Never reads passwords, form contents, cookies, or page text. |

## Permissions Intentionally **Not** Requested

- No `tabs` permission
- No `history` permission
- No `cookies` permission
- No `bookmarks` permission
- No `downloads` permission
- No `webRequest` / `declarativeNetRequest`
- No `clipboardRead` / `clipboardWrite`
- No `management` permission
- No `notifications` or `alarms` background polling

Opening `https://www.instagram.com/anand.qk/` uses a standard HTML anchor (`target="_blank" rel="noopener noreferrer"`) and requires zero browser permissions.
