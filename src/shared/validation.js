/**
 * UDAAN Stealth — Strict Input Sanitization & Validation
 * Zero dependencies. Used across service worker, popup, options, and tests.
 */

import { DEFAULT_LOCATION, DEFAULT_SETTINGS, LIMITS, WEBRTC_LEVELS } from './constants.js';

/**
 * Strip control characters and collapse whitespace, truncating safely.
 */
export function sanitizeText(value, maxLength = LIMITS.maxLabelLength) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Parse and validate latitude/longitude/accuracy inputs.
 * Accepts numbers or numeric strings.
 */
export function validateCoordinates(input) {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Coordinates object is required.' };
  }

  const rawLat = typeof input.latitude === 'string' ? input.latitude.trim() : input.latitude;
  const rawLng = typeof input.longitude === 'string' ? input.longitude.trim() : input.longitude;
  const rawAcc = input.accuracy === undefined || input.accuracy === null || input.accuracy === ''
    ? DEFAULT_LOCATION.accuracy
    : (typeof input.accuracy === 'string' ? input.accuracy.trim() : input.accuracy);

  const latitude = Number(rawLat);
  const longitude = Number(rawLng);
  const accuracy = Number(rawAcc);

  if (rawLat === '' || rawLat === null || rawLat === undefined || !Number.isFinite(latitude)) {
    return { ok: false, error: 'Latitude must be a valid number.' };
  }
  if (latitude < LIMITS.minLat || latitude > LIMITS.maxLat) {
    return { ok: false, error: `Latitude must be between ${LIMITS.minLat} and ${LIMITS.maxLat}.` };
  }

  if (rawLng === '' || rawLng === null || rawLng === undefined || !Number.isFinite(longitude)) {
    return { ok: false, error: 'Longitude must be a valid number.' };
  }
  if (longitude < LIMITS.minLng || longitude > LIMITS.maxLng) {
    return { ok: false, error: `Longitude must be between ${LIMITS.minLng} and ${LIMITS.maxLng}.` };
  }

  if (!Number.isFinite(accuracy) || accuracy < LIMITS.minAccuracy || accuracy > LIMITS.maxAccuracy) {
    return {
      ok: false,
      error: `Accuracy must be between ${LIMITS.minAccuracy} and ${LIMITS.maxAccuracy.toLocaleString()} metres.`,
    };
  }

  return {
    ok: true,
    value: {
      latitude: Number(latitude.toFixed(6)),
      longitude: Number(longitude.toFixed(6)),
      accuracy: Math.round(accuracy),
    },
  };
}

/**
 * Validate a full location object (coordinates + optional label & source).
 */
export function validateLocation(input) {
  const coordRes = validateCoordinates(input);
  if (!coordRes.ok) return coordRes;

  const allowedSources = new Set(['preset', 'search', 'manual', 'map', 'favorite']);
  const source = allowedSources.has(input.source) ? input.source : 'manual';
  const rawLabel = sanitizeText(input.label, LIMITS.maxLabelLength);
  const label = rawLabel || `${coordRes.value.latitude.toFixed(5)}, ${coordRes.value.longitude.toFixed(5)}`;

  return {
    ok: true,
    value: {
      label,
      latitude: coordRes.value.latitude,
      longitude: coordRes.value.longitude,
      accuracy: coordRes.value.accuracy,
      source,
    },
  };
}

/**
 * Normalize and validate a hostname/domain pattern for per-website exclusions.
 * Rejects protocols with arbitrary schemes, paths with spaces, IPv6 garbage, etc.
 */
export function normalizeHostname(rawInput) {
  if (typeof rawInput !== 'string') {
    return { ok: false, error: 'Domain must be a text string.' };
  }
  let value = rawInput.trim().toLowerCase();
  if (!value) {
    return { ok: false, error: 'Enter a valid domain name (e.g. example.com).' };
  }

  // Allow pasting a full http/https URL and extract hostname safely
  if (value.includes('://')) {
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, error: 'Only http:// and https:// domains can be excluded.' };
      }
      value = parsed.hostname.toLowerCase();
    } catch {
      return { ok: false, error: 'Invalid URL or domain name.' };
    }
  } else {
    // Strip optional leading wildcard dot and any trailing path/port
    value = value.replace(/^\*\./, '').split('/')[0].split('?')[0].split('#')[0];
    // Strip port if not IPv6 bracketed
    if (!value.startsWith('[')) {
      value = value.replace(/:\d+$/, '');
    }
  }

  value = value.replace(/\.+$/, '');

  // Support localhost, IPv4, or valid DNS hostname
  const isLocalhost = value === 'localhost';
  const isIpv4 = /^(\d{1,3}\.){3}\d{1,3}$/.test(value) &&
    value.split('.').every((oct) => Number(oct) >= 0 && Number(oct) <= 255);
  const isDns = value.length >= 3 && value.length <= 253 &&
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(value);

  if (!isLocalhost && !isIpv4 && !isDns) {
    return { ok: false, error: 'Enter a valid hostname such as example.com or app.example.com.' };
  }

  return { ok: true, value };
}

