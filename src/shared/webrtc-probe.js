/**
 * UDAAN Stealth — Local WebRTC ICE Candidate Probe
 *
 * Uses zero external STUN/TURN servers (iceServers: []) so no hidden network
 * requests are made and the user's IP is never sent to any third party.
 * Checks actual observable local/host ICE candidate exposure in Chromium.
 */

const PRIVATE_IPV4_RE = /^(?:10\.|127\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[0-1])\.)/;
const IPV4_RE = /\b(\d{1,3}(?:\.\d{1,3}){3})\b/g;
const IPV6_RE = /\b([0-9a-fA-F]{1,4}(?::[0-9a-fA-F]{1,4}){2,7}|(?:[0-9a-fA-F]{1,4}:){1,6}:(?:[0-9a-fA-F]{1,4})?)\b/g;
const MDNS_RE = /\b[a-zA-Z0-9-]+\.local\b/i;

export function classifyCandidateLine(candidateStr) {
  const text = String(candidateStr || '');
  const result = {
    isMdns: MDNS_RE.test(text),
    privateIps: [],
    publicIps: [],
  };
  if (!text) return result;

  const v4Matches = text.match(IPV4_RE) || [];
  for (const ip of v4Matches) {
    if (ip === '0.0.0.0') continue;
    const valid = ip.split('.').every((oct) => Number(oct) >= 0 && Number(oct) <= 255);
    if (!valid) continue;
    if (PRIVATE_IPV4_RE.test(ip)) {
      result.privateIps.push(ip);
    } else {
      result.publicIps.push(ip);
    }
  }

  // Filter out SDP tokens mistakenly matching ipv6
  const parts = text.split(/\s+/);
  const addrField = parts[4] || '';
  if (addrField.includes(':')) {
    const lower = addrField.toLowerCase();
    if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd') || lower === '::1') {
      result.privateIps.push(addrField);
    } else {
      result.publicIps.push(addrField);
    }
  } else if (IPV6_RE.test(addrField)) {
    result.publicIps.push(addrField);
  }

  return result;
}

/**
 * Execute a local-only RTCPeerConnection probe (no STUN/TURN servers).
 * Returns observable candidate summary within timeoutMs.
 */
export async function probeLocalWebRTC(timeoutMs = 1500) {
  const PeerConn = globalThis.RTCPeerConnection || globalThis.webkitRTCPeerConnection;
  if (typeof PeerConn !== 'function') {
    return {
      supported: false,
      total: 0,
      exposedPrivateIps: 0,
      exposedPublicIps: 0,
      mdnsCount: 0,
      error: 'RTCPeerConnection is not supported in this context.',
    };
  }

  let pc = null;
  const privateSet = new Set();
  const publicSet = new Set();
  let mdnsCount = 0;
  let total = 0;

  try {
    pc = new PeerConn({ iceServers: [] });
    pc.createDataChannel('udaan-stealth-local-probe');

    await new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);

      pc.onicecandidate = (evt) => {
        if (!evt || !evt.candidate) {
          done();
          return;
        }
        const cand = evt.candidate.candidate || '';
        if (!cand) return;
        total += 1;
        const info = classifyCandidateLine(cand);
        if (info.isMdns) mdnsCount += 1;
        for (const ip of info.privateIps) privateSet.add(ip);
        for (const ip of info.publicIps) publicSet.add(ip);
      };

      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .catch(() => done());
    });

    return {
      supported: true,
      total,
      exposedPrivateIps: privateSet.size,
      exposedPublicIps: publicSet.size,
      mdnsCount,
    };
  } catch (err) {
    return {
      supported: false,
      total: 0,
      exposedPrivateIps: 0,
      exposedPublicIps: 0,
      mdnsCount: 0,
      error: err?.message || 'Local WebRTC probe failed.',
    };
  } finally {
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.close();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}
