# Third-Party Notices

All source code, architecture, UI design, SVG iconography, and branding in **UDAAN Stealth v1.0.0** are independently authored by **Anand Kumar Jha** for the **UDAAN** digital ecosystem.

## Bundled Third-Party JavaScript / CSS Libraries

**None.** UDAAN Stealth ships with zero bundled third-party JavaScript, CSS, or font dependencies.

## External Public Data Services (Not Bundled)

When the user interacts with location search, reverse geocoding, or the interactive map view, the extension accesses free public OpenStreetMap services directly from the browser:

- **OpenStreetMap Map Tiles** (`https://tile.openstreetmap.org/`) — Map data © OpenStreetMap contributors, licensed under the [Open Database License (ODbL)](https://www.openstreetmap.org/copyright).
- **Nominatim Geocoding API** (`https://nominatim.openstreetmap.org/`) — Primary free geocoding & reverse-geocoding service powered by OpenStreetMap data © OpenStreetMap contributors, accessed in accordance with the [Nominatim Usage Policy](https://operations.osmfoundation.org/policies/nominatim/) (throttled and cached locally).
- **Open-Meteo Geocoding API** (`https://geocoding-api.open-meteo.com/`) — Free open-source fallback geocoding API using GeoNames data ([CC BY 4.0](https://open-meteo.com/en/docs/geocoding-api)) used automatically if Nominatim rate-limits or blocks a search request.

No paid API subscriptions or API keys are required.
