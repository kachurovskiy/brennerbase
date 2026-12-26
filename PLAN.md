**Current implementation: free-flight open world (v0.5).** The original atlas plan below is retained as research history. Its orbit camera, isolated scenery areas and separate modes have been superseded by camera-relative bird flight, continuous terrain/imagery streaming, full tunnel interiors and adaptive transparency. See [the open-world plan](OPEN_WORLD_PLAN.md), [README](README.md) and [release notes](RELEASE.md) for current behavior and validation.

**Brenner Base Tunnel browser visualization — proposed implementation plan**

Research date: 26 December 2026. This is a plan for a public educational visualization built with TypeScript, HTML, and CSS and deployed to GitHub Pages. The workspace was empty when inspected. Dataset listings and documentation were checked; the geospatial files have not yet been downloaded or validated.

**Recommended direction.** Build an interactive Alpine terrain model with a movable cutaway, a selectable tunnel network, and a linked elevation profile. Use Vite, TypeScript, and Three.js, with normal HTML controls over the canvas. Prepare the geospatial assets before deployment and serve them as static files. Start with a bounded region around Innsbruck, Brenner/Brennero, and Fortezza/Franzensfeste, including the Tulfes connection. This gives us control over the presentation and avoids a runtime dependency on a terrain service.

The intended first impression is a carefully lit relief model in a museum: recognizable mountains, a few useful place labels, and a clear way to reveal what lies underneath. Assume a general audience, desktop and mobile support, English UI initially, and German/Italian place names. Keep text in a translation dictionary from the start.

**What the visitor can do.**

1. Orient themselves in an oblique overview, with Innsbruck and Fortezza visible and the national border marked.
2. Switch between Surface, Cutaway, and Tunnel Network views. Move a vertical cut plane through the terrain; retain tunnel geometry on the revealed side. An optional X-ray mode can show the network through the surface.
3. Select a tunnel, portal, access point, or emergency stop to see a short explanation, source, and available measurements.
4. Move along a longitudinal profile and see the matching location in 3D. Show ground and tunnel elevation together where the underlying heights are sufficiently documented.
5. Compare the new alignment with the existing mountain railway using independently selectable layers.
6. Follow a short guided tour with explicit next/back controls. Share the current view through a URL fragment.

Construction history is a subsequent feature: dated snapshots with discrete milestones, added only when reliable section-level data exists. A timeline must distinguish excavation, lining, railway fit-out, and operation rather than calling every completed excavation an operating railway.

**Data acquisition and priorities.** Public terrain data is readily discoverable. The critical uncertainty is the tunnel's full horizontal and vertical alignment: the research found useful official publications but did not establish a publicly downloadable engineering model or current public geometry API.

