# AtlasKit

Pure-Swift globe math for the native frontier go client (iOS and tvOS,
RealityKit). It exists so the hard part of a native globe -- coordinates,
great-circle distances, camera fly-to paths, and remote focus snapping -- can
be written once and tested anywhere, on a machine that has no simulator.

## What is in it

| Type | Purpose |
| --- | --- |
| `Body` | The bodies the client can show, with the volumetric mean radius published on each body's NASA NSSDC fact sheet. |
| `Vector3` | Double-precision vector with dot, cross, length, normalise, angle, and a Rodrigues rotation. |
| `GeoPoint` | A latitude/longitude that cannot be invalid: the failable initialiser is the only way in, and longitude is normalised to `-180..<180`. |
| `GeoMath` | `latLonToUnitVector` / `unitVectorToLatLon` as free functions. |
| `GreatCircle` | Haversine central angle and distance, in km, on any `Body`. |
| `CameraState`, `CameraPath`, `Easing` | A camera fly-to as N keyframes: slerped direction, linearly interpolated radius, cosine ease-in-out. |
| `PinFocus` | `nearestPin`-style snapping of a Siri Remote reticle to the closest pin within an angular cone. |
| `PinClustering` | Greedy angular clustering, with a zoom-level to threshold helper. |

## Frame convention

`+Y` is the north pole, longitude 0 is `+Z`, and east is `+X`. It is a
right-handed frame: east x north = up.

## Units

Kilometres everywhere a length appears; degrees everywhere an angle is a
coordinate; radians only inside the maths and in `CameraPath`'s internal slerp.
Angles passed to `PinFocus` and `PinClustering` are degrees, and their
parameters say so.

## Testing

```
swift build
swift test
```

No platform frameworks are imported: the only `import` in `Sources/AtlasCore`
is Foundation, so this runs on Linux and macOS CI alike.

## Deliberate choices

- **Latitude out of range is rejected, not clamped.** A globe built on a
  silently clamped coordinate is a globe that shows a place the data did not
  name.
- **Antipodal slerp is deterministic.** Slerp is undefined between exactly
  opposite points; a fixed perpendicular axis is chosen so the path is a great
  circle and identical on every device and every run.
- **Clustering is greedy and order-dependent.** O(n * k), no allocation
  churn, deterministic for a given input order. An optimal partition is not
  worth a per-frame sort.
