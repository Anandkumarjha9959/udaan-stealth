/**
 * UDAAN Stealth — Manifest V3 Background Service Worker
 * Original implementation by Anand Kumar Jha (UDAAN).
 *
 * Single source of truth for:
 * - Persisted settings (chrome.storage.local)
 * - Official WebRTC IP-handling privacy API + conflict detection
 * - Strict runtime message validation (sender & payload checks)
 * - Active tab geolocation verification
 * - Toolbar badge status indicator
 */

import {
  DEFAULT_SETTINGS,
  LIMITS,
  MESSAGE_TYPES,
  STORAGE_KEYS,
  WEBRTC_LEVELS,
} from '../shared/constants.js';
import {
  getHttpHostname,
  isHostnameExcluded,
  isValidWebRTCLevel,
  normalizeHostname,
  normalizeSettings,
  sanitizeText,
  validateFavorite,
  validateLocation,
} from '../shared/validation.js';

function getWebRTCSettingApi() {
  return chrome?.privacy?.network?.webRTCIPHandlingPolicy || null;
}

async function getSettings() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.settings);
  return normalizeSettings(data?.[STORAGE_KEYS.settings]);
}

async function saveSettings(settings) {
  const clean = normalizeSettings(settings);
  await chrome.storage.local.set({ [STORAGE_KEYS.settings]: clean });
  await updateBadge(clean);
  return clean;
}

async function inspectWebRTCStatus() {
  const api = getWebRTCSettingApi();
  if (!api) {
    return {
      supported: false,
      value: null,
      levelOfControl: 'not_supported',
      conflict: false,
      conflictReason: 'This browser does not expose chrome.privacy.network.webRTCIPHandlingPolicy.',
    };
  }

  return new Promise((resolve) => {
    api.get({}, (details) => {
      if (chrome.runtime.lastError || !details) {
        resolve({
          supported: false,
          value: null,
          levelOfControl: 'unknown',
          conflict: false,
          conflictReason: chrome.runtime.lastError?.message || 'Unable to read browser WebRTC policy.',
        });
        return;
      }
      const loc = details.levelOfControl;
      const isOther = loc === 'controlled_by_other_extensions';
      const isPolicy = loc === 'not_controllable';
      let conflictReason = null;
      if (isOther) {
        conflictReason = 'Controlled by another extension (for example UDAAN Shield, a VPN, or another privacy extension). UDAAN Stealth will not override it.';
      } else if (isPolicy) {
        conflictReason = 'Locked by browser or enterprise administrator policy.';
      }
      resolve({
        supported: true,
        value: details.value,
        levelOfControl: loc,
        conflict: isOther || isPolicy,
        conflictReason,
      });
    });
  });
}

function setWebRTCPolicy(value) {
  const api = getWebRTCSettingApi();
  if (!api) return Promise.resolve({ ok: false, error: 'WebRTC privacy API not supported.' });
  return new Promise((resolve) => {
    api.set({ value }, () => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
      } else {
        resolve({ ok: true });
      }
    });
  });
}

function clearWebRTCPolicy() {
  const api = getWebRTCSettingApi();
  if (!api) return Promise.resolve({ ok: false, error: 'WebRTC privacy API not supported.' });
  return new Promise((resolve) => {
    api.clear({}, () => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
      } else {
        resolve({ ok: true });
      }
    });
  });
}

/**
 * Apply the requested WebRTC privacy level safely without silently overriding
 * another extension or enterprise policy.
 */
