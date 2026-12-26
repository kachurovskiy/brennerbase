# Brenner Atlas data notices

## OpenStreetMap

© OpenStreetMap contributors. The OSM-derived databases in `route.json`, `osm-main-tubes.geojson`, and `context/*.json` are made available under the [Open Data Commons Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [OSM copyright and attribution](https://www.openstreetmap.org/copyright).

Extracts were acquired through Overpass on 26 December 2026. Each dataset records its source timestamp; mapped objects retain OSM way/node identifiers. The route contains two connected main-tube polylines. Surface extracts contain building footprints, road/rail/water linework, woodland polygons, and individually mapped trees around six locations. Local coordinates derive from EPSG:32632. Context coordinates are metres relative to each recorded UTM center, with x east and z south; route coordinates are kilometres relative to the origin in `terrain.json`.

Modifications: projection to local coordinates, clipping/filtering, building-height interpretation, and removal of unused tags. Context extracts include building ways rather than full multipolygon relations, so coverage is incomplete. Mapped tree counts describe source records; the renderer limits their display to its local tile. Untagged building heights default to 8 m (3 m for garages); tagged storeys are converted using 3 m per storey. Roofs, facades, vegetation shapes, and additional woodland tree positions are procedural illustrations, not photogrammetry or surveyed individual objects.

The complete prepared databases used by the app are distributed here. The [context manifest](context/manifest.json) lists JSON and terrain files; [main tubes GeoJSON](osm-main-tubes.geojson) provides geographic coordinates. Preparation scripts are included in the project. ODbL applies to the OSM-derived database; it does not relicense the separate Copernicus elevation data or application code.

## Copernicus elevation

Terrain is produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.

[Source and license](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) · [AWS access](https://registry.opendata.aws/copernicus-dem/)

`terrain.bin` and `context/*.bin` are bilinearly resampled, whole-metre, little-endian uint16 derivatives of the AWS 2021 GLO-30 release, N46/E011 and N47/E011. Heights reference EGM2008 (EPSG:3855). `terrain.json` records source URLs and method. The overview samples at approximately 182 m; detail tiles use 21.875 m display spacing from approximately 30 m source data. Resampling adds no measured resolution. This is a surface model including vegetation and buildings, not bare-earth survey data. The static terrain poster derives from this elevation data and the OSM route.

## Illustrative engineering

Horizontal main-tube routes are community-mapped, not certified engineering alignments. All main-tube points use a constant 790 m illustration level. No vertical engineering profile or datum conversion is supplied. Secondary branches, site references, and the service-tunnel line are schematic. Displayed heights are not tunnel cover, depth, gradient, or surveyed geometry.

The repeated underground sections are original educational illustrations following the mapped horizontal corridor at a constant illustrative height. Cross-passages repeat on a 333 m pattern; shafts repeat every third section (999 m). Junctions, niches, and all equipment positions are representative. The local terrain meshes blend their outer 350 m into the regional display grid. Its systems, pipes, cables, openings, fixtures, and equipment are representative, not an inventory of installed objects. General project dimensions and functions reference [BBT SE's overview](https://www.bbt-se.com/en/brenner-base-tunnel/project-overview/), [service-tunnel information](https://www.bbt-se.com/en/brenner-base-tunnel/project-overview/servicetunnel/), and its [18 December 2026 update](https://www.bbt-se.com/en/newsroom/detail/bbt-exhibition-at-innsbruck-central-station-from-exploratory-tunnel-to-service-tunnel/). BBT photographs, logos, and engineering drawings are not redistributed. The independent atlas is not affiliated with BBT SE.
