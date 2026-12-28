/**
 * UDAAN Stealth — Expanded Settings & Dashboard Controller
 * Original implementation by Anand Kumar Jha (UDAAN).
 */

import { MESSAGE_TYPES, WEBRTC_LEVELS, WEBRTC_LEVEL_ORDER } from '../shared/constants.js';
import { reverseGeocode, searchLocations } from '../shared/geocoding.js';
import {
  formatCoords,
  formatTimestamp,
  normalizeHostname,
  validateCoordinates,
} from '../shared/validation.js';
import { probeLocalWebRTC } from '../shared/webrtc-probe.js';
import { createIcon } from '../ui/icons.js';
import { StealthMap } from '../ui/map-widget.js';

const el = (id) => document.getElementById(id);

const TAB_META = {
  dashboard: ['Privacy Status Dashboard', 'Real observable status of your browser privacy controls.'],
  geolocation: ['Geolocation & Interactive Map', 'Search worldwide places, drag the map pin, or enter exact coordinates.'],
  webrtc: ['WebRTC IP Leak Protection', 'Configure official Chromium WebRTC IP-handling policies safely.'],
  exclusions: ['Per-Website Exclusions', 'Allow selected domains to always receive normal browser geolocation.'],
  privacy: ['Security & Privacy Disclosures', 'Full transparency into storage, permissions, and network requests.'],
  about: ['About UDAAN Stealth', 'Your Location. Your Control.'],
};

let currentSettings = null;
let currentWebRTCStatus = null;
let mapWidget = null;
let optSearchAbort = null;
let activeTabName = 'dashboard';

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

function showNotice(text, kind = 'gold') {
  const box = el('globalNotice');
  box.className = `notice notice--${kind}`;
  const iconSlot = el('globalNoticeIcon');
  iconSlot.textContent = '';
  const name = kind === 'ok' ? 'check' : (kind === 'warn' || kind === 'err' ? 'alert' : 'refresh');
  iconSlot.appendChild(createIcon(name, { size: 14 }));
  el('globalNoticeText').textContent = text;
  box.hidden = false;
}

function setPill(pillEl, textEl, status, customLabel) {
  pillEl.classList.remove('status-pill--ok', 'status-pill--warn', 'status-pill--err', 'status-pill--gold');
  const map = {
    verified: ['status-pill--ok', 'Verified'],
    unverified: ['', 'Unverified'],
    unsupported: ['status-pill--warn', 'Unsupported'],
    failed: ['status-pill--err', 'Failed'],
  };
  const [cls, label] = map[status] || map.unverified;
  if (cls) pillEl.classList.add(cls);
  textEl.textContent = customLabel || label;
}

function switchTab(tabName) {
  activeTabName = tabName;
  for (const btn of document.querySelectorAll('.nav-item')) {
    btn.classList.toggle('is-active', btn.dataset.tab === tabName);
  }
  for (const panel of document.querySelectorAll('.tab-panel')) {
    panel.classList.toggle('hidden', panel.id !== `tab-${tabName}`);
  }
  const [title, sub] = TAB_META[tabName] || TAB_META.dashboard;
  el('pageTitle').textContent = title;
  el('pageSub').textContent = sub;

  if (tabName === 'geolocation' && mapWidget) {
    // Re-measure map after unhiding panel
    requestAnimationFrame(() => mapWidget.render());
  }
}

