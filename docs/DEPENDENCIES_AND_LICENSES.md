# Dependencies & Licenses Report

## Runtime Dependencies (Extension Bundle)

| Package | Version | License | Notes |
| :--- | :--- | :--- | :--- |
| *None* | — | — | 100% original zero-dependency HTML, CSS, and vanilla ES Modules. |

## Build & Verification Tooling (Development Only — Not Shipped in Extension)

| Tool | Purpose | License |
| :--- | :--- | :--- |
| Node.js 22 built-ins (`node:test`, `node:fs`, `node:child_process`) | Static validation, unit tests, and packaging script | MIT |
| Python 3 + Pillow (`PIL`) | Original geometric icon rasterizer (`scripts/generate-icons.py`) | HPND / MIT-CMU |
| Python Playwright + Google Chrome | Real end-to-end Chromium verification suite (`tests/e2e/run_e2e.py`) | Apache-2.0 |
| `zip` utility | Release archive packaging (`UDAAN-Stealth-v1.0.0.zip`) | Info-ZIP |

## External Free Data Services (Runtime Network Only When Used)

| Service | Host | Purpose | License / Policy |
| :--- | :--- | :--- | :--- |
| OpenStreetMap Nominatim | `nominatim.openstreetmap.org` | Primary location search & optional reverse geocoding | © OpenStreetMap contributors (ODbL); Nominatim Usage Policy |
| Open-Meteo Geocoding API | `geocoding-api.open-meteo.com` | Free fallback city/state/country search when Nominatim limits or blocks | GeoNames / Open-Meteo (CC BY 4.0) |
| OpenStreetMap Tile Server | `tile.openstreetmap.org` | Map raster tiles while map view is open | © OpenStreetMap contributors (ODbL); Tile Usage Policy |

## Project License

- **UDAAN Stealth v1.0.0** — GNU GPL-3.0-only (`LICENSE`)
- Copyright © 2026 Anand Kumar Jha (UDAAN)
