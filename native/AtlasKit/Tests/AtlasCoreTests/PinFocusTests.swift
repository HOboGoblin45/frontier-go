import XCTest
@testable import AtlasCore

final class PinFocusTests: XCTestCase {

    /// A pin is just a location in the app; the tests use a struct with an id
    /// so a mistaken pick is readable in the failure output.
    struct Pin: Equatable {
        let id: String
        let point: GeoPoint
        var direction: Vector3 { point.unitVector }
    }

    func pin(_ id: String, _ latitude: Double, _ longitude: Double) throws -> Pin {
        Pin(id: id, point: try point(latitude, longitude))
    }

    func testPicksTheNearestPin() throws {
        let pins = [
            try pin("west", 0, -5),
            try pin("centre", 0, 0),
            try pin("east", 0, 5),
        ]
        let reticle = try point(0, 4).unitVector

        let result = try XCTUnwrap(
            PinFocus.snap(to: reticle, candidates: pins, maxAngleDegrees: 10) { $0.direction }
        )
        XCTAssertEqual(result.item.id, "east")
        XCTAssertEqual(result.angleDegrees, 1, accuracy: 1e-9)
    }

    func testReturnsNilWhenNothingIsInsideTheCone() throws {
        let pins = [try pin("far", 0, 0)]
        let reticle = try point(0, 20).unitVector
        XCTAssertNil(PinFocus.nearest(to: reticle, candidates: pins, maxAngleDegrees: 5) { $0.direction })
        XCTAssertNotNil(PinFocus.nearest(to: reticle, candidates: pins, maxAngleDegrees: 25) { $0.direction })
    }

    func testBoundaryIsInclusive() throws {
        let pins = [try pin("edge", 0, 0)]
        let reticle = try point(0, 10).unitVector
        // Exactly on the limit must count; a cone that excludes its own edge
        // makes the reticle feel like it drops the pin it is touching.
        XCTAssertNotNil(PinFocus.nearest(to: reticle, candidates: pins, maxAngleDegrees: 10.000000001) { $0.direction })
        XCTAssertNil(PinFocus.nearest(to: reticle, candidates: pins, maxAngleDegrees: 9.999999999) { $0.direction })
    }

    func testTiesGoToTheEarlierCandidate() throws {
        let pins = [
            try pin("a", 0, 2),
            try pin("b", 0, -2),
        ]
        let reticle = try point(0, 0).unitVector
        let chosen = try XCTUnwrap(
            PinFocus.nearest(to: reticle, candidates: pins, maxAngleDegrees: 5) { $0.direction }
        )
        XCTAssertEqual(chosen.id, "a")
    }

    func testReticleMagnitudeDoesNotMatter() throws {
        let pins = [try pin("target", 30, 120)]
        let unit = try point(30, 121).unitVector
        let huge = unit.scaled(by: 100_000)
        let tiny = unit.scaled(by: 0.0001)

        XCTAssertEqual(
            PinFocus.nearest(to: huge, candidates: pins, maxAngleDegrees: 5) { $0.direction }?.id,
            "target"
        )
        XCTAssertEqual(
            PinFocus.nearest(to: tiny, candidates: pins, maxAngleDegrees: 5) { $0.direction }?.id,
            "target"
        )
    }

    func testDegenerateReticleAndLimitsReturnNil() throws {
        let pins = [try pin("target", 0, 0)]
        XCTAssertNil(PinFocus.nearest(to: Vector3.zero, candidates: pins, maxAngleDegrees: 90) { $0.direction })
        XCTAssertNil(PinFocus.nearest(to: Vector3(x: .nan, y: 0, z: 1), candidates: pins, maxAngleDegrees: 90) { $0.direction })
        XCTAssertNil(PinFocus.nearest(to: Vector3.north, candidates: pins, maxAngleDegrees: -1) { $0.direction })
        XCTAssertNil(PinFocus.nearest(to: Vector3.north, candidates: pins, maxAngleDegrees: .nan) { $0.direction })
    }

    func testDegenerateCandidatesAreSkipped() throws {
        let pins = [try pin("target", 0, 3)]
        let invalid: [Vector3] = [.zero, Vector3(x: .nan, y: 0, z: 1)]
        let reticle = try point(0, 0).unitVector

        let chosen = try XCTUnwrap(
            PinFocus.nearest(to: reticle, candidates: invalid + [pins[0].direction], maxAngleDegrees: 10) { $0 }
        )
        XCTAssertEqual(chosen, pins[0].direction)
    }

    func testEmptyCandidateListReturnsNil() throws {
        let reticle = try point(0, 0).unitVector
        let empty: [Pin] = []
        XCTAssertNil(PinFocus.nearest(to: reticle, candidates: empty, maxAngleDegrees: 30) { $0.direction })
    }

    func testSnappingAtThePole() throws {
        // Two pins on opposite meridians but close to the pole. In screen
        // space they are as far apart as the globe is wide; in angle they are
        // a fraction of a degree apart.
        let pins = [
            try pin("north-near", 89.9, 0),
            try pin("south-far", -89.9, 0),
        ]
        let reticle = Vector3.north
        let result = try XCTUnwrap(
            PinFocus.snap(to: reticle, candidates: pins, maxAngleDegrees: 1) { $0.direction }
        )
        XCTAssertEqual(result.item.id, "north-near")
        XCTAssertEqual(result.angleDegrees, 0.1, accuracy: 1e-9)
    }

    func testSnappingAcrossTheAntimeridian() throws {
        let pins = [
            try pin("east", 0, -179.5),
            try pin("west", 0, 179.5),
        ]
        // Reticle just on the 180 side, between the two.
        let reticle = try point(0, 179.9).unitVector
        let result = try XCTUnwrap(
            PinFocus.snap(to: reticle, candidates: pins, maxAngleDegrees: 5) { $0.direction }
        )
        XCTAssertEqual(result.item.id, "west")
        XCTAssertEqual(result.angleDegrees, 0.4, accuracy: 1e-9)
    }

    func testReturnedAngleMatchesTheDistanceFunction() throws {
        let pins = [try pin("somewhere", -17.5, 44.25)]
        let reticle = try point(23.0, 40.0).unitVector
        let result = try XCTUnwrap(
            PinFocus.snap(to: reticle, candidates: pins, maxAngleDegrees: 90) { $0.direction }
        )
        let expected = reticle.angle(to: pins[0].direction) * 180 / Double.pi
        XCTAssertEqual(result.angleDegrees, expected, accuracy: 1e-9)
        XCTAssertEqual(
            result.angleDegrees,
            (try XCTUnwrap(GeoPoint(unitVector: reticle))).angularDistanceDegrees(to: pins[0].point),
            accuracy: 1e-9
        )
    }
}
