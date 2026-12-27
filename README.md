# Brenner Atlas — open world

Fly through the Brenner corridor in a static TypeScript/HTML app built with Three.js and Vite. The camera moves freely in the direction you face, from the Alpine landscape into the tunnel interior. Terrain, houses, trees and technical systems share one continuous world.

**The ready-to-serve site is in `docs/`.** Include that entire folder in the repository. No build on GitHub, API keys, map subscription, backend or external runtime assets are required. The repository can be served directly by GitHub Pages from this folder.

See the [implementation plan](OPEN_WORLD_PLAN.md), [release verification](RELEASE.md), and [dataset notices](public/data/NOTICE.md).

Open **Map & inspect → Underground network** to approach the four main access tunnels, the northern bypass/rescue connections, or an emergency stop at Innsbruck, St. Jodok or Trens. **Fly inside selected route** puts the same free-flight camera inside the selected gallery. The network remains visible through the terrain and appears on the minimap; it is not a separate mode. Source alignments are mapped, while heights, terminal links and technical interiors are illustrative.

To rebuild the lateral dataset after preparing the main route and world cells, run `npm run data:network`, then `npm run build`. The download is cached in `data/raw/osm-access.json`; named source ways and provenance are retained in the served dataset. `npm run data:world` also rebuilds this network and the transparency mask.

## Run locally

On Windows, double-click **Start Brenner Atlas.cmd**, or run `npm start`. Open **http://127.0.0.1:4173/brennerbase/** and keep the launcher running. This serves the included production build only on your computer.

Use HTTP rather than opening `docs/index.html` as a `file://` URL. Browser modules and datasets require a local server; the HTML file includes launch instructions for that case.

To develop, use Node 22.12+ in a supported LTS release:

```sh
npm ci
npm run dev
```

The development address is normally **http://127.0.0.1:5173/**. `npm run build` refreshes `docs/`; `npm start` previews that exact build under a repository subpath. Normal builds never download geographic data.

## Fly and inspect

| Input | Action |
| --- | --- |
| Drag either mouse button / one finger | Look around from your current position |
| F / Take flight | Capture the mouse for continuous steering |
| W / S or up / down arrows | Fly forward / backward, following camera pitch |
| A / D or left / right arrows | Strafe sideways |
| Q / E | Descend / ascend |
| Shift | 4× speed boost with a wider field of view |
| C | Precision movement, overriding boost |
| J L I K | Turn using the keyboard |
| Wheel / zoom buttons | Smooth forward/backward movement with bounded steps |
| Middle drag | Translate sideways and vertically |
| Double click | Approach the surface or feature under the pointer |
| Space / Follow route | Start or pause continuous route following |
| Home / End | Visit the Innsbruck / Fortezza endpoint |
| Escape | Release the mouse and stop movement; close an open panel or dialog |

Click the landscape to focus keyboard controls. Look up and press W to climb; look down to dive. At the default 1× setting, outdoor cruise is **600–1,200 m/s**, including near the ground; **Shift boosts to 2,400–4,800 m/s**. Acceleration is quick and releasing movement keys brakes smoothly. Inside a tube cruise slows to 40 m/s. Hold **C** for inspection at 8 m/s outdoors or 1.2 m/s near a bore. **Settings** scales these speeds. Flight uses elapsed time even during dropped frames; focus loss, hidden tabs and information dialogs stop movement. Boost widens the view unless reduced motion is enabled. There are no collisions, so you can pass through the ground. On a phone, drag to steer and hold the directional buttons to move.

**Map & inspect** opens place shortcuts, 15 illustrative engineering systems, and a search of nearby buildings and trees by name or OSM ID. A selected feature is highlighted; its name opens the explanation and provenance. **Tunnel** approaches the nearest alignment, while **Fly inside a main tube** enters its complete interior with the same camera. Roofs cut away outside and close around you inside.

