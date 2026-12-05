# WP08 report: Atlas imagery manifest and tiler

## Summary

- Five public-domain globe textures (Earth day, Earth night, Moon, Mars, stars)
  are documented with fetched licence quotes, exact URLs, pixel dimensions and
  byte counts, and mirrored in `app/tools/atlas/manifest.json`.
- `app/tools/atlas/tile.ts` cuts any 2:1 equirectangular image into a 512 px
  JPEG quadtree under `app/.cache/atlas/<body>/<z>/<x>/<y>.jpg`; the geometry
  lives in a sharp-free module with 17 unit tests.
- Live runs: 10 tiles / 192,891 B (Earth night 3600x1800), 170 tiles /
  5,373,501 B (Moon, forced to level 3), 42 tiles / 2,942,568 B (stars, after
  an EXR-to-TIFF conversion verified here).

## Files changed

| File | Change |
| --- | --- |
| `docs/ATLAS-IMAGERY.md` | new: dataset table, licence quotes, projection, tiling, live runs, exclusions |
| `app/tools/atlas/manifest.json` | new: machine-readable manifest, 5 datasets + 1 exclusion |
| `app/tools/atlas/tiles.ts` | new: pure tile geometry (lat/lon to tile x/y, bounds, pixel windows, pyramid plan) |
| `app/tools/atlas/tile.ts` | new: CLI that renders the pyramid with sharp |
| `app/src/core/__tests__/atlasTiles.test.ts` | new: 17 tests, no network, no sharp |
| `app/package.json` | `sharp` added as a devDependency only |
| `app/package-lock.json` | lockfile for sharp 0.35.6 and its transitive tree |
| `docs/handoff/WP08-REPORT.md` | this report |

No imagery and no tiles are committed. `app/.gitignore` already ignores
`.cache/` at line 26 (`git check-ignore -v` confirms `app/.gitignore:26:.cache/`
matches a generated tile), so no `.gitignore` change was needed.

## Commands run and results

```
cd C:\Dev\fg-wt\wp08\app
npm ci                 -> ok (only the pre-existing audit note)
npm i -D sharp         -> sharp 0.35.6
npm run typecheck      -> tsc --noEmit, exit 0, no diagnostics
npm run lint           -> eslint ., exit 0, no diagnostics
npm test               -> 24 files, 351 tests passed
```

Live tiling runs:

```
npx tsx tools/atlas/tile.ts --body earth-night --source .cache/atlas/src/earth-night.jpg
  3600x1800, levels 0..1, 10 tiles, 0.18 MiB (188 KiB), 0.7 s
  du -sb .cache/atlas/earth -> 192891

npx tsx tools/atlas/tile.ts --body moon --source .cache/atlas/src/moon-4k.tif --max-level 3
  4096x2048 source, levels 0..3, 170 tiles, 5.12 MiB (5248 KiB), 12.4 s
  du -sb .cache/atlas/moon -> 5373501

npx tsx tools/atlas/tile.ts --body stars --source .cache/atlas/src/stars-4k-stretched.tif
  4096x2048, levels 0..2, 42 tiles, 2.81 MiB (2874 KiB), 2.6 s
  du -sb .cache/atlas/stars -> 2942568
```

The moon run was forced one level past its natural depth so level 3
(8192x4096 decoded pixels) went through the tiler's on-disk staging path, not
just the in-memory one. A rendered tile of each body was opened and checked by
eye: Earth night tile 1/2/0 shows Europe through India with no bars, Moon tile
2/0/0 shows the north polar cap with no gaps, stars tile 1/2/0 shows the Milky
Way.

## Verified facts with URLs

All fetched 2026-12-05; every byte count is a `Content-Length` header.

