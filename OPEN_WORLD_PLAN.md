# Brenner open-world rebuild

## Intended experience

Open directly into the Alpine valley, with the landscape filling the browser. Fly in the direction the camera faces, including diving and climbing. Mouse movement changes the bird's heading; W/S controls travel, A/D strafes, Q/E changes height, Shift boosts, and releasing inputs brakes smoothly. No orbit pivot is required. The same camera can travel from mountain scale into an underground tube. The terrain becomes translucent around the tunnel; buildings, trees, roads and engineering remain in their geographic context.

This changes the interaction and rendering architecture, rather than adding another atlas mode. The repository continues to ship a ready-to-serve `docs/` folder. No hosted backend, credentials, or deployment is required.

## Work sequence and acceptance checks

1. **Flight controller:** camera-relative 3D movement, drag and pointer-lock mouse look, acceleration/deceleration, adjustable travel speed, boost, pause, route following and touch controls. Look up and fly: height must increase without pressing a vertical key. No orbit or target snapping while flying. Pause on blur, hidden tab, dialog and Escape.
2. **World presentation:** viewport-filling scene, atmospheric sky and horizon, compact flight HUD, route minimap, collapsible map/inspector, accessible controls and persistent data attribution. Opening information must stop motion and preserve the camera.
3. **Continuous geography:** prepare native-source Copernicus elevation into bounded streaming tiles over the full landscape; drape licensed satellite imagery; expand OSM building, road, tree and woodland coverage through the corridor. Cache inputs and publish reproducible manifests. Runtime fetches stay local. Keep a low-resolution terrain fallback until detailed tiles arrive; bound memory and abort stale requests.
4. **Physical appearance:** terrain texture and lighting, more natural tree silhouettes, building materials and roof forms, complete tube shells that can be entered, adaptive outside cutaways, concrete/metal surface detail, lights, rails, sleepers, cable trays, drains, fire-water pipes, doors, shafts and access geometry. Select a buried component without losing its depth cues.
5. **Verification and delivery:** inspect desktop and phone screenshots, manually fly/look/descend, traverse the corridor, inspect representative systems and houses, test missing tiles and repeated travel, run relevant unit/browser/accessibility checks, record measured rendering costs, rebuild `docs/`.

## Data decisions

| Layer | Implementation source | Limits |
| --- | --- | --- |
| Terrain geometry | [Copernicus GLO-30 AWS](https://registry.opendata.aws/copernicus-dem/), native COG windows, about 30 m source spacing | Surface model includes vegetation and buildings; not centimetre-scale ground survey |
| Landscape imagery | [EOxCloudless 2016](https://cloudless.eox.at/license-non-commercial), modified Sentinel data 2016/2017, CC BY 4.0 | Historical satellite imagery; cannot resolve individual facades or current construction |
| Buildings, roads, woodland, individual trees | [OpenStreetMap](https://www.openstreetmap.org/copyright), prepared corridor extracts, ODbL | Footprints and tags are incomplete; heights and roof/facade details may be inferred |
| Main tube horizontal routes | Existing connected OSM ways | Community mapping, not an engineering survey |
| Underground equipment | Existing original geometry, expanded materials and continuous interiors, with [BBT project references](https://www.bbt-se.com/en/brenner-base-tunnel/project-overview/) | All equipment positions and the estimated vertical profile remain explicitly illustrative |

EOX's current license page distinguishes the CC BY 4.0 2016 layer from the non-commercial 2018–2025 layers. Use only the former for this release. Include its required linked attribution near the rendered imagery and in the data notice.

## Beyond public-data reconstruction

A truly complete, realistic asset inventory still requires authorized IFC/BIM files, verified tunnel vertical alignment, surveyed portal positions, and engineering equipment schedules. Accurate individual house facades require suitably licensed photogrammetry or local building models. These are data requirements, not something procedural geometry can certify. Design the loaders so those assets can replace illustrations later, but do not claim this release depicts every actual installed pipe or every real building detail.

## Completion record

All five implementation stages have been carried through for the public-data version:

1. **Flight:** camera-relative pitch/heading movement, acceleration/braking, pointer lock, boost, keyboard look, touch controls and route following are implemented. Browser checks cover turning in place, climbing/diving, stopping and mouse release.
2. **Presentation:** the world fills the viewport, with sky/fog, flight instruments, a route minimap and temporary map/inspector. Desktop and 390 px phone layouts have been exercised in the browser.
3. **Geography:** 162 native-source terrain/imagery cells cover 36 × 72 km. The prepared corridor contains 75,780 building footprints and 17,299 mapped tree records. At most 16 terrain and 16 scenery cells stay loaded; retry, stale-request and boundary continuity checks pass.
4. **Appearance:** satellite terrain, procedural houses with adaptive facades, canopy supports/foundations, layered trees, shadows, complete interiors and 15 technical systems are implemented. Ground reveal also follows oblique sight lines to the tubes. Underground sections preserve smooth surface normals along the mapped curves.
5. **Delivery:** the ready-to-serve `docs/` folder is about 118 MB. Regression tests cover the sloping tunnel profile and chunk joins, bounded wheel input, frame-rate-independent travel, multipolygon assembly, forest clearings and courtyard roofs. Current browser results are recorded in [RELEASE.md](RELEASE.md).

The follow-up fixes replace constant tunnel height with a clearly labeled estimated profile, expand scenery to all 16 streamed cells, include OSM forest/building relations, and replace the old 2,200-tree cap with spatially batched canopy LOD. Flight remains fast near the ground; C enables precise slow movement. Wheel motion translates the camera smoothly with bounded steps.

The remaining fidelity work is data dependent: authorized tunnel BIM and surveyed vertical alignment, licensed detailed house models/photogrammetry, higher-resolution ground data and asset optimization on real devices. Dense cell construction can still hitch. This version is a working free-flight public-data reconstruction; passing tests do not establish AAA photorealism or as-built accuracy.
## Underground network update — 0.6

- [x] Import named OSM access, rescue, bypass and logistics geometry; retain original geographic lines and way IDs.
- [x] Model terrain-anchored portal floors and continuous illustrative terminal connections.
- [x] Add Innsbruck, St. Jodok and Trens emergency stops, with central galleries, escape links and exhaust passages.
- [x] Render the lateral network in the existing world with automatic cutaways, bounded nearby detail, appropriate interior flight speed and terrain transparency.
- [x] Add named network selection, interior entry, minimap routes, labels, inspection and shared-view restoration.

Exact vertical profiles, cavern engineering, temporary workings and a complete equipment inventory still require authorized engineering data. The public model distinguishes mapped plan alignments from illustrative geometry; it does not claim complete BIM coverage.

## Flight and streaming repair — 0.6.1

- [x] Raise default outdoor flight to 600–1,200 m/s, with 4× boost, faster acceleration/braking and explicit precision movement.
- [x] Preserve elapsed flight time across slow frames and key releases between frames; retain pause-on-blur, hidden-tab and dialog behavior.
- [x] Separate imagery from scenery loading so an image failure cannot suppress a cell’s trees and buildings.
- [x] Retry failed terrain, imagery, scenery and manifest requests automatically with bounded backoff, reconnect recovery and stale-request cancellation.
- [x] Keep the 3D drawing buffer within three million pixels on large displays while retaining native-resolution HTML controls.

Regression coverage includes one-frame-per-second movement, between-frame key presses, boost/precision behavior, idle retries and simulated failures at the reported Fortezza camera position. See [RELEASE.md](RELEASE.md) for completed browser checks and delivery verification.