function renderWebRTCCards() {
  const grid = el('rtcCardsGrid');
  grid.textContent = '';
  const selectedLevel = currentSettings?.webrtc?.level || 'off';
  const hasConflict = Boolean(currentWebRTCStatus?.conflict);

  for (const levelId of WEBRTC_LEVEL_ORDER) {
    const spec = WEBRTC_LEVELS[levelId];
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'glass-card rtc-card';
    if (levelId === selectedLevel) card.classList.add('is-selected');
    card.dataset.level = levelId;

    const head = document.createElement('div');
    head.className = 'rtc-card__head';

    const title = document.createElement('span');
    title.className = 'rtc-card__title';
    title.textContent = spec.label;

    const badge = document.createElement('span');
    badge.className = 'status-pill';
    if (levelId === selectedLevel) {
      badge.classList.add(hasConflict && levelId !== 'off' ? 'status-pill--warn' : 'status-pill--gold');
      badge.textContent = hasConflict && levelId !== 'off' ? 'Conflict' : 'Selected';
    } else {
      badge.textContent = 'Select';
    }

    head.append(title, badge);

    const policy = document.createElement('div');
    policy.className = 'rtc-card__policy';
    policy.textContent = spec.policy ? `Policy: ${spec.policy}` : 'Restores prior browser policy';

    const desc = document.createElement('p');
    desc.className = 'rtc-card__desc';
    desc.textContent = spec.detail;

    card.append(head, policy, desc);

    if (spec.warning) {
      const warn = document.createElement('p');
      warn.className = 'rtc-card__warn';
      warn.textContent = `Note: ${spec.warning}`;
      card.appendChild(warn);
    }

    card.addEventListener('click', () => handleSetWebRTCLevel(levelId));
    grid.appendChild(card);
  }
}

