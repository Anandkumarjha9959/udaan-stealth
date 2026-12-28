/**
 * UDAAN Stealth — Original Zero-Dependency Interactive Slippy Map Widget
 *
 * Uses standard Web Mercator (EPSG:3857) projection with free OpenStreetMap
 * raster tiles (https://tile.openstreetmap.org/{z}/{x}/{y}.png), visible
 * attribution, HiDPI offline coordinate-grid canvas fallback, click-to-place
 * pin, draggable golden marker, pan, zoom, and live accuracy circle.
 */

import { GEOCODING_ENDPOINTS } from '../shared/constants.js';
import { createMapPinSvg } from './icons.js';

const TILE_SIZE = 256;
const MIN_ZOOM = 2;
const MAX_ZOOM = 18;
const MAX_LAT = 85.05112878;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function wrapLng(lng) {
  let wrapped = ((lng + 180) % 360 + 360) % 360 - 180;
  if (wrapped === -180 && lng > 0) wrapped = 180;
  return wrapped;
}

function latLngToWorld(lat, lng, zoom) {
  const cLat = clamp(lat, -MAX_LAT, MAX_LAT);
  const sin = Math.sin((cLat * Math.PI) / 180);
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((wrapLng(lng) + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function worldToLatLng(x, y, zoom) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lng = wrapLng((x / scale) * 360 - 180);
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return {
    latitude: Number(clamp(lat, -MAX_LAT, MAX_LAT).toFixed(6)),
    longitude: Number(lng.toFixed(6)),
  };
}

function metersPerPixel(lat, zoom) {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
}

export class StealthMap {
  constructor(container, options = {}) {
    this.container = container;
    this.onChange = typeof options.onChange === 'function' ? options.onChange : () => {};
    this.onCommit = typeof options.onCommit === 'function' ? options.onCommit : () => {};

    this.lat = Number.isFinite(options.latitude) ? options.latitude : 32.2396;
    this.lng = Number.isFinite(options.longitude) ? options.longitude : 77.1887;
    this.accuracy = Number.isFinite(options.accuracy) ? options.accuracy : 25;
    this.centerLat = this.lat;
    this.centerLng = this.lng;
    this.zoom = clamp(options.zoom ?? 12, MIN_ZOOM, MAX_ZOOM);

    this.tileCache = new Map();
    this.panState = null;
    this.dragMarker = false;
    this.pointerMoved = false;

    this._buildDom();
    this._bindEvents();
    this._observeResize();
    this.render();
  }

  _buildDom() {
    this.container.classList.add('stealth-map');
    this.container.setAttribute('role', 'application');
    this.container.setAttribute('aria-label', 'Interactive virtual location map');
    this.container.textContent = '';

    // Offline coordinate grid canvas beneath tiles
    this.gridCanvas = document.createElement('canvas');
    this.gridCanvas.className = 'stealth-map__grid';

    this.tilesLayer = document.createElement('div');
    this.tilesLayer.className = 'stealth-map__tiles';

    this.accuracyRing = document.createElement('div');
    this.accuracyRing.className = 'stealth-map__accuracy';

    this.markerEl = document.createElement('div');
    this.markerEl.className = 'stealth-map__marker';
    this.markerEl.setAttribute('role', 'slider');
    this.markerEl.setAttribute('aria-label', 'Drag to move virtual location pin');
    this.markerEl.setAttribute('title', 'Drag pin or click map to set location');
    this.markerEl.appendChild(createMapPinSvg());

    this.zoomBadge = document.createElement('div');
    this.zoomBadge.className = 'stealth-map__badge';

    const controls = document.createElement('div');
    controls.className = 'stealth-map__controls';

    const zoomInBtn = document.createElement('button');
    zoomInBtn.type = 'button';
    zoomInBtn.className = 'map-ctrl-btn';
    zoomInBtn.textContent = '+';
    zoomInBtn.setAttribute('aria-label', 'Zoom in');
    zoomInBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setZoom(this.zoom + 1);
    });

    const zoomOutBtn = document.createElement('button');
    zoomOutBtn.type = 'button';
    zoomOutBtn.className = 'map-ctrl-btn';
    zoomOutBtn.textContent = '−';
    zoomOutBtn.setAttribute('aria-label', 'Zoom out');
    zoomOutBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setZoom(this.zoom - 1);
    });

    const centerBtn = document.createElement('button');
    centerBtn.type = 'button';
    centerBtn.className = 'map-ctrl-btn';
    centerBtn.textContent = '◎';
    centerBtn.setAttribute('aria-label', 'Center map on marker');
    centerBtn.setAttribute('title', 'Center on pin');
    centerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.centerOnMarker();
    });

    controls.append(zoomInBtn, zoomOutBtn, centerBtn);

    const hint = document.createElement('div');
    hint.className = 'stealth-map__hint';
    hint.textContent = 'Click or drag pin';

    const attrib = document.createElement('div');
    attrib.className = 'stealth-map__attrib';
    const osmLink = document.createElement('a');
    osmLink.href = 'https://www.openstreetmap.org/copyright';
    osmLink.target = '_blank';
    osmLink.rel = 'noopener noreferrer';
    osmLink.textContent = '© OpenStreetMap';
    osmLink.addEventListener('click', (e) => e.stopPropagation());
    attrib.appendChild(osmLink);

    this.container.append(
      this.gridCanvas,
      this.tilesLayer,
      this.accuracyRing,
      this.markerEl,
      this.zoomBadge,
      controls,
      hint,
      attrib
    );
  }

  _bindEvents() {
    this.markerEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.dragMarker = true;
      this.markerEl.classList.add('is-dragging');
      this.markerEl.setPointerCapture?.(e.pointerId);
    });

    this.markerEl.addEventListener('pointermove', (e) => {
      if (!this.dragMarker) return;
      e.stopPropagation();
      const coords = this._pointerToLatLng(e);
      this.lat = coords.latitude;
      this.lng = coords.longitude;
      this.render();
      this.onChange({ latitude: this.lat, longitude: this.lng, accuracy: this.accuracy });
    });

    const endMarkerDrag = (e) => {
      if (!this.dragMarker) return;
      e.stopPropagation();
      this.dragMarker = false;
      this.markerEl.classList.remove('is-dragging');
      this.markerEl.releasePointerCapture?.(e.pointerId);
      this.onCommit({ latitude: this.lat, longitude: this.lng, accuracy: this.accuracy });
    };
    this.markerEl.addEventListener('pointerup', endMarkerDrag);
    this.markerEl.addEventListener('pointercancel', endMarkerDrag);

    // Map click-to-place & pan
    this.container.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.map-ctrl-btn') || e.target.closest('.stealth-map__attrib')) return;
      if (e.target.closest('.stealth-map__marker')) return;
      this.pointerMoved = false;
      this.panState = {
        startX: e.clientX,
        startY: e.clientY,
        originWorld: latLngToWorld(this.centerLat, this.centerLng, this.zoom),
      };
      this.container.classList.add('is-panning');
      this.container.setPointerCapture?.(e.pointerId);
    });

    this.container.addEventListener('pointermove', (e) => {
      if (!this.panState) return;
      const dx = e.clientX - this.panState.startX;
      const dy = e.clientY - this.panState.startY;
      if (Math.hypot(dx, dy) > 4) this.pointerMoved = true;
      if (!this.pointerMoved) return;
      const next = worldToLatLng(
        this.panState.originWorld.x - dx,
        this.panState.originWorld.y - dy,
        this.zoom
      );
      this.centerLat = next.latitude;
      this.centerLng = next.longitude;
      this.render();
    });

    const endPan = (e) => {
      if (!this.panState) return;
      const wasClick = !this.pointerMoved;
      this.panState = null;
      this.container.classList.remove('is-panning');
      this.container.releasePointerCapture?.(e.pointerId);
      if (wasClick) {
        const coords = this._pointerToLatLng(e);
        this.lat = coords.latitude;
        this.lng = coords.longitude;
        this.render();
        this.onChange({ latitude: this.lat, longitude: this.lng, accuracy: this.accuracy });
        this.onCommit({ latitude: this.lat, longitude: this.lng, accuracy: this.accuracy });
      }
    };
    this.container.addEventListener('pointerup', endPan);
    this.container.addEventListener('pointercancel', endPan);

    // Wheel zoom
    this.container.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 1 : -1;
        this.setZoom(this.zoom + delta);
      },
      { passive: false }
    );
  }

  _observeResize() {
    if (typeof ResizeObserver === 'function') {
      this._ro = new ResizeObserver(() => this.render());
      this._ro.observe(this.container);
    }
  }

  _pointerToLatLng(event) {
    const rect = this.container.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const centerWorld = latLngToWorld(this.centerLat, this.centerLng, this.zoom);
    return worldToLatLng(
      centerWorld.x + (px - rect.width / 2),
      centerWorld.y + (py - rect.height / 2),
      this.zoom
    );
  }

  setLocation(latitude, longitude, { accuracy, recenter = true, zoom } = {}) {
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      this.lat = clamp(latitude, -MAX_LAT, MAX_LAT);
      this.lng = wrapLng(longitude);
      if (recenter) {
        this.centerLat = this.lat;
        this.centerLng = this.lng;
      }
    }
    if (Number.isFinite(accuracy)) {
      this.accuracy = clamp(accuracy, 1, 100000);
    }
    if (Number.isFinite(zoom)) {
      this.zoom = clamp(Math.round(zoom), MIN_ZOOM, MAX_ZOOM);
    }
    this.render();
  }

  setAccuracy(accuracy) {
    if (Number.isFinite(accuracy)) {
      this.accuracy = clamp(accuracy, 1, 100000);
      this.render();
    }
  }

  setZoom(nextZoom) {
    const clamped = clamp(Math.round(nextZoom), MIN_ZOOM, MAX_ZOOM);
    if (clamped === this.zoom) return;
    this.zoom = clamped;
    this.render();
  }

  centerOnMarker() {
    this.centerLat = this.lat;
    this.centerLng = this.lng;
    this.render();
  }

  _drawFallbackGrid(width, height, centerWorld) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(width * dpr));
    const targetH = Math.max(1, Math.round(height * dpr));
    if (this.gridCanvas.width !== targetW || this.gridCanvas.height !== targetH) {
      this.gridCanvas.width = targetW;
      this.gridCanvas.height = targetH;
    }

    const ctx = this.gridCanvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0d0e13';
    ctx.fillRect(0, 0, width, height);

    const step = 48;
    const offsetX = ((-centerWorld.x % step) + step) % step;
    const offsetY = ((-centerWorld.y % step) + step) % step;

    ctx.strokeStyle = 'rgba(212, 175, 90, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX; x <= width; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
    }
    for (let y = offsetY; y <= height; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
    }
    ctx.stroke();

    // Subtle crosshair intersections
    ctx.fillStyle = 'rgba(212, 175, 90, 0.16)';
    for (let x = offsetX; x <= width; x += step) {
      for (let y = offsetY; y <= height; y += step) {
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }
  }

  render() {
    const width = this.container.clientWidth || 350;
    const height = this.container.clientHeight || 152;
    const centerWorld = latLngToWorld(this.centerLat, this.centerLng, this.zoom);

    this._drawFallbackGrid(width, height, centerWorld);

    // Compute visible tiles
    const maxTileIndex = Math.pow(2, this.zoom);
    const minWorldX = centerWorld.x - width / 2;
    const maxWorldX = centerWorld.x + width / 2;
    const minWorldY = centerWorld.y - height / 2;
    const maxWorldY = centerWorld.y + height / 2;

    const startTx = Math.floor(minWorldX / TILE_SIZE);
    const endTx = Math.floor(maxWorldX / TILE_SIZE);
    const startTy = Math.max(0, Math.floor(minWorldY / TILE_SIZE));
    const endTy = Math.min(maxTileIndex - 1, Math.floor(maxWorldY / TILE_SIZE));

    const visibleKeys = new Set();
    for (let tx = startTx; tx <= endTx; tx++) {
      for (let ty = startTy; ty <= endTy; ty++) {
        const wrappedTx = ((tx % maxTileIndex) + maxTileIndex) % maxTileIndex;
        const key = `${this.zoom}/${tx}/${ty}`;
        visibleKeys.add(key);

        let img = this.tileCache.get(key);
        if (!img) {
          img = document.createElement('img');
          img.className = 'stealth-map__tile';
          img.alt = '';
          img.decoding = 'async';
          img.referrerPolicy = 'no-referrer';
          img.addEventListener('load', () => img.classList.add('is-loaded'));
          img.addEventListener('error', () => img.classList.remove('is-loaded'));
          img.src = GEOCODING_ENDPOINTS.tileTemplate
            .replace('{z}', String(this.zoom))
            .replace('{x}', String(wrappedTx))
            .replace('{y}', String(ty));
          this.tileCache.set(key, img);
          this.tilesLayer.appendChild(img);
        }

        const px = Math.round(tx * TILE_SIZE - minWorldX);
        const py = Math.round(ty * TILE_SIZE - minWorldY);
        img.style.transform = `translate3d(${px}px, ${py}px, 0)`;
      }
    }

    // Evict stale tiles from DOM and cap cache size
    for (const [key, img] of this.tileCache) {
      if (!visibleKeys.has(key)) {
        img.remove();
        this.tileCache.delete(key);
      }
    }

    // Position marker and accuracy circle
    const markerWorld = latLngToWorld(this.lat, this.lng, this.zoom);
    const mx = markerWorld.x - minWorldX;
    const my = markerWorld.y - minWorldY;
    this.markerEl.style.left = `${mx.toFixed(1)}px`;
    this.markerEl.style.top = `${my.toFixed(1)}px`;
    this.markerEl.setAttribute('aria-valuetext', `${this.lat.toFixed(5)}, ${this.lng.toFixed(5)}`);

    const mpp = metersPerPixel(this.lat, this.zoom);
    const radiusPx = clamp(this.accuracy / mpp, 6, Math.max(width, height) * 1.4);
    this.accuracyRing.style.left = `${mx.toFixed(1)}px`;
    this.accuracyRing.style.top = `${my.toFixed(1)}px`;
    this.accuracyRing.style.width = `${(radiusPx * 2).toFixed(1)}px`;
    this.accuracyRing.style.height = `${(radiusPx * 2).toFixed(1)}px`;

    this.zoomBadge.textContent = `Z${this.zoom} · ${this.lat.toFixed(4)}, ${this.lng.toFixed(4)}`;
  }

  destroy() {
    this._ro?.disconnect();
    this.tileCache.clear();
  }
}