| Layer | Source and what was verified | Acquisition and intended use |
| --- | --- | --- |
| Tunnel route and network | BBT SE publishes an official [route plan PDF](https://www.bbt-se.com/fileadmin/userdaten/BBT_SE/MEDIEN/Broschueren/Depilant_Pdf/Web_BBT_Folder_Trassenplan.pdf), including routes, access points, emergency stops, and construction lots. | Use as the primary visual reference. Seek a simplified centerline export with height/profile and coordinate metadata from BBT SE. If a georeferenced plan is available, import it in QGIS; otherwise check whether reuse terms cover digitization before deriving geometry. |
| Tunnel characteristics | The [official project overview](https://www.bbt-se.com/en/brenner-base-tunnel/project-overview/) describes the two main tubes, lower exploratory/service tunnel, access tunnels, and emergency stops. | Build a compact, sourced feature catalogue. Preserve the distinction between the 55 km base tunnel and the 64 km underground connection incorporating the existing bypass. |
| Cross-border terrain for the first version | [Copernicus GLO-30 on AWS](https://registry.opendata.aws/copernicus-dem/) offers roughly 30 m elevation data as Cloud Optimized GeoTIFFs, without an AWS account. It is a surface model, including vegetation and structures. | Download only intersecting tiles, clip to our region, and create several mesh resolutions. The AWS listing describes the 2021 release; record the actual release and acquisition dates. This is the simplest consistent starting dataset across both countries. |
| Detailed Austrian terrain | [Tirol's elevation dataset](https://www.data.gv.at/datasets/0454f5f3-1d8c-464e-847d-541901eb021a) lists DGM/DOM WCS access at 50 cm and 5 m. The [Land Tirol laser-scan page](https://www.tirol.gv.at/sicherheit/geoinformation/geodaten-tiris/laserscandaten/) explains its services and mixed survey years. | Evaluate the 5 m bare-earth DGM for later close-up areas. Confirm the selected resource's license, height datum, coverage, and service response before ingestion. Avoid downloading the full-resolution statewide model. |
| Detailed Italian terrain | [South Tyrol DTM 2.5 m](https://data.civis.bz.it/de/dataset/modello-digitale-del-terreno-dtm-25m) lists WCS/WMS resources and a CC0 dataset license. | Retrieve elevation samples through WCS, inspect the technical metadata, and resample to our display resolutions. WMS rendered images alone do not provide the numeric terrain mesh. |
| Existing railway, towns, roads, waterways, border; candidate tunnel centerlines | OpenStreetMap extracts are available from Geofabrik for [Austria](https://download.geofabrik.de/europe/austria.html) and [north-eastern Italy](https://download.geofabrik.de/europe/italy/nord-est.html). Specific BBT feature completeness has not been checked. | Clip extracts to the region and retain only useful features. Audit BBT-related ways against the official plan before using them. OSM is a candidate horizontal alignment fallback; tunnel height and completeness must be checked separately. |
| Project status and explanatory media | The [BBT media centre](https://www.bbt-se.com/en/newsroom/media-centre/) lists brochures, diagrams, photos, and a project-status graphic dated 24 November 2026. | Curate small dated JSON snapshots and a few optimized images. Link to the supporting publication. Do not infer exact chainage from a schematic status drawing or assume the page is a live API. |

**Geometry fallback.** First investigate an official export, then audit OSM, then consider permission-compatible digitization of published plans. If no reliable vertical profile is available, render the route as explicitly approximate and offer an illustrative tunnel arrangement in the detail view. Interpolate only between documented height anchors and identify the interpolated sections. Unknown heights remain unknown in measurements. Do not manufacture a constant-depth tunnel by subtracting an arbitrary distance from the mountain surface.

For potential BBT correspondence, request simplified east/west/service centerlines, portals, major junctions and access tunnels, a chainage-height table, the horizontal and vertical reference systems, update date, expected accuracy, and permission to redistribute simplified browser assets. This is a proposed acquisition step; no message has been sent.

**Data handling that protects visual accuracy.**

- Keep horizontal geometry, height profiles, and construction state separate. Each needs its own source, date, and quality description.
- Use WGS84 longitude/latitude for 2D GeoJSON interchange. Store elevations in explicitly documented profile records rather than silently putting national sea-level heights into a GeoJSON altitude field.
- Reproject offline to one metric system, such as WGS84 / UTM zone 32N, and subtract a fixed local origin for Three.js coordinates. Document axis mapping and units. Treat the result as a regional projected model.
- Normalize vertical datums before computing depth. Copernicus uses EGM2008; regional and engineering datasets need their own metadata checked. A horizontal reprojection alone does not align heights. See the [Copernicus specifications](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM).
- Preserve source chainage and its origin/direction. Keep geometric distance along a sampled polyline distinct from official railway chainage.
- Derive the profile and 3D centerline from the same canonical alignment. Sample terrain from the analysis raster, not from a simplified display mesh. Validate joins, datum transitions, portal elevations, and missing values.
- Distinguish depth to rail/centerline from rock cover above the tunnel crown. Calculate the latter only when the relevant section dimensions and height reference are known.
- Record quality as surveyed/official, mapped, digitized, or illustrative. Allow separate quality for horizontal and vertical coordinates. Avoid numeric uncertainty claims unsupported by the source.
- Generated cross-passages or parallel tube offsets are schematic unless actual geometry exists. Keep them out of geographic measurements and label their representation.

**Licenses and attribution.** Store per-source terms and attribution alongside the assets; do not put every dataset under the application's code license. The [OSM license](https://www.openstreetmap.org/copyright) requires attribution and governs redistribution of derived databases. Retain the applicable ODbL notice and provide the distributed OSM-derived data as required. Keeping files separate makes provenance clearer but does not by itself settle license obligations.

BBT's media centre permits specified uses with attribution and gives additional editorial-use conditions for media. Check the particular asset and author credit. Those terms do not establish that an unpublished engineering model is open data. Copernicus has its own [license and citation requirements](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM), including wording for modified data; carry the applicable notices into the credits. Verify Tirol resource terms during acquisition. Preserve South Tyrol provenance even for CC0 data.

Use local vector extracts to draw our own context layers. Do not bulk-download the standard OSM map tiles into textures: the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) prohibits bulk downloading. The default terrain appearance can be generated from elevation, with no aerial imagery dependency. Licensed orthophotography can be evaluated later as an optional layer.

**Renderer choice.**

| Option | Best fit | Decision for this app |
| --- | --- | --- |
| Three.js | A bounded landscape, custom cutaways, tunnel detail, and a strongly designed presentation. We implement terrain tiling/LOD and geographic transforms. | Recommended. The [renderer](https://threejs.org/docs/pages/WebGLRenderer) supports WebGL2 and clipping; [GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html) supports compressed asset formats. |
| CesiumJS | Large-area navigation and streamed geospatial terrain. It provides [terrain handling](https://cesium.com/learn/cesiumjs-learn/cesiumjs-terrain/) and [globe translucency](https://cesium.com/learn/cesiumjs/ref-doc/GlobeTranslucency.html). | Reconsider if zooming continuously from Europe into individual sites becomes central. Hosted terrain adds provider terms and tokens; supplying our own terrain entails a tiling pipeline. |
| MapLibre GL JS | A map-led interface with terrain and custom 3D overlays, as supported by its [project documentation](https://maplibre.org/projects/gl-js/). | Useful if a conventional map becomes the primary experience. A tunnel cutaway would still need custom rendering work. |

Use one primary 3D engine in the first release. A small SVG locator map can provide regional context without another interactive map stack. Keep the rendering interface separate from canonical data so a later engine change does not require reacquiring the source material.

**Static architecture.**

```mermaid
flowchart LR
  A[Official plans and profiles] --> D[Offline preparation and validation]
  B[Elevation rasters] --> D
  C[OSM extracts] --> D
  D --> E[Versioned meshes, vectors, profiles and source manifest]
  E --> F[Vite production build]
  G[TypeScript, HTML and CSS] --> F
  F --> H[GitHub Pages]
  H --> I[Browser: Three.js scene and HTML interface]
```

Use QGIS to inspect and, where permitted, digitize source material. Turn repeatable transforms into GDAL/OGR processing steps and a TypeScript asset-export script. Keep the browser runtime entirely TypeScript/HTML/CSS. Downloading and processing raster sources is a development task, not work each visitor repeats.

Proposed project organization:

```text
src/
  main.ts
  scene/           terrain, tunnels, cutaway, camera, picking, labels
  ui/              HTML panels, controls, profile, tour, localization
  data/            manifest loading, types, feature lookup
  state/           selection, layers, view mode, URL serialization
scripts/
  data/            documented acquisition, transforms, validation, export
data/
  manifests/       source URLs, dates, licenses, transforms, versions
  curated/         reviewed features, profiles, story and progress records
  raw/             ignored local source downloads
public/
  data/            optimized, redistributable runtime assets only
  images/          poster and curated media
```

Every feature should have a stable ID, localized name, kind, source references, and a geometry-quality description. Keep optional lot IDs and snapshot-based status. Runtime assets should refer to a versioned manifest containing bounds, local origin, horizontal/vertical reference information, mesh levels, file sizes, source IDs, and revision.

Build terrain chunks as glTF/GLB with mesh compression where it helps measured transfer time. Begin with a coarse overview mesh, then load finer visible chunks on demand. Carry matching edge samples or skirts to prevent cracks. Store route centerlines compactly and generate appropriate line/tube detail per zoom level; avoid an enormous fully detailed tunnel mesh on first load.

**Visual direction and interaction details.** Use a dark blue-gray background (`#101923`), muted slate/stone terrain, warm off-white text (`#F2F0E9`), cyan main tubes (`#65DCE5`), amber access routes (`#F1B66A`), and violet exploratory/service tunnel (`#B4A0ED`). These are initial art-direction values, not yet contrast-tested. Keep the existing railway neutral and support every color distinction with a label or line style.

The terrain should have soft directional lighting, restrained elevation tinting, and sparse contours. Keep decorative effects modest. Choose a camera angle that explains the route immediately, then give visitors an obvious reset-view button. Start at true vertical scale; if exaggeration is offered, show the multiplier prominently and apply it consistently to all geometry while retaining real values in measurements.

On desktop, let the scene occupy most of the viewport, with a compact layer/tour panel on the left, a selection card on the right, and an expandable profile along the bottom. On mobile, use a small top control strip and a bottom sheet with a clear close/collapse action. Keep credits visible and ensure panels do not obscure the selected feature. Avoid displaying many floating labels at once: prioritize endpoints, selection, and nearby features.

At overview scale, geographically sized tubes are too small to read. Draw a visible route stroke at a minimum screen width, while retaining true centerline positions. Transition to actual section sizes in close-up where dimensions are documented. Offer a separately labeled schematic arrangement if tube separation needs exaggeration. Do not silently move centerlines apart in the geographic view.

For the cutaway, clip terrain materials independently from tunnel materials. A clipped heightfield is an open sheet: create terrain side walls and a bottom, and implement a filled cut surface with generated geometry or a validated stencil-cap approach. Prove this in the first rendering spike. Use neutral cut-face material; geological bands would need actual subsurface data. Keep X-ray as an optional mode with explicit occluded-line styling, because transparency sorting and overlapping tubes can be confusing.

Render the profile with SVG/HTML for crisp labels and accessible controls. Selection must work by touch and keyboard as well as hover. Honor reduced motion, offer pause/skip on guided movement, and provide an HTML feature list and static poster when WebGL2 is unavailable. The page title, introduction, and source links should exist before the canvas loads.

**Performance and hosting.** These are proposed budgets to measure during the prototype, not observed results:

| Metric | Initial target |
| --- | --- |
| First useful 3D view | About 5 MB or less transferred, including the initial mesh and application code |
| Total normal first visit | Under 15 MB, with optional detail deferred |
| Published asset set | Preferably under 100 MB |
| Interaction | 30 fps on a representative mid-range phone; aim for 60 fps on a laptop |
| Coarse scene | Approximately 100k–250k visible triangles as an initial ceiling, then profile actual GPU cost |

Cap device pixel ratio, pause rendering when hidden, and render on demand when the camera and interface are idle. Batch repeated geometry, reduce label updates, and cancel obsolete detail requests. Measure decoded memory as well as download size. Tune geometry and postprocessing against named test devices before committing final budgets.

Build locally into `docs/` and commit the complete generated folder. Configure GitHub Pages to deploy from the branch's `/docs` directory. Include `.nojekyll` to skip Jekyll processing. Vite uses relative asset URLs, and shared-view state stays in the URL fragment. No custom Actions workflow or build on GitHub is required. See [GitHub's branch publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

GitHub documents a 1 GB published-site maximum and a soft 100 GB monthly bandwidth limit in its [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). Our budgets should leave ample space, but even a 10 MB visit consumes roughly 100 GB over 10,000 uncached visits. Track transfer size and revisit asset hosting if traffic warrants it. The baseline uses no runtime secrets, server endpoints, GIS queries, or paid map service. Ordinary deploys consume prepared assets; heavyweight GIS processing should be a separate reproducible step.

**Implementation sequence and exit criteria.**

1. **Data feasibility and rendering spike.** Download a small terrain sample, audit candidate alignment coverage, establish the height-data situation, and record reuse terms. Demonstrate one real terrain chunk, a sourced or labeled illustrative route segment, a filled cutaway, and picking in a temporary Three.js scene. Exit when the visual approach works on a phone and the data limitations are explicit.
2. **End-to-end first release.** Cover the whole corridor with coarse terrain, the best supported route representation, key named features, Surface/Cutaway/Network modes, a legend, credits, and shareable view state. Add a profile only to the extent supported by available height data. Exit when a production build works under the GitHub project subpath with no runtime data-provider dependency.
3. **Visual and interaction polish.** Add chunked detail, readable labels, existing-railway comparison, the guided tour, mobile sheets, keyboard support, reduced-motion behavior, and fallback content. Exit when the agreed device and transfer budgets are met and selection stays consistent between the scene, profile, and feature list.
4. **Richer project information.** Add verified construction snapshots, site photographs, and selected portal/site detail. Consider geology only after locating suitable licensed subsurface data. Keep exact engineering detail dependent on the source quality actually obtained.

Before a release, validate the coordinate transformation against several known reference points; check route joins, height units/datums, and terrain seams; and review approximate features against their labels. Browser checks should cover Chrome, Firefox, Safari/iOS, a real Android device, touch/keyboard selection, resize, context loss, a failed asset request, and the published subpath. Automate only meaningful data invariants and a few end-to-end flows such as selection/profile synchronization and URL restoration.

**First concrete milestone.** A complete corridor overview with real terrain, an honestly sourced route, and a satisfying cutaway is the right initial deliverable. The immediate prerequisite is a small data-and-rendering spike that resolves alignment availability, vertical references, and cut-face rendering before substantial UI work.

**Local release status, 26 December 2026.** The corridor atlas and two detail modes are implemented. The app combines Copernicus elevation with connected OSM main-tube alignments, 2,260 mapped building footprints, 594 mapped tree locations, and illustrative woodland/tree/building geometry around six places. The tunnel anatomy has 15 inspectable systems with physical openings, shell controls, visibility/isolation, interior cameras, and shareable selections. OSM acquisition succeeded after identifying a rejected default request User-Agent; the earlier acquisition limitation no longer applies. Engineering heights, a complete asset inventory, and as-built models remain unavailable. The user authorized clearly labeled illustrative detail and requested that the release remain local. See [README.md](README.md) for running, verification, data reproduction, and deployment instructions.
