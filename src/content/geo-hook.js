/**
 * UDAAN Stealth — Geolocation API Hook (MAIN world, document_start)
 * Original implementation by Anand Kumar Jha (UDAAN).
 *
 * Strictly scoped to:
 * - navigator.geolocation.getCurrentPosition()
 * - navigator.geolocation.watchPosition()
 * - navigator.geolocation.clearWatch()
 *
 * Security & correctness guarantees:
 * - Never fabricates or modifies navigator.permissions.query().
 * - Discards any real coordinates returned during permission-prompt resolution.
 * - Restores exact original behavior when disabled or excluded.
 * - Communicates with the ISOLATED bridge exclusively over a one-shot private
 *   MessageChannel port (listeners removed immediately after handshake).
 * - Leaves no global variables on window or document.
 */
(() => {
  'use strict';

  const HANDSHAKE_TYPE = 'UDAAN_STEALTH_PORT_HANDSHAKE_V1';
  const READY_TYPE = 'UDAAN_STEALTH_BRIDGE_READY_V1';
  const CONFIG_TYPE = 'UDAAN_STEALTH_GEO_CONFIG_V1';
  const INIT_FALLBACK_MS = 1500;
  const WATCH_REFRESH_MS = 1000;

  // Only operate in secure browsing contexts where geolocation exists
  if (!window.isSecureContext || !navigator || !navigator.geolocation) {
    return;
  }

  const geo = navigator.geolocation;
  const proto = Object.getPrototypeOf(geo);
  if (!proto) return;

  const origGetCurrentPosition = proto.getCurrentPosition;
  const origWatchPosition = proto.watchPosition;
  const origClearWatch = proto.clearWatch;

  if (
    typeof origGetCurrentPosition !== 'function' ||
    typeof origWatchPosition !== 'function' ||
    typeof origClearWatch !== 'function'
  ) {
    return;
  }

  // Internal closed-over state
  let initialized = false;
  let state = {
    active: false,
    excluded: false,
    latitude: null,
    longitude: null,
    accuracy: 25,
  };

  let nextVirtualWatchId = 100000;
  const pendingCalls = [];
  const activeWatches = new Map(); // virtualId -> entry
  let handshakeDone = false;
  let port = null;

  function isValidConfig(cfg) {
    if (!cfg || typeof cfg !== 'object') return false;
    if (cfg.type !== CONFIG_TYPE) return false;
    if (!cfg.active) return true;
    const lat = Number(cfg.latitude);
    const lng = Number(cfg.longitude);
    const acc = Number(cfg.accuracy);
    return (
      Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
      Number.isFinite(lng) && lng >= -180 && lng <= 180 &&
      Number.isFinite(acc) && acc >= 1 && acc <= 100000
    );
  }

  function makeCoords(lat, lng, acc) {
    const coordsObj = {
      latitude: lat,
      longitude: lng,
      accuracy: acc,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      toJSON() {
        return {
          latitude: this.latitude,
          longitude: this.longitude,
          accuracy: this.accuracy,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
        };
      },
    };
    return Object.freeze(coordsObj);
  }

  function makePosition(cfg) {
    const coords = makeCoords(cfg.latitude, cfg.longitude, cfg.accuracy);
    const timestamp = Date.now();
    const pos = {
      coords,
      timestamp,
      toJSON() {
        return {
          coords: this.coords.toJSON(),
          timestamp: this.timestamp,
        };
      },
    };
    return Object.freeze(pos);
  }

  function makeGeoError(code, message) {
    return Object.freeze({
      code,
      message,
      PERMISSION_DENIED: 1,
      POSITION_UNAVAILABLE: 2,
      TIMEOUT: 3,
    });
  }

  function invokeError(errorCallback, err) {
    if (typeof errorCallback === 'function') {
      setTimeout(() => {
        try {
          errorCallback(err);
        } catch {
          // Let site exceptions fail normally outside our timer cleanup
        }
      }, 0);
    }
  }

  function invokeSuccess(successCallback, position) {
    if (typeof successCallback === 'function') {
      setTimeout(() => {
        try {
          successCallback(position);
        } catch {
          // Ignore site callback errors
        }
      }, 0);
    }
  }

  async function queryGeoPermissionState() {
    if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
      return 'unknown';
    }
    try {
      const status = await navigator.permissions.query({ name: 'geolocation' });
      return status && typeof status.state === 'string' ? status.state : 'unknown';
    } catch {
      return 'unknown';
    }
  }

  /**
   * Respect genuine Chromium geolocation permissions before delivering virtual coords.
   * Never fabricates 'granted' when the browser permission is 'denied' or 'prompt'.
   */
  function deliverWithPermissionCheck(targetGeo, successCb, errorCb, options, onGranted) {
    queryGeoPermissionState().then((permState) => {
      if (!state.active) {
        origGetCurrentPosition.call(targetGeo, successCb, errorCb, options);
        return;
      }

      if (permState === 'denied') {
        invokeError(errorCb, makeGeoError(1, 'User denied Geolocation'));
        return;
      }

      if (permState === 'granted') {
        onGranted();
        return;
      }

      // 'prompt' or 'unknown': trigger genuine browser permission prompt via original API.
      // Any real coordinates returned are immediately discarded and never stored or transmitted.
      try {
        origGetCurrentPosition.call(
          targetGeo,
          () => {
            if (state.active) {
              onGranted();
            }
          },
          (nativeErr) => {
            if (nativeErr && nativeErr.code === 1) {
              invokeError(errorCb, nativeErr);
              return;
            }
            // If permission was actually granted but hardware GPS returned UNAVAILABLE/TIMEOUT,
            // deliver virtual coordinates; otherwise propagate the genuine error.
            queryGeoPermissionState().then((afterState) => {
              if (afterState === 'granted' && state.active) {
                onGranted();
              } else {
                invokeError(errorCb, nativeErr || makeGeoError(2, 'Position unavailable'));
              }
            });
          },
          options
        );
      } catch (err) {
        invokeError(errorCb, err);
      }
    });
  }

  function startSpoofedWatch(entry) {
    if (entry.cleared || !state.active) return;
    deliverWithPermissionCheck(
      entry.target,
      entry.successCb,
      entry.errorCb,
      entry.options,
      () => {
        if (entry.cleared || !state.active) return;
        entry.lastKey = `${state.latitude},${state.longitude},${state.accuracy}`;
        entry.lastEmitAt = Date.now();
        entry.granted = true;
        invokeSuccess(entry.successCb, makePosition(state));

        // Maintain watch liveness if maximumAge isn't Infinity (matches browser watch behavior)
        if (entry.intervalId) clearInterval(entry.intervalId);
        entry.intervalId = setInterval(() => {
          if (entry.cleared || !state.active || !entry.granted) {
            clearInterval(entry.intervalId);
            entry.intervalId = null;
            return;
          }
          const currentKey = `${state.latitude},${state.longitude},${state.accuracy}`;
          if (currentKey !== entry.lastKey) {
            entry.lastKey = currentKey;
            entry.lastEmitAt = Date.now();
            invokeSuccess(entry.successCb, makePosition(state));
          }
        }, WATCH_REFRESH_MS);
      }
    );
  }

  function applyConfig(nextCfg) {
    const prevActive = state.active;
    const prevKey = `${state.latitude},${state.longitude},${state.accuracy}`;

    if (nextCfg.active) {
      state = {
        active: true,
        excluded: false,
        latitude: Number(nextCfg.latitude),
        longitude: Number(nextCfg.longitude),
        accuracy: Number(nextCfg.accuracy),
      };
    } else {
      state = {
        active: false,
        excluded: Boolean(nextCfg.excluded),
        latitude: null,
        longitude: null,
        accuracy: 25,
      };
    }

    const wasUninitialized = !initialized;
    initialized = true;

    if (wasUninitialized && pendingCalls.length > 0) {
      const queued = pendingCalls.splice(0, pendingCalls.length);
      for (const task of queued) {
        task();
      }
    }

    const nextKey = `${state.latitude},${state.longitude},${state.accuracy}`;

    // Notify active watches on live coordinate updates or mode toggles
    for (const [, entry] of activeWatches) {
      if (entry.cleared) continue;

      if (state.active) {
        if (entry.nativeWatchId !== null) {
          // Stop native watch and switch cleanly to spoofed watch
          try {
            origClearWatch.call(entry.target, entry.nativeWatchId);
          } catch {
            // ignore
          }
          entry.nativeWatchId = null;
          entry.granted = false;
          startSpoofedWatch(entry);
        } else if (!prevActive || nextKey !== prevKey) {
          if (entry.granted) {
            entry.lastKey = nextKey;
            entry.lastEmitAt = Date.now();
            invokeSuccess(entry.successCb, makePosition(state));
          } else {
            startSpoofedWatch(entry);
          }
        }
      } else {
        // Spoofing turned OFF or site excluded: stop spoofed timer and restore native watch
        if (entry.intervalId) {
          clearInterval(entry.intervalId);
          entry.intervalId = null;
        }
        entry.granted = false;
        if (prevActive && entry.nativeWatchId === null) {
          try {
            entry.nativeWatchId = origWatchPosition.call(
              entry.target,
              entry.successCb,
              entry.errorCb,
              entry.options
            );
          } catch {
            // ignore
          }
        }
      }
    }
  }

  function flushPendingAsNative() {
    if (initialized) return;
    initialized = true;
    const queued = pendingCalls.splice(0, pendingCalls.length);
    for (const task of queued) {
      task();
    }
  }

  function getCurrentPositionHook(successCallback, errorCallback, options) {
    if (typeof successCallback !== 'function') {
      // Preserve native TypeError behavior for invalid arguments
      return origGetCurrentPosition.call(this, successCallback, errorCallback, options);
    }

    const target = this;
    const run = () => {
      if (!state.active) {
        return origGetCurrentPosition.call(target, successCallback, errorCallback, options);
      }
      deliverWithPermissionCheck(target, successCallback, errorCallback, options, () => {
        invokeSuccess(successCallback, makePosition(state));
      });
    };

    if (!initialized) {
      pendingCalls.push(run);
      return;
    }
    return run();
  }

  function watchPositionHook(successCallback, errorCallback, options) {
    if (typeof successCallback !== 'function') {
      return origWatchPosition.call(this, successCallback, errorCallback, options);
    }

    const target = this;
    const watchId = nextVirtualWatchId++;
    const entry = {
      target,
      successCb: successCallback,
      errorCb: errorCallback,
      options,
      cleared: false,
      granted: false,
      nativeWatchId: null,
      intervalId: null,
      lastKey: null,
      lastEmitAt: 0,
    };
    activeWatches.set(watchId, entry);

    const run = () => {
      if (entry.cleared) return;
      if (!state.active) {
        try {
          entry.nativeWatchId = origWatchPosition.call(target, successCallback, errorCallback, options);
        } catch (err) {
          invokeError(errorCallback, err);
        }
        return;
      }
      startSpoofedWatch(entry);
    };

    if (!initialized) {
      pendingCalls.push(run);
      return watchId;
    }

    run();
    return watchId;
  }

  function clearWatchHook(watchId) {
    const entry = activeWatches.get(watchId);
    if (entry) {
      entry.cleared = true;
      if (entry.intervalId) {
        clearInterval(entry.intervalId);
        entry.intervalId = null;
      }
      if (entry.nativeWatchId !== null) {
        try {
          origClearWatch.call(entry.target, entry.nativeWatchId);
        } catch {
          // ignore
        }
        entry.nativeWatchId = null;
      }
      activeWatches.delete(watchId);
      return;
    }
    // Also allow clearing any native ID that might have been created directly
    return origClearWatch.call(this, watchId);
  }

  // Preserve standard function names and arity descriptors cleanly
  const defineHook = (prop, fn, origFn) => {
    try {
      Object.defineProperty(fn, 'name', { value: origFn.name, configurable: true });
      Object.defineProperty(fn, 'length', { value: origFn.length, configurable: true });
    } catch {
      // Non-critical descriptor adjustment
    }
    Object.defineProperty(proto, prop, {
      value: fn,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  };

  defineHook('getCurrentPosition', getCurrentPositionHook, origGetCurrentPosition);
  defineHook('watchPosition', watchPositionHook, origWatchPosition);
  defineHook('clearWatch', clearWatchHook, origClearWatch);

  // One-shot private MessageChannel handshake with ISOLATED geo-bridge.js
  const targetOrigin =
    window.location.origin && window.location.origin !== 'null'
      ? window.location.origin
      : '*';

  function sendPort() {
    if (handshakeDone) return;
    handshakeDone = true;
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = (event) => {
      if (isValidConfig(event.data)) {
        applyConfig(event.data);
      }
    };
    try {
      window.postMessage({ type: HANDSHAKE_TYPE }, targetOrigin, [channel.port2]);
    } catch {
      handshakeDone = false;
      port = null;
    }
  }

  function onBridgeReady(event) {
    if (event.source !== window) return;
    if (event.data && event.data.type === READY_TYPE) {
      window.removeEventListener('message', onBridgeReady, false);
      sendPort();
    }
  }

  window.addEventListener('message', onBridgeReady, false);
  // Attempt immediate handshake (works when geo-bridge.js already listens)
  sendPort();

  // Safety timeout: never hang a website if extension bridge is unavailable
  setTimeout(() => {
    window.removeEventListener('message', onBridgeReady, false);
    if (!initialized) {
      flushPendingAsNative();
    }
  }, INIT_FALLBACK_MS);
})();