async function applyWebRTCLevel(settings, level) {
  if (!isValidWebRTCLevel(level)) {
    return { ok: false, error: 'Invalid WebRTC privacy level.', settings };
  }

  const status = await inspectWebRTCStatus();
  if (!status.supported) {
    settings.webrtc.level = level;
    settings.webrtc.appliedByStealth = false;
    await saveSettings(settings);
    return { ok: false, error: status.conflictReason, settings, webrtcStatus: status };
  }

  if (status.conflict) {
    // Do NOT override another extension or enterprise policy
    settings.webrtc.appliedByStealth = false;
    await saveSettings(settings);
    return {
      ok: false,
      conflict: true,
      error: status.conflictReason,
      settings,
      webrtcStatus: status,
    };
  }

  const spec = WEBRTC_LEVELS[level];

  if (level === 'off') {
    const prev = settings.webrtc.previousPolicy;
    if (settings.webrtc.appliedByStealth) {
      if (prev && prev !== 'default') {
        const res = await setWebRTCPolicy(prev);
        if (!res.ok) return { ok: false, error: res.error, settings, webrtcStatus: status };
      } else {
        const res = await clearWebRTCPolicy();
        if (!res.ok) return { ok: false, error: res.error, settings, webrtcStatus: status };
      }
    }
    settings.webrtc.level = 'off';
    settings.webrtc.previousPolicy = null;
    settings.webrtc.appliedByStealth = false;
    settings.verification.webrtc = {
      status: 'unverified',
      message: 'WebRTC level changed to OFF. Run Test WebRTC to confirm.',
      policyValue: null,
      levelOfControl: null,
      localCandidates: null,
      checkedAt: null,
    };
    const saved = await saveSettings(settings);
    return { ok: true, settings: saved, webrtcStatus: await inspectWebRTCStatus() };
  }

  // Capture original policy only when Stealth first takes control
  if (!settings.webrtc.appliedByStealth && status.levelOfControl === 'controllable_by_this_extension') {
    settings.webrtc.previousPolicy = status.value || 'default';
  }

  const res = await setWebRTCPolicy(spec.policy);
  if (!res.ok) {
    return { ok: false, error: res.error, settings, webrtcStatus: await inspectWebRTCStatus() };
  }

  settings.webrtc.level = level;
  settings.webrtc.appliedByStealth = true;
  settings.verification.webrtc = {
    status: 'unverified',
    message: `WebRTC level changed to ${spec.label}. Run Test WebRTC to verify live policy.`,
    policyValue: null,
    levelOfControl: null,
    localCandidates: null,
    checkedAt: null,
  };
  const saved = await saveSettings(settings);
  return { ok: true, settings: saved, webrtcStatus: await inspectWebRTCStatus() };
}

async function updateBadge(settings) {
  try {
    const geoOn = Boolean(settings.geo?.enabled);
    const rtcOn = settings.webrtc?.level && settings.webrtc.level !== 'off';
    let text = '';
    let bg = '#1C1C22';

    if (geoOn && rtcOn) {
      text = 'ON';
      bg = '#C9A44C';
    } else if (geoOn) {
      text = 'GEO';
      bg = '#B08D3B';
    } else if (rtcOn) {
      text = 'RTC';
      bg = '#8E7334';
    }

    await chrome.action.setBadgeText({ text });
    if (text) {
      await chrome.action.setBadgeBackgroundColor({ color: bg });
      if (typeof chrome.action.setBadgeTextColor === 'function') {
        await chrome.action.setBadgeTextColor({ color: '#0A0A0D' });
      }
    }
  } catch {
    // Non-fatal badge failure
  }
}

async function getActiveHttpTab() {
  try {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const tab = tabs?.[0] || null;
    if (!tab) return null;
    const hostname = getHttpHostname(tab.url);
    return {
      id: tab.id,
      url: tab.url || '',
      hostname,
      isWebPage: Boolean(hostname),
    };
  } catch {
    return null;
  }
}

/**
 * Real observable geolocation verification on the currently active http(s) tab.
 * Never fabricates success or permission states.
 */
