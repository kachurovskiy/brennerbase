# Brenner Atlas 0.6.1 - faster flight and reliable scenery

Default outdoor cruise is now **600-1,200 m/s**, roughly 3-10 times the previous speed, with faster acceleration and braking. Shift adds a **4x boost** and a wider field of view. C overrides boost for precise movement at 8 m/s outdoors or 1.2 m/s near a bore. Inside tubes, normal cruise is 40 m/s. The speed slider scales these values, and reduced-motion preferences suppress the boost field-of-view effect.

The flight clock now accounts for foreground frames lasting up to two seconds, rather than discarding time beyond 250 ms. Input changes also integrate the previous held interval before changing direction or releasing a key. This prevents a key press between slow frames from producing almost no movement. Hidden tabs, focus loss and dialogs still stop the camera.

A failed satellite-image request previously prevented its entire cell's trees and buildings from loading, producing persistent empty squares. Terrain, imagery and scenery now load independently. Failures retry automatically after 2, 4, 8 seconds and so on, up to 60 seconds between attempts; reconnecting retries immediately. Imagery recovery preserves existing scenery. Aborted or stale requests cannot mark a replacement cell as failed. Large displays use a maximum three-million-pixel 3D drawing buffer while HTML text stays sharp.

## Verification

- TypeScript and the production build pass; **50 unit tests pass**. Coverage includes flight at one frame per second, input changes between frames, boost/precision behavior, reduced motion, retry backoff, reconnects, eviction, stale responses and disposal.
- Targeted Chromium checks pass for kilometre-scale default/boost flight and automatic scenery recovery at the reported Fortezza camera position. The latter deliberately fails an image, a scenery file and an elevation grid; all recover without manual Retry, and the image failure does not suppress its scenery.
- **All 19 Chromium browser scenarios pass**, including mouse/pointer-lock flight, boost and precision, bounded wheel input, all six places, all 15 engineering systems, all three emergency stops, access-tunnel entry/sharing, manual and automatic retries, stale responses, phone controls, fallback behavior and automated axe checks. Axe reports zero violations in the tested desktop, inspector, sources and phone-settings states.
- Visual review covers the reported Fortezza view at 3840 x 2160, a fast flight across scenery cells, and the 390 px phone layout with settings closed/open. No browser errors, failed asset requests or page overflow were recorded. Fortezza loaded all 16 scenery cells, 3,634 buildings and 593,241 tree instances; the 4K drawing buffer was 2309 x 1299 pixels. The previously empty central scenery squares are populated.

Tests use software-rendered Chromium and do not establish hardware frame rates or complete accessibility compliance. Dense scenery construction can still hitch. The mapped/illustrative engineering distinctions from 0.6.0 remain in place; this is not an as-built inventory.

## Static distribution

The ready-to-serve `docs/` folder contains **515 files / 118,219,619 bytes**. The largest file is **7,659,462 bytes**. The distribution remains below GitHub's [file limits](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github) and [Pages site limit](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). All 489 source/build world assets match, and binary grids and masks remain protected by `.gitattributes`.

Raw downloads, dependencies and browser artifacts are excluded from Git. The repository continues to ship the complete static site in `docs/`, with no new build workflow or runtime service.

## Terrain stability follow-up

Streaming now keeps the regional landscape visible until a local tile's elevation and decoded imagery are both ready. Each tile owns one stable GPU index buffer, preventing eviction of a neighbor from invalidating shared topology. Retention and LOD margins reduce repeated loading or detail changes around selection boundaries.

Terrain and scenery detail now account for altitude. High views skip close tree meshes, facades and road construction; those details return on descent. Scenery eviction and facade replacement explicitly release instance buffers. Tile ranking and tunnel-reveal projection reuse temporary objects, and scene calculations reuse their ground-elevation sample. Endpoint clicks update their location labels immediately instead of waiting for a heavy landscape frame.

