import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNominatimItem } from '../../src/shared/geocoding.js';
import { classifyCandidateLine } from '../../src/shared/webrtc-probe.js';
import { WEBRTC_LEVELS } from '../../src/shared/constants.js';

test('normalizeNominatimItem sanitizes valid OSM payload and drops invalid rows', () => {
  const item = normalizeNominatimItem({
    name: 'Manali',
    display_name: 'Manali, Kullu, Himachal Pradesh, India\u0000',
    lat: '32.2396325',
    lon: '77.1887145',
    addresstype: 'town',
  });
  assert.deepEqual(item, {
    name: 'Manali',
    label: 'Manali, Kullu, Himachal Pradesh, India',
    latitude: 32.239632,
    longitude: 77.188715,
    type: 'town',
    provider: 'OpenStreetMap',
  });

  assert.equal(normalizeNominatimItem({ lat: '999', lon: '10', display_name: 'bad' }), null);
  assert.equal(normalizeNominatimItem(null), null);
});

test('normalizeOpenMeteoItem formats worldwide search rows safely', async () => {
  const { normalizeOpenMeteoItem } = await import('../../src/shared/geocoding.js');
  const item = normalizeOpenMeteoItem({
    name: 'Manali',
    admin2: 'Kullu',
    admin1: 'Himachal Pradesh',
    country: 'India',
    latitude: 32.2574,
    longitude: 77.17481,
    feature_code: 'PPL',
  });
  assert.deepEqual(item, {
    name: 'Manali',
    label: 'Manali, Kullu, Himachal Pradesh, India',
    latitude: 32.2574,
    longitude: 77.17481,
    type: 'PPL',
    provider: 'Open-Meteo',
  });
  assert.equal(normalizeOpenMeteoItem({ name: 'Bad', latitude: 95, longitude: 10 }), null);
});

test('classifyCandidateLine distinguishes private IPs, public IPs, and mDNS hostnames', () => {
  const priv = classifyCandidateLine(
    'candidate:1 1 UDP 2122260223 192.168.1.24 54321 typ host'
  );
  assert.equal(priv.isMdns, false);
  assert.deepEqual(priv.privateIps, ['192.168.1.24']);
  assert.deepEqual(priv.publicIps, []);

  const mdns = classifyCandidateLine(
    'candidate:2 1 UDP 2122260223 6c1f2b3a-4d5e-6789-abcd-ef0123456789.local 54322 typ host'
  );
  assert.equal(mdns.isMdns, true);
  assert.deepEqual(mdns.privateIps, []);
  assert.deepEqual(mdns.publicIps, []);

  const pub = classifyCandidateLine(
    'candidate:3 1 UDP 1686052607 203.0.113.42 54323 typ srflx raddr 0.0.0.0 rport 0'
  );
  assert.equal(pub.publicIps.includes('203.0.113.42'), true);
  assert.equal(pub.privateIps.length, 0);
});

test('WEBRTC_LEVELS map cleanly to official Chromium policies', () => {
  assert.equal(WEBRTC_LEVELS.off.policy, null);
  assert.equal(WEBRTC_LEVELS.balanced.policy, 'default_public_and_private_interfaces');
  assert.equal(WEBRTC_LEVELS.enhanced.policy, 'default_public_interface_only');
  assert.equal(WEBRTC_LEVELS.maximum.policy, 'disable_non_proxied_udp');
});
