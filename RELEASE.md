# Brenner Atlas 0.6.0 — access network and emergency stops

This update makes the lateral tunnel network visible and flyable in the existing world. It adds 14 mapped or illustrative connecting paths and emergency stops at Innsbruck, St. Jodok and Trens. The three stops include central safe galleries, escape links and exhaust passages. Nearby access interiors resolve into lining, floor, pipes, lighting and technical fittings; detail remains limited to three lateral sections in addition to the three main-corridor sections.

Use **Map & inspect → Underground network**, select a named route, then **Fly inside selected route**. Shared views preserve the selected network feature and camera. Map labels, minimap lines and terrain transparency include the new network. The regular lateral-access system selector now approaches an actual modeled junction.

Original OSM source lines and way IDs are included in `data/osm-network.geojson`. Portal floors follow the prepared elevation cells. Heights, terminal links, the crossover curve and cavern interiors remain illustrative. Emergency stops are evacuation facilities, not passenger stations; this is not a complete as-built inventory.

## Verification

- TypeScript and the production build pass; **40 unit tests pass**. New checks cover junction continuity in 3D, terrain-anchored portal floors, the northern grade-separated crossing, escape-gallery spacing, passage-wall cutouts, bounded detail and shared network selections.
- **All 17 Chromium browser scenarios pass.** The two network scenarios were also rerun successfully after the final junction cutaways and profile refinements. They exercise all three emergency-stop interiors and access-tunnel entry, inspection and shared-view restoration.
- Automated axe checks report zero violations in the tested desktop, inspector, sources and phone-settings states. Visual review covers Trens outside/inside, Innsbruck, the northern network, Wolf and the phone inspector, with no browser errors or page overflow.

Tests use software-rendered Chromium and do not establish hardware frame rates or complete accessibility compliance. The existing main route, controls, scenery, retry behavior and static fallback remain covered by the browser suite.

## Static distribution

The ready-to-serve `docs/` folder contains **515 files / 118,217,266 bytes**. The largest file is **7,659,462 bytes**. These are below GitHub's [file limits](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github) and [Pages site limit](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits). All 489 source/build world assets match; network data and notices are also compared before committing. `.gitattributes` preserves binary grids and masks through Windows Git checkouts.

The browser revalidates route metadata and the terrain-reveal mask on load so a previously cached dataset does not suppress the new network. Raw OSM downloads, dependencies and browser artifacts remain outside Git.