The terrain becomes translucent along the corridor and along the viewing direction to the buried tubes. A close-range reveal exposes technical systems; Settings can reduce ground visibility further. The dark underground backdrop is a presentation aid, not geology. Shared links restore camera position, selection, visibility, speed and direction, always paused.

## World and rendering

- 162 terrain/imagery cells cover 36 × 72 km. Native-source terrain streams around the camera, with a regional mesh behind it. The outer 150 m of each local cell blends to that common mesh; shared boundary samples remain present at every terrain detail level.
- The corridor database contains 75,780 building footprints and 17,299 individually mapped tree records, plus roads, railway, waterways and woodland. Forest polygons also generate illustrative trees. Mapped scenery extends through the corridor, with incomplete coverage on the outer mountain tiles.
- At most 16 terrain cells and 16 scenery cells are retained. Three main sections and three auxiliary detail windows can be active; each tunnel cache retains at most six entries so a return dive can reuse its meshes. Stale requests are cancelled and disposed assets release their geometry, materials and image textures.
- Main and auxiliary tunnel detail is built in a shared Web Worker, transferred as geometry buffers and compiled before display. Lightweight tunnel shells and floors remain visible while detail arrives. Entering a tube changes lamp intensity without changing the shader light count; surfacing refreshes scenery detail one cell per frame.
- Terrain, imagery and scenery load independently: a missing satellite image no longer leaves a square without trees and houses. Failed requests retry automatically after 2, 4, 8 seconds and so on, up to 60 seconds between retries. Reconnecting retries immediately; manual retry remains available in the map. The regional landscape stays visible until a local tile's elevation and decoded image are both ready, avoiding pale placeholder squares during streaming or retries.
- Loaded cells receive a retention margin so small heading changes do not repeatedly evict and reload the same scenery. Each terrain tile owns a stable GPU index buffer; changes in detail update that buffer, and removing a neighbor cannot invalidate it. Shared boundary samples remain present at every detail level.
- Terrain triangle density accounts for altitude as well as horizontal distance, with separate thresholds for entering and leaving a detail level. Close trees, facades and roads resolve near the ground and return when descending; distant woodland uses fewer instances. Eviction and facade replacement release instance buffers as well as geometry and materials. Small underground fittings resolve near the camera. Rendering works on demand and pauses in hidden tabs.
- Satellite textures, atmospheric sky, fog, nearby shadows and tunnel lighting provide context. This is a public-data reconstruction with procedural buildings and equipment, not photogrammetric game assets.
- The 3D drawing buffer is capped at three million pixels on large/Retina displays to limit GPU load; HTML labels and controls stay at the screen’s native resolution.

## Data and accuracy

| Layer | Source | Scope and limitations |
| --- | --- | --- |
| Terrain | Copernicus GLO-30, AWS 2021 release, N46/E011 and N47/E011 | Approximately 30 m source data; 31.25 m cell grid, whole-metre EGM2008 heights. Regional fallback about 182 m. Surface model, not bare-earth survey. |
| Landscape imagery | EOxCloudless 2016, CC BY 4.0 | Modified Sentinel imagery from 2016/2017. Historical landscape, not current construction or individual facades. |
| Main tubes | Connected OpenStreetMap ways | Mapped horizontal routes, not certified engineering alignment. |
| Access network & emergency stops | Named OSM ways and BBT system/safety references | 16 connecting paths and three stops. Heights, terminal links, crossover curve, Saxen/Padaster connecting galleries and interiors are illustrative; source way IDs and original lines are included. |
| Buildings and vegetation | OSM extracts acquired 26 December 2026 | Incomplete footprints and tags. Closed building ways and assembled multipolygon relations are included. Heights, roofs, facades and tree shapes may be inferred. |
| Tunnel systems | Original geometry with BBT references | Representative rails, lining, slabs, walkways, cables, power, drainage, fire-water, lights, doors, passages, service tube, shafts, niches and access openings. |