- **56 unit tests pass**, and TypeScript and the production build pass.
- **20 browser scenarios were verified** across the full suite and targeted reruns. The initial suite exposed the delayed endpoint label; after fixing it, the navigation, GPU eviction and Fortezza recovery scenarios passed on the final build. Browser coverage includes accessibility, underground systems, phone controls and graphics fallback.
- The GPU regression checks retained terrain pixels and index-buffer allocations through repeated neighboring evictions. The original implementation reallocates retained terrain's index buffer on eviction; the fixed implementation does not.
- At camera `0,8,6,0,2,-5`, with the same 16 cells, 4,667 buildings and 537,412 tree records loaded, rendered triangles fell from **975,163 to 868,107 (11%)** and draw calls from 478 to 465. This measures rendering work in software Chromium, not hardware frame rate. A 9.15 km boosted flight at 8,000 m completed without browser errors; the initial and final views were visually inspected.
- The rebuilt `docs/` distribution contains **515 files / 118,220,607 bytes**.

## Connected tunnel entrances and junctions

Tunnel intersections now subtract finite bore volumes from the actual lining and fitting meshes. The openings work for picking and raycasts as well as rendering. Branch floors meet the parent floor plane, larger terminal faces close around smaller galleries, and coarse/detail boundaries no longer overlap. Main cross-passages reach both bores, passage doors stand open, and shaft/niche junctions have closed outer linings with connected mouths.

All 16 named auxiliary routes connect through the modeled network to the main bores. Two added Saxen/Padaster galleries are explicitly labeled illustrative connections, with no mapped or surveyed alignment claimed. Original OSM source lines remain available. Main approaches blend into terrain-derived portal elevations; collars, approach decks, terrain/road openings and vegetation clearings make entrances accessible. Roofs remain closed and the ground remains visible when approaching a portal.

Junction geometry is prepared when sections load and stays within the existing three-section detail windows. Sweeps and coarse main tubes reuse each ring's coordinate frame. Coarse tubes preserve mapped bends and exact detail seams while using fewer rings on straight runs; a regression check keeps their triangle count within 10% of the former budget despite the smoother cross-section. Terrain portal masks only include openings intersecting each tile, and clipping temporary meshes releases their buffers.

- **62 unit tests pass**, including connectivity across every auxiliary route, real raycast openings, floor alignment, service-floor retention, and clipping area/attribute checks. The production build and TypeScript checks pass; all served data assets match their sources.
- Rendered checks cover Ahrental, Ampass, Trens, Padaster and the western railway connection, plus entry through main and auxiliary portals in the complete terrain scene.
- **All 21 browser scenarios pass**, including underground navigation, the three emergency stops, sharing/reload, terrain GPU stability, asset recovery, mobile controls, fallback behavior and automated accessibility checks.

Geometry and vertical profiles remain illustrative, not an engineering survey or construction inventory.

## Responsive surface transitions

Main and auxiliary tunnel detail now builds in a shared Web Worker. Geometry buffers transfer to the renderer, shaders prepare before a section appears, and cancelled jobs cannot replace the current view. Basic shells and floors remain visible during loading. Detail starts preparing before its display threshold; bounded caches retain up to six main sections and six auxiliary windows, with at most three of each active.

The underground lamp stays in the lighting setup and changes intensity, avoiding shader variants when entering or leaving a tube. Surface detail resumes one cell per frame, uses distance above or below the ground, and skips hidden scenery and shadow refreshes underground.

- The original isolated Chromium probe blocked for **1,971 ms on entry and 1,882 ms on a repeat dive**. At the same route position, the updated probe's longest synchronous update was **0.8 ms**, with a maximum animation-frame gap of **38 ms** while detail arrived. A separate emergency-stop probe also loaded auxiliary detail, reused cached sections and retained the same shader programs through all transitions. These are isolated software-Chromium measurements, not full-scene hardware frame rates.
- **66 unit tests pass**, including transferred world transforms, instanced geometry and picking, stale-job cancellation, cache bounds, disposal and gradual scenery refresh. TypeScript and the production build pass.
- **10 targeted browser scenarios pass**, covering responsive movement while detail loads, repeated surface transitions, all 15 engineering systems, all three emergency stops, mapped access routes, sharing, terrain stability and recovery, phone controls, and graphics fallback.
