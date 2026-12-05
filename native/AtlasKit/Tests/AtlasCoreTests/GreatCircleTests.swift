import XCTest
@testable import AtlasCore

final class GreatCircleTests: XCTestCase {

    /// One degree of arc on the Earth mean sphere.
    let degreeKm = Double.pi / 180.0 * 6371.0

    // MARK: - Known arcs

    func testQuarterMeridian() throws {
        let pole = try point(90, 0)
        let equator = try point(0, 0)
        // A quarter of a great circle is pi/2 radians.
        XCTAssertEqual(
            GreatCircle.distanceKm(from: equator, to: pole, on: .earth),
            Double.pi / 2 * 6371.0,
            accuracy: 1e-9
        )
        XCTAssertEqual(
            GreatCircle.centralAngle(from: equator, to: pole),
            Double.pi / 2,
            accuracy: 1e-12
        )
    }

    func testAntipodalPointsAreHalfACircumferenceApart() throws {
        let a = try point(0, 0)
        let b = try point(0, 180)
        XCTAssertEqual(GreatCircle.centralAngle(from: a, to: b), .pi, accuracy: 1e-12)
        XCTAssertEqual(
            GreatCircle.distanceKm(from: a, to: b, on: .earth),
            Double.pi * 6371.0,
            accuracy: 1e-9
        )
    }

    func testIdenticalPointsAreZeroApart() throws {
        for lat in latitudeGrid {
            for lon in longitudeGrid {
                let p = try point(lat, lon)
                XCTAssertEqual(GreatCircle.centralAngle(from: p, to: p), 0, accuracy: 1e-15)
                XCTAssertEqual(GreatCircle.distanceKm(from: p, to: p, on: .earth), 0, accuracy: 1e-12)
            }
        }
    }

    /// (45 N, 0) to (45 N, 90 E) is exactly 60 degrees of arc: the spherical
    /// triangle with the pole is equilateral. This is the standard check that
    /// catches the classic bug of scaling a longitude difference by
    /// cos(latitude) only once.
    func testMidLatitudeArcIsSixtyDegrees() throws {
        let a = try point(45, 0)
        let b = try point(45, 90)
        let angle = GreatCircle.centralAngle(from: a, to: b)
        XCTAssertEqual(angle * 180.0 / Double.pi, 60.0, accuracy: 1e-9)
        XCTAssertEqual(angle * 6371.0, 6671.695598673525, accuracy: 1e-9)
    }

    func testTwoDegreesAtTheEquator() throws {
        let a = try point(0, 0)
        let b = try point(0, 2)
        XCTAssertEqual(
            GreatCircle.distanceKm(from: a, to: b, on: .earth),
            2 * degreeKm,
            accuracy: 1e-9
        )
    }

    // MARK: - Antimeridian

    func testShortWayAcrossTheAntimeridian() throws {
        let east = try point(0, 179)
        let west = try point(0, -179)
        // Naively subtracting longitudes gives 358 degrees, most of a
        // circumference. The real separation is 2 degrees.
        XCTAssertEqual(
            GreatCircle.centralAngle(from: east, to: west) * 180.0 / Double.pi,
            2.0,
            accuracy: 1e-9
        )
        XCTAssertEqual(
            GreatCircle.distanceKm(from: east, to: west, on: .earth),
            222.38985328911747,
            accuracy: 1e-9
        )
    }

    func testAntimeridianIsSymmetric() throws {
        let east = try point(0, 179)
        let west = try point(0, -179)
        XCTAssertEqual(
            GreatCircle.distanceKm(from: east, to: west, on: .earth),
            GreatCircle.distanceKm(from: west, to: east, on: .earth),
            accuracy: 1e-12
        )
    }

    /// A 0.2 degree step across the antimeridian at 10 N must equal the same
    /// step away from it at 10 N. If the wrap is wrong the first is ~360
    /// degrees larger.
    func testAntimeridianStepMatchesTheSameStepElsewhere() throws {
        let across = GreatCircle.distanceKm(
            from: try point(10, 179.9),
            to: try point(10, -179.9),
            on: .earth
        )
        let elsewhere = GreatCircle.distanceKm(
            from: try point(10, 0),
            to: try point(10, 0.2),
            on: .earth
        )
        XCTAssertEqual(across, elsewhere, accuracy: 1e-9)
        // The small-angle answer for a pure longitude step at 10 N. The
        // second-order term is about 3e-7 km, hence the loose tolerance.
        XCTAssertEqual(across, 0.2 * degreeKm * cos(10.0 * Double.pi / 180.0), accuracy: 1e-5)
    }