/**
 * Return true if a frame/page hostname matches any saved exclusion entry.
 * Exact match OR subdomain match (e.g. excluding "example.com" also excludes "maps.example.com").
 */
export function isHostnameExcluded(hostname, exclusions) {
  if (!hostname || !Array.isArray(exclusions) || exclusions.length === 0) return false;
  const host = String(hostname).toLowerCase().replace(/\.+$/, '');
  for (const entry of exclusions) {
    if (typeof entry !== 'string') continue;
    const rule = entry.toLowerCase().replace(/\.+$/, '');
    if (!rule) continue;
    if (host === rule || host.endsWith(`.${rule}`)) {
      return true;
    }
  }
  return false;
}

/**
 * Validate WebRTC level identifier.
 */
export function isValidWebRTCLevel(level) {
  return typeof level === 'string' && Object.prototype.hasOwnProperty.call(WEBRTC_LEVELS, level);
}

/**
 * Generate a safe random ID for favorites.
 */
export function createFavoriteId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `fav-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `fav-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Deeply validate and sanitize a favorite entry.
 */
export function validateFavorite(input) {
  const loc = validateLocation({ ...input, source: 'favorite' });
  if (!loc.ok) return loc;
  const name = sanitizeText(input.name || loc.value.label, 80) || loc.value.label.slice(0, 80);
  const rawId = typeof input.id === 'string' ? input.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) : '';
  return {
    ok: true,
    value: {
      id: rawId || createFavoriteId(),
      name,
      label: loc.value.label,
      latitude: loc.value.latitude,
      longitude: loc.value.longitude,
      accuracy: loc.value.accuracy,
    },
  };
}

/**
 * Sanitize and merge stored settings with defaults so corrupted or partial
 * storage never crashes the service worker or UI.
 */
