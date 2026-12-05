import XCTest
@testable import AtlasCore

final class GeoPointTests: XCTestCase {

    // MARK: - Body radii

    /// Each radius is the volumetric mean radius printed on that body's NASA
    /// NSSDC fact sheet. If one of these changes, the fact sheet changed.
    func testMeanRadiiMatchFactSheets() {
        XCTAssertEqual(Body.mercury.meanRadiusKm, 2439.7, accuracy: 1e-9)
        XCTAssertEqual(Body.venus.meanRadiusKm, 6051.8, accuracy: 1e-9)
        XCTAssertEqual(Body.earth.meanRadiusKm, 6371.0, accuracy: 1e-9)
        XCTAssertEqual(Body.moon.meanRadiusKm, 1737.4, accuracy: 1e-9)
        XCTAssertEqual(Body.mars.meanRadiusKm, 3389.5, accuracy: 1e-9)
        XCTAssertEqual(Body.jupiter.meanRadiusKm, 69911, accuracy: 1e-9)
        XCTAssertEqual(Body.saturn.meanRadiusKm, 58232, accuracy: 1e-9)
    }

    func testEveryBodyHasAPlausibleRadiusAndFactSheet() {
        for body in Body.allCases {
            XCTAssertTrue(body.meanRadiusKm.isFinite)
            XCTAssertGreaterThan(body.meanRadiusKm, 1000)
            let url = body.factSheetURL
            XCTAssertNotNil(url, "\(body.rawValue) has no fact sheet URL")
            XCTAssertEqual(url?.host, "nssdc.gsfc.nasa.gov")
        }
    }

    // MARK: - Lat/lon to vector

    func testPrimeMeridianOnEquatorPointsAlongPositiveZ() {
        let v = GeoPoint(latitude: 0, longitude: 0)!.unitVector
        XCTAssertVectorEquals(v, Vector3(x: 0, y: 0, z: 1))
    }

    func testEastIsPositiveX() {
        let v = GeoPoint(latitude: 0, longitude: 90)!.unitVector
        XCTAssertVectorEquals(v, Vector3(x: 1, y: 0, z: 0))
    }

    func testWestIsNegativeX() {
        let v = GeoPoint(latitude: 0, longitude: -90)!.unitVector
        XCTAssertVectorEquals(v, Vector3(x: -1, y: 0, z: 0))
    }

    func testNorthPoleIsAlongYForEveryLongitude() {
        for lon in [0.0, 45.0, 90.0, 179.9, -179.9, -90.0, 180.0] {
            let v = GeoPoint(latitude: 90, longitude: lon)!.unitVector
            XCTAssertEqual(v.y, 1.0, accuracy: 1e-15, "lon \(lon)")
            XCTAssertEqual(v.x, 0.0, accuracy: 1e-15, "lon \(lon)")
            XCTAssertEqual(v.z, 0.0, accuracy: 1e-15, "lon \(lon)")
        }
    }

    func testSouthPoleIsAlongNegativeYForEveryLongitude() {
        for lon in [0.0, 45.0, 135.0, -135.0, 180.0] {
            let v = GeoPoint(latitude: -90, longitude: lon)!.unitVector
            XCTAssertEqual(v.y, -1.0, accuracy: 1e-15, "lon \(lon)")
        }
    }

    func testAntimeridianFromEitherSideIsTheSameDirection() {
        // +180 is normalised to -180, so there is one representation and one
        // vector. This is what makes a pin drawn at 180 E and a pin drawn at
        // 180 W the same pin.
        let east = GeoPoint(latitude: 0, longitude: 180)!
        let west = GeoPoint(latitude: 0, longitude: -180)!
        XCTAssertEqual(east.longitude, -180)
        XCTAssertEqual(west.longitude, -180)
        XCTAssertVectorEquals(east.unitVector, west.unitVector)
        XCTAssertVectorEquals(east.unitVector, Vector3(x: 0, y: 0, z: -1))
    }

