# Local release 0.4.1 — 26 December 2026

Brenner Atlas now uses one perspective camera and one WebGL scene at every scale. The generated `docs/` folder is the complete static GitHub Pages site, including `.nojekyll`. No repository, deployment, or public URL was created.

## Browser review fixes

The app was exercised in a persistent Chromium browser at desktop, laptop, and phone viewport sizes. The review covered mouse orbit, pan, look, wheel zoom, keyboard flight, following and reversing the route, both endpoints, direct object picking, double-click approach, building/OSM-ID/tree search, underground inspection, terrain visibility, and information dialogs.

- Adaptive camera clipping removes depth speckling from roads and waterways while retaining close-up fitting detail.
- Selected buried systems render through surrounding geometry with their own depth preserved, so drainage pipes and shaft ladders remain legible.
- The phone overview fills more of the screen. Settings collapse to preserve landscape space, the camera frames above the controls, and a selected-feature button connects the model to its explanation.
- Place cards and map labels follow the current camera location, including endpoint jumps. Escape pauses flight even after a direction control receives focus.
- Named buildings can be found by OSM ID. Selected trees and buildings have visible outlines.
- The mobile share button now has a persistent accessible name.

## Continuous exploration

Orbit, pan, look around, zoom, and fly with mouse, keyboard, or touch. Route following provides a continuous bird's-eye journey along the mapped corridor in either direction and stops at the endpoints. Manual control can pass through the ground to inspect the underground geometry. Camera controls, place shortcuts, route scrubbing, and the feature inspector all operate on the same scene.

Terrain transparency adapts to camera proximity, with a visibility slider for further adjustment. Regional terrain blends into six local tiles, whose outer 350 m meet the regional mesh. Buildings, trees, roads, and underground structures stay in their geographic context. Selecting a buried system makes surrounding structural components translucent and highlights it through them; clearing it restores the structure. There are no separate surface/network/anatomy views or model dialogs.

The underground uses continuous mapped main-tube alignments at an illustrative height. Detailed sections follow those alignments, preserving the bore diameters and joining at section boundaries. Cross-passages repeat on a representative 333 m pattern; shafts occur every third section. At most three detailed sections and two local surface areas are retained. Repeated rings, sleepers, and trees use instancing; static geometry is batched. Fine fittings and vegetation resolve as the camera approaches.

Shared links preserve the camera, selected feature, terrain visibility, flight speed, and direction. Restored views always start paused. Focus loss, hidden tabs, and information dialogs pause travel. Missing surroundings can be retried without interrupting navigation; WebGL failure leaves the place guide, surface profile, sources, and static landscape available.

## Verification

- TypeScript checking and the Vite production build pass.
- **19 unit tests** pass, covering terrain conventions and decoding, dataset integrity, shell openings, surface fitting, URL validation, the full mapped route in both directions, above-ground following, underground manual movement, focus loss, Escape pausing, paused camera restoration, depth precision at village and fitting scales, mapped bore placement and diameter preservation, and bounded detail streaming.
- **14 Chromium browser tests** pass against the actual `docs/` build at `/brennerbase/`. Coverage includes one persistent canvas, adaptive detail and transparency, all 15 systems, all six local areas, individual buildings and trees, named-building ID search, mouse/keyboard/touch movement, flight and pausing, endpoint cards, close-up share restoration, failed assets/retry, stale requests, context loss, mobile settings and selection navigation, and accessibility checks.
- Automated axe WCAG A/AA checks report **zero violations** in the desktop overview, close inspection, sources dialog, and mobile inspection/settings states. This is not a complete accessibility certification.
- **Firefox and WebKit** smoke checks render the unified world, inspect a shaft and a tree, follow/pause the route, retain one canvas, use mobile settings and feature explanations, and fit a 390 px viewport with no JavaScript errors or horizontal overflow. Firefox uses software rendering with the content sandbox disabled only in the local test process. WebKit automation is not an actual Safari/iOS device test.
- Desktop and mobile screenshots were inspected. The browser check reports no external runtime requests: code, terrain, map extracts, fonts, and models are served locally.

## Size and rendering observations

The complete uncompressed `docs/` is approximately **3.0 MB across 25 files**. The scene bundle is about **676 KB minified / 172 KB gzipped**, including Three.js, controls, and model generation. It is loaded separately from the interface and triggers Vite's normal 500 KB advisory.

Measured representative scenes use about 12 draw calls / 253,000 triangles for the corridor, 17 / 385,000 for the Brenner surroundings, and 50 / 767,000–787,000 for detailed underground views. These include the selected-system overlay pass where present and describe geometry complexity, not frame-rate guarantees. Real Android/iOS device performance and a live Pages deployment remain unverified. Local reports and screenshots are in ignored `.cache/`.

## Data boundary

This remains an educational atlas, not an as-built digital twin. Copernicus elevation, both OSM horizontal tube alignments, 2,260 building footprints, and 594 mapped tree records have downloadable provenance. Surface feature coverage is limited to six local extracts. Building heights, facades, roofs, tree shapes, and additional woodland trees can be illustrative.

The constant 790 m tunnel level, service alignment, branch connections, repeated shafts/passages, and all equipment placement are illustrative. No verified vertical alignment, complete BIM inventory, surveyed portal geometry, or photogrammetric building model is included. The app does not provide engineering depth, cover, or gradient measurements. See [dataset notices](public/data/NOTICE.md) and [run/deployment instructions](README.md).
