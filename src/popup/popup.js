/**
 * UDAAN Stealth — Browser Popup Controller
 * Original implementation by Anand Kumar Jha (UDAAN).
 */

import { MESSAGE_TYPES, WEBRTC_LEVELS } from '../shared/constants.js';
import { reverseGeocode, searchLocations } from '../shared/geocoding.js';
import { formatCoords, isHostnameExcluded, validateCoordinates } from '../shared/validation.js';
import { probeLocalWebRTC } from '../shared/webrtc-probe.js';
import { createIcon } from '../ui/icons.js';
import { StealthMap } from '../ui/map-widget.js';

const el = (id) => document.getElementById(id);

let currentSettings = null;
let currentWebRTCStatus = null;
let currentTab = null;
let mapWidget = null;
let searchTimer = null;
let activeSearchAbort = null;
let reverseAbort = null;

function sendMessage(payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(payload, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(response || { ok: false, error: 'No response from background service worker.' });
    });
  });
}

function mountIcons() {
  el('geoIconSlot').appendChild(createIcon('pin', { size: 14 }));
  el('webrtcIconSlot').appendChild(createIcon('shield', { size: 14 }));
  el('searchBtnIcon').appendChild(createIcon('search', { size: 13 }));
  el('favQuickBtn').appendChild(createIcon('star', { size: 14 }));
  el('conflictIconSlot').appendChild(createIcon('alert', { size: 14 }));
  el('footerIgIcon').appendChild(createIcon('instagram', { size: 13 }));
}

function showNotice(text, kind = 'gold', showReload = false) {
  const box = el('popupNotice');
  box.className = `notice notice--${kind}`;
  const iconSlot = el('popupNoticeIcon');
  iconSlot.textContent = '';
  const iconName = kind === 'ok' ? 'check' : (kind === 'err' || kind === 'warn' ? 'alert' : 'refresh');
  iconSlot.appendChild(createIcon(iconName, { size: 13 }));
  el('popupNoticeText').textContent = text;
  el('reloadTabBtn').classList.toggle('hidden', !showReload || !currentTab?.isWebPage);
  box.hidden = false;
}

function hideNotice() {
  el('popupNotice').hidden = true;
}

function setVerifyPill(pillEl, textEl, status) {
  pillEl.classList.remove('status-pill--ok', 'status-pill--warn', 'status-pill--err', 'status-pill--gold');
  const map = {
    verified: ['status-pill--ok', 'Verified'],
    unverified: ['', 'Unverified'],
    unsupported: ['status-pill--warn', 'Unsupported'],
    failed: ['status-pill--err', 'Failed'],
  };
  const [cls, label] = map[status] || map.unverified;
  if (cls) pillEl.classList.add(cls);
  textEl.textContent = label;
}

