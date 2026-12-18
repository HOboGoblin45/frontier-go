import XCTest
@testable import AtlasCore

final class SphereMeshTests: XCTestCase {

    func testRejectsSegmentCountsOutsideTheRange() {
        XCTAssertNil(SphereMesh.generate(latitudeSegments: 1, longitudeSegments: 8))
        XCTAssertNil(SphereMesh.generate(latitudeSegments: 8, longitudeSegments: 2))
        XCTAssertNil(SphereMesh.generate(latitudeSegments: 513, longitudeSegments: 8))
    }

    func testVertexAndTriangleCounts() throws {
        let m = try XCTUnwrap(SphereMesh.generate(latitudeSegments: 8, longitudeSegments: 16))
        XCTAssertEqual(m.positions.count, 9 * 17)
        XCTAssertEqual(m.textureCoordinates.count, m.positions.count)
        // Two triangles per quad, minus the one that collapses onto each pole
        // in the top and bottom bands.
        XCTAssertEqual(m.indices.count / 3, 8 * 16 * 2 - 2 * 16)
        XCTAssertTrue(m.indices.allSatisfy { Int($0) < m.positions.count })
    }

    func testEveryVertexSitsWhereItsTextureCoordinateSays() throws {
        let m = try XCTUnwrap(SphereMesh.generate(latitudeSegments: 12, longitudeSegments: 24))
        for (p, uv) in zip(m.positions, m.textureCoordinates) {
            XCTAssertEqual(p.length, 1, accuracy: 1e-12)
            let lat = 90 - uv.rowFromTop * 180
            let lon = -180 + uv.u * 360
            let expected = try XCTUnwrap(GeoMath.latLonToUnitVector(latitude: lat, longitude: lon))
            XCTAssertVectorEquals(p, expected, accuracy: 1e-12)
        }
    }

    func testTextureCoordinateOfAPointMatchesTheTilePyramid() throws {
        let greenwich = try point(51.4779, 0)
        let uv = SphereMesh.textureCoordinate(of: greenwich)
        XCTAssertEqual(uv.u, 0.5, accuracy: 1e-12)
        XCTAssertEqual(uv.rowFromTop, (90 - 51.4779) / 180, accuracy: 1e-12)
        let dateLine = SphereMesh.textureCoordinate(of: try point(0, -180))
        XCTAssertEqual(dateLine.u, 0, accuracy: 1e-12)
        XCTAssertEqual(dateLine.rowFromTop, 0.5, accuracy: 1e-12)
    }

    /// Counter-clockwise from outside means the right-hand normal of every
    /// triangle points away from the centre; inside-out means towards it.
    func testWindingFacesOutwardAndInsideOutFacesIn() throws {
        for insideOut in [false, true] {
            let m = try XCTUnwrap(SphereMesh.generate(latitudeSegments: 10, longitudeSegments: 20, insideOut: insideOut))
            for t in stride(from: 0, to: m.indices.count, by: 3) {
                let a = m.positions[Int(m.indices[t])]
                let b = m.positions[Int(m.indices[t + 1])]
                let c = m.positions[Int(m.indices[t + 2])]
                let normal = (b - a).cross(c - a)
                XCTAssertGreaterThan(normal.length, 1e-9, "degenerate triangle at \(t)")
                let centroid = (a + b + c) / 3
                let outward = normal.dot(centroid)
                if insideOut { XCTAssertLessThan(outward, 0) } else { XCTAssertGreaterThan(outward, 0) }
            }
        }
    }
}

final class AtlasTilesTests: XCTestCase {

    func testLevelGeometryMatchesTilesTs() {
        XCTAssertEqual(AtlasTiles.columns(atLevel: 0), 2)
        XCTAssertEqual(AtlasTiles.rows(atLevel: 0), 1)
        XCTAssertEqual(AtlasTiles.width(atLevel: 0), 1024)
        XCTAssertEqual(AtlasTiles.width(atLevel: 3), 8192)
        XCTAssertEqual(AtlasTiles.height(atLevel: 3), 4096)
        XCTAssertEqual(AtlasTiles.tiles(atLevel: 3).count, 128)
        XCTAssertEqual(AtlasTiles.tiles(atLevel: -1).count, 0)
        // Row by row from the north, west to east.
        XCTAssertEqual(AtlasTiles.tiles(atLevel: 1).map { "\($0.x),\($0.y)" }, ["0,0", "1,0", "2,0", "3,0", "0,1", "1,1", "2,1", "3,1"])
    }

    func testURLLayout() {
        let url = AtlasTiles.url(base: URL(string: "https://example.org/fg")!, dataset: "mars", z: 3, x: 12, y: 5)
        XCTAssertEqual(url.absoluteString, "https://example.org/fg/atlas/mars/3/12/5.jpg")
    }

    func testCompositeLevelStopsAtTheTextureLimitAndThePublishedDepth() {
        XCTAssertEqual(AtlasTiles.compositeLevel(maxTextureSide: 8192, publishedMaxLevel: 4), 3)
        XCTAssertEqual(AtlasTiles.compositeLevel(maxTextureSide: 16384, publishedMaxLevel: 4), 4)
        XCTAssertEqual(AtlasTiles.compositeLevel(maxTextureSide: 16384, publishedMaxLevel: 2), 2)
        XCTAssertEqual(AtlasTiles.compositeLevel(maxTextureSide: 512, publishedMaxLevel: 4), 0)
    }
}
