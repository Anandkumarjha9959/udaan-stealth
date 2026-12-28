#!/usr/bin/env python3
"""
UDAAN Stealth — Comprehensive Real Chromium E2E Test Suite
Loads the actual unpacked MV3 extension in Google Chrome via Playwright and
verifies geolocation spoofing, permissions, watchPosition/clearWatch, iframes,
multiple tabs, reloads, exclusions, WebRTC policy levels & restoration,
browser-restart persistence, extension conflict detection, UI flows, and
zero console/CSP errors.
"""

import http.server
import json
import os
import shutil
import socketserver
import tempfile
import threading
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent.parent
EXT_DIR = ROOT / "src"
CONFLICT_EXT_DIR = ROOT / "tests" / "e2e" / "conflict-ext"
FIXTURES_DIR = ROOT / "tests" / "fixtures"
SHOTS_DIR = ROOT / "tests" / "e2e" / "screenshots"
SHOTS_DIR.mkdir(parents=True, exist_ok=True)
REPORT_JSON = ROOT / "tests" / "e2e" / "e2e-results.json"

CHROME_PATH = shutil.which("google-chrome") or "/usr/bin/google-chrome"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(FIXTURES_DIR), **kwargs)

    def do_GET(self):
        if self.path == "/favicon.ico":
            self.send_response(204)
            self.end_headers()
            return
        super().do_GET()

    def log_message(self, format, *args):
        pass


class QuietTCPServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def start_fixture_server():
    server = QuietTCPServer(("127.0.0.1", 0), QuietHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


def get_extension_id(context):
    for _ in range(40):
        for sw in context.service_workers:
            if sw.url.startswith("chrome-extension://") and "service-worker.js" in sw.url:
                return sw.url.split("/")[2]
        time.sleep(0.15)
    sw = context.wait_for_event("serviceworker", timeout=10000)
    return sw.url.split("/")[2]


def run_all_tests():
    results = []

    def record(name, status, detail=""):
        results.append({"test": name, "status": status, "detail": str(detail)})
        print(f"[{status.upper():8s}] {name}" + (f" — {detail}" if detail else ""))

    server, port = start_fixture_server()
    base_url = f"http://127.0.0.1:{port}"
    localhost_url = f"http://localhost:{port}"
    profile_dir = tempfile.mkdtemp(prefix="udaan-stealth-e2e-")
    conflict_profile_dir = tempfile.mkdtemp(prefix="udaan-stealth-conflict-")

    console_errors = []
    page_errors = []

    def attach_error_listeners(page, label):
        page.on("pageerror", lambda err: page_errors.append(f"{label}: {err}"))
        page.on(
            "console",
            lambda msg: console_errors.append(f"{label}: {msg.text}")
            if msg.type == "error"
            and "tile.openstreetmap.org" not in msg.text
            and "status of 629" not in msg.text
            else None,
        )

    def launch(user_dir, extensions):
        ext_arg = ",".join(str(p) for p in extensions)
        return p.chromium.launch_persistent_context(
            user_data_dir=user_dir,
            headless=False,
            args=[
                "--headless=new",
                "--enable-unsafe-extension-debugging",
                f"--disable-extensions-except={ext_arg}",
                f"--load-extension={ext_arg}",
                "--no-sandbox",
                "--disable-dev-shm-usage",
            ],
            viewport={"width": 1280, "height": 860},
        )

    with sync_playwright() as p:
        # ------------------------------------------------------------------
        # PHASE 1: Core Functionality, Geolocation, WebRTC & UI Verification
        # ------------------------------------------------------------------
        context = launch(profile_dir, [EXT_DIR])
        try:
            ext_id = get_extension_id(context)
            record("Extension loads cleanly (MV3 service worker)", "PASS", f"ID={ext_id}")

            popup_url = f"chrome-extension://{ext_id}/popup/popup.html"
            options_url = f"chrome-extension://{ext_id}/options/options.html"

            # Open popup and inspect UI / branding / controls
            popup = context.new_page()
            popup.set_viewport_size({"width": 392, "height": 740})
            attach_error_listeners(popup, "popup")
            popup.goto(popup_url, wait_until="domcontentloaded")
            popup.wait_for_selector("#overallStatusText", timeout=5000)
            time.sleep(0.7)

            # Check branding & Instagram link
            body_text = popup.inner_text("body")
            assert "UDAAN Stealth" in body_text
            assert "Your Location. Your Control." in body_text
            assert "Anand Kumar Jha" in body_text
            assert "@anand.qk" in body_text
            assert "v1.0.0" in body_text
            ig_href = popup.get_attribute("#footerIgLink", "href")
            ig_target = popup.get_attribute("#footerIgLink", "target")
            assert ig_href == "https://www.instagram.com/anand.qk/"
            assert ig_target == "_blank"
            record("Popup branding & Instagram @anand.qk link", "PASS", f"href={ig_href}, target={ig_target}")

            # Verify initial popup screenshot (Standby)
            popup.screenshot(path=str(SHOTS_DIR / "popup-standby.png"), full_page=True)

            # Manual coordinates validation: invalid input must show error
            popup.click("#toggleManualBtn")
            popup.fill("#manualLat", "99.5")
            popup.fill("#manualLng", "77.1887")
            popup.click("#manualPanel button[type='submit']")
            err_text = popup.inner_text("#manualError")
            assert "between -90 and 90" in err_text
            record("Invalid manual latitude rejected with clear error", "PASS", err_text)

            # Valid manual coordinates: Manali
            popup.fill("#manualLat", "32.2396")
            popup.fill("#manualLng", "77.1887")
            popup.fill("#manualAcc", "15")
            popup.click("#manualPanel button[type='submit']")
            time.sleep(0.5)
            coords_text = popup.inner_text("#selectedCoords")
            assert "32.23960" in coords_text and "77.18870" in coords_text and "15m" in coords_text
            record("Valid manual coordinates applied & displayed", "PASS", coords_text)

            # Interactive map click updates coordinates
            before_coords = popup.inner_text("#selectedCoords")
            box = popup.locator("#popupMap").bounding_box()
            popup.mouse.click(box["x"] + box["width"] * 0.25, box["y"] + box["height"] * 0.30)
            time.sleep(0.5)
            after_coords = popup.inner_text("#selectedCoords")
            assert before_coords != after_coords
            record("Interactive map click updates coordinates", "PASS", f"{before_coords} -> {after_coords}")

            # Re-set exact Manali coordinates for deterministic geo assertions
            popup.click("#toggleManualBtn")
            popup.fill("#manualLat", "32.2396")
            popup.fill("#manualLng", "77.1887")
            popup.fill("#manualAcc", "15")
            popup.click("#manualPanel button[type='submit']")
            time.sleep(0.3)

            # Turn Geolocation ON
            popup.click("#geoOnBtn")
            time.sleep(0.3)
            assert popup.get_attribute("#geoOnBtn", "aria-pressed") == "true"
            record("Popup Geolocation ON toggle works", "PASS")

            # Grant genuine Chromium geolocation permission on 127.0.0.1 fixture origin
            # Set browser's REAL underlying geolocation to Mumbai (19.0760, 72.8777) so
            # we can unambiguously prove OFF restores real browser coords & ON spoofs Manali!
            context.set_geolocation({"latitude": 19.0760, "longitude": 72.8777, "accuracy": 50})
            context.grant_permissions(["geolocation"], origin=base_url)

            # Open website fixture tab 1
            tab1 = context.new_page()
            attach_error_listeners(tab1, "tab1")
            tab1.goto(f"{base_url}/test-page.html", wait_until="load")
            time.sleep(0.4)

            pos_on = tab1.evaluate(
                """() => new Promise((res, rej) => {
                    navigator.geolocation.getCurrentPosition(
                        p => res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, ts: p.timestamp }),
                        e => rej({ code: e.code, message: e.message }),
                        { enableHighAccuracy: false, timeout: 4000, maximumAge: 0 }
                    );
                })"""
            )
            assert abs(pos_on["lat"] - 32.2396) < 0.0001
            assert abs(pos_on["lng"] - 77.1887) < 0.0001
            assert pos_on["acc"] == 15
            record("getCurrentPosition() returns spoofed Manali coords", "PASS", json.dumps(pos_on))

            # Verify child iframe also receives spoofed coords
            child_frame = tab1.frame(url=f"{base_url}/frame.html")
            assert child_frame is not None
            frame_pos = child_frame.evaluate(
                """() => new Promise((res, rej) => {
                    navigator.geolocation.getCurrentPosition(
                        p => res({ lat: p.coords.latitude, lng: p.coords.longitude }),
                        e => rej({ code: e.code, message: e.message })
                    );
                })"""
            )
            assert abs(frame_pos["lat"] - 32.2396) < 0.0001
            record("Child iframe receives virtual geolocation", "PASS", json.dumps(frame_pos))

            # Verify watchPosition() + live coordinate update + clearWatch()
            tab1.evaluate(
                """() => {
                    window.__watchEvents = [];
                    window.__watchId = navigator.geolocation.watchPosition(
                        p => window.__watchEvents.push({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
                        e => window.__watchEvents.push({ err: e.code })
                    );
                }"""
            )
            time.sleep(0.5)
            initial_watch = tab1.evaluate("() => window.__watchEvents")
            assert len(initial_watch) >= 1 and abs(initial_watch[0]["lat"] - 32.2396) < 0.0001

            # Update virtual location live to Tokyo (35.6762, 139.6503, 40m)
            popup.bring_to_front()
            popup.click("#toggleManualBtn")
            popup.fill("#manualLat", "35.6762")
            popup.fill("#manualLng", "139.6503")
            popup.fill("#manualAcc", "40")
            popup.click("#manualPanel button[type='submit']")
            time.sleep(0.8)

            updated_watch = tab1.evaluate("() => window.__watchEvents")
            assert any(abs(e.get("lat", 0) - 35.6762) < 0.0001 for e in updated_watch)
            count_before_clear = len(updated_watch)
            tab1.evaluate("() => navigator.geolocation.clearWatch(window.__watchId)")
            record("watchPosition() live-updates & clearWatch() cancels cleanly", "PASS", f"events={updated_watch}")

            # Verify change does NOT emit after clearWatch
            popup.click("#toggleManualBtn")
            popup.fill("#manualLat", "32.2396")
            popup.fill("#manualLng", "77.1887")
            popup.fill("#manualAcc", "15")
            popup.click("#manualPanel button[type='submit']")
            time.sleep(0.6)
            assert len(tab1.evaluate("() => window.__watchEvents")) == count_before_clear
            record("clearWatch() stops further callbacks", "PASS")

            # Multiple tabs + reload
            tab2 = context.new_page()
            attach_error_listeners(tab2, "tab2")
            tab2.goto(f"{base_url}/test-page.html", wait_until="load")
            time.sleep(0.3)
            pos_tab2 = tab2.evaluate(
                "() => new Promise((res, rej) => navigator.geolocation.getCurrentPosition(p => res({lat:p.coords.latitude,lng:p.coords.longitude}), rej))"
            )
            assert abs(pos_tab2["lat"] - 32.2396) < 0.0001
            tab1.reload(wait_until="load")
            time.sleep(0.3)
            pos_reload = tab1.evaluate(
                "() => new Promise((res, rej) => navigator.geolocation.getCurrentPosition(p => res({lat:p.coords.latitude,lng:p.coords.longitude}), rej))"
            )
            assert abs(pos_reload["lat"] - 32.2396) < 0.0001
            record("Multiple tabs & page reload keep virtual location", "PASS", json.dumps(pos_reload))

            # Verify Test Virtual Location button on active tab (real verification!)
            tab1.bring_to_front()
            res_verify = popup.evaluate(
                """() => new Promise(res => chrome.runtime.sendMessage({ type: 'STEALTH_VERIFY_GEO' }, res))"""
            )
            assert res_verify["ok"] and res_verify["result"]["status"] == "verified"
            record("Dashboard Test Virtual Location verifies live tab", "PASS", res_verify["result"]["message"])

            # Verify permission respect: use CDP to explicitly deny geolocation on http://localhost:<port>
            cdp = context.new_cdp_session(tab2)
            cdp.send("Browser.setPermission", {
                "origin": localhost_url,
                "permission": {"name": "geolocation"},
                "setting": "denied",
            })
            tab_denied = context.new_page()
            tab_denied.goto(f"{localhost_url}/test-page.html", wait_until="load")
            time.sleep(0.3)
            denied_res = tab_denied.evaluate(
                """() => new Promise(res => {
                    navigator.geolocation.getCurrentPosition(
                        p => res({ ok: true, lat: p.coords.latitude }),
                        e => res({ ok: false, code: e.code, message: e.message })
                    );
                })"""
            )
            assert denied_res["ok"] is False and denied_res["code"] == 1
            record("Permission DENIED is respected (never fabricated)", "PASS", json.dumps(denied_res))
            tab_denied.close()

            # Per-website exclusion test (exclude 127.0.0.1 -> must return real Mumbai 19.0760)
            excl_add = popup.evaluate(
                """() => new Promise(res => chrome.runtime.sendMessage({ type: 'STEALTH_ADD_EXCLUSION', hostname: '127.0.0.1' }, res))"""
            )
            assert excl_add["ok"]
            tab1.reload(wait_until="load")
            time.sleep(0.4)
            pos_excl = tab1.evaluate(
                "() => new Promise((res, rej) => navigator.geolocation.getCurrentPosition(p => res({lat:p.coords.latitude,lng:p.coords.longitude}), rej))"
            )
            assert abs(pos_excl["lat"] - 19.0760) < 0.001
            record("Per-website exclusion restores real browser location", "PASS", json.dumps(pos_excl))

            # Remove exclusion and verify spoof resumes
            popup.evaluate(
                """() => new Promise(res => chrome.runtime.sendMessage({ type: 'STEALTH_REMOVE_EXCLUSION', hostname: '127.0.0.1' }, res))"""
            )
            tab1.reload(wait_until="load")
            time.sleep(0.4)
            pos_after_excl = tab1.evaluate(
                "() => new Promise((res, rej) => navigator.geolocation.getCurrentPosition(p => res({lat:p.coords.latitude,lng:p.coords.longitude}), rej))"
            )
            assert abs(pos_after_excl["lat"] - 32.2396) < 0.0001
            record("Removing exclusion resumes virtual location", "PASS")

            # Turn geolocation OFF and confirm REAL browser location (Mumbai 19.0760) is restored
            popup.click("#geoOffBtn")
            time.sleep(0.3)
            tab1.reload(wait_until="load")
            time.sleep(0.4)
            pos_off = tab1.evaluate(
                "() => new Promise((res, rej) => navigator.geolocation.getCurrentPosition(p => res({lat:p.coords.latitude,lng:p.coords.longitude}), rej))"
            )
            assert abs(pos_off["lat"] - 19.0760) < 0.001
            record("Geolocation OFF restores real browser behavior", "PASS", json.dumps(pos_off))

            # Turn geolocation back ON for persistence + screenshot check
            popup.click("#geoOnBtn")
            time.sleep(0.25)

            # WebRTC Protection levels test
            expected_policies = {
                "balanced": "default_public_and_private_interfaces",
                "enhanced": "default_public_interface_only",
                "maximum": "disable_non_proxied_udp",
                "off": "default",
            }
            for lvl in ("balanced", "enhanced", "maximum"):
                popup.click(f".level-btn[data-level='{lvl}']")
                time.sleep(0.3)
                pol = popup.evaluate(
                    "() => new Promise(res => chrome.privacy.network.webRTCIPHandlingPolicy.get({}, res))"
                )
                assert pol["value"] == expected_policies[lvl], f"{lvl}: got {pol}"
                assert pol["levelOfControl"] == "controlled_by_this_extension"
                record(f"WebRTC level {lvl.upper()} sets Chromium policy", "PASS", pol["value"])

            # Test WebRTC button (real local ICE probe)
            popup.click("#testRtcBtn")
            time.sleep(1.8)
            rtc_pill = popup.inner_text("#rtcVerifyText")
            assert rtc_pill.lower() == "verified", f"Got {rtc_pill}"
            record("Test WebRTC Protection verifies live policy & ICE probe", "PASS", rtc_pill)

            # Active popup screenshot (Protected!)
            popup.screenshot(path=str(SHOTS_DIR / "popup-protected.png"), full_page=True)

            # Restore OFF and confirm browser policy restores cleanly
            popup.click(".level-btn[data-level='off']")
            time.sleep(0.3)
            pol_off = popup.evaluate(
                "() => new Promise(res => chrome.privacy.network.webRTCIPHandlingPolicy.get({}, res))"
            )
            assert pol_off["value"] == "default"
            record("WebRTC OFF restores original browser policy", "PASS", pol_off["value"])

            # Re-enable Enhanced and verify stale WebRTC verification resets to UNVERIFIED
            popup.click(".level-btn[data-level='enhanced']")
            time.sleep(0.3)
            assert popup.inner_text("#rtcVerifyText").lower() == "unverified"
            record("Changing WebRTC level clears stale verification badge", "PASS")

            # Test Options Dashboard & all 6 tabs + screenshots
            opt = context.new_page()
            attach_error_listeners(opt, "options")
            opt.goto(options_url, wait_until="domcontentloaded")
            opt.wait_for_selector("#mOverall", timeout=5000)
            time.sleep(0.6)
            assert opt.inner_text("#mGeoState") == "ON"
            assert opt.inner_text("#mRtcState") == "ENHANCED"
            opt.screenshot(path=str(SHOTS_DIR / "options-dashboard.png"), full_page=True)
            record("Options Dashboard renders live state accurately", "PASS")

            # Geolocation tab
            opt.click(".nav-item[data-tab='geolocation']")
            time.sleep(0.7)
            opt.screenshot(path=str(SHOTS_DIR / "options-geolocation.png"), full_page=True)

            # Test Favourite add & delete
            opt.fill("#favNameInput", "Test Manali Pin")
            opt.click("#addFavForm button[type='submit']")
            time.sleep(0.4)
            assert "Test Manali Pin" in opt.inner_text("#favList")
            opt.locator("button[aria-label='Delete Test Manali Pin']").click()
            time.sleep(0.3)
            assert "Test Manali Pin" not in opt.inner_text("#favList")
            record("Options favourite add & delete works", "PASS")

            # WebRTC tab
            opt.click(".nav-item[data-tab='webrtc']")
            time.sleep(0.3)
            opt.screenshot(path=str(SHOTS_DIR / "options-webrtc.png"), full_page=True)

            # Exclusions tab
            opt.click(".nav-item[data-tab='exclusions']")
            opt.fill("#exclInput", "https://example.org/test")
            opt.click("#addExclusionForm button[type='submit']")
            time.sleep(0.3)
            assert "example.org" in opt.inner_text("#exclList")
            record("Options exclusion add normalizes URL to domain", "PASS")

            # Privacy tab
            opt.click(".nav-item[data-tab='privacy']")
            time.sleep(0.2)
            assert "nominatim.openstreetmap.org" in opt.inner_text("#tab-privacy")
            assert "geocoding-api.open-meteo.com" in opt.inner_text("#tab-privacy")

            # About tab
            opt.click(".nav-item[data-tab='about']")
            time.sleep(0.2)
            about_text = opt.inner_text("#tab-about")
            for required in (
                "UDAAN Stealth",
                "Your Location. Your Control.",
                "Anand Kumar Jha",
                "@anand.qk",
                "Copyright © 2026 Anand Kumar Jha",
                "Version 1.0.0",
            ):
                assert required in about_text, f"Missing in About: {required}"
            opt.screenshot(path=str(SHOTS_DIR / "options-about.png"), full_page=True)
            record("About tab contains all required branding & notices", "PASS")

            # Test Live Geocoding Search ('Manali') + selecting suggestion updates coordinates
            opt.click(".nav-item[data-tab='geolocation']")
            time.sleep(0.3)
            opt.fill("#optSearchInput", "Manali")
            opt.click("#optSearchBtn")
            # Wait for either results OR graceful error/status update (never hung on 'Searching...')
            opt.wait_for_function(
                "() => !document.getElementById('optSearchStatus').textContent.startsWith('Searching')",
                timeout=16000,
            )
            search_status = opt.inner_text("#optSearchStatus")
            results_count = opt.locator("#optSearchResults .search-item").count()
            if results_count >= 1:
                opt.locator("#optSearchResults .search-item").filter(has_text="Himachal").first.click()
                time.sleep(0.4)
                selected_after = opt.inner_text("#optSelectedLabel")
                assert "Manali" in selected_after
                record("Live geocoding search ('Manali') & selection updates coords", "PASS", f"{search_status} -> {selected_after}")
            else:
                record("Live geocoding search ('Manali') & graceful timeout/error", "UNTESTED", f"External geocoder status: {search_status}")

        finally:
            context.close()

        # ------------------------------------------------------------------
        # PHASE 2: Browser Restart Persistence Test (reopen same profile dir)
        # ------------------------------------------------------------------
        context2 = launch(profile_dir, [EXT_DIR])
        try:
            ext_id2 = get_extension_id(context2)
            p2 = context2.new_page()
            attach_error_listeners(p2, "restart-popup")
            p2.goto(f"chrome-extension://{ext_id2}/popup/popup.html", wait_until="domcontentloaded")
            p2.wait_for_selector("#overallStatusText", timeout=5000)
            time.sleep(0.5)
            state = p2.evaluate(
                "() => new Promise(res => chrome.runtime.sendMessage({ type: 'STEALTH_GET_STATE' }, res))"
            )
            assert state["settings"]["geo"]["enabled"] is True
            assert 32.20 < state["settings"]["geo"]["location"]["latitude"] < 32.30
            assert "Manali" in state["settings"]["geo"]["location"]["label"]
            assert state["settings"]["webrtc"]["level"] == "enhanced"
            assert "example.org" in state["settings"]["geo"]["exclusions"]
            assert state["webrtcStatus"]["value"] == "default_public_interface_only"
            record("Full browser restart persistence (geo, WebRTC, exclusions)", "PASS")

            # Test Reset Settings restores defaults cleanly
            reset_res = p2.evaluate(
                "() => new Promise(res => chrome.runtime.sendMessage({ type: 'STEALTH_RESET_SETTINGS' }, res))"
            )
            assert reset_res["ok"]
            assert reset_res["settings"]["geo"]["enabled"] is False
            assert reset_res["settings"]["webrtc"]["level"] == "off"
            assert reset_res["webrtcStatus"]["value"] == "default"
            record("Reset Settings restores defaults & WebRTC policy", "PASS")
        finally:
            context2.close()

        # ------------------------------------------------------------------
        # PHASE 3: WebRTC Extension Conflict Detection Test
        # ------------------------------------------------------------------
        context3 = launch(conflict_profile_dir, [EXT_DIR, CONFLICT_EXT_DIR])
        try:
            ext_id3 = get_extension_id(context3)
            time.sleep(0.8)
            p3 = context3.new_page()
            attach_error_listeners(p3, "conflict-popup")
            p3.goto(f"chrome-extension://{ext_id3}/popup/popup.html", wait_until="domcontentloaded")
            p3.wait_for_selector("#webrtcConflictBox", state="visible", timeout=5000)
            conflict_text = p3.inner_text("#webrtcConflictText")
            assert "another extension" in conflict_text.lower()
            # Attempt changing level must NOT silently succeed/override
            res_try = p3.evaluate(
                "() => new Promise(res => chrome.runtime.sendMessage({ type: 'STEALTH_SET_WEBRTC_LEVEL', level: 'maximum' }, res))"
            )
            assert res_try["ok"] is False and res_try.get("conflict") is True
            record("WebRTC conflict detection catches other extension & refuses override", "PASS", conflict_text[:90])
        finally:
            context3.close()

    server.shutdown()
    shutil.rmtree(profile_dir, ignore_errors=True)
    shutil.rmtree(conflict_profile_dir, ignore_errors=True)

    # Console / CSP error check
    if console_errors or page_errors:
        record("Zero console/CSP/page errors", "FAIL", f"console={console_errors}, page={page_errors}")
    else:
        record("Zero console/CSP/page errors", "PASS")

    REPORT_JSON.write_text(json.dumps(results, indent=2), encoding="utf-8")

    passed = sum(1 for r in results if r["status"] == "PASS")
    failed = sum(1 for r in results if r["status"] == "FAIL")
    untested = sum(1 for r in results if r["status"] == "UNTESTED")
    print(f"\nSUMMARY: {passed} PASS, {failed} FAIL, {untested} UNTESTED")
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    run_all_tests()
