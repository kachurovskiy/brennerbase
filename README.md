# Brenner Atlas

A static TypeScript/HTML atlas of the Brenner Base Tunnel, built with Vite and Three.js. **The ready-to-serve GitHub Pages site is in `docs/`.** Commit that folder with the source files. No custom GitHub Actions workflow or build on GitHub is required. No public deployment has been created.

Explore one continuous 3D world. The same perspective camera takes you from the Alpine corridor to individual houses, trees, and illustrative underground fittings. There are no surface/network/anatomy modes or separate model windows.

- Regional terrain transitions to finer local terrain near six places. Buildings, roads, and trees stream into the same scene.
- Both mapped main tubes remain visible. Approaching them loads physical tunnel sections with 15 inspectable systems, including pipes, cables, shafts, cross-passages, and equipment. Roofs open automatically at close range; selected buried systems reveal surrounding structure through transparency.
- Terrain transparency responds to camera distance. A visibility slider allows additional adjustment. All geometry uses one consistent scale.
- Mouse, keyboard, touch gestures, route following, place shortcuts, and a feature inspector all control the same camera. Shared links restore the exact camera, selection, terrain visibility, flight speed, and direction, always paused.

At most two local surface areas and three detailed underground sections are retained. The renderer works on demand and pauses in hidden tabs. No runtime map API, API keys, analytics, external fonts, or paid service is required.

## Run

**Windows:** double-click **Start Brenner Atlas.cmd** in the project folder. It serves the included production build and opens **http://127.0.0.1:4173/brennerbase/**. Keep the launcher window open while using the app. You can also run `npm start` from the project folder.

The app must be opened through an HTTP address. Opening `docs/index.html` directly as a `file://` URL cannot load the app modules and datasets. The file displays launch instructions instead of an unstyled page. Nothing is published when running the local server.

Use Node 22.12+ in a supported LTS release.

```sh
npm ci
npm run dev
```

Open the address printed by Vite, normally **http://127.0.0.1:5173/**. The app includes an **All controls** guide. Sources, the surface profile, and the place guide remain available if 3D rendering fails.

```sh
npm run build
npm run preview
```

`npm run build` refreshes the generated `docs/` folder. For a repository-subpath preview of that exact folder, run `node scripts/serve-site.mjs` and open **http://127.0.0.1:4173/brennerbase/**.

## Navigate at any scale

| Input | Action |
| --- | --- |
| Left drag / one finger | Orbit around the current target |
| Right drag / J L I K | Look around from the current camera position |
| Wheel / pinch / zoom buttons | Move closer to or farther from the target |
| Middle drag / two fingers | Pan |
| W A S D / arrow keys | Fly horizontally; movement speed adapts to view distance |
| Q / E | Descend / ascend, including through the terrain |
| Shift | Boost movement speed |
| Double click | Approach a surface or object under the pointer |
| Space / Follow route | Start or pause continuous bird's-eye flight |
| Home / End | Frame the Innsbruck / Fortezza endpoint |
| Escape | Pause flight, or close an open information dialog |

Click the canvas first for keyboard controls. **Follow route** joins the mapped corridor and travels continuously; direction and speed are adjustable. It stops at either endpoint. Mouse/keyboard interaction takes manual control. Window focus loss, hidden tabs, and dialogs pause travel. On mobile, hold the directional and vertical buttons to move.

On phones, **Settings** expands the direction, speed, and terrain visibility controls. The landscape stays framed above the navigation panel. Selecting a feature returns to the model; tap its name above the scene to read its explanation.

**Approach tunnel** moves to the nearest underground alignment. **Look closer** frames a chosen tunnel system without leaving the world. Its source and uncertainty appear in the sidebar. Expand **Nearby buildings & trees** to search loaded surroundings by building name, OSM ID, or `tree`; clicking a visible object also inspects it. Clearing a selection restores the structure's normal appearance.

Inspected underground systems are highlighted through surrounding structures so buried pipes remain visible, while their own surfaces still occlude one another correctly. Selected buildings and trees have an outline. Terrain visibility shows **Auto** at the default setting; lower values reduce the landscape further while retaining automatic transparency near the tunnel.

The local terrain tiles blend their outer 350 m into the regional mesh. Buildings and roads follow those same triangles. Terrain is continuous between all six extracts, but actual buildings and trees are only available inside the documented local coverage. Underground sections use a 333 m representative pattern, with shafts approximately every kilometre and schematic access junctions. Their locations and equipment are illustrations, not engineering records.

## Data and accuracy

| Layer | Source | Display and limitations |
| --- | --- | --- |
| Corridor terrain | Copernicus GLO-30, AWS 2021 release | 193 × 385 grid, about 182 m spacing over 35 × 70 km |
| Local terrain | Same two source tiles, N46/E011 and N47/E011 | Six 129 × 129 grids over 2.8 km squares; 21.875 m display spacing from approximately 30 m source data |
| Main tubes | Eight connected OSM ways | Community-mapped horizontal alignments; source IDs retained |
| Surface features | OSM extracts dated 26 December 2026 | 2,260 building footprints; 594 tree records; roads, rails, water, woodland; incomplete coverage |
| Tunnel anatomy | Original representative geometry with BBT references | Educational systems and dimensions, not as-built equipment |

