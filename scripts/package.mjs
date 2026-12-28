#!/usr/bin/env node
/**
 * UDAAN Stealth — Production Build & Zip Packager
 * Generates:
 * - dist/udaan-stealth/ (ready-to-install unpacked extension folder)
 * - dist/UDAAN-Stealth-v1.0.0.zip (installable archive)
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const UNPACKED = path.join(DIST, 'udaan-stealth');
const ZIP_PATH = path.join(DIST, 'UDAAN-Stealth-v1.0.0.zip');

// Run validator first
execFileSync('node', [path.join(__dirname, 'validate-extension.mjs')], { stdio: 'inherit' });

// Clean and copy
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(UNPACKED, { recursive: true });
fs.cpSync(SRC, UNPACKED, { recursive: true });

// Include license & notices inside unpacked package for compliance
for (const docFile of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) {
  const full = path.join(ROOT, docFile);
  if (fs.existsSync(full)) {
    fs.copyFileSync(full, path.join(UNPACKED, docFile));
  }
}

// Zip cleanly with manifest.json at archive root
execFileSync('zip', ['-r', '-q', ZIP_PATH, '.'], { cwd: UNPACKED, stdio: 'inherit' });

const stat = fs.statSync(ZIP_PATH);
console.log(`Built unpacked folder: ${UNPACKED}`);
console.log(`Built release archive: ${ZIP_PATH} (${(stat.size / 1024).toFixed(1)} KB)`);