function renderState() {
  if (!currentSettings) return;
  const { geo, webrtc, verification } = currentSettings;
  const rtcLevel = webrtc.level || 'off';
  const rtcActive = rtcLevel !== 'off' && !currentWebRTCStatus?.conflict;
  const geoActive = Boolean(geo.enabled);
  const hasConflict = Boolean(currentWebRTCStatus?.conflict);

  // Overall indicator
  const overallPill = el('overallStatusPill');
  const overallText = el('overallStatusText');
  overallPill.className = 'status-pill';
  if (hasConflict && rtcLevel !== 'off') {
    overallPill.classList.add('status-pill--warn');
    overallText.textContent = 'Conflict';
  } else if (geoActive && rtcActive) {
    overallPill.classList.add('status-pill--ok');
    overallText.textContent = 'Protected';
  } else if (geoActive || rtcActive) {
    overallPill.classList.add('status-pill--gold');
    overallText.textContent = 'Partial';
  } else {
    overallText.textContent = 'Standby';
  }

  // Geolocation section
  el('geoCard').classList.toggle('glass-card--active', geoActive);
  el('geoOnBtn').classList.toggle('is-selected', geoActive);
  el('geoOffBtn').classList.toggle('is-selected', !geoActive);
  el('geoOnBtn').setAttribute('aria-pressed', String(geoActive));
  el('geoOffBtn').setAttribute('aria-pressed', String(!geoActive));
  el('geoStateSub').textContent = geoActive
    ? `Active · ±${geo.location.accuracy}m accuracy`
    : 'Browser default location';

  el('selectedLabel').textContent = geo.location.label;
  el('selectedLabel').title = geo.location.label;
  el('selectedCoords').textContent =
    `${formatCoords(geo.location.latitude, geo.location.longitude, 5)} · ±${geo.location.accuracy}m`;

  // Sync manual form fields only when user isn't actively typing
  if (document.activeElement !== el('manualLat')) {
    el('manualLat').value = String(geo.location.latitude);
  }
  if (document.activeElement !== el('manualLng')) {
    el('manualLng').value = String(geo.location.longitude);
  }
  if (document.activeElement !== el('manualAcc')) {
    el('manualAcc').value = String(geo.location.accuracy);
  }

  // Active site exclusion row
  const siteRow = el('siteRow');
  if (currentTab?.isWebPage && currentTab.hostname) {
    const excluded = isHostnameExcluded(currentTab.hostname, geo.exclusions);
    siteRow.classList.remove('hidden');
    el('siteHostLabel').textContent = excluded
      ? `${currentTab.hostname} (excluded)`
      : currentTab.hostname;
    el('siteExcludeBtn').textContent = excluded ? 'Include site' : 'Exclude site';
    el('siteExcludeBtn').dataset.excluded = String(excluded);
  } else {
    siteRow.classList.add('hidden');
  }

  // Map update
  if (!mapWidget) {
    mapWidget = new StealthMap(el('popupMap'), {
      latitude: geo.location.latitude,
      longitude: geo.location.longitude,
      accuracy: geo.location.accuracy,
      zoom: 12,
      onChange: ({ latitude, longitude }) => {
        el('selectedCoords').textContent =
          `${formatCoords(latitude, longitude, 5)} · ±${currentSettings.geo.location.accuracy}m`;
        el('manualLat').value = String(latitude);
        el('manualLng').value = String(longitude);
      },
      onCommit: ({ latitude, longitude }) => {
        handleMapCommit(latitude, longitude);
      },
    });
  } else {
    mapWidget.setLocation(geo.location.latitude, geo.location.longitude, {
      accuracy: geo.location.accuracy,
      recenter: true,
    });
  }

  // WebRTC section
  el('webrtcCard').classList.toggle('glass-card--active', rtcActive);
  el('rtcOnBtn').classList.toggle('is-selected', rtcActive);
  el('rtcOffBtn').classList.toggle('is-selected', !rtcActive);
  el('rtcOnBtn').setAttribute('aria-pressed', String(rtcActive));
  el('rtcOffBtn').setAttribute('aria-pressed', String(!rtcActive));

  const levelSpec = WEBRTC_LEVELS[rtcLevel] || WEBRTC_LEVELS.off;
  if (hasConflict) {
    el('webrtcStateSub').textContent = 'Conflict detected';
  } else if (rtcLevel === 'off') {
    el('webrtcStateSub').textContent = 'Default browser policy';
  } else {
    el('webrtcStateSub').textContent = `${levelSpec.label} · ${currentWebRTCStatus?.value || levelSpec.policy}`;
  }

  for (const btn of document.querySelectorAll('.level-btn')) {
    const active = btn.dataset.level === rtcLevel;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  }

  el('webrtcLevelDesc').textContent = levelSpec.warning
    ? `${levelSpec.shortDesc} ${levelSpec.warning}`
    : levelSpec.shortDesc;

  const conflictBox = el('webrtcConflictBox');
  if (hasConflict) {
    conflictBox.hidden = false;
    el('webrtcConflictText').textContent = currentWebRTCStatus.conflictReason;
  } else {
    conflictBox.hidden = true;
  }

  // Verification readouts
  setVerifyPill(el('geoVerifyPill'), el('geoVerifyText'), verification.geo.status);
  setVerifyPill(el('rtcVerifyPill'), el('rtcVerifyText'), verification.webrtc.status);
}

