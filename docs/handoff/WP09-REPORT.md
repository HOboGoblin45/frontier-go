# WP09 — Planetary sites dataset (Moon and Mars)

## Summary

`app/data/atlas/sites.json` now holds 100 sourced pins: 21 landing sites (6 Apollo,
5 IAU-named Moon landings, 10 Mars landers) and 79 named features (40 Moon, 39
Mars), each with an https `coordinateSource` that publishes the coordinate.
`app/src/core/__tests__/atlasSites.test.ts` (11 tests) enforces the schema,
ranges, id uniqueness, the https-source rule and the longitude conversion.
Longitude convention is east-positive, -180..180; every entry keeps the published
value in `sourceLongitude` and names its conversion in `longitudeConversion`.

## Files changed

- `app/data/atlas/sites.json` (new) — 100 entries, 50,532 bytes.
- `app/src/core/__tests__/atlasSites.test.ts` (new) — 11 tests.
- `docs/handoff/WP09-REPORT.md` (new) — this report.

No other file was touched. No new dependency.

## Commands run and results

From `C:/Dev/fg-wt/wp09/app`:

```
npm ci            -> ok, added 604 packages (audit reports 26 advisories in
                     the existing devDependency tree; none introduced here)
npm run typecheck -> ok, tsc --noEmit printed nothing
npm run lint      -> ok, eslint printed nothing
npm test          -> Test Files 24 passed (24) / Tests 345 passed (345)
```

The pre-existing suite was 334 tests; this work package adds 11.

Push: `git push -u origin hermes/wp09-planetary-sites` failed with
`could not read Username for 'https://github.com'` — this environment has no
GitHub credentials. The commit is local, on branch
`hermes/wp09-planetary-sites`.

## How the data was built

The Moon and Mars feature rows were not typed by hand. The USGS Gazetteer
publishes a nightly shapefile per body; both were downloaded, their `dbf`
attribute table parsed locally (a ~50-line reader in the scratch directory, not
committed, since the repo takes no new dependency for this), and the rows emitted
directly from the published `center_lat`, `center_lon`, `type` and `link` fields.
That means every feature number in the file is the gazetteer's own number, not a
transcription of it.

Landing sites are hand-listed from the pages in "Verified facts", with the raw
published longitude kept alongside the converted one.

### Longitude convention

The dataset is **east-positive, -180..180**.

- The USGS Gazetteer shapefile publishes **east longitude in 0..360**
  (`center_lon`), confirmed from the downloaded metadata: "Degrees 0 to 360 in an
  east or west system. On the Moon, positive longitude values indicate east
  longitudes". Every value above 180 was wrapped once (`x - 360`) and the entry
  records `"wrapped 0-360 east longitude to -180..180: 345.0914 - 360 = -14.9086"`.
  Values at or below 180 keep `"none"`.
- The GISS Mars lander table and the NSSDCA Viking page publish **0..360 east**
  too; the same wrap is applied and noted per entry (e.g. Viking 1
  `312.05 -> -47.95`).
- The Apollo summary report publishes **degrees east with negative values for
  west** (Apollo 12 `-23.42157`); those pass through unchanged and the entry says
  so.

`coordinateDatum` per source:

- Gazetteer rows: "planetocentric latitude, east-longitude system (0-360) as
  published in the USGS Gazetteer shapefile". Grounded on the GIS downloads page
  and, for Mars, on `<lattype>Planetocentric</lattype>` in the shapefile metadata.
- NSSDCA Viking rows: "planetocentric latitude, degrees east longitude, as stated
  by the source" — the page says so in its own words.
- GISS Mars rows: "degrees north latitude and degrees east longitude as
  published; no datum statement on the page".
- Apollo rows: "selenographic latitude in degrees north, longitude in degrees
  east, as published".

## Verified facts with URLs

All fetched on 2026-12-05; every one of the 88 distinct URLs used as a
`coordinateSource` or `dateSource` returned HTTP 200 to an actual GET.

| Fact | URL | Status |
| --- | --- | --- |
| Gazetteer bulk downloads exist for Moon and Mars; east longitude | https://planetarynames.wr.usgs.gov/GIS_Downloads | 200 |
| Moon shapefile, 9,087 named features, nightly build 2026-12-05, 23,845,070 bytes | https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/MOON_nomenclature_center_pts.zip | 200 |
| Mars shapefile, 2,055 named features, nightly build 2026-12-05, 5,421,247 bytes | https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/MARS_nomenclature_center_pts.zip | 200 |
| Mars shapefile latitude type is planetocentric | `metadata_nomenclature_points_MARS.xml` inside the Mars zip, `<lattype>Planetocentric</lattype>` | fetched |
| Apollo 11 landed at 0.67408 N, 23.47297 E | https://www.nasa.gov/wp-content/uploads/static/history/SP-4029/Apollo_11a_Summary.htm | 200 |
| Apollo actual landing lat/lon for 12, 14, 15, 16, 17 (and the GMT dates) | https://www.nasa.gov/wp-content/uploads/static/history/SP-4029/Apollo_18-27_LM_Lunar_Landing.htm | 200 |
| Viking 1 22.27 N 312.05 E planetocentric; Viking 2 47.64 N 134.29 E planetocentric | https://nssdc.gsfc.nasa.gov/planetary/viking.html | 200 |
| Pathfinder, Spirit, Opportunity, Phoenix, Curiosity, InSight, Perseverance, Zhurong coordinates and landing dates | https://www.giss.nasa.gov/tools/mars24/help/landers.html | 200 |
| Landing dates for Chang'e 3/4/5/6 and Chandrayaan-3 | https://science.nasa.gov/moon/missions/ | 200 |
| Each named feature's per-feature gazetteer page (`https://planetarynames.wr.usgs.gov/Feature/<id>`) | one URL per feature row, 79 of them | 200 each |

