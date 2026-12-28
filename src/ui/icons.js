/**
 * UDAAN Stealth — Safe SVG Icon Helper
 * Builds inline SVGs using DOM createElementNS (never innerHTML with untrusted data).
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_PATHS = {
  search: [
    ['circle', { cx: '11', cy: '11', r: '7' }],
    ['path', { d: 'm20 20-3.5-3.5' }],
  ],
  pin: [
    ['path', { d: 'M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z' }],
    ['circle', { cx: '12', cy: '11', r: '2.2' }],
  ],
  shield: [
    ['path', { d: 'M12 2.8 4.5 6v5.7c0 4.6 3.2 8.7 7.5 9.8 4.3-1.1 7.5-5.2 7.5-9.8V6L12 2.8Z' }],
    ['path', { d: 'm9.2 12 1.9 1.9 3.8-3.8' }],
  ],
  sliders: [
    ['path', { d: 'M4 7h9M17 7h3M4 17h3M11 17h9M4 12h16' }],
    ['circle', { cx: '15', cy: '7', r: '2' }],
    ['circle', { cx: '9', cy: '17', r: '2' }],
  ],
  star: [
    ['path', { d: 'm12 3 2.6 5.3 5.9.8-4.2 4.1 1 5.8-5.3-2.8-5.3 2.8 1-5.8-4.2-4.1 5.9-.8L12 3Z' }],
  ],
  check: [['path', { d: 'm5 12.5 4.2 4.2L19 7' }]],
  alert: [
    ['path', { d: 'M12 3.5 21 19.5H3L12 3.5Z' }],
    ['path', { d: 'M12 9.5v4.5M12 16.7h.01' }],
  ],
  refresh: [
    ['path', { d: 'M20 11a8 8 0 1 0-2.3 5.6' }],
    ['path', { d: 'M20 4v7h-7' }],
  ],
  crosshair: [
    ['circle', { cx: '12', cy: '12', r: '7' }],
    ['path', { d: 'M12 2v3M12 19v3M2 12h3M19 12h3' }],
    ['circle', { cx: '12', cy: '12', r: '1.5' }],
  ],
  trash: [
    ['path', { d: 'M4 7h16M9 7V4.5h6V7M6.5 7l.8 12.5h9.4L17.5 7' }],
  ],
  instagram: [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '5' }],
    ['circle', { cx: '12', cy: '12', r: '4' }],
    ['circle', { cx: '17.4', cy: '6.6', r: '0.9', fill: 'currentColor', stroke: 'none' }],
  ],
  external: [
    ['path', { d: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5' }],
  ],
  globe: [
    ['circle', { cx: '12', cy: '12', r: '9' }],
    ['path', { d: 'M3 12h18M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18' }],
  ],
  power: [
    ['path', { d: 'M12 3v8M6.6 6.6a8 8 0 1 0 10.8 0' }],
  ],
};

export function createIcon(name, { size = 14, className = '' } = {}) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);

  const shapes = ICON_PATHS[name] || [];
  for (const [tag, attrs] of shapes) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, v);
    }
    svg.appendChild(el);
  }
  return svg;
}

export function createMapPinSvg() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 28 36');
  svg.setAttribute('width', '28');
  svg.setAttribute('height', '36');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M14 1.5C7.1 1.5 1.5 7 1.5 13.8 1.5 22.7 14 34.5 14 34.5S26.5 22.7 26.5 13.8C26.5 7 20.9 1.5 14 1.5Z');
  path.setAttribute('fill', '#D4AF5A');
  path.setAttribute('stroke', '#0C0C10');
  path.setAttribute('stroke-width', '2');

  const ring = document.createElementNS(SVG_NS, 'circle');
  ring.setAttribute('cx', '14');
  ring.setAttribute('cy', '13.6');
  ring.setAttribute('r', '5.5');
  ring.setAttribute('fill', '#0C0C10');

  const dot = document.createElementNS(SVG_NS, 'circle');
  dot.setAttribute('cx', '14');
  dot.setAttribute('cy', '13.6');
  dot.setAttribute('r', '2.5');
  dot.setAttribute('fill', '#F4DCA0');

  svg.append(path, ring, dot);
  return svg;
}
