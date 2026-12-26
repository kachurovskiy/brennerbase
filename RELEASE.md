# Brenner Atlas 0.5.0 — free-flight open world

The app now opens inside the Alpine valley. Mouse look turns at the camera's position, and forward movement follows pitch, so the visitor can climb, dive, strafe and enter a tube without switching scenes. The previous orbit-centered presentation and six isolated scenery areas have been replaced by a full-viewport world with streamed geography.

## Delivered experience

- Camera-relative flight with acceleration, braking, boost, pointer lock, keyboard look, wheel approach and touch movement. Escape releases the mouse and stops travel. Focus loss and dialogs pause navigation.
- A compact location/speed/altitude/heading HUD, route minimap, collapsible map and inspector, continuous route following in either direction, and exact paused camera sharing.
- 162 terrain/imagery cells across 36 × 72 km. The local terrain uses 31.25 m grid spacing from approximately 30 m Copernicus data; a regional mesh remains available while cells load.
- Historical EOxCloudless 2016 satellite imagery, licensed CC BY 4.0, with linked attribution. The world extract contains 75,692 building footprints and 17,299 individual mapped tree records, plus roads and woodland.
- Automatic terrain density, nearby facade instances, instanced trees, terrain shadows and atmospheric lighting. Roof canopies have supports; buildings have foundations on slopes.
- Ground transparency follows both the corridor and the projected sight line to buried tubes. A dark backdrop prevents sky from shining through the cutaway. These effects are presentation aids.
- Complete enterable tube shells, outside roof cutaways, tunnel lighting, smoother concrete surfaces and 15 selectable representative engineering systems. Rails, walkways, wiring, pipes, doors, cross-passages, service tubes, shafts, niches and access openings share the geographic world.
- Bounded streaming: at most 16 terrain cells, four scenery cells and three detailed underground sections. Failed data can be retried; stale requests cannot replace scenery after travel. Surface geometry is hidden while inside a bore.

The static production artifact is the repository's **`docs/` folder**. No public deployment has been created. Start locally with **Start Brenner Atlas.cmd** or `npm start`, then open **http://127.0.0.1:4173/brennerbase/**.

## Verification

- TypeScript checking and production build pass.
- **24 unit tests pass**, including geographic conventions, dataset integrity and shared tile edges, terrain detail levels, facade detail after movement, physical shell openings, continuous route travel, pitch-relative flight, braking, paused restoration, depth precision, bore alignment/diameters and bounded underground streaming.
- **13 Chromium browser tests pass** against the built site at `/brennerbase/`. They exercise mouse/keyboard/pointer-lock/touch control, all six place shortcuts, streamed scenery, houses/trees, every technical system, complete tube entry, route endpoints, sharing, retries, stale requests, graphics fallback and phone layout.
- Automated axe WCAG A/AA checks report **zero violations** in the tested desktop overview, inspector, sources dialog and phone settings states. This is not a full accessibility certification.
- **Firefox and WebKit** smoke checks pass for flight, shaft/tree inspection, tube entry, route following and pause, mobile settings and explanations. Each retains one canvas, with no reported JavaScript errors or horizontal overflow. WebKit automation is not an actual Safari/iOS device test; Firefox software rendering uses a test-process-only content-sandbox exception.
- Desktop, phone, village, cutaway and tunnel-interior screenshots were inspected. The browser suite reports no external runtime requests.

Review fixes included terrain overdraw, premature tile holes before imagery arrived, pointer-lock Escape handling, underground background/lighting, updating facades within loaded cells, and preserving smooth lining normals when bending sections along the route. Focused scenery, interior, systems and phone/accessibility checks also pass after the final rendering changes.

## Size and rendering observations

The complete uncompressed site is approximately **103 MB across 514 files**; most of that is distributed map data. The largest individual file is about 7.5 MB. Geographic data streams around the camera rather than loading the entire dataset at startup. The scene bundle is about **671 KB minified / 173 KB gzipped** and includes Three.js; Vite reports its normal 500 KB bundle advisory.

The local review measured approximately 30 draw calls / 932,000 triangles for the initial landscape, 44 / 1.35 million near Brenner, 80 / 1.51 million for a nearby cutaway, 83 / 1.72 million with a highlighted system, and 48 / 726,000 from inside a tube. Shadow/selection passes and visibility change these totals. These are geometry observations, **not frame-rate guarantees**.

Dense scenery construction can still cause loading hitches. Real mobile GPU performance, long-duration hardware flight, current Safari/iOS and a public Pages deployment remain unverified. Local reports and screenshots live in ignored `.cache/`.

## Fidelity boundary

This release implements the requested free-flight interaction and continuous geographic world. Its visuals remain a reconstruction from public terrain, historical satellite imagery and simplified OSM volumes. They are not AAA photogrammetric assets.

The tunnel uses a constant illustrative 790 m height. Equipment, repeated connections, tree shapes, inferred building heights and facades are clearly described as illustrative. The scene does not contain every actual installed pipe or a surveyed model of each house. A complete engineering digital twin requires authorized BIM/equipment records, verified vertical alignment and licensed detailed surface models. See [the next data requirements](OPEN_WORLD_PLAN.md#beyond-public-data-reconstruction) and [dataset notices](public/data/NOTICE.md).