async function verifyActiveTabGeolocation(settings) {
  const checkedAt = Date.now();
  const tab = await getActiveHttpTab();

  if (!tab || !tab.id || !tab.isWebPage) {
    return {
      status: 'unverified',
      message: 'Open any HTTPS website tab and run this test again to observe live geolocation output.',
      observed: null,
      checkedAt,
    };
  }

  if (isHostnameExcluded(tab.hostname, settings.geo.exclusions)) {
    return {
      status: 'unverified',
      message: `${tab.hostname} is currently excluded from geolocation spoofing.`,
      observed: null,
      checkedAt,
    };
  }

  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: async () => {
        if (!window.isSecureContext || !navigator.geolocation) {
          return { outcome: 'unsupported', message: 'Geolocation API requires a secure (HTTPS/localhost) context.' };
        }
        let perm = 'unknown';
        try {
          if (navigator.permissions && navigator.permissions.query) {
            const st = await navigator.permissions.query({ name: 'geolocation' });
            perm = st.state;
          }
        } catch {
          perm = 'unknown';
        }
        if (perm === 'denied') {
          return { outcome: 'denied', perm, message: 'Browser geolocation permission is blocked for this site.' };
        }
        if (perm === 'prompt') {
          return {
            outcome: 'prompt',
            perm,
            message: 'Browser geolocation permission is set to "Prompt" on this tab. Grant location permission on the site first (UDAAN Stealth never fakes permission states).',
          };
        }
        return await new Promise((resolve) => {
          const timer = setTimeout(() => {
            resolve({ outcome: 'timeout', perm, message: 'Geolocation request timed out on this tab.' });
          }, 3500);
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              clearTimeout(timer);
              resolve({
                outcome: 'ok',
                perm,
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
                accuracy: pos.coords.accuracy,
              });
            },
            (err) => {
              clearTimeout(timer);
              resolve({
                outcome: 'error',
                perm,
                code: err?.code,
                message: err?.message || 'Geolocation request failed.',
              });
            },
            { enableHighAccuracy: false, timeout: 3000, maximumAge: 0 }
          );
        });
      },
    });

    if (!result) {
      return {
        status: 'failed',
        message: 'Could not read geolocation response from the active tab.',
        observed: null,
        checkedAt,
      };
    }

    if (result.outcome === 'unsupported') {
      return { status: 'unsupported', message: result.message, observed: null, checkedAt };
    }

    if (result.outcome === 'denied' || result.outcome === 'prompt') {
      return { status: 'unverified', message: result.message, observed: null, checkedAt };
    }

    if (result.outcome !== 'ok') {
      return { status: 'failed', message: result.message, observed: null, checkedAt };
    }

    const observed = {
      latitude: Number(result.latitude.toFixed(6)),
      longitude: Number(result.longitude.toFixed(6)),
      accuracy: Number.isFinite(result.accuracy) ? Math.round(result.accuracy) : null,
    };

    if (!settings.geo.enabled) {
      return {
        status: 'verified',
        message: `Spoofing is OFF. Browser returned normal geolocation on ${tab.hostname}.`,
        observed,
        checkedAt,
      };
    }

    const latDiff = Math.abs(observed.latitude - settings.geo.location.latitude);
    const lngDiff = Math.abs(observed.longitude - settings.geo.location.longitude);
    const matches = latDiff < 0.0005 && lngDiff < 0.0005;

    if (matches) {
      return {
        status: 'verified',
        message: `Verified on ${tab.hostname}: site received virtual coordinates (${observed.latitude.toFixed(4)}, ${observed.longitude.toFixed(4)}).`,
        observed,
        checkedAt,
      };
    }

    return {
      status: 'failed',
      message: `Mismatch on ${tab.hostname}. Reload the tab if it was opened before UDAAN Stealth was installed or updated.`,
      observed,
      checkedAt,
    };
  } catch (err) {
    return {
      status: 'unverified',
      message: `Unable to inspect active tab (${sanitizeText(err?.message, 120) || 'restricted page'}). Try reloading the website.`,
      observed: null,
      checkedAt,
    };
  }
}

