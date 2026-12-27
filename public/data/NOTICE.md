# Brenner Atlas data notices

## OpenStreetMap

© OpenStreetMap contributors. The OSM-derived databases in `route.json`, `osm-main-tubes.geojson`, `osm-network.geojson`, `world/*.json` and legacy `context/*.json` are made available under the [Open Data Commons Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [OSM copyright and attribution](https://www.openstreetmap.org/copyright).

Extracts were acquired through Overpass on 26 December 2026. Source timestamps, coverage and file names are recorded in [the world manifest](world/manifest.json). The prepared corridor contains 75,780 building footprints and 17,299 mapped tree records, plus road/rail/water linework and woodland polygons. Forest polygon and road counts are cell records, not counts of unique forests or roads. Features do not cover every outer mountain tile. Closed building ways and assembled forest/building multipolygon relations are included. Inner rings preserve forest clearings and building courtyards; incomplete unclosed rings are omitted rather than completed with invented edges.

Modifications include projection to EPSG:32632/local coordinates, clipping/filtering, building-height interpretation and removal of unused tags. Context coordinates are metres relative to recorded cell centers, x east and z south. Route/world coordinates are kilometres relative to the origin in `terrain.json`. Source OSM identifiers are retained. Prepared databases are distributed here with preparation scripts in the repository.

Tagged storeys are converted using 3 m per storey. Untagged buildings default to 8 m, garages/sheds to 3 m and roof canopies to 4 m. Tags are incomplete. Roofs, facades, vegetation shapes and extra woodland tree positions are original procedural illustrations, not photogrammetry or surveyed individual objects. Woodland positions are sampled approximately every 14 m, with jitter in forest interiors, while avoiding mapped roads, building footprints and polygon clearings. Distant woodland uses a subset of enlarged canopy silhouettes; these resolve to individual silhouettes and then solid trees nearby. Mapped tree counts describe source records. Legacy six-area extracts remain in `context/` but are not the current runtime scenery source.

ODbL applies to the OSM-derived database; it does not relicense separate elevation, imagery or application code.

## Copernicus elevation

Produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.

[Source and license](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) · [AWS access](https://registry.opendata.aws/copernicus-dem/)

`terrain.bin`, `world/*.bin` elevation cells and legacy `context/*.bin` are bilinearly resampled, whole-metre, little-endian uint16 derivatives of the AWS 2021 GLO-30 release, N46/E011 and N47/E011. Heights reference EGM2008 (EPSG:3855). The 162 world cells cover 36 × 72 km, each 4 km square with a 129 × 129 grid and 31.25 m sample spacing. Source spacing is approximately 30 m. The regional fallback samples at approximately 182 m; legacy context files use 21.875 m display spacing. Resampling adds no measured resolution.

The renderer blends the outer 150 m of world terrain cells to the common regional grid and uses lower triangle densities farther away. This is a surface model including vegetation/buildings, not bare-earth survey. The static terrain poster derives from this elevation and the OSM route.

`world/tunnel-mask.bin` is a separate uint8 distance field derived from the OSM route, not an elevation file. It controls illustrative transparency and does not encode geology, engineering depth or rock cover.

## EOxCloudless imagery

[EOxCloudless](https://cloudless.eox.at) by [EOX IT Services GmbH](https://eox.at) (Contains modified Copernicus Sentinel data 2016 & 2017).

Distributed `world/*.jpg` files use the **2016** EOxCloudless mosaic, provided under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). See [EOX's license distinction between mosaic editions](https://cloudless.eox.at/license-non-commercial) and [usage documentation](https://cloudless.eox.at/documentation/usage).

Acquired through `https://tiles.maps.eox.at/wms`, layer `s2cloudless`, in EPSG:4326. Modifications: geographic cropping, resampling, JPEG encoding and corner-based texture mapping onto the projected terrain. This is historical imagery, not the current construction state. The non-commercial 2018–2025 mosaics are not used. Preserve linked EOX attribution when redistributing imagery.

## Illustrative engineering

### Access routes and emergency stops (0.6)

`route.json` includes a `network` object: 16 lateral/connecting paths and three emergency stops. The four principal accesses (Ampass, Ahrental, Wolf and Mules), Tulfes rescue tunnel, two northern rail connections, Inn Valley bypass, Trens access, Saxener/Padaster/Wolf logistics routes and Aica service approach use named OSM ways. The St. Jodok crossover curve and two short Saxen/Padaster connecting galleries are illustrative. The latter make the model traversable and do not claim surveyed or mapped connections; they carry no source way IDs. Original geographic source lines and way IDs are distributed in [osm-network.geojson](osm-network.geojson), under ODbL 1.0; retain OpenStreetMap attribution. No live map service is used in the browser.

Mapped plan coordinates are distinct from modeled elevations. Portal floors are anchored to the prepared terrain cells; underground endpoints meet the model's existing bores. Intermediate elevations are linearly interpolated, with a smooth illustrative 14 m arch on the western bypass connection to separate its crossing with the east connection. The `terminalLinksM` field records the length of each added terminal link, including the approximately 173 m Ahrental link. These links close gaps between source lines and this model; they are not surveyed connections. Bore radii, lining, road decks, rails, pipes, lighting and cabinets are illustrative.

The emergency stops are **Innsbruck (below Igls/Patsch), St. Jodok and Trens**. These are evacuation facilities, not passenger stations. Innsbruck and St. Jodok positions are approximate references to the [BBT route plan](https://www.bbt-se.com/fileadmin/userdaten/BBT_SE/MEDIEN/Broschueren/Depilant_Pdf/Web_BBT_Folder_Trassenplan.pdf); Trens uses the midpoint of OSM way 420549818 projected to the modeled main alignment. The [BBT safety brochure, page 21](https://www.bbt-se.com/fileadmin/userdaten/BBT_SE/MEDIEN/Broschueren/WebDE-ALLGEMEINEBROSCHURE.pdf#page=21) describes approximately 500 m stops with 90 m escape-link spacing, exhaust links offset by 45 m, and a divided central gallery. Those principles inform the model; exact cavern cross-sections, junctions and equipment are unavailable.

The [H33 description](https://www.bbt-se.com/en/project-progress/project-progress/lot-h33-tulfes-pfons/) identifies the Tulfes rescue and bypass connections; [H61](https://www.bbt-se.com/en/project-progress/project-progress/lot-h61-mules/) documents the Trens stop and access. The network is not an exhaustive construction or as-built inventory. It omits unrecorded temporary workings and does not claim that all illustrative fittings have been installed.

Horizontal main-tube routes are community-mapped, not certified engineering alignments. The illustrative rail profile uses a 600–790–745 m base interpolation, with smooth two-kilometre end transitions to terrain-derived portal levels of approximately 611 m north and 777 m south. Portal levels average the prepared terrain at the two main-tube ends and are stored in `portalElevationsM`. The 790 m summit references [BBT SE's published overview](https://www.bbt-se.com/en/brenner-base-tunnel/project-overview/) and the altitude diagram on page 10 of its [general brochure](https://www.bbt-se.com/fileadmin/userdaten/BBT_SE/MEDIEN/Broschueren/BBTEN.pdf). Portal levels, interpolation, summit position on the mapped route and the 2.3 m rail-to-axis offset are modeling assumptions. They do not supply a verified vertical profile or an engineering-to-EGM2008 datum conversion. Legacy branch sketches and the lower main service-tunnel line are schematic; the lateral network uses the mapped sources described above. Short terminal approaches and floor ramps are adjusted in the renderer to meet parent galleries. Displayed heights are not measured tunnel cover, depth, gradient or surveyed geometry.

Repeated underground sections are original educational illustrations following the mapped horizontal corridor. Cross-passages repeat every 333 m; shafts repeat every third section (999 m). Junctions, niches, doors, pipes, cables, fixtures and equipment are representative rather than an inventory of installed objects. Automatic roof cutaways, translucent ground and the dark underground backdrop are presentation aids, not physical ground or rock models.

General dimensions and functions reference [BBT SE's overview](https://www.bbt-se.com/en/brenner-base-tunnel/project-overview/), [service-tunnel information](https://www.bbt-se.com/en/brenner-base-tunnel/project-overview/servicetunnel/), and its [18 December 2026 update](https://www.bbt-se.com/en/newsroom/detail/bbt-exhibition-at-innsbruck-central-station-from-exploratory-tunnel-to-service-tunnel/). BBT photographs, logos and engineering drawings are not redistributed. The independent app is not affiliated with BBT SE.