**This is an educational atlas, not a complete digital twin.** Terrain and mapped footprints are distinguished from illustrative geometry in the interface. An authorized engineering/BIM inventory is still required to show every actual pipe, opening, emergency facility, or installed asset. Repeated underground sections do not depict a specific construction lot or the actual installed equipment.

Tunnels use a constant illustrative 790 m level at every scale. No engineering vertical alignment or datum conversion is available, so the app provides no tunnel-depth, cover, gradient, or engineering-distance measurements. The profile samples surface height along the mapped western tube. The official 55 km project length differs from the displayed OSM polyline endpoints and is not a measurement of this drawing. Overview branch positions remain schematic.

Terrain heights are whole metres above EGM2008. Copernicus is a surface model, including vegetation/buildings, not a surveyed bare-earth model. Houses are placed on that surface and may have simplified foundations on slopes. Detail tiles cannot resolve individual curbs, rocks, or accurately geolocated portal structures. OSM building ways are included; multipolygon relations are not yet assembled. Tree species, canopies, and forest distributions are illustrative.

See [dataset notices and reuse terms](public/data/NOTICE.md), [terrain provenance](public/data/terrain.json), [mapped tubes GeoJSON](public/data/osm-main-tubes.geojson), and [context manifest](public/data/context/manifest.json). OSM derivatives are distributed under ODbL 1.0. Copernicus elevation retains its own terms. Project facts link to BBT SE; this independent app is not affiliated with BBT SE.

## Verify

```sh
npm test
npm run build
npm run test:browser
```

Browser tests require Playwright Chromium. On this Windows workspace:

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD\.cache\browsers"
npx playwright install chromium firefox webkit
npm run test:browser
```

On CI, use `npx playwright install --with-deps chromium`. The test runner serves the production build at `/brennerbase/`, including real bundled assets. Unit checks cover coordinates, data integrity, real openings through lining, independent system visibility, and URL validation. Browser checks cover the unified scene, automatic detail, all 15 systems, six surface areas, individual houses/trees, shared close-up restoration, mouse/keyboard/touch movement, flight, failed assets/retry, stale requests, graphics fallback, and automated WCAG AA auditing.

With the local production server running, `node scripts/check-world.mjs` and `node scripts/check-browsers.mjs` produce inspection reports and screenshots in `.cache/`. Firefox's local smoke test uses software rendering with the content sandbox disabled only in the test process. Automation and viewport emulation do not establish real-phone performance or actual Safari/iOS compatibility. See [release verification](RELEASE.md) for recorded results and limits.

## Reproduce the data

Prepared assets are included. Normal builds do not download data. Regeneration is a separate, network-dependent operation:

```sh
npm run data:fetch
npm run data:prepare
```

Acquisition scripts save raw OSM extracts under ignored `data/raw/`. Context acquisition reuses cached extracts; intentionally replace those cache files when refreshing. Preparation reads native Copernicus COG windows, projects EPSG:4326 to EPSG:32632, bilinearly samples terrain, joins the mapped tube ways by shared node IDs, and produces local files. The route step first restores curated landmarks/illustrative branches, then replaces main-tube geometry with the connected mapped routes. If acquisition or joining fails, do not release partial regenerated assets.

`data:terrain`, `data:route`, and `data:context` can run separately. The last two require acquired OSM extracts. After changing route or terrain, regenerate the fallback with `node scripts/prepare-poster.mjs`. Review source dates, counts, attribution, and tests after refreshing data.

Overview coordinates are kilometres (+x east, +z south, +y up); detail coordinates are metres. Context JSON records the UTM origin and terrain format. Elevation binaries are explicit little-endian uint16, north-to-south rows. No runtime secrets are embedded in the site.

## GitHub Pages: publish the docs folder

The site is already built in `docs/`, including HTML, CSS, JavaScript, elevation files, map extracts, attribution, and `.nojekyll`. GitHub serves these files directly. The `.nojekyll` marker skips Jekyll processing. Node and npm are needed only to make changes and rebuild locally.

1. Commit and push the source files **and the entire `docs/` folder** to your GitHub repository.
2. Open **Settings → Pages**.
3. Set **Source** to **Deploy from a branch**.
4. Select your branch (normally **main**) and the **/docs** folder, then **Save**.

The site will be available at `https://<owner>.github.io/<repository>/`. The `/docs` folder name is not part of that public URL. See [GitHub's branch publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

After changing source code or prepared data, run:

```sh
npm run build
npm run test:browser
```

Commit the regenerated `docs/` files alongside those source changes and push again. The build replaces the contents of `docs/`, so edit source in `src/`, `index.html`, and `public/`. Put extra static files, such as a future `CNAME`, in `public/` so they survive a rebuild.

Asset URLs are relative, so the same folder works under different repository names, a user/organization Pages site, or a custom domain. Shared-view state uses the URL hash and needs no server rewrites. The old local `dist/` output, dependency caches, and raw acquisition data are ignored by Git; they are not needed for publishing.