    func testAntimeridianAtThePoleIsZero() throws {
        let a = try point(90, 179.9)
        let b = try point(90, -179.9)
        XCTAssertEqual(GreatCircle.centralAngle(from: a, to: b), 0, accuracy: 1e-15)
    }

    // MARK: - Poles

    func testLongitudeIsIrrelevantAtThePole() throws {
        let a = try point(90, 0)
        for lon in [-179.0, -90.0, 0.0, 45.0, 179.0] {
            let b = try point(90, lon)
            XCTAssertEqual(GreatCircle.centralAngle(from: a, to: b), 0, accuracy: 1e-15)
        }
    }

    func testPoleToPoleIsHalfACircumference() throws {
        let north = try point(90, 0)
        let south = try point(-90, 0)
        XCTAssertEqual(
            GreatCircle.distanceKm(from: north, to: south, on: .earth),
            Double.pi * 6371.0,
            accuracy: 1e-9
        )
    }

    func testNearPolePointsAreNotTreatedAsEqual() throws {
        let a = try point(89.99, 0)
        let b = try point(89.99, 180)
        // Two hundredths of a degree of latitude apart at the pole, plus a
        // 180 degree meridian swing that contributes almost nothing.
        let angle = GreatCircle.centralAngle(from: a, to: b) * 180.0 / Double.pi
        XCTAssertEqual(angle, 0.02, accuracy: 1e-9)
    }

    // MARK: - Consistency with the vector path

    /// Haversine in lat/lon and atan2 on the unit vectors are independent
    /// implementations of the same angle. They must agree everywhere,
    /// including at the poles and across the antimeridian.
    func testHaversineAgreesWithVectorAngle() throws {
        for latA in latitudeGrid {
            for lonA in longitudeGrid {
                let a = try point(latA, lonA)
                for latB in latitudeGrid {
                    let b = try point(latB, (lonA + 137.5))
                    let byCoordinates = GreatCircle.centralAngle(from: a, to: b)
                    let byVectors = GreatCircle.centralAngle(from: a.unitVector, to: b.unitVector)
                    XCTAssertEqual(
                        byCoordinates,
                        byVectors,
                        accuracy: 1e-12,
                        "lat \(latA) lon \(lonA) to lat \(latB)"
                    )
                }
            }
        }
    }

    func testVectorCentralAngleRejectsDegenerateInput() {
        XCTAssertTrue(GreatCircle.centralAngle(from: Vector3.zero, to: Vector3.north).isNaN)
        XCTAssertTrue(GreatCircle.centralAngle(from: Vector3.north, to: Vector3.zero).isNaN)
    }

    func testVectorCentralAngleHandlesAntipodalVectors() {
        let north = Vector3(x: 0, y: 1, z: 0)
        let south = Vector3(x: 0, y: -1, z: 0)
        XCTAssertEqual(GreatCircle.centralAngle(from: north, to: south), .pi, accuracy: 1e-12)
    }

    // MARK: - Other bodies and altitude

    func testDistanceScalesWithTheBodyRadius() throws {
        let a = try point(0, 0)
        let b = try point(90, 0)
        XCTAssertEqual(
            GreatCircle.distanceKm(from: a, to: b, on: .mars),
            Double.pi / 2 * 3389.5,
            accuracy: 1e-9
        )
        XCTAssertEqual(
            GreatCircle.distanceKm(from: a, to: b, on: .moon),
            Double.pi / 2 * 1737.4,
            accuracy: 1e-9
        )
    }

    func testAltitudeIncreasesTheArcLength() throws {
        let a = try point(0, 0)
        let b = try point(0, 1)
        let onGround = GreatCircle.distanceKm(from: a, to: b, on: .earth)
        let atAltitude = GreatCircle.distanceKm(from: a, to: b, on: .earth, altitudeKm: 1000)
        XCTAssertEqual(atAltitude, onGround * (7371.0 / 6371.0), accuracy: 1e-9)
    }

    func testInvalidAltitudeIsNotANumber() throws {
        let a = try point(0, 0)
        let b = try point(0, 1)
        XCTAssertTrue(GreatCircle.distanceKm(from: a, to: b, on: .earth, altitudeKm: -1).isNaN)
        XCTAssertTrue(GreatCircle.distanceKm(from: a, to: b, on: .earth, altitudeKm: .nan).isNaN)
    }

    func testGeoPointShortcutsUseTheSameMath() throws {
        let a = try point(10, 20)
        let b = try point(-30, 140)
        XCTAssertEqual(a.angularDistanceDegrees(to: b) * Double.pi / 180.0, GreatCircle.centralAngle(from: a, to: b), accuracy: 1e-12)
        XCTAssertEqual(a.distanceKm(to: b, on: .earth), GreatCircle.distanceKm(from: a, to: b, on: .earth), accuracy: 1e-12)
    }
}