    func testLatitude45IsEquallySplitBetweenYAndTheEquatorPlane() {
        let v = GeoPoint(latitude: 45, longitude: 0)!.unitVector
        let root = 2.0.squareRoot() / 2.0
        XCTAssertVectorEquals(v, Vector3(x: 0, y: root, z: root))
    }

    func testEveryUnitVectorHasUnitLength() throws {
        for lat in latitudeGrid {
            for lon in longitudeGrid {
                let v = try point(lat, lon).unitVector
                XCTAssertEqual(v.length, 1.0, accuracy: 1e-15, "lat \(lat) lon \(lon)")
            }
        }
    }

    // MARK: - Longitude normalisation

    func testLongitudeNormalisation() {
        XCTAssertEqual(GeoPoint.normalizedLongitude(0), 0, accuracy: 1e-15)
        XCTAssertEqual(GeoPoint.normalizedLongitude(179.5), 179.5, accuracy: 1e-15)
        XCTAssertEqual(GeoPoint.normalizedLongitude(-179.5), -179.5, accuracy: 1e-15)
        XCTAssertEqual(GeoPoint.normalizedLongitude(190), -170, accuracy: 1e-15)
        XCTAssertEqual(GeoPoint.normalizedLongitude(-190), 170, accuracy: 1e-15)
        XCTAssertEqual(GeoPoint.normalizedLongitude(180), -180, accuracy: 1e-15)
        XCTAssertEqual(GeoPoint.normalizedLongitude(-180), -180, accuracy: 1e-15)
        XCTAssertEqual(GeoPoint.normalizedLongitude(540), -180, accuracy: 1e-15)
        XCTAssertEqual(GeoPoint.normalizedLongitude(-540), -180, accuracy: 1e-15)
        XCTAssertEqual(GeoPoint.normalizedLongitude(360), 0, accuracy: 1e-15)
        XCTAssertEqual(GeoPoint.normalizedLongitude(720.5), 0.5, accuracy: 1e-15)
        XCTAssertEqual(GeoPoint.normalizedLongitude(-360.5), -0.5, accuracy: 1e-15)
    }

    func testNormalisedLongitudeIsAlwaysInRange() {
        for value in stride(from: -1000.0, through: 1000.0, by: 7.3) {
            let lon = GeoPoint.normalizedLongitude(value)
            XCTAssertGreaterThanOrEqual(lon, -180.0)
            XCTAssertLessThan(lon, 180.0)
            // And it names the same meridian.
            XCTAssertEqual(
                sin(lon * Double.pi / 180),
                sin(value * Double.pi / 180),
                accuracy: 1e-12
            )
        }
    }

    // MARK: - Validation

    func testRejectsLatitudeOutsideRange() {
        XCTAssertNil(GeoPoint(latitude: 90.0001, longitude: 0))
        XCTAssertNil(GeoPoint(latitude: -90.0001, longitude: 0))
        XCTAssertNil(GeoPoint(latitude: 100, longitude: 0))
        XCTAssertNil(GeoPoint(latitude: -100, longitude: 0))
        XCTAssertNil(GeoPoint(latitude: 1e9, longitude: 0))
    }

    func testRejectsNonFiniteInput() {
        XCTAssertNil(GeoPoint(latitude: .nan, longitude: 0))
        XCTAssertNil(GeoPoint(latitude: 0, longitude: .nan))
        XCTAssertNil(GeoPoint(latitude: .infinity, longitude: 0))
        XCTAssertNil(GeoPoint(latitude: 0, longitude: -.infinity))
        XCTAssertNil(GeoPoint(latitude: 0, longitude: .infinity))
    }

    func testAcceptsBoundaryLatitudes() {
        XCTAssertNotNil(GeoPoint(latitude: 90, longitude: 0))
        XCTAssertNotNil(GeoPoint(latitude: -90, longitude: 0))
        XCTAssertNotNil(GeoPoint(latitude: 0, longitude: 0))
    }

    func testAcceptsAnyFiniteLongitude() throws {
        XCTAssertEqual(try point(0, 540).longitude, -180, accuracy: 1e-15)
        XCTAssertEqual(try point(0, -720).longitude, 0, accuracy: 1e-15)
    }

