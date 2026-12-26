# Brenner Atlas 0.5.1 — tunnel placement, flight and scenery

This update addresses floating northern tubes, disconnected detail transitions, slow ground-level travel, abrupt wheel movement and sparse scenery away from Innsbruck. The ready-to-serve GitHub Pages artifact remains the repository's complete **docs/** folder.

## Changes

- A continuous illustrative rail profile rises from approximately 600 m near Innsbruck to the published 790 m summit, then falls toward an estimated 745 m near Fortezza. All tube geometry, interiors, cutaways and projected terrain reveal use the same profile. Portal elevations, interpolation and the 2.3 m rail-to-axis offset remain explicitly labeled modeling assumptions.
- Coarse tube rings share exact boundaries and cross-section orientation with detailed chunks. LOD clipping uses distance along the route, with a small overlap, instead of a map-Z slice that could leave gaps on bends.
- Outdoor flight has a 60 m/s base speed at the default setting, independent of the last inspected object. Height adds speed; Shift boosts and C slows movement. Interior movement remains precise. Acceleration and distance integrate elapsed time consistently up to 250 ms frames; longer stalls are capped to prevent jumps.
- Wheel and zoom buttons move along the viewing direction with smooth bounded steps. Pixel, line and page input are normalized. Large deltas and queued scroll events cannot multiply a remote orbit radius. Escape, blur and dialogs cancel wheel motion.
- Up to 16 terrain and 16 scenery cells follow the camera, with priority ahead of the bird. This replaces the four-cell scenery limit. Nearby facades and roads resolve progressively, and feature search has a bounded result list.
- 469 OSM multipolygon relations supplement the existing ways. The prepared data contains **75,780 building footprints**, **17,299 mapped tree records** and **5,578 forest polygon cell records**. Inner rings preserve forest clearings and building courtyards. Incomplete rings are not closed with invented edges.
- Dense procedural woodland replaces the 2,200-tree cap. Forests use 500 m batches, lightweight distant canopy silhouettes and nearby solid trees. Terrain depth hides surface objects behind hills. Forest texture, geometry and material resources are disposed when cells unload.

## Verification

- TypeScript and production build pass.
- **32 unit tests pass**, including north-portal burial against the terrain, continuous profile and matching chunk rings, low-altitude speed, diagonal/precision movement, 20 ms versus 200 ms travel, wheel units and bounds, multipolygon stitching, forest clearings and courtyard roof openings.
- **All 15 Chromium browser scenarios pass**, including continuous controls, all six places, all 15 systems, complete interiors, bounded wheel input, populated rural scenery, sharing, retries, stale requests, graphics fallback and phone layout. The full run passed 13 scenarios; focused reruns passed the remaining two after correcting the streaming-completion check and allowing enough time for the software-rendered wheel sequence. The final build also passed repeat startup, phone and accessibility checks.
- Automated axe WCAG A/AA checks report zero violations in the tested desktop, inspector, sources and phone settings states. These checks are not a complete accessibility certification.
- Browser review includes the exact Innsbruck camera from the report, populated Brenner slopes, mouse look and wheel behavior. Around the initial Brenner view, 16 scenery cells contain approximately **3,810 buildings and 511,033 tree positions**. Distant LOD renders a subset of those positions as a canopy.

The software-rendered browser review is not a hardware frame-rate benchmark. Real mobile GPU performance and accurate engineering geometry remain outside these checks.

## Distribution and fidelity

The uncompressed site is approximately **118 MB** across **514 files**. Its largest asset is approximately **7.7 MB**, below GitHub's 50 MiB warning and 100 MiB file limit; the site is below the 1 GB Pages limit. Raw download caches, node_modules and browser artifacts are ignored. Source assets and the built Pages copies are checked for consistency before publishing.

This is a public-data reconstruction using Copernicus terrain, historical EOxCloudless imagery and OSM footprints. It does not contain a surveyed portal model, verified vertical alignment, complete BIM equipment inventory or photogrammetric house facades. See [dataset provenance and assumptions](public/data/NOTICE.md) and [remaining data requirements](OPEN_WORLD_PLAN.md#beyond-public-data-reconstruction).
