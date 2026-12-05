# WP10 — AtlasKit core (pure Swift): report

## Summary

- Created `native/AtlasKit`, a dependency-free Swift package (`swift-tools-version:5.10`) with one target, `AtlasCore`, and one test target, `AtlasCoreTests`. `Sources/AtlasCore` imports Foundation and nothing else: no RealityKit, no UIKit, no CoreLocation.
- Implemented `Body` (mean radii from NASA NSSDC fact sheets), `Vector3`, `GeoPoint`/`GeoMath` (`latLonToUnitVector` / `unitVectorToLatLon`), `GreatCircle` (haversine distance in km), `CameraPath` (slerp direction plus linear radius, cosine ease-in-out, N keyframes), `PinFocus` (reticle snapping) and `PinClustering` (angular clustering plus a zoom-level threshold helper).
- 89 XCTest cases across 5 files, including antimeridian, pole, antipodal-slerp and degenerate-input cases. **Not compiled:** no Swift toolchain exists on this Windows machine, so `swift build` and `swift test` were not run here (see Commands run). Numeric expectations were cross-checked with an independent Python model of the same algorithms.

## Files changed

All new; nothing existing was modified.

```
native/AtlasKit/Package.swift
native/AtlasKit/.gitignore
native/AtlasKit/README.md
native/AtlasKit/Sources/AtlasCore/Body.swift
native/AtlasKit/Sources/AtlasCore/Vector3.swift
native/AtlasKit/Sources/AtlasCore/GeoPoint.swift
native/AtlasKit/Sources/AtlasCore/GreatCircle.swift
native/AtlasKit/Sources/AtlasCore/CameraFlyTo.swift
native/AtlasKit/Sources/AtlasCore/PinFocus.swift
native/AtlasKit/Sources/AtlasCore/PinClustering.swift
native/AtlasKit/Tests/AtlasCoreTests/Support.swift
native/AtlasKit/Tests/AtlasCoreTests/GeoPointTests.swift
native/AtlasKit/Tests/AtlasCoreTests/GreatCircleTests.swift
native/AtlasKit/Tests/AtlasCoreTests/CameraPathTests.swift
native/AtlasKit/Tests/AtlasCoreTests/PinFocusTests.swift
native/AtlasKit/Tests/AtlasCoreTests/PinClusteringTests.swift
docs/handoff/WP10-REPORT.md
```

## Commands run and results

| Command | Result |
| --- | --- |
| `which swift` | `no swift in (...)` |
| `swift --version` | `bash: swift: command not found` |
| `wsl -l -v` | No distributions installed, so no Linux toolchain to fall back to. |
| `npm ci` + `npm test` in `app/` | `npm ci`: added 604 packages in 50s (this worktree had no `node_modules`). `npm test`: `Test Files 23 passed (23)` / `Tests 334 passed (334)`. `app/` was not touched. |
| `swift build` / `swift test` in `native/AtlasKit` | **NOT RUN.** No Swift toolchain on this machine. |
| `git push -u origin hermes/wp10-atlaskit-core` | FAILED: no credentials in this environment (`fatal: could not read Username for 'https://github.com'`). The work is committed locally on this branch. |

Swift-on-Windows installs require the Swift toolchain installer (about 1 GB)
plus the Visual Studio C++ workload; VS 2026 is installed here but the install
is not a quick, unattended step, so the WP10 fallback was used: code and tests
delivered for the reviewer's macOS CI.

What was verified instead, and what it does not prove:

- The expected numbers in the tests (`pi/2 * 6371`, `pi * 6371`, the 45 N to
  45 N/90 E arc of exactly 60 degrees, the 0.00149 degree poleward bulge at the
  antimeridian case, every cluster count and centroid) were recomputed with an
  independent Python implementation of the same formulas. That checks the
  arithmetic in the assertions, not the Swift.
- Byte-level syntax was reviewed by hand. It has **not** been through a
  compiler, so type inference slips remain possible.

## Verified facts with URLs

Every radius is the "Volumetric mean radius (km)" line on the body's fact
sheet, fetched during this task:

