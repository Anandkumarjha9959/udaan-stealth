import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateCoordinates,
  validateLocation,
  normalizeHostname,
  isHostnameExcluded,
  sanitizeText,
  normalizeSettings,
  buildContentGeoPayload,
  formatCoords,
} from '../../src/shared/validation.js';
import { DEFAULT_SETTINGS } from '../../src/shared/constants.js';

test('validateCoordinates accepts valid decimal coordinates and accuracy', () => {
  const res = validateCoordinates({ latitude: '32.2396123', longitude: '77.1887456', accuracy: '18.4' });
  assert.equal(res.ok, true);
  assert.equal(res.value.latitude, 32.239612);
  assert.equal(res.value.longitude, 77.188746);
  assert.equal(res.value.accuracy, 18);
});

test('validateCoordinates rejects out-of-range and invalid inputs', () => {
  assert.equal(validateCoordinates({ latitude: 91, longitude: 0, accuracy: 25 }).ok, false);
  assert.equal(validateCoordinates({ latitude: -90.1, longitude: 0, accuracy: 25 }).ok, false);
  assert.equal(validateCoordinates({ latitude: 0, longitude: 181, accuracy: 25 }).ok, false);
  assert.equal(validateCoordinates({ latitude: 0, longitude: -180.5, accuracy: 25 }).ok, false);
  assert.equal(validateCoordinates({ latitude: 'abc', longitude: 10, accuracy: 25 }).ok, false);
  assert.equal(validateCoordinates({ latitude: '', longitude: 10, accuracy: 25 }).ok, false);
  assert.equal(validateCoordinates({ latitude: 10, longitude: 10, accuracy: 0 }).ok, false);
  assert.equal(validateCoordinates({ latitude: 10, longitude: 10, accuracy: 200000 }).ok, false);
});

test('validateLocation strips control chars and defaults source safely', () => {
  const res = validateLocation({
    label: '  Manali\u0000\nHimachal  ',
    latitude: 32.2396,
    longitude: 77.1887,
    accuracy: 25,
    source: 'untrusted',
  });
  assert.equal(res.ok, true);
  assert.equal(res.value.label, 'Manali Himachal');
  assert.equal(res.value.source, 'manual');
});

test('normalizeHostname handles URLs, wildcards, ports, localhost, and rejects invalid schemes', () => {
  assert.deepEqual(normalizeHostname('https://Maps.Google.com/maps?q=1'), { ok: true, value: 'maps.google.com' });
  assert.deepEqual(normalizeHostname('*.Example.COM:8080/path'), { ok: true, value: 'example.com' });
  assert.deepEqual(normalizeHostname('localhost:3000'), { ok: true, value: 'localhost' });
  assert.deepEqual(normalizeHostname('127.0.0.1:8080'), { ok: true, value: '127.0.0.1' });
  assert.equal(normalizeHostname('javascript:alert(1)').ok, false);
  assert.equal(normalizeHostname('chrome://settings').ok, false);
  assert.equal(normalizeHostname('   ').ok, false);
  assert.equal(normalizeHostname('bad host name').ok, false);
});

test('isHostnameExcluded matches exact host and subdomains only', () => {
  const rules = ['example.com', 'bank.in'];
  assert.equal(isHostnameExcluded('example.com', rules), true);
  assert.equal(isHostnameExcluded('maps.example.com', rules), true);
  assert.equal(isHostnameExcluded('notexample.com', rules), false);
  assert.equal(isHostnameExcluded('secure.bank.in', rules), true);
  assert.equal(isHostnameExcluded('other.org', rules), false);
});

test('sanitizeText trims control characters and enforces max length', () => {
  assert.equal(sanitizeText('a\u0007b\tc\nd', 20), 'a b c d');
  assert.equal(sanitizeText('x'.repeat(200), 10).length, 10);
});

test('normalizeSettings recovers safely from corrupted storage data', () => {
  const clean = normalizeSettings({
    geo: {
      enabled: true,
      location: { latitude: 999, longitude: -999, accuracy: -5 },
      exclusions: ['valid.com', 'javascript:evil()', 'VALID.COM'],
      favorites: [{ name: 'Bad', latitude: 'nan', longitude: 0 }],
    },
    webrtc: { level: 'hacked', previousPolicy: 'evil_policy' },
  });
  assert.equal(clean.geo.enabled, true);
  assert.equal(clean.geo.location.latitude, DEFAULT_SETTINGS.geo.location.latitude);
  assert.deepEqual(clean.geo.exclusions, ['valid.com']);
  assert.deepEqual(clean.geo.favorites, []);
  assert.equal(clean.webrtc.level, 'off');
  assert.equal(clean.webrtc.previousPolicy, null);
});

test('buildContentGeoPayload enforces exclusions and minimizes payload', () => {
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.geo.enabled = true;
  settings.geo.exclusions = ['real.example'];

  const active = buildContentGeoPayload(settings, 'other.example');
  assert.equal(active.active, true);
  assert.equal(active.latitude, settings.geo.location.latitude);
  assert.equal('favorites' in active, false);

  const excluded = buildContentGeoPayload(settings, 'sub.real.example');
  assert.equal(excluded.active, false);
  assert.equal(excluded.excluded, true);
  assert.equal(excluded.latitude, null);
});

test('formatCoords formats N/S/E/W cleanly', () => {
  assert.equal(formatCoords(32.2396, 77.1887, 4), '32.2396° N, 77.1887° E');
  assert.equal(formatCoords(-33.8688, -70.6693, 2), '33.87° S, 70.67° W');
});
