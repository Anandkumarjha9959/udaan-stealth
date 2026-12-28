/**
 * UDAAN Stealth — Shared Constants & Defaults
 * Developer: Anand Kumar Jha | Instagram: @anand.qk
 */

export const PRODUCT = Object.freeze({
  name: 'UDAAN Stealth',
  tagline: 'Your Location. Your Control.',
  developer: 'Anand Kumar Jha',
  ecosystem: 'UDAAN',
  instagramHandle: '@anand.qk',
  instagramUrl: 'https://www.instagram.com/anand.qk/',
  version: '1.0.0',
  copyrightYear: 2026,
});

export const STORAGE_KEYS = Object.freeze({
  settings: 'udaanStealth.settings',
  geoCache: 'udaanStealth.geoCache',
  meta: 'udaanStealth.meta',
});

/**
 * Default virtual location when the user has not yet chosen one.
 * Uses Manali, Himachal Pradesh, India — clearly labeled as a preset until changed.
 */
export const DEFAULT_LOCATION = Object.freeze({
  label: 'Manali, Himachal Pradesh, India',
  latitude: 32.2396,
  longitude: 77.1887,
  accuracy: 25,
  source: 'preset',
});

export const LIMITS = Object.freeze({
  minLat: -90,
  maxLat: 90,
  minLng: -180,
  maxLng: 180,
  minAccuracy: 1,
  maxAccuracy: 100000,
  maxLabelLength: 180,
  maxQueryLength: 140,
  maxFavorites: 50,
  maxExclusions: 200,
  maxCacheEntries: 80,
  cacheTtlMs: 7 * 24 * 60 * 60 * 1000, // 7 days
  nominatimMinIntervalMs: 1100, // Complies with Nominatim 1 req/sec policy
});

/**
 * WebRTC privacy levels mapped to official Chromium
 * chrome.privacy.network.webRTCIPHandlingPolicy values.
 */
export const WEBRTC_LEVELS = Object.freeze({
  off: Object.freeze({
    id: 'off',
    label: 'OFF',
    policy: null, // Restores previously captured browser policy (or 'default')
    shortDesc: 'Default browser WebRTC behavior restored.',
    detail: 'Restores the browser WebRTC IP-handling setting that existed before UDAAN Stealth modified it.',
    warning: null,
  }),
  balanced: Object.freeze({
    id: 'balanced',
    label: 'BALANCED',
    policy: 'default_public_and_private_interfaces',
    shortDesc: 'Prioritizes video call compatibility.',
    detail: 'Uses only the default HTTP route for WebRTC instead of enumerating secondary or VPN-bypass interfaces. May still expose the default private/LAN address unless masked by browser mDNS.',
    warning: null,
  }),
  enhanced: Object.freeze({
    id: 'enhanced',
    label: 'ENHANCED',
    policy: 'default_public_interface_only',
    shortDesc: 'Hides local/private network addresses.',
    detail: 'Restricts WebRTC to the default public interface only, preventing local/private LAN IP exposure while remaining compatible with most modern video calls and online meetings.',
    warning: 'Rare corporate or LAN-only peer-to-peer calls may need Balanced mode.',
  }),
  maximum: Object.freeze({
    id: 'maximum',
    label: 'MAXIMUM',
    policy: 'disable_non_proxied_udp',
    shortDesc: 'Strongest supported Chromium restriction.',
    detail: 'Disables non-proxied UDP so WebRTC can only use TCP/TURN relay connections (or UDP through a supporting proxy). Does not change your public IP address.',
    warning: 'May break or degrade peer-to-peer video calls, voice chats, and direct file transfers.',
  }),
});

export const WEBRTC_LEVEL_ORDER = Object.freeze(['off', 'balanced', 'enhanced', 'maximum']);

export const DEFAULT_SETTINGS = Object.freeze({
  schemaVersion: 1,
  geo: Object.freeze({
    enabled: false,
    location: DEFAULT_LOCATION,
    exclusions: Object.freeze([]),
    favorites: Object.freeze([
      Object.freeze({
        id: 'fav-manali',
        name: 'Manali, India',
        label: 'Manali, Himachal Pradesh, India',
        latitude: 32.2396,
        longitude: 77.1887,
        accuracy: 25,
      }),
      Object.freeze({
        id: 'fav-delhi',
        name: 'New Delhi, India',
        label: 'India Gate, New Delhi, Delhi, India',
        latitude: 28.6129,
        longitude: 77.2295,
        accuracy: 30,
      }),
      Object.freeze({
        id: 'fav-london',
        name: 'London, UK',
        label: 'Trafalgar Square, London, United Kingdom',
        latitude: 51.5080,
        longitude: -0.1281,
        accuracy: 30,
      }),
    ]),
  }),
  webrtc: Object.freeze({
    level: 'off', // 'off' | 'balanced' | 'enhanced' | 'maximum'
    previousPolicy: null,
    appliedByStealth: false,
  }),
  verification: Object.freeze({
    lastVerifiedAt: null,
    geo: Object.freeze({
      status: 'unverified', // 'verified' | 'unverified' | 'unsupported' | 'failed'
      message: 'Not yet tested.',
      observed: null,
      checkedAt: null,
    }),
    webrtc: Object.freeze({
      status: 'unverified', // 'verified' | 'unverified' | 'unsupported' | 'failed'
      message: 'Not yet tested.',
      policyValue: null,
      levelOfControl: null,
      localCandidates: null,
      checkedAt: null,
    }),
  }),
});

export const GEOCODING_ENDPOINTS = Object.freeze({
  search: 'https://nominatim.openstreetmap.org/search',
  reverse: 'https://nominatim.openstreetmap.org/reverse',
  openMeteoSearch: 'https://geocoding-api.open-meteo.com/v1/search',
  tileTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
});

export const MESSAGE_TYPES = Object.freeze({
  GET_STATE: 'STEALTH_GET_STATE',
  SET_GEO_ENABLED: 'STEALTH_SET_GEO_ENABLED',
  SET_GEO_LOCATION: 'STEALTH_SET_GEO_LOCATION',
  ADD_FAVORITE: 'STEALTH_ADD_FAVORITE',
  REMOVE_FAVORITE: 'STEALTH_REMOVE_FAVORITE',
  ADD_EXCLUSION: 'STEALTH_ADD_EXCLUSION',
  REMOVE_EXCLUSION: 'STEALTH_REMOVE_EXCLUSION',
  SET_WEBRTC_LEVEL: 'STEALTH_SET_WEBRTC_LEVEL',
  ENABLE_ALL: 'STEALTH_ENABLE_ALL',
  DISABLE_ALL: 'STEALTH_DISABLE_ALL',
  RESET_SETTINGS: 'STEALTH_RESET_SETTINGS',
  VERIFY_GEO: 'STEALTH_VERIFY_GEO',
  VERIFY_WEBRTC: 'STEALTH_VERIFY_WEBRTC',
  REFRESH_CONFLICTS: 'STEALTH_REFRESH_CONFLICTS',
  RECORD_WEBRTC_TEST: 'STEALTH_RECORD_WEBRTC_TEST',
  GET_TAB_STATUS: 'STEALTH_GET_TAB_STATUS',
  RELOAD_ACTIVE_TAB: 'STEALTH_RELOAD_ACTIVE_TAB',
});

export const GEO_BRIDGE_HANDSHAKE = 'UDAAN_STEALTH_PORT_HANDSHAKE_V1';
