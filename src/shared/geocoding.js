/**
 * UDAAN Stealth — Free OpenStreetMap Nominatim + Open-Meteo Geocoding
 *
 * Usage policy compliance:
 * - Zero paid APIs or API keys required.
 * - Client-side throttling (>= 1.1s between Nominatim requests).
 * - Local caching in chrome.storage.local with TTL and bounded entry cap.
 * - Primary: OpenStreetMap Nominatim (full street addresses & landmarks worldwide).
 * - Fallback: Open-Meteo Geocoding API (GeoNames, CC BY 4.0) for fast, resilient
 *   city/state/country/village lookups when Nominatim blocks or rate-limits.
 * - Never sends the user's actual browser geolocation.
 */

import { GEOCODING_ENDPOINTS, LIMITS, STORAGE_KEYS } from './constants.js';
import { sanitizeText, validateCoordinates } from './validation.js';

let lastNominatimCallAt = 0;

function hasChromeStorage() {
  return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
}

async function readCache() {
  if (!hasChromeStorage()) return {};
  try {
    const data = await chrome.storage.local.get(STORAGE_KEYS.geoCache);
    const cache = data?.[STORAGE_KEYS.geoCache];
    return cache && typeof cache === 'object' ? cache : {};
  } catch {
    return {};
  }
}

async function writeCache(cache) {
  if (!hasChromeStorage()) return;
  try {
    const now = Date.now();
    const entries = Object.entries(cache)
      .filter(([, v]) => v && typeof v.ts === 'number' && now - v.ts < LIMITS.cacheTtlMs)
      .sort((a, b) => b[1].ts - a[1].ts)
      .slice(0, LIMITS.maxCacheEntries);
    await chrome.storage.local.set({ [STORAGE_KEYS.geoCache]: Object.fromEntries(entries) });
  } catch {
    // Non-fatal cache write failure
  }
}

async function respectNominatimRateLimit() {
  const now = Date.now();
  const waitMs = LIMITS.nominatimMinIntervalMs - (now - lastNominatimCallAt);
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  lastNominatimCallAt = Date.now();
}

export function normalizeNominatimItem(item) {
  if (!item || typeof item !== 'object') return null;
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }
  const displayName = sanitizeText(item.display_name, LIMITS.maxLabelLength);
  const shortName = sanitizeText(item.name || displayName.split(',')[0], 80) || displayName;
  const type = sanitizeText(item.addresstype || item.type || item.category || 'place', 32);
  return {
    name: shortName,
    label: displayName || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
    type,
    provider: 'OpenStreetMap',
  };
}

export function normalizeOpenMeteoItem(item) {
  if (!item || typeof item !== 'object') return null;
  const lat = Number(item.latitude);
  const lng = Number(item.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }
  const name = sanitizeText(item.name, 80);
  if (!name) return null;
  const parts = [name, item.admin2, item.admin1, item.country]
    .map((p) => sanitizeText(p, 60))
    .filter(Boolean);
  const deduped = parts.filter((p, idx) => parts.indexOf(p) === idx);
  return {
    name,
    label: sanitizeText(deduped.join(', '), LIMITS.maxLabelLength),
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
    type: sanitizeText(item.feature_code || 'place', 32),
    provider: 'Open-Meteo',
  };
}

