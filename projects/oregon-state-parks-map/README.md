# Mapping All 342 Oregon State Park Sites (`projects/oregon-state-parks-map/`)

Track B (*Land & Place*) geographic reference and county dashboard displaying all **342 state-owned Oregon Parks and Recreation Department (OPRD) State Park units** (`133,197` statewide acres; `130,835` in-county acres across `35` of `36` counties; `0` in Morrow County).

## Files

| File | Description |
| :--- | :--- |
| `build_data_bundle.R` | R-first spatial pipeline reading local OPRD and county GeoJSON boundary layers plus `oregon_county_meta.csv`, projecting in `EPSG:2992`, and emitting clean CSVs, summary RDS, and `state_parks_bundle.js` |
| `index.qmd` | Single-page Track B Quarto dashboard: statewide proportional dot map on top, county selector (`?county=`) opening a zoomed county map with neighboring context, use-type breakdown, and sortable park directory |
| `dashboard.js` | Display layer rendering the statewide map, zoomed county map with mile scale bar, breakdown bars, and synced table hover/filter highlights |
| `dashboard.css` | Track B styling (Warm Archival Paper canvas, Oregon Pine `#1B5E3F` / `#2E7353`, categorical `$c-cat-*` Use Type colors, full-width cards, crisp dark-on-white tooltips) |
| `oregon_county_meta.csv` | County metadata spine (`fips`, `county_name`, `region`, `peer_tier`, `pop_total_2025`) |
| `oregon_state_parks_county.csv` | County-level OPRD State Park inventory (36 rows; also published at `/data/oregon-state-parks-map/`) |
| `oregon_state_parks_sites.csv` | County-intersected OPRD park directory (376 rows across 342 unique units) with use type, designation, acreage, shoreline diff, and neighboring counties |
| `oregon_state_parks_summary.rds` | Pre-computed statewide summary totals interpolated into `index.qmd` |
| `state_parks_bundle.js` | Pre-computed JSON payload loaded by `dashboard.js` |

## Methodology Notes

- **Projection:** Oregon Statewide Lambert (`EPSG:2992`, international feet) with `sf::sf_use_s2(FALSE)`.
- **Point placement:** `sf::st_point_on_surface()` ensures each county and park marker sits inside its polygon boundary.
- **Island fallback:** Two river islands outside clipped county shorelines (`Government Island State Recreation Area` and `Bolon Island Tideways State Scenic Corridor`) are assigned to their nearest county via `sf::st_nearest_feature()`.
- **Shoreline difference:** County-clipped acreage sums to `130,835` acres, about `2,362` acres below the `133,197`-acre statewide union because coastal and Columbia River parcels extend outside official county boundary lines.

## Rebuild & Render

From the repository root (with local `raw/oprd_state_parks.geojson` and `raw/oregon_counties.geojson` present):

```powershell
Rscript projects/oregon-state-parks-map/build_data_bundle.R
quarto render projects/oregon-state-parks-map/index.qmd
```
