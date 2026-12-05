# Atlas imagery

The native globe draws real planetary surfaces: Earth by day, Earth at night,
the Moon, Mars, and a sky of stars behind them. This page is the manifest of
those textures: where each one is downloaded from, what projection it is in,
how big it is, and the licence statement that lets us ship it. The machine
readable copy is `app/tools/atlas/manifest.json`; the tiler is
`app/tools/atlas/tile.ts`.

Every dataset here is a work of the US federal government or a NASA product,
which is the only thing that clears the rights gate (`rightsAreClear()` in
`app/src/core/types/rights.ts`: US government works under 17 U.S.C. 105,
explicit public-domain marks, or CC0). Nothing is in the catalogue because a
file happened to be downloadable. Sentinel-2 cloudless is excluded because its
licence is non-commercial; the reasoning is at the end.

## Datasets

| id | Body | Used as | Source | Pixels | Projection | File | Licence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `earth-day` | Earth | day colour map | NASA Blue Marble Next Generation, December 2004 | 21600 x 10800 | equirectangular 2:1 | JPEG, 29,868,040 B (28.5 MiB) | US Gov PD |
| `earth-night` | Earth | night lights | NASA Black Marble 2012 (Suomi NPP VIIRS DNB) | 13500 x 6750 | equirectangular 2:1 | JPEG, 7,813,537 B (7.5 MiB) | US Gov PD |
| `moon` | Moon | colour map | NASA SVS CGI Moon Kit, from LROC WAC | 8192 x 4096 | equirectangular 2:1 | TIFF 16-bit, 243,289,792 B (232.0 MiB) | US Gov PD |
| `mars` | Mars | colour map | USGS Viking MDIM 2.1 colourised, 232 m | 92160 x 46080 | simple cylindrical 2:1 | TIFF 8-bit, 12,742,411,029 B (11.87 GiB) | US Gov PD |
| `stars` | (sky) | background | NASA SVS Deep Star Maps 2020 | 4096 x 2048 | plate carree 2:1 | OpenEXR, 35,997,085 B (34.3 MiB) | US Gov PD |

Every row was fetched and its HTTP headers read on 2026-12-05. Byte counts are
`Content-Length` values, not estimates.

## Licence statements

### NASA (Earth, Moon, stars)

> "NASA content - images, audio, video, and media files used in the rendition of
> 3-dimensional models, such as texture maps and polygon data in any format -
> generally are not subject to copyright in the United States."

From <https://www.nasa.gov/nasa-brand-center/images-and-media/>, fetched
2026-12-05. The same page states that the NASA Insignia, logotype and NASA
identifiers are not public domain; this app uses surface imagery only, never the
marks, and never an astronaut's likeness in a screenshot.

The Earth Observatory page for Blue Marble adds a credit request, which is
compatible with public domain:

> "Anyone using or republishing Blue Marble: Next Generation please credit
> 'NASA Earth Observatory.'"

From <https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/>,
fetched 2026-12-05.

### USGS (Mars)

> "USGS-authored or produced data and information are considered to be in the
> U.S. Public Domain."