async function handleMessage(message, sender) {
  // Only accept messages originating from our own extension pages
  if (!sender || sender.id !== chrome.runtime.id) {
    return { ok: false, error: 'Unauthorized sender.' };
  }
  if (!message || typeof message !== 'object' || typeof message.type !== 'string') {
    return { ok: false, error: 'Malformed message.' };
  }

  const settings = await getSettings();

  switch (message.type) {
    case MESSAGE_TYPES.GET_STATE: {
      const [webrtcStatus, activeTab] = await Promise.all([
        inspectWebRTCStatus(),
        getActiveHttpTab(),
      ]);
      return { ok: true, settings, webrtcStatus, activeTab };
    }

    case MESSAGE_TYPES.GET_TAB_STATUS: {
      const activeTab = await getActiveHttpTab();
      return {
        ok: true,
        activeTab,
        excluded: activeTab?.hostname ? isHostnameExcluded(activeTab.hostname, settings.geo.exclusions) : false,
      };
    }

    case MESSAGE_TYPES.SET_GEO_ENABLED: {
      if (typeof message.enabled !== 'boolean') {
        return { ok: false, error: 'Invalid enabled value.' };
      }
      settings.geo.enabled = message.enabled;
      settings.verification.geo = {
        status: 'unverified',
        message: message.enabled
          ? 'Virtual geolocation turned ON. Reload open tabs and run Test Virtual Location to verify.'
          : 'Virtual geolocation turned OFF. Run Test Virtual Location to confirm browser default.',
        observed: null,
        checkedAt: null,
      };
      const saved = await saveSettings(settings);
      return {
        ok: true,
        settings: saved,
        reloadRecommended: true,
      };
    }

    case MESSAGE_TYPES.SET_GEO_LOCATION: {
      const locRes = validateLocation(message.location);
      if (!locRes.ok) {
        return { ok: false, error: locRes.error };
      }
      settings.geo.location = locRes.value;
      settings.verification.geo = {
        status: 'unverified',
        message: 'Location changed. Run Test Virtual Location to verify active tab output.',
        observed: null,
        checkedAt: null,
      };
      const saved = await saveSettings(settings);
      return {
        ok: true,
        settings: saved,
        reloadRecommended: Boolean(saved.geo.enabled),
      };
    }

    case MESSAGE_TYPES.ADD_FAVORITE: {
      if (settings.geo.favorites.length >= LIMITS.maxFavorites) {
        return { ok: false, error: `Maximum of ${LIMITS.maxFavorites} favourite locations reached.` };
      }
      const favRes = validateFavorite(message.favorite);
      if (!favRes.ok) {
        return { ok: false, error: favRes.error };
      }
      settings.geo.favorites = [favRes.value, ...settings.geo.favorites];
      const saved = await saveSettings(settings);
      return { ok: true, settings: saved, favorite: favRes.value };
    }

    case MESSAGE_TYPES.REMOVE_FAVORITE: {
      const id = sanitizeText(message.id, 64);
      if (!id) return { ok: false, error: 'Invalid favourite ID.' };
      settings.geo.favorites = settings.geo.favorites.filter((f) => f.id !== id);
      const saved = await saveSettings(settings);
      return { ok: true, settings: saved };
    }

    case MESSAGE_TYPES.ADD_EXCLUSION: {
      if (settings.geo.exclusions.length >= LIMITS.maxExclusions) {
        return { ok: false, error: `Maximum of ${LIMITS.maxExclusions} exclusions reached.` };
      }
      const hostRes = normalizeHostname(message.hostname);
      if (!hostRes.ok) {
        return { ok: false, error: hostRes.error };
      }
      if (!settings.geo.exclusions.includes(hostRes.value)) {
        settings.geo.exclusions = [...settings.geo.exclusions, hostRes.value].sort();
      }
      const saved = await saveSettings(settings);
      return { ok: true, settings: saved, hostname: hostRes.value, reloadRecommended: true };
    }

    case MESSAGE_TYPES.REMOVE_EXCLUSION: {
      const hostRes = normalizeHostname(message.hostname);
      if (!hostRes.ok) {
        return { ok: false, error: hostRes.error };
      }
      settings.geo.exclusions = settings.geo.exclusions.filter((h) => h !== hostRes.value);
      const saved = await saveSettings(settings);
      return { ok: true, settings: saved, reloadRecommended: true };
    }

    case MESSAGE_TYPES.SET_WEBRTC_LEVEL: {
      return await applyWebRTCLevel(settings, message.level);
    }

    case MESSAGE_TYPES.ENABLE_ALL: {
      settings.geo.enabled = true;
      const targetLevel = isValidWebRTCLevel(message.webrtcLevel) && message.webrtcLevel !== 'off'
        ? message.webrtcLevel
        : (settings.webrtc.level !== 'off' ? settings.webrtc.level : 'enhanced');
      const result = await applyWebRTCLevel(settings, targetLevel);
      return {
        ...result,
        ok: true,
        geoEnabled: true,
        webrtcConflict: Boolean(result.conflict),
        reloadRecommended: true,
      };
    }

    case MESSAGE_TYPES.DISABLE_ALL: {
      settings.geo.enabled = false;
      const result = await applyWebRTCLevel(settings, 'off');
      return {
        ...result,
        ok: true,
        geoEnabled: false,
        reloadRecommended: true,
      };
    }

    case MESSAGE_TYPES.RESET_SETTINGS: {
      // Restore WebRTC policy cleanly before wiping settings
      if (settings.webrtc.appliedByStealth) {
        await applyWebRTCLevel(settings, 'off');
      }
      const fresh = structuredClone(DEFAULT_SETTINGS);
      await chrome.storage.local.remove(STORAGE_KEYS.geoCache);
      const saved = await saveSettings(fresh);
      return {
        ok: true,
        settings: saved,
        webrtcStatus: await inspectWebRTCStatus(),
        reloadRecommended: true,
      };
    }

    case MESSAGE_TYPES.VERIFY_GEO: {
      const geoResult = await verifyActiveTabGeolocation(settings);
      settings.verification.geo = geoResult;
      if (geoResult.status === 'verified') {
        settings.verification.lastVerifiedAt = geoResult.checkedAt;
      }
      const saved = await saveSettings(settings);
      return { ok: true, result: geoResult, settings: saved };
    }

    case MESSAGE_TYPES.RECORD_WEBRTC_TEST: {
      const webrtcStatus = await inspectWebRTCStatus();
      const probe = message.probe && typeof message.probe === 'object' ? message.probe : null;
      const levelSpec = WEBRTC_LEVELS[settings.webrtc.level] || WEBRTC_LEVELS.off;
      const checkedAt = Date.now();

      let status = 'unverified';
      let msgText = '';

      if (!webrtcStatus.supported) {
        status = 'unsupported';
        msgText = webrtcStatus.conflictReason;
      } else if (webrtcStatus.conflict) {
        status = 'failed';
        msgText = webrtcStatus.conflictReason;
      } else if (settings.webrtc.level === 'off') {
        status = 'verified';
        msgText = `WebRTC protection is OFF. Browser policy: ${webrtcStatus.value || 'default'}.`;
      } else if (
        webrtcStatus.levelOfControl === 'controlled_by_this_extension' &&
        webrtcStatus.value === levelSpec.policy
      ) {
        status = 'verified';
        msgText = `Policy "${webrtcStatus.value}" is actively enforced by UDAAN Stealth.`;
      } else {
        status = 'failed';
        msgText = `Expected policy "${levelSpec.policy}", observed "${webrtcStatus.value}" (${webrtcStatus.levelOfControl}).`;
      }

      if (probe && probe.supported && status === 'verified' && settings.webrtc.level !== 'off') {
        if (probe.exposedPrivateIps > 0 && settings.webrtc.level !== 'balanced') {
          msgText += ` Note: local probe observed ${probe.exposedPrivateIps} private IP candidate(s).`;
        } else if (probe.exposedPrivateIps === 0) {
          msgText += ' Local ICE probe observed 0 unmasked private IP candidates.';
        }
      }

      const localCandidates = probe && probe.supported
        ? {
            total: Number(probe.total) || 0,
            exposedPrivateIps: Number(probe.exposedPrivateIps) || 0,
            mdnsCount: Number(probe.mdnsCount) || 0,
            exposedPublicIps: Number(probe.exposedPublicIps) || 0,
          }
        : null;

      settings.verification.webrtc = {
        status,
        message: msgText,
        policyValue: webrtcStatus.value,
        levelOfControl: webrtcStatus.levelOfControl,
        localCandidates,
        checkedAt,
      };
      if (status === 'verified') {
        settings.verification.lastVerifiedAt = checkedAt;
      }

      const saved = await saveSettings(settings);
      return { ok: true, result: saved.verification.webrtc, webrtcStatus, settings: saved };
    }

    case MESSAGE_TYPES.REFRESH_CONFLICTS: {
      const webrtcStatus = await inspectWebRTCStatus();
      return { ok: true, webrtcStatus, settings };
    }

    case MESSAGE_TYPES.RELOAD_ACTIVE_TAB: {
      const tab = await getActiveHttpTab();
      if (!tab || !tab.id) {
        return { ok: false, error: 'No active website tab to reload.' };
      }
      await chrome.tabs.reload(tab.id);
      return { ok: true };
    }

    default:
      return { ok: false, error: `Unknown message type: ${sanitizeText(message.type, 48)}` };
  }
}

// Re-apply persisted WebRTC level safely on install / startup
async function syncOnStartup() {
  const settings = await getSettings();
  await saveSettings(settings);
  if (settings.webrtc.level !== 'off') {
    await applyWebRTCLevel(settings, settings.webrtc.level);
  }
  await updateBadge(settings);
}

chrome.runtime.onInstalled.addListener(() => {
  syncOnStartup().catch(() => {});
});

chrome.runtime.onStartup.addListener(() => {
  syncOnStartup().catch(() => {});
});

// React if another extension takes over or releases WebRTC policy
const webrtcApi = getWebRTCSettingApi();
if (webrtcApi && webrtcApi.onChange) {
  webrtcApi.onChange.addListener(async (details) => {
    const settings = await getSettings();
    if (details.levelOfControl === 'controlled_by_other_extensions' && settings.webrtc.appliedByStealth) {
      settings.webrtc.appliedByStealth = false;
      await saveSettings(settings);
    }
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch((err) => {
      sendResponse({ ok: false, error: sanitizeText(err?.message, 160) || 'Unexpected extension error.' });
    });
  return true; // keep channel open for async response
});
