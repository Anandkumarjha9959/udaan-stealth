/**
 * UDAAN Stealth — ISOLATED World Bridge (document_start)
 * Original implementation by Anand Kumar Jha (UDAAN).
 *
 * Responsibilities:
 * - Establishes the one-shot private MessagePort with geo-hook.js.
 * - Reads minimal geolocation settings from chrome.storage.local.
 * - Applies per-website exclusions (including subdomain & nested frame checks).
 * - Pushes validated live updates on chrome.storage.onChanged.
 */
(() => {
  'use strict';

  const HANDSHAKE_TYPE = 'UDAAN_STEALTH_PORT_HANDSHAKE_V1';
  const READY_TYPE = 'UDAAN_STEALTH_BRIDGE_READY_V1';
  const CONFIG_TYPE = 'UDAAN_STEALTH_GEO_CONFIG_V1';
  const STORAGE_KEY = 'udaanStealth.settings';

  let bridgePort = null;
  let lastSettings = null;

  function resolveFrameHostname() {
    try {
      if (window.location && window.location.hostname) {
        return window.location.hostname.toLowerCase();
      }
      if (window.location && window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0) {
        const originUrl = new URL(window.location.ancestorOrigins[0]);
        return originUrl.hostname.toLowerCase();
      }
      if (document.referrer) {
        return new URL(document.referrer).hostname.toLowerCase();
      }
    } catch {
      // ignore opaque origins
    }
    return '';
  }

  function isExcluded(hostname, exclusions) {
    if (!hostname || !Array.isArray(exclusions) || exclusions.length === 0) return false;
    const host = hostname.toLowerCase().replace(/\.+$/, '');
    for (const raw of exclusions) {
      if (typeof raw !== 'string') continue;
      const rule = raw.trim().toLowerCase().replace(/\.+$/, '');
      if (!rule) continue;
      if (host === rule || host.endsWith(`.${rule}`)) {
        return true;
      }
    }
    return false;
  }

  function buildPayload(settings) {
    const geo = settings && settings.geo;
    const loc = geo && geo.location;
    const host = resolveFrameHostname();
    const excluded = isExcluded(host, geo && geo.exclusions);

    if (!geo || !geo.enabled || excluded || !loc) {
      return {
        type: CONFIG_TYPE,
        active: false,
        excluded,
        latitude: null,
        longitude: null,
        accuracy: null,
      };
    }

    const latitude = Number(loc.latitude);
    const longitude = Number(loc.longitude);
    const accuracy = Number(loc.accuracy);
    if (
      !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
      !Number.isFinite(accuracy) || accuracy < 1 || accuracy > 100000
    ) {
      return {
        type: CONFIG_TYPE,
        active: false,
        excluded: false,
        latitude: null,
        longitude: null,
        accuracy: null,
      };
    }

    return {
      type: CONFIG_TYPE,
      active: true,
      excluded: false,
      latitude,
      longitude,
      accuracy,
    };
  }

  function pushConfig(settings) {
    lastSettings = settings;
    if (!bridgePort) return;
    try {
      bridgePort.postMessage(buildPayload(settings));
    } catch {
      // Frame may be unloading
    }
  }

  function readAndPush() {
    try {
      chrome.storage.local.get(STORAGE_KEY, (data) => {
        if (chrome.runtime.lastError) return;
        pushConfig(data ? data[STORAGE_KEY] : null);
      });
    } catch {
      // Extension context may be invalidated during reload/update
    }
  }

  function onHandshakeMessage(event) {
    if (event.source !== window) return;
    if (!event.data || event.data.type !== HANDSHAKE_TYPE) return;
    if (!event.ports || event.ports.length !== 1) return;

    bridgePort = event.ports[0];
    window.removeEventListener('message', onHandshakeMessage, false);

    if (lastSettings !== null) {
      pushConfig(lastSettings);
    } else {
      readAndPush();
    }
  }

  window.addEventListener('message', onHandshakeMessage, false);

  // Notify MAIN world if it loaded before the bridge listener attached
  const targetOrigin =
    window.location.origin && window.location.origin !== 'null'
      ? window.location.origin
      : '*';
  try {
    window.postMessage({ type: READY_TYPE }, targetOrigin);
  } catch {
    // ignore
  }

  // Prefetch settings immediately so handshake response is instant
  readAndPush();

  // Keep active tabs synchronized live when settings change
  try {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      if (!changes[STORAGE_KEY]) return;
      pushConfig(changes[STORAGE_KEY].newValue || null);
    });
  } catch {
    // ignore if invalidated
  }
})();