    // MARK: - Vector back to lat/lon

    func testRoundTripThroughUnitVector() throws {
        for lat in latitudeGrid {
            for lon in longitudeGrid {
                let original = try point(lat, lon)
                let restored = try XCTUnwrap(GeoPoint(unitVector: original.unitVector))
                XCTAssertEqual(restored.latitude, original.latitude, accuracy: 1e-9, "lat \(lat) lon \(lon)")
                if abs(lat) < 90.0 {
                    XCTAssertEqual(restored.longitude, original.longitude, accuracy: 1e-9, "lat \(lat) lon \(lon)")
                }
                XCTAssertVectorEquals(restored.unitVector, original.unitVector, accuracy: 1e-15)
            }
        }
    }

    func testRoundTripAtThePolesKeepsTheDirectionAndIgnoresLongitude() throws {
        let original = try point(90, 37)
        let restored = try XCTUnwrap(GeoPoint(unitVector: original.unitVector))
        XCTAssertEqual(restored.latitude, 90, accuracy: 1e-12)
        XCTAssertVectorEquals(restored.unitVector, original.unitVector, accuracy: 1e-15)

        let south = try XCTUnwrap(GeoPoint(unitVector: try point(-90, -123).unitVector))
        XCTAssertEqual(south.latitude, -90, accuracy: 1e-12)
    }

    func testVectorToLatLonRejectsDegenerateVectors() {
        XCTAssertNil(GeoPoint(unitVector: Vector3.zero))
        XCTAssertNil(GeoPoint(unitVector: Vector3(x: 1e-13, y: 0, z: 0)))
        XCTAssertNil(GeoPoint(unitVector: Vector3(x: .nan, y: 0, z: 1)))
        XCTAssertNil(GeoPoint(unitVector: Vector3(x: .infinity, y: 0, z: 1)))
    }

    func testVectorToLatLonAcceptsAnyMagnitude() throws {
        let small = try XCTUnwrap(GeoPoint(unitVector: Vector3(x: 0, y: 0, z: 0.5)))
        let large = try XCTUnwrap(GeoPoint(unitVector: Vector3(x: 0, y: 0, z: 5000)))
        XCTAssertEqual(small.latitude, 0, accuracy: 1e-12)
        XCTAssertEqual(small.longitude, 0, accuracy: 1e-12)
        XCTAssertEqual(large.latitude, 0, accuracy: 1e-12)
        XCTAssertEqual(large.longitude, 0, accuracy: 1e-12)
    }

    // MARK: - Free functions named in the brief

    func testGeoMathFreeFunctionsMatchGeoPoint() throws {
        let direct = try point(12.5, -77.25)
        let viaFree = try XCTUnwrap(GeoMath.latLonToUnitVector(latitude: 12.5, longitude: -77.25))
        XCTAssertVectorEquals(viaFree, direct.unitVector, accuracy: 1e-15)

        let back = try XCTUnwrap(GeoMath.unitVectorToLatLon(viaFree))
        XCTAssertEqual(back.latitude, 12.5, accuracy: 1e-12)
        XCTAssertEqual(back.longitude, -77.25, accuracy: 1e-12)

        XCTAssertNil(GeoMath.latLonToUnitVector(latitude: 91, longitude: 0))
        XCTAssertNil(GeoMath.unitVectorToLatLon(Vector3.zero))
    }

    // MARK: - Positions

    func testPositionIncludesAltitude() throws {
        let p = try point(0, 0)
        XCTAssertVectorEquals(
            p.positionKm(on: .earth),
            Vector3(x: 0, y: 0, z: 6371.0),
            accuracy: 1e-9
        )
        XCTAssertVectorEquals(
            p.positionKm(on: .earth, altitudeKm: 400),
            Vector3(x: 0, y: 0, z: 6771.0),
            accuracy: 1e-9
        )
        XCTAssertEqual(p.positionKm(on: .mars).length, 3389.5, accuracy: 1e-9)
    }
}