async function queryNominatim(query, signal) {
  await respectNominatimRateLimit();
  if (signal?.aborted) return { aborted: true };

  const url = new URL(GEOCODING_ENDPOINTS.search);
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '6');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('dedupe', '1');

  const timeoutCtrl = new AbortController();
  const timer = setTimeout(() => timeoutCtrl.abort(), 4500);
  const onParentAbort = () => timeoutCtrl.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: timeoutCtrl.signal,
    });
    if (!response.ok) {
      return { ok: false, status: response.status };
    }
    const json = await response.json();
    if (!Array.isArray(json)) return { ok: false, status: 502 };
    return {
      ok: true,
      provider: 'OpenStreetMap',
      results: json.map(normalizeNominatimItem).filter(Boolean),
    };
  } catch (err) {
    if (signal?.aborted) return { aborted: true };
    return { ok: false, status: 0, error: err?.message || 'Nominatim timeout' };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

async function queryOpenMeteo(query, signal) {
  if (signal?.aborted) return { aborted: true };

  const url = new URL(GEOCODING_ENDPOINTS.openMeteoSearch);
  url.searchParams.set('name', query);
  url.searchParams.set('count', '6');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');

  const timeoutCtrl = new AbortController();
  const timer = setTimeout(() => timeoutCtrl.abort(), 6000);
  const onParentAbort = () => timeoutCtrl.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: timeoutCtrl.signal,
    });
    if (!response.ok) {
      return { ok: false, status: response.status };
    }
    const json = await response.json();
    const rows = Array.isArray(json?.results) ? json.results : [];
    return {
      ok: true,
      provider: 'Open-Meteo',
      results: rows.map(normalizeOpenMeteoItem).filter(Boolean),
    };
  } catch (err) {
    if (signal?.aborted) return { aborted: true };
    return { ok: false, status: 0, error: err?.message || 'Open-Meteo timeout' };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

/**
 * Search worldwide locations (countries, states, cities, villages, landmarks, addresses).
 * Uses Nominatim first and falls back seamlessly to Open-Meteo if Nominatim is
 * rate-limited or unreachable.
 */
export async function searchLocations(rawQuery, { signal } = {}) {
  const query = sanitizeText(rawQuery, LIMITS.maxQueryLength);
  if (query.length < 2) {
    return { ok: false, error: 'Type at least 2 characters to search.', results: [] };
  }

  const cacheKey = `q:${query.toLowerCase()}`;
  const cache = await readCache();
  const cached = cache[cacheKey];
  if (cached && Array.isArray(cached.data) && Date.now() - cached.ts < LIMITS.cacheTtlMs) {
    return {
      ok: true,
      results: cached.data,
      fromCache: true,
      provider: cached.provider || 'cache',
    };
  }

  let primaryError = null;
  try {
    const nom = await queryNominatim(query, signal);
    if (nom.aborted) return { ok: false, aborted: true, results: [] };
    if (nom.ok && nom.results.length > 0) {
      cache[cacheKey] = { ts: Date.now(), data: nom.results, provider: nom.provider };
      await writeCache(cache);
      return { ok: true, results: nom.results, fromCache: false, provider: nom.provider };
    }
    if (!nom.ok) primaryError = `Nominatim HTTP ${nom.status}`;
  } catch (err) {
    if (err?.name === 'AbortError') return { ok: false, aborted: true, results: [] };
    primaryError = 'Nominatim unreachable';
  }

  // Fallback to free Open-Meteo Geocoding API (GeoNames CC BY 4.0)
  try {
    const fallback = await queryOpenMeteo(query, signal);
    if (fallback.aborted) return { ok: false, aborted: true, results: [] };
    if (fallback.ok) {
      cache[cacheKey] = { ts: Date.now(), data: fallback.results, provider: fallback.provider };
      await writeCache(cache);
      return {
        ok: true,
        results: fallback.results,
        fromCache: false,
        provider: fallback.provider,
        fallbackUsed: Boolean(primaryError),
      };
    }
  } catch (err) {
    if (err?.name === 'AbortError') return { ok: false, aborted: true, results: [] };
  }

  return {
    ok: false,
    error: 'Location search services are currently unavailable. Enter coordinates manually or click the map.',
    results: [],
  };
}

/**
 * Reverse geocode coordinates into a readable address via Nominatim.
 */
export async function reverseGeocode(latitude, longitude, { signal } = {}) {
  const valid = validateCoordinates({ latitude, longitude, accuracy: 25 });
  if (!valid.ok) {
    return { ok: false, error: valid.error, label: null };
  }

  const rLat = valid.value.latitude.toFixed(4);
  const rLng = valid.value.longitude.toFixed(4);
  const cacheKey = `r:${rLat},${rLng}`;

  const cache = await readCache();
  const cached = cache[cacheKey];
  if (cached && typeof cached.data === 'string' && Date.now() - cached.ts < LIMITS.cacheTtlMs) {
    return { ok: true, label: cached.data, fromCache: true };
  }

  await respectNominatimRateLimit();
  if (signal?.aborted) {
    return { ok: false, aborted: true, label: null };
  }

  const url = new URL(GEOCODING_ENDPOINTS.reverse);
  url.searchParams.set('lat', String(valid.value.latitude));
  url.searchParams.set('lon', String(valid.value.longitude));
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('zoom', '16');

  const timeoutCtrl = new AbortController();
  const timer = setTimeout(() => timeoutCtrl.abort(), 5000);
  const onParentAbort = () => timeoutCtrl.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: timeoutCtrl.signal,
    });
    if (!response.ok) {
      return { ok: false, error: `Address lookup unavailable (HTTP ${response.status}).`, label: null };
    }
    const item = await response.json();
    const label = sanitizeText(item?.display_name, LIMITS.maxLabelLength);
    if (!label) {
      return { ok: false, error: 'No address found for these coordinates.', label: null };
    }
    cache[cacheKey] = { ts: Date.now(), data: label };
    await writeCache(cache);
    return { ok: true, label, fromCache: false };
  } catch (err) {
    if (signal?.aborted) {
      return { ok: false, aborted: true, label: null };
    }
    return { ok: false, error: 'Address lookup unavailable or timed out.', label: null };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}
