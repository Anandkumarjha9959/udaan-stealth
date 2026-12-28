#!/usr/bin/env node
/**
 * UDAAN Stealth — Static Manifest V3, CSP, Permission & Security Validator
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');

const errors = [];
const warnings = [];

function fail(msg) {
  errors.push(msg);
}
function warn(msg) {
  warnings.push(msg);
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

// 1. Validate manifest.json
const manifestPath = path.join(SRC, 'manifest.json');
if (!fs.existsSync(manifestPath)) {
  fail('Missing src/manifest.json');
} else {
  const m = readJson(manifestPath);
  if (m.manifest_version !== 3) fail(`Expected manifest_version 3, got ${m.manifest_version}`);
  if (m.name !== 'UDAAN Stealth') fail(`Unexpected name: ${m.name}`);
  if (m.version !== '1.0.0') fail(`Unexpected version: ${m.version}`);
  if (!m.background?.service_worker) fail('Missing background.service_worker');
  if (m.action?.default_popup && !fs.existsSync(path.join(SRC, m.action.default_popup))) {
    fail(`Missing popup file: ${m.action.default_popup}`);
  }
  if (m.options_ui?.page && !fs.existsSync(path.join(SRC, m.options_ui.page))) {
    fail(`Missing options file: ${m.options_ui.page}`);
  }

  // Icons check
  for (const sz of ['16', '32', '48', '128']) {
    const rel = m.icons?.[sz];
    if (!rel || !fs.existsSync(path.join(SRC, rel))) {
      fail(`Missing icon for size ${sz}: ${rel}`);
    }
  }

  // Content scripts check
  for (const cs of m.content_scripts || []) {
    for (const jsFile of cs.js || []) {
      if (!fs.existsSync(path.join(SRC, jsFile))) {
        fail(`Missing content script: ${jsFile}`);
      }
    }
  }

  // Permission audit (minimal required only)
  const allowedPerms = new Set(['storage', 'privacy', 'scripting']);
  for (const p of m.permissions || []) {
    if (!allowedPerms.has(p)) fail(`Unexpected permission requested: ${p}`);
  }

  // Strict CSP check
  const csp = m.content_security_policy?.extension_pages || '';
  if (!csp) fail('Missing content_security_policy.extension_pages');
  if (csp.includes('unsafe-eval')) fail('CSP must not allow unsafe-eval');
  if (csp.includes('unsafe-inline')) fail('CSP must not allow unsafe-inline');
  if (!csp.includes("object-src 'none'")) fail("CSP must include object-src 'none'");
  if (!csp.includes("script-src 'self'")) fail("CSP must restrict script-src to 'self'");
  if (csp.includes('http://')) warn('CSP contains insecure http:// origin');
}

// 2. Static security scan across all source files
const forbiddenPatterns = [
  { name: 'eval()', regex: /\beval\s*\(/ },
  { name: 'new Function()', regex: /\bnew\s+Function\s*\(/ },
  { name: 'innerHTML', regex: /\.innerHTML\s*=/ },
  { name: 'outerHTML', regex: /\.outerHTML\s*=/ },
  { name: 'document.write', regex: /\bdocument\.write\s*\(/ },
  { name: 'insertAdjacentHTML', regex: /\.insertAdjacentHTML\s*\(/ },
  { name: 'inline style attribute', regex: /\sstyle\s*=\s*["']/ },
  { name: 'inline event handler', regex: /\son(?:click|load|error|change|submit|input)\s*=\s*["']/i },
  { name: 'inline <style> tag', regex: /<style[\s>]/i },
  { name: 'remote <script>', regex: /<script[^>]+src=["']https?:/i },
];

const files = walkFiles(SRC);
const allowedHosts = new Set([
  'nominatim.openstreetmap.org',
  'geocoding-api.open-meteo.com',
  'tile.openstreetmap.org',
  'www.openstreetmap.org',
  'www.instagram.com',
  'www.w3.org',
]);

for (const file of files) {
  const ext = path.extname(file).toLowerCase();
  if (!['.js', '.html', '.css', '.svg', '.json'].includes(ext)) continue;
  const rel = path.relative(ROOT, file);
  const content = fs.readFileSync(file, 'utf8');

  if (ext !== '.svg' && ext !== '.json') {
    for (const pat of forbiddenPatterns) {
      if (ext === '.css' && pat.name === 'inline style attribute') continue;
      if (pat.regex.test(content)) {
        fail(`Security pattern "${pat.name}" found in ${rel}`);
      }
    }
  }

  // External URL audit
  const urls = content.match(/https?:\/\/[a-zA-Z0-9.-]+/g) || [];
  for (const rawUrl of urls) {
    const host = new URL(rawUrl).hostname.toLowerCase();
    if (!allowedHosts.has(host)) {
      // Allow explanatory examples only in html/js comments? Check strictly in non-comment docs
      if (host === 'example.com') continue;
      fail(`Undisclosed external host "${host}" found in ${rel}`);
    }
  }
}

// 3. Report
if (warnings.length) {
  console.log('WARNINGS:');
  for (const w of warnings) console.log(`  - ${w}`);
}
if (errors.length) {
  console.error('VALIDATION FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`VALIDATION PASSED: ${files.length} source files audited, 0 security issues, strict MV3 CSP verified.`);