function hideSearchResults() {
  const box = el('searchResults');
  box.hidden = true;
  box.textContent = '';
}

function renderSearchResults(results) {
  const box = el('searchResults');
  box.textContent = '';
  if (!results || results.length === 0) {
    box.hidden = true;
    return;
  }

  for (const item of results) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'search-item';
    btn.setAttribute('role', 'option');

    const name = document.createElement('div');
    name.className = 'search-item__name';
    name.textContent = item.name;

    const sub = document.createElement('div');
    sub.className = 'search-item__sub';
    sub.textContent = item.label;

    btn.append(name, sub);
    btn.addEventListener('click', async () => {
      hideSearchResults();
      el('searchInput').value = item.name;
      el('searchStatus').textContent = '';
      await commitLocation({
        label: item.label,
        latitude: item.latitude,
        longitude: item.longitude,
        accuracy: currentSettings.geo.location.accuracy,
        source: 'search',
      });
    });
    box.appendChild(btn);
  }
  box.hidden = false;
}

async function runSearch(query) {
  const statusEl = el('searchStatus');
  if (query.trim().length < 2) {
    hideSearchResults();
    statusEl.textContent = '';
    return;
  }

  activeSearchAbort?.abort();
  activeSearchAbort = new AbortController();
  statusEl.className = 'helper-line';
  statusEl.textContent = 'Searching OpenStreetMap...';

  const res = await searchLocations(query, { signal: activeSearchAbort.signal });
  if (res.aborted) return;

  if (!res.ok) {
    hideSearchResults();
    statusEl.className = 'helper-line helper-line--error';
    statusEl.textContent = res.error;
    return;
  }

  if (res.results.length === 0) {
    hideSearchResults();
    statusEl.textContent = 'No places matched your search.';
    return;
  }

  statusEl.textContent = res.fromCache
    ? `${res.results.length} cached result(s). Select a place.`
    : `${res.results.length} result(s) from ${res.provider || 'OpenStreetMap'}.`;
  renderSearchResults(res.results);
}

async function commitLocation(location) {
  const res = await sendMessage({ type: MESSAGE_TYPES.SET_GEO_LOCATION, location });
  if (!res.ok) {
    showNotice(res.error || 'Could not update location.', 'err');
    return;
  }
  currentSettings = res.settings;
  renderState();
  if (res.reloadRecommended) {
    showNotice('Location updated. Reload open tabs if a site cached the old position.', 'gold', true);
  } else {
    showNotice('Virtual location saved. Turn Geolocation ON to activate.', 'ok');
  }
}

async function handleMapCommit(latitude, longitude) {
  const accuracy = currentSettings.geo.location.accuracy;
  await commitLocation({
    label: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
    latitude,
    longitude,
    accuracy,
    source: 'map',
  });

  // Reverse geocode asynchronously for a human-readable address
  reverseAbort?.abort();
  reverseAbort = new AbortController();
  const rev = await reverseGeocode(latitude, longitude, { signal: reverseAbort.signal });
  if (rev.ok && rev.label) {
    const res = await sendMessage({
      type: MESSAGE_TYPES.SET_GEO_LOCATION,
      location: { label: rev.label, latitude, longitude, accuracy, source: 'map' },
    });
    if (res.ok) {
      currentSettings = res.settings;
      el('selectedLabel').textContent = res.settings.geo.location.label;
      el('selectedLabel').title = res.settings.geo.location.label;
    }
  }
}

async function handleSetGeoEnabled(enabled) {
  const res = await sendMessage({ type: MESSAGE_TYPES.SET_GEO_ENABLED, enabled });
  if (!res.ok) {
    showNotice(res.error || 'Failed to update geolocation mode.', 'err');
    return;
  }
  currentSettings = res.settings;
  renderState();
  showNotice(
    enabled
      ? 'Virtual geolocation ON. Reload active tabs for immediate effect.'
      : 'Virtual geolocation OFF. Normal browser geolocation restored.',
    enabled ? 'gold' : 'ok',
    true
  );
}