export function normalizeSettings(raw) {
  const base = structuredClone(DEFAULT_SETTINGS);
  if (!raw || typeof raw !== 'object') return base;

  if (raw.geo && typeof raw.geo === 'object') {
    base.geo.enabled = Boolean(raw.geo.enabled);
    const locRes = validateLocation(raw.geo.location);
    if (locRes.ok) {
      base.geo.location = locRes.value;
    }
    if (Array.isArray(raw.geo.exclusions)) {
      const seen = new Set();
      const cleaned = [];
      for (const item of raw.geo.exclusions) {
        const res = normalizeHostname(item);
        if (res.ok && !seen.has(res.value)) {
          seen.add(res.value);
          cleaned.push(res.value);
        }
        if (cleaned.length >= LIMITS.maxExclusions) break;
      }
      base.geo.exclusions = cleaned;
    }
    if (Array.isArray(raw.geo.favorites)) {
      const seenIds = new Set();
      const favs = [];
      for (const item of raw.geo.favorites) {
        const res = validateFavorite(item);
        if (res.ok && !seenIds.has(res.value.id)) {
          seenIds.add(res.value.id);
          favs.push(res.value);
        }
        if (favs.length >= LIMITS.maxFavorites) break;
      }
      base.geo.favorites = favs;
    }
  }

  if (raw.webrtc && typeof raw.webrtc === 'object') {
    base.webrtc.level = isValidWebRTCLevel(raw.webrtc.level) ? raw.webrtc.level : 'off';
    const validPolicies = new Set([
      'default',
      'default_public_and_private_interfaces',
      'default_public_interface_only',
      'disable_non_proxied_udp',
    ]);
    base.webrtc.previousPolicy = validPolicies.has(raw.webrtc.previousPolicy)
      ? raw.webrtc.previousPolicy
      : null;
    base.webrtc.appliedByStealth = Boolean(raw.webrtc.appliedByStealth);
  }

  if (raw.verification && typeof raw.verification === 'object') {
    const validStatuses = new Set(['verified', 'unverified', 'unsupported', 'failed']);
    base.verification.lastVerifiedAt = typeof raw.verification.lastVerifiedAt === 'number'
      ? raw.verification.lastVerifiedAt
      : null;
    if (raw.verification.geo && typeof raw.verification.geo === 'object') {
      base.verification.geo.status = validStatuses.has(raw.verification.geo.status)
        ? raw.verification.geo.status
        : 'unverified';
      base.verification.geo.message = sanitizeText(raw.verification.geo.message, 220) || 'Not yet tested.';
      base.verification.geo.checkedAt = typeof raw.verification.geo.checkedAt === 'number'
        ? raw.verification.geo.checkedAt
        : null;
      if (raw.verification.geo.observed && typeof raw.verification.geo.observed === 'object') {
        const o = raw.verification.geo.observed;
        if (Number.isFinite(o.latitude) && Number.isFinite(o.longitude)) {
          base.verification.geo.observed = {
            latitude: Number(o.latitude.toFixed(6)),
            longitude: Number(o.longitude.toFixed(6)),
            accuracy: Number.isFinite(o.accuracy) ? Math.round(o.accuracy) : null,
          };
        }
      }
    }
    if (raw.verification.webrtc && typeof raw.verification.webrtc === 'object') {
      base.verification.webrtc.status = validStatuses.has(raw.verification.webrtc.status)
        ? raw.verification.webrtc.status
        : 'unverified';
      base.verification.webrtc.message = sanitizeText(raw.verification.webrtc.message, 260) || 'Not yet tested.';
      base.verification.webrtc.policyValue = sanitizeText(raw.verification.webrtc.policyValue, 64) || null;
      base.verification.webrtc.levelOfControl = sanitizeText(raw.verification.webrtc.levelOfControl, 64) || null;
      base.verification.webrtc.checkedAt = typeof raw.verification.webrtc.checkedAt === 'number'
        ? raw.verification.webrtc.checkedAt
        : null;
      if (raw.verification.webrtc.localCandidates && typeof raw.verification.webrtc.localCandidates === 'object') {
        const c = raw.verification.webrtc.localCandidates;
        base.verification.webrtc.localCandidates = {
          total: Number.isFinite(c.total) ? Math.max(0, Math.floor(c.total)) : 0,
          exposedPrivateIps: Number.isFinite(c.exposedPrivateIps) ? Math.max(0, Math.floor(c.exposedPrivateIps)) : 0,
          mdnsCount: Number.isFinite(c.mdnsCount) ? Math.max(0, Math.floor(c.mdnsCount)) : 0,
          exposedPublicIps: Number.isFinite(c.exposedPublicIps) ? Math.max(0, Math.floor(c.exposedPublicIps)) : 0,
        };
      }
    }
  }

  return base;
}

/**
 * Format coordinates concisely for UI display.
 */
export function formatCoords(lat, lng, precision = 5) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '—';
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(precision)}° ${latDir}, ${Math.abs(lng).toFixed(precision)}° ${lngDir}`;
}

/**
 * Extract safe http(s) hostname from a URL string.
 */
export function getHttpHostname(urlString) {
  if (typeof urlString !== 'string') return null;
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Format timestamp nicely for dashboard display.
 */
export function formatTimestamp(epochMs) {
  if (!Number.isFinite(epochMs) || epochMs <= 0) return 'Never';
  try {
    return new Date(epochMs).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return new Date(epochMs).toISOString();
  }
}

/**
 * Build a minimal, safe state snapshot for content scripts.
 * Only sends fields actually needed by the page hook (principle of least privilege).
 */
export function buildContentGeoPayload(settings, hostname) {
  const excluded = isHostnameExcluded(hostname, settings.geo.exclusions);
  if (!settings.geo.enabled || excluded) {
    return {
      active: false,
      excluded,
      latitude: null,
      longitude: null,
      accuracy: null,
    };
  }
  return {
    active: true,
    excluded: false,
    latitude: settings.geo.location.latitude,
    longitude: settings.geo.location.longitude,
    accuracy: settings.geo.location.accuracy,
  };
}