| Body | Mean radius (km) | Source |
| --- | --- | --- |
| Mercury | 2439.7 | https://nssdc.gsfc.nasa.gov/planetary/factsheet/mercuryfact.html |
| Venus | 6051.8 | https://nssdc.gsfc.nasa.gov/planetary/factsheet/venusfact.html |
| Earth | 6371.0 | https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html |
| Moon | 1737.4 | https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html |
| Mars | 3389.5 | https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html |
| Jupiter | 69911 | https://nssdc.gsfc.nasa.gov/planetary/factsheet/jupiterfact.html |
| Saturn | 58232 | https://nssdc.gsfc.nasa.gov/planetary/factsheet/saturnfact.html |

The same numbers are asserted in `testMeanRadiiMatchFactSheets`, so a typo in
the table fails the suite.

Derived (not fetched, arithmetic on the above): a quarter great circle on the
Earth mean sphere is 10007.543398010286 km, a half circle 20015.086796020572
km, and one degree of arc 111.19492664455873 km. The 45 N/0 to 45 N/90 E arc
being exactly 60 degrees is a property of spherical geometry, not a cited
figure.

## UNVERIFIED items

- UNVERIFIED: that the package builds. No compiler was available.
- UNVERIFIED: tight tolerances (`1e-15` on unit lengths, `1e-12` on angles)
  hold on every libm. They are what IEEE-754 double should give for these
  operations, but they have not been observed on macOS or Linux.
- UNVERIFIED: `swift-tools-version:5.10` resolves the same way on the CI image.
- UNVERIFIED: the exact `atan2` rounding at the antimeridian's 180 degree
  boundary; the clustering test that depends on it uses the threshold 180,
  where `180 * (pi/180)` is `pi` to the bit and the angle between exactly
  antipodal unit vectors is exactly `pi`, so the comparison is exact by
  construction rather than by luck. This reasoning is unverified against a
  real `Double`.
- UNVERIFIED: no test writes or reads files, touches the network, or needs a
  simulator, so the suite is expected to run on Linux; this was not executed.

## Open questions

1. **Which bodies ship?** Seven are implemented because seven fact sheets were
   read. Adding more means fetching the sheet, not estimating.
2. **Altitude frame.** `altitudeKm` is above the volumetric mean sphere. If
   the camera should sit above the WGS-84 ellipsoid instead, that is a
   different model and belongs in a later WP; mixing the two silently would
   put pins tens of kilometres off at high latitude.
3. **`PinClustering.thresholdDegrees(fieldOfViewDegrees:targetColumns:)`** is a
   presentation rule invented here ("never draw more than N markers across the
   view"), not a published figure. If the tvOS design has a target marker
   spacing in points, replace it with a real conversion from points to degrees.
4. **Cluster identity across frames.** The current greedy clustering is
   recomputed from scratch, so a pin can change cluster while the globe turns.
   If that flickers on device, the fix is to seed the clusters from the
   previous frame, which changes the API.
5. **Antipodal fly-to direction.** The perpendicular axis is deterministic but
   arbitrary, so an exact 180 degree fly-to may sweep in an unexpected
   direction. A caller that cares should pass a hint (for example the current
   camera up vector). Not added because nothing in the brief asked for it.

## Suggested diffs to forbidden files

Not applied. For the owner of those files.

`.github/workflows/ios-check.yml` (or a new `atlaskit.yml`) — the package is
currently not built by any workflow, so a break in it would go unnoticed:

```diff
+  atlaskit:
+    runs-on: macos-14
+    steps:
+      - uses: actions/checkout@v4
+      - name: Build and test AtlasKit
+        working-directory: native/AtlasKit
+        run: |
+          swift build
+          swift test
```

`CLAUDE.md` key file map — one row so the next session knows it exists:

```diff
 | Globe | `src/ui/globe/globeScene.ts`, `earthTexture.ts`, `FrontierGlobe.tsx` |
+| Native globe math (pure Swift, iOS and tvOS) | native/AtlasKit (`Body`, `GeoPoint`, `GreatCircle`, `CameraPath`, `PinFocus`, `PinClustering`) |
```