From <https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits>,
fetched 2026-12-05. The Mars dataset page itself carries `Public domain` and
`Use Constraints: None` in its metadata block
(<https://astrogeology.usgs.gov/search/map/mars_viking_colorized_global_mosaic_232m>).

## Per dataset

### Earth, day: Blue Marble Next Generation

```
https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/december/world.topo.bathy.200412.3x21600x10800.jpg
```

- 21600 x 10800, JPEG, 28.5 MiB. 500 m per pixel, 12 monthly composites.
- Product page: <https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/>.
- Topography and bathymetry variant ("with topography and bathymetry"); December
  is the cleanest global month and the one that shows northern snow.
- The `january` .. `december` directories hold the other months, so a seasonal
  cycle is a rename in the manifest, not a new dataset.
- `eoimages.gsfc.nasa.gov` is the older host for the same file and did not
  answer from this sandbox (TCP timeout). `assets.science.nasa.gov` serves the
  same bytes and did.
- A 5400 x 2700 copy (2,566,770 B) is listed as an alternate for a fast pass.

### Earth, night: Black Marble 2012

```
https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/79000/79765/dnb_land_ocean_ice.2012.13500x6750.jpg
```

- 13500 x 6750, JPEG, 7.5 MiB. 3 km per pixel.
- Product page: <https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/>.
- The page publishes 3600x1800 (0.1 degree), 13500x6750 (3 km) and 86400x43200
  (500 m). The 500 m map exists only as GeoTIFF and as eight 21600x21600 tiles,
  so 13500x6750 is the finest single equirectangular JPEG.
- 3600 x 1800 (794,479 B) is the alternate used for the live tiling run below.

### Moon: LROC WAC colour map (CGI Moon Kit)

```
https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_16bit_srgb_8k.tif
```

- 8192 x 4096, 16-bit sRGB TIFF, 232.0 MiB. About 4.5 km per pixel.
- Product page: <https://svs.gsfc.nasa.gov/4720/>, which states: "Each pixel in
  these texture maps corresponds to a point on the lunar surface defined by a
  longitude-latitude pair."
- Built from the Hapke-normalised WAC mosaic (over 100,000 WAC images); the
  December 2025 reprocessing is the version linked above. Latitudes outside
  70N-70S are filled from the LOLA albedo map, so the poles are grey rather than
  missing.
- `lroc_color_16bit_srgb_4k.tif` (4096 x 2048, 59.0 MiB) and
  `lroc_color_poles_2k.tif` (2048 x 1024, 3.3 MiB) are alternates; the 16-bit
  TIFF is read fine by sharp and quantised to 8-bit on the way to JPEG.
- Elevation is a separate product (`ldem_16.tif`, 16 px per degree, boxed with
  the same release) if the globe ever needs displacement. A 1024 x 512 8-bit
  preview, `ldem_3_8bit.jpg` (111,552 B), is in the manifest as a reference.

### Mars: USGS Viking MDIM 2.1 colourised global mosaic

```
https://planetarymaps.usgs.gov/mosaic/Mars_Viking_MDIM21_ClrMosaic_global_232m.tif
```

- 256 pixels per degree, about 232 m per pixel at the equator, 8-bit RGB,
  12,742,411,029 B (11.87 GiB).
- Dataset page: <https://astrogeology.usgs.gov/search/map/mars_viking_colorized_global_mosaic_232m>.
  Its metadata block reads `Map Projection Name | Simple Cylindrical`,
  `Latitude Type | Planetocentric`, `Longitude Domain | -180 to 180`.
- 256 px/degree over 360 degrees is 92,160 px wide and 46,080 tall. That width
  is computed from the published scale and the byte count, not read out of the
  file: the download is 11.9 GiB and was not pulled during this work.
- The mosaic is orthorectified against MOLA, so the texture itself needs no
  separate height map. MOLA gridded DEMs are archived by the PDS Geosciences
  Node if elevation is ever wanted.
- Tiling straight from the 11.9 GiB file is possible in principle (the tiler
  writes one level at a time and stages oversized levels to disk) but pointless
  on a phone: downsize to 8-bit 16384 x 8192 first and tile that.

### Stars: NASA SVS Deep Star Maps 2020

```
https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/starmap_2020_4k.exr
```

- 4096 x 2048, OpenEXR half-float, 34.3 MiB.
- Product page: <https://svs.gsfc.nasa.gov/4851/>, which states: "The maps are
  presented in plate carree projections using either celestial (ICRF/J2000
  geocentric right ascension and declination) or galactic coordinates."
- Use the celestial (non-`_gal`) file: right ascension maps to longitude and
  declination to latitude, which is what a globe background expects.
- sharp cannot decode OpenEXR. Convert to 16-bit TIFF first, and stretch the
  linear values or the sky comes out almost black (mean pixel value in the raw
  file is about 1.7 percent of full scale). Both steps below were run on the
  4k file; the second is the one used for the tiled sample.

```
ffmpeg -i starmap_2020_4k.exr -frames:v 1 -pix_fmt rgb48le stars-4k.tif

ffmpeg -i starmap_2020_4k.exr -frames:v 1 -vf "lutrgb=r='min(65535,val*9)':g='min(65535,val*9)':b='min(65535,val*9)'" -pix_fmt rgb48le stars-4k-stretched.tif
```

The 9x stretch is what made the Milky Way read on a phone-sized tile; it is a
display choice, not a correction, and it clips the brightest stars. If the sky
looks flat on device, raise it; if it looks grey and noisy, lower it.

## Projection

All five sources are 2:1 equirectangular, so a tile grid maps straight onto
them with no reprojection step. The tiler refuses anything that is not 2:1
rather than stretch it, because a stretched texture is a fabricated surface.
Anything Mercator or polar stereographic would have to be reprojected first,
and no such source is in the manifest.

## Tiling

`app/tools/atlas/tile.ts` cuts a source into a quadtree of 512 x 512 JPEGs:

- level `z` has `2^(z+1)` tiles across and `2^z` down, so every level is 2:1 and
  every tile splits into four children;
- tile `y = 0` is the north pole, `x = 0` is 180 degrees west;
- level 0 is 1024 x 512 px of map in two tiles; the pyramid stops at the last
  level that still fits inside the source (21600 px wide stops at level 4);
- output is `app/.cache/atlas/<dataset>/<z>/<x>/<y>.jpg` (the dataset id, so
  `earth-day` and `earth-night` stay apart), gitignored via the existing
  `.cache/` rule (line 26 of `app/.gitignore`).

### Published tiles

`.github/workflows/atlas-tiles.yml` does the whole run on GitHub's machines:
downloads every dataset from the manifest URL, reduces the Mars mosaic to
16384 x 8192 with GDAL (reading internal overviews over HTTP when the file has
them, otherwise downloading it), stretches the star map from EXR, tiles all
five, writes `index.json`, and publishes `atlas-tiles.tar` as the
`atlas-tiles` release asset. `deploy-site.yml` unpacks it into the site, so
the apps load `https://hobogoblin45.github.io/frontier-go/atlas/<dataset>/<z>/<x>/<y>.jpg`.
The same run writes a 2048 x 1024 base image per dataset with
`tools/atlas/base.ts` and commits them to
`native/FrontierTV/Resources/Atlas/`, which the Apple TV app bundles.

The TV composites level 3 (8192 x 4096) into one texture for the body in view.

With a downloaded source in `app/.cache/atlas/src/`:

```
cd C:\Dev\fg-wt\wp08\app
npx tsx tools/atlas/tile.ts --list
npx tsx tools/atlas/tile.ts --body earth-night --source .cache/atlas/src/earth-night.jpg
npx tsx tools/atlas/tile.ts --body moon --source .cache/atlas/src/moon-4k.tif --max-level 3
```

`--dry-run` prints the plan and tile count; `--force` re-renders tiles that
already exist; `--quality` sets JPEG quality (default 82).

Tile counts at the default depth:

| Body | Source width | Max level | Tiles |
| --- | --- | --- | --- |
| earth (day) | 21600 | 4 | 682 |
| earth (night) | 13500 | 3 | 170 |
| moon | 8192 | 3 | 170 |
| mars | 92160 | 6 | 10,922 |
| stars | 4096 | 2 | 42 |

### Live runs

| Run | Source | Levels | Tiles | Size on disk | Time |
| --- | --- | --- | --- | --- | --- |
| `earth-night` (3600 x 1800 alternate) | JPEG 794,479 B | 0..1 | 10 | 192,891 B | 0.7 s |
| `moon` (4k alternate, forced to level 3) | TIFF 61,891,324 B | 0..3 | 170 | 5,373,501 B | 12.4 s |
| `stars` (4k, stretched) | TIFF 50,725,592 B | 0..2 | 42 | 2,942,568 B | 2.6 s |

The moon run was forced one level past its natural depth on purpose: level 3 is
8192 x 4096 decoded pixels, over the tiler's in-memory threshold, so it exercised
the staging-file path as well.

## Excluded

### Sentinel-2 cloudless (EOX)

<https://s2maps.eu/>, fetched 2026-12-05:

> "Sentinel-2 cloudless 2024 by EOX IT Services GmbH is licensed under a
> Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International
> License"

Non-commercial rules out a product funded by contextual advertising, and
ShareAlike would reach the derived tiles. Excluded. If a cloud-free Earth is
wanted later, the lawful route is a US government composite or a commercial
licence, not this dataset.

## Unverified

- Mars pixel dimensions (92,160 x 46,080) are derived from the published 256
  px/degree scale and the 11.87 GiB byte count. The 11.9 GiB download was not
  pulled, so the TIFF header was not read.
- `earth-day` at full 21600 x 10800 was not tiled end to end here; only its
  headers and byte count were verified, and the tile path was proven on the
  3600 x 1800 alternate. The geometry is identical, the run is just longer.
- Per-footprint appearance on a real iPhone and Apple TV (mipmapping, VRAM,
  texture compression) is not verified. MTKTextureLoader will need the tiles
  combined into a single atlas or a mipmap chain on the Swift side.