function renderFavorites() {
  const list = el('favList');
  list.textContent = '';
  const favs = currentSettings?.geo?.favorites || [];
  if (favs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No saved favourite locations yet.';
    list.appendChild(empty);
    return;
  }

  for (const fav of favs) {
    const row = document.createElement('div');
    row.className = 'fav-item';

    const info = document.createElement('div');
    info.className = 'fav-item__info';
    const name = document.createElement('div');
    name.className = 'fav-item__name';
    name.textContent = fav.name;
    const meta = document.createElement('div');
    meta.className = 'fav-item__meta mono';
    meta.textContent = `${formatCoords(fav.latitude, fav.longitude, 4)} · ±${fav.accuracy}m`;
    info.append(name, meta);

    const actions = document.createElement('div');
    actions.className = 'fav-item__actions';

    const useBtn = document.createElement('button');
    useBtn.type = 'button';
    useBtn.className = 'btn btn--ghost-gold btn--sm';
    useBtn.textContent = 'Use';
    useBtn.addEventListener('click', async () => {
      await commitLocation({
        label: fav.label,
        latitude: fav.latitude,
        longitude: fav.longitude,
        accuracy: fav.accuracy,
        source: 'favorite',
      });
      showNotice(`Switched virtual location to "${fav.name}".`, 'ok');
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'icon-btn';
    delBtn.setAttribute('aria-label', `Delete ${fav.name}`);
    delBtn.appendChild(createIcon('trash', { size: 13 }));
    delBtn.addEventListener('click', async () => {
      const res = await sendMessage({ type: MESSAGE_TYPES.REMOVE_FAVORITE, id: fav.id });
      if (res.ok) {
        currentSettings = res.settings;
        renderAll();
        showNotice(`Removed "${fav.name}" from favourites.`, 'ok');
      }
    });

    actions.append(useBtn, delBtn);
    row.append(info, actions);
    list.appendChild(row);
  }
}

function renderExclusions() {
  const list = el('exclList');
  list.textContent = '';
  const items = currentSettings?.geo?.exclusions || [];
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No websites excluded. Virtual geolocation applies to all supported HTTPS/localhost pages when ON.';
    list.appendChild(empty);
    return;
  }

  for (const host of items) {
    const row = document.createElement('div');
    row.className = 'excl-item';

    const span = document.createElement('span');
    span.className = 'mono';
    span.textContent = host;

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn--sm btn--danger';
    delBtn.textContent = 'Remove';
    delBtn.addEventListener('click', async () => {
      const res = await sendMessage({ type: MESSAGE_TYPES.REMOVE_EXCLUSION, hostname: host });
      if (res.ok) {
        currentSettings = res.settings;
        renderAll();
        showNotice(`Removed ${host} from exclusions.`, 'ok');
      }
    });

    row.append(span, delBtn);
    list.appendChild(row);
  }
}

function renderAll() {
  if (!currentSettings) return;
  const { geo, webrtc, verification } = currentSettings;
  const geoOn = Boolean(geo.enabled);
  const rtcLevel = webrtc.level || 'off';
  const hasConflict = Boolean(currentWebRTCStatus?.conflict);
  const rtcActive = rtcLevel !== 'off' && !hasConflict;

  // Top overall badge
  const topPill = el('topStatusPill');
  topPill.className = 'status-pill';
  let overallLabel = 'Standby';
  let overallMeta = 'Both modules inactive';
  if (hasConflict && rtcLevel !== 'off') {
    topPill.classList.add('status-pill--warn');
    overallLabel = 'Conflict';
    overallMeta = 'WebRTC controlled externally';
  } else if (geoOn && rtcActive) {
    topPill.classList.add('status-pill--ok');
    overallLabel = 'Protected';
    overallMeta = 'Geolocation & WebRTC active';
  } else if (geoOn || rtcActive) {
    topPill.classList.add('status-pill--gold');
    overallLabel = 'Partial';
    overallMeta = geoOn ? 'Geolocation active only' : 'WebRTC active only';
  }
  el('topStatusText').textContent = overallLabel;

  // Dashboard metric cards
  el('mOverall').textContent = overallLabel;
  el('mOverallMeta').textContent = overallMeta;
  el('mGeoState').textContent = geoOn ? 'ON' : 'OFF';
  el('mGeoAcc').textContent = `Accuracy: ±${geo.location.accuracy} m`;
  el('mRtcState').textContent = hasConflict ? 'CONFLICT' : (WEBRTC_LEVELS[rtcLevel]?.label || 'OFF');
  el('mRtcPolicy').textContent = `Policy: ${currentWebRTCStatus?.value || 'unavailable'}`;
  el('mConflicts').textContent = hasConflict ? 'Detected' : 'None';
  el('mConflictsMeta').textContent = hasConflict
    ? (currentWebRTCStatus?.levelOfControl || 'External control')
    : 'Controllable by UDAAN Stealth';

  // Geo toggles
  for (const [onId, offId] of [['dashGeoOn', 'dashGeoOff'], ['geoPageOn', 'geoPageOff']]) {
    el(onId).classList.toggle('is-selected', geoOn);
    el(offId).classList.toggle('is-selected', !geoOn);
  }

  // Dashboard details
  el('dLocationLabel').textContent = geo.location.label;
  el('dLatitude').textContent = geo.location.latitude.toFixed(6);
  el('dLongitude').textContent = geo.location.longitude.toFixed(6);
  el('dAccuracy').textContent = `±${geo.location.accuracy} m`;
  el('dLastVerified').textContent = formatTimestamp(verification.lastVerifiedAt);

  setPill(el('dashGeoPill'), el('dashGeoPillText'), verification.geo.status);
  el('dashGeoResult').textContent = verification.geo.checkedAt
    ? `${verification.geo.message} (${formatTimestamp(verification.geo.checkedAt)})`
    : verification.geo.message;

  el('dRtcLevel').textContent = WEBRTC_LEVELS[rtcLevel]?.label || 'OFF';
  el('dRtcPolicy').textContent = currentWebRTCStatus?.value || 'Unavailable';
  el('dRtcControl').textContent = currentWebRTCStatus?.levelOfControl || 'unknown';
  if (verification.webrtc.localCandidates) {
    const c = verification.webrtc.localCandidates;
    el('dRtcCands').textContent = `${c.total} total · ${c.exposedPrivateIps} private IP · ${c.mdnsCount} mDNS`;
  } else {
    el('dRtcCands').textContent = 'Not probed';
  }
  setPill(el('dashRtcPill'), el('dashRtcPillText'), verification.webrtc.status);
  el('dashRtcResult').textContent = verification.webrtc.checkedAt
    ? `${verification.webrtc.message} (${formatTimestamp(verification.webrtc.checkedAt)})`
    : verification.webrtc.message;

  // Geolocation page fields
  el('optSelectedLabel').textContent = geo.location.label;
  el('optSelectedCoords').textContent =
    `${formatCoords(geo.location.latitude, geo.location.longitude, 6)} · ±${geo.location.accuracy}m`;
  if (document.activeElement !== el('optLat')) el('optLat').value = String(geo.location.latitude);
  if (document.activeElement !== el('optLng')) el('optLng').value = String(geo.location.longitude);
  if (document.activeElement !== el('optAcc')) el('optAcc').value = String(geo.location.accuracy);

  if (!mapWidget) {
    mapWidget = new StealthMap(el('optionsMap'), {
      latitude: geo.location.latitude,
      longitude: geo.location.longitude,
      accuracy: geo.location.accuracy,
      zoom: 12,
      onChange: ({ latitude, longitude }) => {
        el('optLat').value = String(latitude);
        el('optLng').value = String(longitude);
        el('optSelectedCoords').textContent =
          `${formatCoords(latitude, longitude, 6)} · ±${currentSettings.geo.location.accuracy}m`;
      },
      onCommit: async ({ latitude, longitude }) => {
        await commitLocation({
          label: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
          latitude,
          longitude,
          accuracy: currentSettings.geo.location.accuracy,
          source: 'map',
        });
      },
    });
  } else {
    mapWidget.setLocation(geo.location.latitude, geo.location.longitude, {
      accuracy: geo.location.accuracy,
      recenter: activeTabName === 'geolocation',
    });
  }

  // WebRTC conflict notice on WebRTC tab
  const conflictBanner = el('optRtcConflict');
  if (hasConflict) {
    conflictBanner.hidden = false;
    el('optConflictText').textContent = currentWebRTCStatus.conflictReason;
  } else {
    conflictBanner.hidden = true;
  }

  renderWebRTCCards();
  renderFavorites();
  renderExclusions();
}

async function commitLocation(location) {
  const res = await sendMessage({ type: MESSAGE_TYPES.SET_GEO_LOCATION, location });
  if (!res.ok) {
    showNotice(res.error || 'Could not save location.', 'err');
    return;
  }
  currentSettings = res.settings;
  renderAll();
}

async function handleSetGeoEnabled(enabled) {
  const res = await sendMessage({ type: MESSAGE_TYPES.SET_GEO_ENABLED, enabled });
  if (!res.ok) {
    showNotice(res.error || 'Failed to toggle geolocation.', 'err');
    return;
  }
  currentSettings = res.settings;
  renderAll();
  showNotice(
    enabled
      ? 'Virtual geolocation ON. Reload open tabs so pages pick up the virtual coordinates.'
      : 'Virtual geolocation OFF. Normal browser geolocation restored.',
    enabled ? 'gold' : 'ok'
  );
}

async function handleSetWebRTCLevel(level) {
  const res = await sendMessage({ type: MESSAGE_TYPES.SET_WEBRTC_LEVEL, level });
  if (res.settings) currentSettings = res.settings;
  if (res.webrtcStatus) currentWebRTCStatus = res.webrtcStatus;
  renderAll();
  if (!res.ok) {
    showNotice(res.error || 'Could not change WebRTC level.', res.conflict ? 'warn' : 'err');
    return;
  }
  showNotice(
    level === 'off'
      ? 'WebRTC protection OFF. Previous browser policy restored.'
      : `WebRTC protection set to ${level.toUpperCase()}.`,
    'ok'
  );
}

async function runOptionsSearch() {
  const q = el('optSearchInput').value.trim();
  const statusEl = el('optSearchStatus');
  const box = el('optSearchResults');
  if (q.length < 2) {
    statusEl.textContent = 'Type at least 2 characters to search.';
    box.hidden = true;
    return;
  }

  optSearchAbort?.abort();
  optSearchAbort = new AbortController();
  statusEl.textContent = 'Searching OpenStreetMap...';

  const res = await searchLocations(q, { signal: optSearchAbort.signal });
  if (res.aborted) return;
  if (!res.ok) {
    statusEl.textContent = res.error;
    box.hidden = true;
    return;
  }
  if (res.results.length === 0) {
    statusEl.textContent = 'No places matched your search.';
    box.hidden = true;
    return;
  }

  box.textContent = '';
  for (const item of res.results) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'search-item';
    const name = document.createElement('div');
    name.className = 'search-item__name';
    name.textContent = item.name;
    const sub = document.createElement('div');
    sub.className = 'search-item__sub';
    sub.textContent = item.label;
    btn.append(name, sub);
    btn.addEventListener('click', async () => {
      box.hidden = true;
      el('optSearchInput').value = item.name;
      statusEl.textContent = '';
      await commitLocation({
        label: item.label,
        latitude: item.latitude,
        longitude: item.longitude,
        accuracy: currentSettings.geo.location.accuracy,
        source: 'search',
      });
      showNotice(`Selected "${item.name}".`, 'ok');
    });
    box.appendChild(btn);
  }
  box.hidden = false;
  statusEl.textContent = `${res.results.length} result(s) from ${res.provider || 'OpenStreetMap'}${res.fromCache ? ' (cached)' : ''}.`;
}