**Tunnel heights and equipment are illustrative.** The rail profile approaches the published 790 m summit. Its original 600–790–745 m interpolation now blends over the outer two kilometres into terrain-derived portal levels (about 611 m north and 777 m south), making the entrances accessible from the landscape. End levels, interpolation and the 2.3 m rail-to-axis offset are modeling assumptions. Cross-passages repeat on a representative 333 m pattern; shafts occur every third section. The app supplies no engineering depth, cover or gradient measurements. The published 55 km project length differs from the mapped polyline endpoints.

Junctions use clipped lining and fitting meshes, joined floor approaches and open passage doors. End faces close the rim where a larger branch meets a smaller gallery. Portal collars and terrain openings expose the entrances; two explicitly illustrative links connect the Saxen and Padaster logistics routes to the rest of the model.

A complete inventory of actual pipes, openings and installed equipment requires authorized BIM files, verified vertical alignment and equipment schedules. Accurate individual house facades require licensed photogrammetry or local building models. Procedural geometry cannot replace those sources.

See [reuse terms](public/data/NOTICE.md), [world manifest](public/data/world/manifest.json), [terrain provenance](public/data/terrain.json), and [mapped tube GeoJSON](public/data/osm-main-tubes.geojson). OSM derivatives retain ODbL 1.0; imagery and elevation retain separate licenses. This independent educational app is not affiliated with BBT SE.

## Verify

```sh
npm test
npm run build
npm run test:browser
```

The browser suite uses the actual `docs/` build at `/brennerbase/`, plus an isolated WebGL test that checks retained terrain pixels and index-buffer allocations through repeated neighboring tile evictions. It covers free flight, pointer lock, route traversal, streamed scenery, houses/trees, every technical system, sharing, retries, stale requests, graphics fallback, phone controls and automated accessibility checks. Unit tests also cover delayed imagery, altitude-dependent detail, stable LOD buffers, retention near selection boundaries and instance-buffer disposal.

Install Playwright browsers for the local Windows workspace when needed:

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD\.cache\browsers"
npx playwright install chromium firefox webkit
```

With `npm start` running, `node scripts/check-world.mjs` produces screenshots and rendering statistics. `node scripts/check-browsers.mjs` checks Firefox and WebKit; an optional `firefox` or `webkit` argument selects one engine. Reports go to ignored `.cache/`. Software rendering and viewport emulation do not establish hardware frame rates or actual Safari/iOS compatibility. Firefox's test process alone disables its content sandbox to enable local software WebGL.

## Reproduce the data

Prepared assets ship with the project. Network-dependent regeneration is separate:

```sh
npm run data:fetch
npm run data:prepare
```

To refresh only open-world assets from existing route/regional metadata, run `npm run data:world`. This prepares native Copernicus windows, downloads the CC BY 4.0 `s2cloudless` WMS layer and OSM corridor strips, and creates the route transparency mask.

Raw inputs are cached under ignored `data/raw/`; imagery already in `public/data/world/` is reused. Intentionally replace those inputs when refreshing, review source dates and attribution, then run tests and rebuild. Do not release partial regenerated datasets after an acquisition failure.

World coordinates are kilometres (+x east, +z south, +y up), with EPSG:32632 origin recorded in the manifest. Context coordinates are local metres. Elevation files are little-endian uint16, north-to-south rows. Per-cell imagery uses geographic corner UV interpolation. Legacy six-area context extracts remain distributed for provenance and regression checks, but the world renderer uses `data/world/`.

## GitHub Pages

1. Commit and push source files **and the entire `docs/` folder**.
2. In repository **Settings → Pages**, choose **Deploy from a branch**.
3. Select your branch and **/docs**, then save.

GitHub serves the included files; `.nojekyll` skips Jekyll processing. The `/docs` name is not part of the public URL. Relative asset URLs work under a repository name or custom domain; shared state uses the hash and needs no rewrites.

After edits, run `npm run build` and `npm run test:browser`, then include regenerated `docs/` alongside source changes. Edit `src/`, `index.html` and `public/`; the build replaces `docs/`. Put extra static files such as a future `CNAME` in `public/`. `dist/`, caches and raw downloads are not needed for publication.
