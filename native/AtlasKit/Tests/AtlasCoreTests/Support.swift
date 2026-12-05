import XCTest
@testable import AtlasCore

/// Compare two vectors component-wise. Directions that came out of a
/// normalisation are never bit-identical, so every comparison of a computed
/// vector in these tests goes through here rather than `XCTAssertEqual`.
func XCTAssertVectorEquals(
    _ a: Vector3,
    _ b: Vector3,
    accuracy: Double = 1e-12,
    file: StaticString = #filePath,
    line: UInt = #line
) {
    XCTAssertEqual(a.x, b.x, accuracy: accuracy, "x", file: file, line: line)
    XCTAssertEqual(a.y, b.y, accuracy: accuracy, "y", file: file, line: line)
    XCTAssertEqual(a.z, b.z, accuracy: accuracy, "z", file: file, line: line)
}

/// Every latitude in `-90...90` and every finite longitude must survive a
/// trip through the unit sphere. Shared by the coordinate and distance tests.
let latitudeGrid: [Double] = [-90, -89.999, -60, -45, -0.0001, 0, 0.0001, 45, 60, 89.999, 90]

let longitudeGrid: [Double] = [-180, -179.999, -90, -0.0001, 0, 0.0001, 90, 179.999, 179.9999]

func point(_ latitude: Double, _ longitude: Double, file: StaticString = #filePath, line: UInt = #line) throws -> GeoPoint {
    try XCTUnwrap(GeoPoint(latitude: latitude, longitude: longitude), file: file, line: line)
}

func camera(
    _ body: Body,
    _ latitude: Double,
    _ longitude: Double,
    _ altitudeKm: Double,
    file: StaticString = #filePath,
    line: UInt = #line
) throws -> CameraState {
    let p = try XCTUnwrap(GeoPoint(latitude: latitude, longitude: longitude), file: file, line: line)
    return try XCTUnwrap(
        CameraState(body: body, point: p, altitudeKm: altitudeKm),
        file: file,
        line: line
    )
}