function bindEvents() {
  for (const btn of document.querySelectorAll('.nav-item')) {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  }

  el('dashGeoOn').addEventListener('click', () => handleSetGeoEnabled(true));
  el('dashGeoOff').addEventListener('click', () => handleSetGeoEnabled(false));
  el('geoPageOn').addEventListener('click', () => handleSetGeoEnabled(true));
  el('geoPageOff').addEventListener('click', () => handleSetGeoEnabled(false));

  el('topEnableAllBtn').addEventListener('click', async () => {
    const res = await sendMessage({ type: MESSAGE_TYPES.ENABLE_ALL });
    if (res.settings) currentSettings = res.settings;
    if (res.webrtcStatus) currentWebRTCStatus = res.webrtcStatus;
    renderAll();
    showNotice(
      res.webrtcConflict
        ? 'Geolocation ON. WebRTC skipped due to an external extension conflict.'
        : 'All protections enabled.',
      res.webrtcConflict ? 'warn' : 'ok'
    );
  });

  el('topDisableAllBtn').addEventListener('click', async () => {
    const res = await sendMessage({ type: MESSAGE_TYPES.DISABLE_ALL });
    if (res.settings) currentSettings = res.settings;
    if (res.webrtcStatus) currentWebRTCStatus = res.webrtcStatus;
    renderAll();
    showNotice('All protections disabled and browser defaults restored.', 'ok');
  });

  el('dashRefreshConflictsBtn').addEventListener('click', async () => {
    const res = await sendMessage({ type: MESSAGE_TYPES.REFRESH_CONFLICTS });
    if (res.ok) {
      currentSettings = res.settings;
      currentWebRTCStatus = res.webrtcStatus;
      renderAll();
      showNotice(
        res.webrtcStatus.conflict
          ? 'External WebRTC conflict detected.'
          : 'No extension conflicts detected.',
        res.webrtcStatus.conflict ? 'warn' : 'ok'
      );
    }
  });

  el('dashTestGeoBtn').addEventListener('click', async () => {
    el('dashTestGeoBtn').disabled = true;
    const res = await sendMessage({ type: MESSAGE_TYPES.VERIFY_GEO });
    el('dashTestGeoBtn').disabled = false;
    if (res.ok) {
      currentSettings = res.settings;
      renderAll();
      const kind = res.result.status === 'verified' ? 'ok' : (res.result.status === 'failed' ? 'err' : 'warn');
      showNotice(res.result.message, kind);
    }
  });

  el('dashTestRtcBtn').addEventListener('click', async () => {
    el('dashTestRtcBtn').disabled = true;
    const probe = await probeLocalWebRTC(1500);
    const res = await sendMessage({ type: MESSAGE_TYPES.RECORD_WEBRTC_TEST, probe });
    el('dashTestRtcBtn').disabled = false;
    if (res.ok) {
      currentSettings = res.settings;
      currentWebRTCStatus = res.webrtcStatus;
      renderAll();
      const kind = res.result.status === 'verified' ? 'ok' : (res.result.status === 'failed' ? 'err' : 'warn');
      showNotice(res.result.message, kind);
    }
  });

  // Search
  el('optSearchBtn').addEventListener('click', runOptionsSearch);
  el('optSearchInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runOptionsSearch();
    } else if (e.key === 'Escape') {
      el('optSearchResults').hidden = true;
    }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-wrap')) {
      el('optSearchResults').hidden = true;
    }
  });

  // Reverse geocode lookup button
  el('optLookupAddrBtn').addEventListener('click', async () => {
    const loc = currentSettings.geo.location;
    el('optLookupAddrBtn').disabled = true;
    el('optLookupAddrBtn').textContent = 'Looking up...';
    const rev = await reverseGeocode(loc.latitude, loc.longitude);
    el('optLookupAddrBtn').disabled = false;
    el('optLookupAddrBtn').textContent = 'Lookup Address';
    if (!rev.ok) {
      showNotice(rev.error || 'Address lookup unavailable.', 'warn');
      return;
    }
    await commitLocation({ ...loc, label: rev.label });
    showNotice('Address updated via OpenStreetMap Nominatim.', 'ok');
  });

  // Manual coordinates form
  el('optManualForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    el('optManualError').textContent = '';
    const check = validateCoordinates({
      latitude: el('optLat').value,
      longitude: el('optLng').value,
      accuracy: el('optAcc').value,
    });
    if (!check.ok) {
      el('optManualError').textContent = check.error;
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
    showNotice('Manual coordinates applied.', 'ok');
  });

  // Add favourite
  el('addFavForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const loc = currentSettings.geo.location;
    const name = el('favNameInput').value.trim() || loc.label.split(',')[0].slice(0, 48);
    const res = await sendMessage({
      type: MESSAGE_TYPES.ADD_FAVORITE,
      favorite: { ...loc, name },
    });
    if (!res.ok) {
      showNotice(res.error || 'Could not save favourite.', 'err');
      return;
    }
    el('favNameInput').value = '';
    currentSettings = res.settings;
    renderAll();
    showNotice(`Saved "${res.favorite.name}".`, 'ok');
  });

  // Exclusions
  el('addExclusionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    el('exclError').textContent = '';
    const check = normalizeHostname(el('exclInput').value);
    if (!check.ok) {
      el('exclError').textContent = check.error;
      return;
    }
    const res = await sendMessage({ type: MESSAGE_TYPES.ADD_EXCLUSION, hostname: check.value });
    if (!res.ok) {
      el('exclError').textContent = res.error || 'Could not add domain.';
      return;
    }
    el('exclInput').value = '';
    currentSettings = res.settings;
    renderAll();
    showNotice(`Excluded ${res.hostname} from virtual geolocation.`, 'ok');
  });

  // Reset modal
  el('resetSettingsBtn').addEventListener('click', () => {
    el('resetModal').classList.remove('hidden');
  });
  el('cancelResetBtn').addEventListener('click', () => {
    el('resetModal').classList.add('hidden');
  });
  el('confirmResetBtn').addEventListener('click', async () => {
    el('resetModal').classList.add('hidden');
    const res = await sendMessage({ type: MESSAGE_TYPES.RESET_SETTINGS });
    if (res.ok) {
      currentSettings = res.settings;
      currentWebRTCStatus = res.webrtcStatus;
      renderAll();
      showNotice('All settings reset to defaults and browser WebRTC policy restored.', 'ok');
    } else {
      showNotice(res.error || 'Could not reset settings.', 'err');
    }
  });
}

async function init() {
  el('sidebarIgIcon').appendChild(createIcon('instagram', { size: 13 }));
  el('aboutIgIcon').appendChild(createIcon('instagram', { size: 13 }));
  el('optConflictIcon').appendChild(createIcon('alert', { size: 14 }));
  bindEvents();

  const res = await sendMessage({ type: MESSAGE_TYPES.GET_STATE });
  if (!res.ok) {
    showNotice(res.error || 'Unable to load extension state.', 'err');
    return;
  }
  currentSettings = res.settings;
  currentWebRTCStatus = res.webrtcStatus;
  renderAll();
}

init();