| Fact | URL |
| --- | --- |
| NASA media usage: "NASA content - images, audio, video, and media files used in the rendition of 3-dimensional models, such as texture maps and polygon data in any format - generally are not subject to copyright in the United States." | <https://www.nasa.gov/nasa-brand-center/images-and-media/> |
| Blue Marble credit request and 21600x10800 product | <https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/> |
| Blue Marble file, 21600x10800 JPEG, 29,868,040 B | <https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/december/world.topo.bathy.200412.3x21600x10800.jpg> |
| Black Marble resolutions (3600x1800, 13500x6750, 86400x43200) and the 13500x6750 JPEG link | <https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/> |
| Black Marble 13500x6750 JPEG, 7,813,537 B; 3600x1800, 794,479 B | <https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/79000/79765/dnb_land_ocean_ice.2012.13500x6750.jpg> |
| CGI Moon Kit: built from the Hapke-normalised WAC mosaic; 8k colour map 8192x4096, 243,289,792 B | <https://svs.gsfc.nasa.gov/4720/> and <https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_16bit_srgb_8k.tif> |
| Moon 4k alternate, 4096x2048, 61,891,324 B, TIFF 16-bit 3-channel (read with sharp) | <https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_16bit_srgb_4k.tif> |
| Mars MDIM 2.1: 256 px/degree, ~232 m/px, `Map Projection Name: Simple Cylindrical`, `Public domain`, `Use Constraints: None` | <https://astrogeology.usgs.gov/search/map/mars_viking_colorized_global_mosaic_232m> |
| Mars mosaic TIFF, 12,742,411,029 B | <https://planetarymaps.usgs.gov/mosaic/Mars_Viking_MDIM21_ClrMosaic_global_232m.tif> |
| USGS: "USGS-authored or produced data and information are considered to be in the U.S. Public Domain." | <https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits> |
| Deep Star Maps 2020: "plate carree projections using either celestial (ICRF/J2000 ...) or galactic coordinates"; 4k EXR 4096x2048, 35,997,085 B | <https://svs.gsfc.nasa.gov/4851/> and <https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/starmap_2020_4k.exr> |
| Sentinel-2 cloudless is CC BY-NC-SA 4.0 | <https://s2maps.eu/> |

## UNVERIFIED

- Mars dimensions 92,160 x 46,080 are computed from the published 256 px/degree
  scale (256 x 360) and the 11.87 GiB byte count; the TIFF itself was not
  downloaded or opened.
- The full 21600x10800 Blue Marble was not tiled end to end. Its headers and
  byte count were verified; the tiling path was proven on the 3600x1800
  alternate, which shares the geometry.
- The older host `eoimages.gsfc.nasa.gov` timed out from this sandbox (TCP
  connect timeout, both on the file and on the host root). `assets.science.nasa.gov`
  serves the same files and answered; the manifest uses that host.
- On-device behaviour of the tiles (MTKTextureLoader mipmapping, VRAM, whether
  the native side wants per-tile files or one packed atlas) is unverified.
- The 16k star map fileSize (443,485,587) was read from headers only; its EXR
  was not decoded.

## Open questions

1. Native texture delivery: does RealityKit load a mipmapped atlas of the
   level, or does the app need one KTX2 per tile? The tiler deliberately emits
   plain JPEG so either consumer can be written on top.
2. Seasonality: Blue Marble ships twelve months. Do we want a monthly Earth
   that matches the app's date, or keep December for snow?
3. Mars at 11.9 GiB is beyond any phone. Decide the shipping resolution
   (16384x8192 is 1.1 GiB as 8-bit raw, ~120 MiB as tiled JPEG) before the
   first Mars build.
4. Stars need a tone-map choice in the pipeline, not just a multiplier; the 9x
   stretch used here was picked by eye on one tile.

## Suggested diffs to forbidden files

- `app/.gitignore`: no change needed (`.cache/` present at line 26).
- `app/src/providers/index.ts`: untouched; the atlas is not a content provider.
- `.github/workflows/*`: a future `atlas-tiles.yml` would download the sources
  listed in the manifest, run `npx tsx tools/atlas/tile.ts` per body and upload
  the tiles to the same storage the dive mirror uses. Not created here; it is
  outside this WP's allowed files and needs the MIRROR_* secrets.
- `CHANGELOG.md`, `CLAUDE.md`, `app/package.json` version: untouched except the
  sharp devDependency. A release note belongs to whoever cuts the release.

## Commit

- Branch `hermes/wp08-atlas-imagery`, commit "WP08: atlas imagery manifest and
  equirectangular tile pyramid".
- PUSH FAILED: no credentials. `git push -u origin hermes/wp08-atlas-imagery`
  stopped at `could not read Username for 'https://github.com'` (no credential
  helper or token in this environment). The commit is local only.