async function handleSetWebRTCLevel(level) {
  const res = await sendMessage({ type: MESSAGE_TYPES.SET_WEBRTC_LEVEL, level });
  if (res.settings) currentSettings = res.settings;
  if (res.webrtcStatus) currentWebRTCStatus = res.webrtcStatus;
  renderState();

  if (!res.ok) {
    showNotice(res.error || 'Could not change WebRTC policy.', res.conflict ? 'warn' : 'err');
    return;
  }
  showNotice(
    level === 'off'
      ? 'WebRTC protection OFF. Previous browser setting restored.'
      : `WebRTC protection set to ${level.toUpperCase()}.`,
    'ok'
  );
}

function bindEvents() {
  el('geoOnBtn').addEventListener('click', () => handleSetGeoEnabled(true));
  el('geoOffBtn').addEventListener('click', () => handleSetGeoEnabled(false));

  el('rtcOnBtn').addEventListener('click', () => {
    const target = currentSettings.webrtc.level !== 'off' ? currentSettings.webrtc.level : 'enhanced';
    handleSetWebRTCLevel(target);
  });
  el('rtcOffBtn').addEventListener('click', () => handleSetWebRTCLevel('off'));

  for (const btn of document.querySelectorAll('.level-btn')) {
    btn.addEventListener('click', () => handleSetWebRTCLevel(btn.dataset.level));
  }

  // Search input with polite debounce
  el('searchInput').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    const val = e.target.value;
    if (val.trim().length < 2) {
      hideSearchResults();
      el('searchStatus').textContent = '';
      return;
    }
    searchTimer = setTimeout(() => runSearch(val), 450);
  });

  el('searchInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(searchTimer);
      runSearch(el('searchInput').value);
    } else if (e.key === 'Escape') {
      hideSearchResults();
    }
  });

  el('searchBtn').addEventListener('click', () => {
    clearTimeout(searchTimer);
    runSearch(el('searchInput').value);
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-wrap')) {
      hideSearchResults();
    }
  });

  // Toggle manual coordinates editor
  el('toggleManualBtn').addEventListener('click', () => {
    const panel = el('manualPanel');
    const isHidden = panel.classList.toggle('hidden');
    el('toggleManualBtn').setAttribute('aria-expanded', String(!isHidden));
    el('manualError').textContent = '';
  });

  el('manualPanel').addEventListener('submit', async (e) => {
    e.preventDefault();
    el('manualError').textContent = '';
    const check = validateCoordinates({
      latitude: el('manualLat').value,
      longitude: el('manualLng').value,
      accuracy: el('manualAcc').value,
    });
    if (!check.ok) {
      el('manualError').textContent = check.error;
      return;
    }
    const { latitude, longitude, accuracy } = check.value;
    await commitLocation({
      label: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
      latitude,
      longitude,
      accuracy,
      source: 'manual',
    });
    el('manualPanel').classList.add('hidden');
    el('toggleManualBtn').setAttribute('aria-expanded', 'false');

    // Best-effort reverse geocode
    const rev = await reverseGeocode(latitude, longitude);
    if (rev.ok && rev.label) {
      const res = await sendMessage({
        type: MESSAGE_TYPES.SET_GEO_LOCATION,
        location: { label: rev.label, latitude, longitude, accuracy, source: 'manual' },
      });
      if (res.ok) {
        currentSettings = res.settings;
        renderState();
      }
    }
  });

  // Quick save favourite
  el('favQuickBtn').addEventListener('click', async () => {
    const loc = currentSettings.geo.location;
    const shortName = loc.label.split(',')[0].slice(0, 48);
    const res = await sendMessage({
      type: MESSAGE_TYPES.ADD_FAVORITE,
      favorite: { ...loc, name: shortName },
    });
    if (!res.ok) {
      showNotice(res.error || 'Could not save favourite.', 'err');
      return;
    }
    currentSettings = res.settings;
    showNotice(`Saved "${res.favorite.name}" to favourites.`, 'ok');
  });

  // Per-website exclude/include button
  el('siteExcludeBtn').addEventListener('click', async () => {
    if (!currentTab?.hostname) return;
    const excluded = el('siteExcludeBtn').dataset.excluded === 'true';
    const res = await sendMessage({
      type: excluded ? MESSAGE_TYPES.REMOVE_EXCLUSION : MESSAGE_TYPES.ADD_EXCLUSION,
      hostname: currentTab.hostname,
    });
    if (!res.ok) {
      showNotice(res.error || 'Could not update site exclusion.', 'err');
      return;
    }
    currentSettings = res.settings;
    renderState();
    showNotice(
      excluded
        ? `${currentTab.hostname} removed from exclusions.`
        : `${currentTab.hostname} excluded from virtual geolocation.`,
      'gold',
      true
    );
  });

  // Verification buttons
  el('testGeoBtn').addEventListener('click', async () => {
    el('testGeoBtn').disabled = true;
    el('testGeoBtn').textContent = 'Testing...';
    const res = await sendMessage({ type: MESSAGE_TYPES.VERIFY_GEO });
    el('testGeoBtn').disabled = false;
    el('testGeoBtn').textContent = 'Test Location';
    if (res.ok) {
      currentSettings = res.settings;
      renderState();
      const kind = res.result.status === 'verified'
        ? 'ok'
        : (res.result.status === 'failed' ? 'err' : 'warn');
      showNotice(res.result.message, kind);
    } else {
      showNotice(res.error || 'Location test failed.', 'err');
    }
  });

  el('testRtcBtn').addEventListener('click', async () => {
    el('testRtcBtn').disabled = true;
    el('testRtcBtn').textContent = 'Testing...';
    const probe = await probeLocalWebRTC(1400);
    const res = await sendMessage({ type: MESSAGE_TYPES.RECORD_WEBRTC_TEST, probe });
    el('testRtcBtn').disabled = false;
    el('testRtcBtn').textContent = 'Test WebRTC';
    if (res.ok) {
      currentSettings = res.settings;
      currentWebRTCStatus = res.webrtcStatus;
      renderState();
      const kind = res.result.status === 'verified'
        ? 'ok'
        : (res.result.status === 'failed' ? 'err' : 'warn');
      showNotice(res.result.message, kind);
    } else {
      showNotice(res.error || 'WebRTC test failed.', 'err');
    }
  });

  // Master controls
  el('enableAllBtn').addEventListener('click', async () => {
    const res = await sendMessage({ type: MESSAGE_TYPES.ENABLE_ALL });
    if (res.settings) currentSettings = res.settings;
    if (res.webrtcStatus) currentWebRTCStatus = res.webrtcStatus;
    renderState();
    if (res.webrtcConflict) {
      showNotice('Geolocation ON. WebRTC skipped because another extension controls it.', 'warn', true);
    } else {
      showNotice('Geolocation and WebRTC protection enabled.', 'ok', true);
    }
  });

  el('disableAllBtn').addEventListener('click', async () => {
    const res = await sendMessage({ type: MESSAGE_TYPES.DISABLE_ALL });
    if (res.settings) currentSettings = res.settings;
    if (res.webrtcStatus) currentWebRTCStatus = res.webrtcStatus;
    renderState();
    showNotice('All protections OFF. Normal browser behavior restored.', 'ok', true);
  });

  el('openOptionsBtn').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  el('reloadTabBtn').addEventListener('click', async () => {
    await sendMessage({ type: MESSAGE_TYPES.RELOAD_ACTIVE_TAB });
    hideNotice();
  });
}

async function init() {
  mountIcons();
  bindEvents();
  const res = await sendMessage({ type: MESSAGE_TYPES.GET_STATE });
  if (!res.ok) {
    showNotice(res.error || 'Unable to load extension state.', 'err');
    return;
  }
  currentSettings = res.settings;
  currentWebRTCStatus = res.webrtcStatus;
  currentTab = res.activeTab;
  renderState();
}

init();