Spot values re-read from the gazetteer table and matched by the test: Olympus Mons
18.6528 N / 226.1975 E (= -133.8025), Valles Marineris -14.0059 / 301.4123
(= -58.5877), Jezero 18.4082 / 77.6873, Tycho -43.2958 / 348.7847 (= -11.2153),
Mare Imbrium 34.7244 / 345.0914 (= -14.9086).

## Sites excluded, and why

- **Apollo 13** — the landing was aborted after the LOI explosion; the summary
  report prints `---` for its actual landing latitude and longitude. There is no
  landing coordinate to publish.
- **Luna 2/9/13/16/17/20/21/23/24** — the gazetteer carries no point entry for
  these sites, and I did not fetch a NASA or USGS page that publishes their
  coordinates. Adding them from memory would breach R5.
- **Mars Polar Lander, Beagle 2, Schiaparelli, Mars 2/3/6** — the GISS table gives
  "about" impact coordinates for these failures, not landing sites. A crash point
  labelled as a landing would be a fabricated fact about the mission.
- **Statio Tranquillitatis (IAU name for Tranquility Base)** — deliberately not a
  separate row. It is the same point as the Apollo 11 landing entry (gazetteer
  0.6741 / 23.4732 versus the mission report's 0.67408 / 23.47297) and two pins
  7 m apart would read as an error on the globe. The landing row carries the
  mission report's coordinate; the test asserts no duplicate name per body.
- **Statio Tianjiang / Statio Tianchuan / Statio Tianhe / Statio Shiv Shakti /
  Guang Han Gong** are *included*, because the USGS Gazetteer itself names them as
  the landing sites of Chang'e 3/4/5/6 and Chandrayaan-3, which satisfies the
  "NASA or USGS only" condition for non-US landers.

## UNVERIFIED

- **Which latitude type the Mars shapefile coordinates are in.** The Mars metadata
  file states `Planetocentric`, but the GIS downloads page's own sentence is
  self-contradictory ("All bodies are cartographically treated as spheres, except
  Mars, which means there is no difference between a planetocentric and
  planetographic latitude system"). The dataset records `planetocentric` on the
  strength of the metadata file. For a globe pin the difference at these
  latitudes is well inside the pin, but the provenance sentence should be fixed at
  the source before anyone uses these numbers for navigation.
- **Precision of the GISS-sourced Mars landings.** That table quotes two decimals
  (Curiosity 4.59 S / 137.44 E) while the mission literature quotes four
  (4.5895 S / 137.4417 E). The dataset keeps the numbers the fetched page
  publishes; do not "improve" them without a fetched source.
- **Viking 2 latitude disagrees between two NASA pages**: NSSDCA says 47.64 N,
  the GISS table says 48.27 N. The entry uses NSSDCA (the mission page, and it is
  the one that states planetocentric). The 0.63 degree difference is unresolved.
- **Apollo 16's date**: the summary report lists GMT 21 Apr 1972 and KSC 20 Apr
  1972. The dataset uses the GMT date, 1972-04-21.
- **Zhurong** is a CNSA mission; its coordinate is NASA GISS's republication, not a
  primary CNSA page. It is in the file because the task allowed it and the source
  is NASA, but its `coordinateDatum` is only as good as that table.

## Open questions

1. Should the Atlas show the IAU `Statio` names (Tranquility Base, Statio Tianhe)
   as labels on the landing pins instead of the mission names? Both are in hand.
2. Should crash sites be a third `kind` (`impact`) rather than dropped? They are
   part of the story but not landings, and the current schema has no room for
   them.
3. The Apollo entries carry `siteName` (Mare Tranquillitatis, Hadley-Apennine)
   copied from the summary report's "Landing Site" row. Nothing consumes it yet;
   it is there so the UI does not have to re-derive a place name.

## Suggested diffs to forbidden files

None. No change is needed in `app/src/providers/index.ts`, `package.json`,
`app/public/catalog/` or any workflow. When the Atlas code lands, it will read
`app/data/atlas/sites.json` directly, the same way `core/catalog/nearby.ts`
reads `app/data/places/gazetteer.json`; if it is to be bundled rather than
fetched, the only change outside this work package is an import in the screen
that draws the pins.
