import Foundation

/// A UV sphere in the package frame (+Y north, longitude 0 at +Z, east +X),
/// built here rather than taken from a renderer's stock sphere, so the
/// texture mapping is something this package states and tests instead of an
/// undocumented convention of RealityKit's `generateSphere`.
///
/// Texture coordinates follow the tile pyramid (`app/tools/atlas/tiles.ts`):
/// `u` runs west to east from 180 degrees W, and `rowFromTop` is 0 at the
/// north pole, which is the first row of every equirectangular source. A
/// renderer whose texture origin is the bottom-left uses `1 - rowFromTop`.
public struct SphereMeshData: Sendable {
    public let positions: [Vector3]
    /// (u, rowFromTop), both 0...1.
    public let textureCoordinates: [(u: Double, rowFromTop: Double)]
    /// Triangles, counter-clockwise seen from outside unless built inside-out.
    public let indices: [UInt32]
}

public enum SphereMesh {

    /// - Parameters:
    ///   - latitudeSegments: bands from pole to pole, 2...512.
    ///   - longitudeSegments: slices around the equator, 3...1024.
    ///   - insideOut: wind the triangles to face the centre, for a sky sphere
    ///     seen from inside.
    /// - Returns: `nil` for segment counts outside the ranges above.
    public static func generate(latitudeSegments: Int, longitudeSegments: Int, insideOut: Bool = false) -> SphereMeshData? {
        guard (2...512).contains(latitudeSegments), (3...1024).contains(longitudeSegments) else { return nil }

        let rows = latitudeSegments + 1
        let cols = longitudeSegments + 1
        var positions: [Vector3] = []
        var uvs: [(u: Double, rowFromTop: Double)] = []
        positions.reserveCapacity(rows * cols)
        uvs.reserveCapacity(rows * cols)

        for i in 0..<rows {
            let t = Double(i) / Double(latitudeSegments)
            let lat = (90.0 - 180.0 * t) * Double.pi / 180.0
            for j in 0..<cols {
                let u = Double(j) / Double(longitudeSegments)
                // The seam column (u == 1) repeats u == 0's position with its
                // own texture coordinate, so the texture does not wrap backwards
                // across the whole sphere in the last slice.
                let lon = (-180.0 + 360.0 * u) * Double.pi / 180.0
                let c = cos(lat)
                positions.append(Vector3(x: c * sin(lon), y: sin(lat), z: c * cos(lon)))
                uvs.append((u, t))
            }
        }

        var indices: [UInt32] = []
        indices.reserveCapacity(latitudeSegments * longitudeSegments * 6)
        for i in 0..<latitudeSegments {
            for j in 0..<longitudeSegments {
                let tl = UInt32(i * cols + j)
                let tr = tl + 1
                let bl = UInt32((i + 1) * cols + j)
                let br = bl + 1
                // Seen from outside with north up, east is to the right, so
                // tl -> bl -> br and tl -> br -> tr are counter-clockwise. The
                // triangle that collapses onto a pole is left out.
                var tris: [(UInt32, UInt32, UInt32)] = []
                if i != latitudeSegments - 1 { tris.append((tl, bl, br)) }
                if i != 0 { tris.append((tl, br, tr)) }
                for (a, b, c) in tris {
                    if insideOut { indices.append(contentsOf: [a, c, b]) } else { indices.append(contentsOf: [a, b, c]) }
                }
            }
        }
        return SphereMeshData(positions: positions, textureCoordinates: uvs, indices: indices)
    }

    /// The texture coordinate of a point, the inverse of the mapping above.
    public static func textureCoordinate(of point: GeoPoint) -> (u: Double, rowFromTop: Double) {
        ((point.longitude + 180.0) / 360.0, (90.0 - point.latitude) / 180.0)
    }
}
