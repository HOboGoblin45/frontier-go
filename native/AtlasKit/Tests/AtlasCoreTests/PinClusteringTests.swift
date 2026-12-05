import XCTest
@testable import AtlasCore

final class PinClusteringTests: XCTestCase {

    struct Pin: Equatable {
        let id: String
        let point: GeoPoint
        var direction: Vector3 { point.unitVector }
    }

    func pin(_ id: String, _ latitude: Double, _ longitude: Double) throws -> Pin {
        Pin(id: id, point: try point(latitude, longitude))
    }

    func testEmptyInputProducesNoClusters() {
        let empty: [Pin] = []
        let clusters = PinClustering.clusters(of: empty, thresholdDegrees: 5) { $0.direction }
        XCTAssertTrue(clusters.isEmpty)
    }

    func testNearbyPinsCollapseIntoOneCluster() throws {
        let pins = [
            try pin("a", 10, 20),
            try pin("b", 10.4, 20.3),
            try pin("c", 10.1, 19.8),
        ]
        let clusters = PinClustering.clusters(of: pins, thresholdDegrees: 5) { $0.direction }
        XCTAssertEqual(clusters.count, 1)
        XCTAssertEqual(clusters[0].count, 3)
        XCTAssertEqual(clusters[0].members.map(\.id), ["a", "b", "c"])
        XCTAssertEqual(clusters[0].center.latitude, 10.2, accuracy: 0.05)
        XCTAssertEqual(clusters[0].center.longitude, 20.0, accuracy: 0.05)
        XCTAssertEqual(clusters[0].direction.length, 1, accuracy: 1e-12)
    }

    func testStrictThresholdKeepsPinsApart() throws {
        let pins = [
            try pin("a", 10, 20),
            try pin("b", 10.4, 20.3),
            try pin("c", 10.1, 19.8),
        ]
        let clusters = PinClustering.clusters(of: pins, thresholdDegrees: 0.01) { $0.direction }
        XCTAssertEqual(clusters.count, 3)
        XCTAssertEqual(clusters.map(\.count), [1, 1, 1])
    }

    func testEveryCandidateAppearsExactlyOnce() throws {
        var pins: [Pin] = []
        var index = 0
        for lat in stride(from: -60.0, through: 60.0, by: 17.0) {
            for lon in stride(from: -170.0, through: 170.0, by: 23.0) {
                pins.append(try pin("p\(index)", lat, lon))
                index += 1
            }
        }
        for threshold in [0.0, 0.5, 3.0, 15.0, 90.0] {
            let clusters = PinClustering.clusters(of: pins, thresholdDegrees: threshold) { $0.direction }
            let total = clusters.reduce(0) { $0 + $1.count }
            XCTAssertEqual(total, pins.count, "threshold \(threshold)")
            let ids = clusters.flatMap { $0.members.map(\.id) }
            XCTAssertEqual(Set(ids).count, pins.count, "threshold \(threshold)")
        }
    }

    func testClustersMergeAsTheThresholdGrows() throws {
        let pins = [
            try pin("a", 0, 0),
            try pin("b", 0, 1),
            try pin("c", 0, 2),
            try pin("d", 0, 40),
        ]
        let fine = PinClustering.clusters(of: pins, thresholdDegrees: 0.5) { $0.direction }
        let medium = PinClustering.clusters(of: pins, thresholdDegrees: 2) { $0.direction }
        let coarse = PinClustering.clusters(of: pins, thresholdDegrees: 60) { $0.direction }
        XCTAssertEqual(fine.count, 4)
        XCTAssertEqual(medium.count, 2)
        XCTAssertEqual(coarse.count, 1)
    }

    func testPinsAcrossTheAntimeridianClusterTogether() throws {
        let pins = [
            try pin("east", 0, 179.5),
            try pin("west", 0, -179.5),
            try pin("greenwich", 0, 0.5),
        ]
        let clusters = PinClustering.clusters(of: pins, thresholdDegrees: 2) { $0.direction }
        XCTAssertEqual(clusters.count, 2)
        XCTAssertEqual(clusters[0].count, 2)
        XCTAssertEqual(clusters[0].members.map(\.id), ["east", "west"])
        // The centroid of 179.5 E and 179.5 W is the antimeridian itself.
        XCTAssertEqual(abs(clusters[0].center.longitude), 180, accuracy: 1e-6)
        XCTAssertEqual(clusters[0].center.latitude, 0, accuracy: 1e-6)
    }

    func testPolePinsClusterByAngleNotByLongitude() throws {
        // Four pins on different meridians, all within a degree of the pole.
        // In longitude they are up to 180 apart; in angle they are within 1.
        let pins = [
            try pin("a", 89.5, 0),
            try pin("b", 89.5, 90),
            try pin("c", 89.5, 180),
            try pin("d", 89.5, -90),
        ]
        let clusters = PinClustering.clusters(of: pins, thresholdDegrees: 2) { $0.direction }
        XCTAssertEqual(clusters.count, 1)
        XCTAssertEqual(clusters[0].count, 4)
        // The centroid of the four is the pole.
        XCTAssertEqual(clusters[0].center.latitude, 90, accuracy: 1e-6)
    }

    func testDegenerateDirectionsAreSkipped() throws {
        let pins = [try pin("good", 0, 0)]
        let directions: [Vector3] = [.zero, Vector3(x: .nan, y: 0, z: 1), pins[0].direction]
        let clusters = PinClustering.clusters(of: directions, thresholdDegrees: 5) { $0 }
        XCTAssertEqual(clusters.count, 1)
        XCTAssertEqual(clusters[0].count, 1)
    }

    func testExactlyAntipodalPinsDoNotProduceAZeroCentroid() throws {
        let pins = [
            try pin("a", 0, 0),
            try pin("b", 0, 180),
        ]
        // 180 degrees is the only threshold at which exactly antipodal pins
        // can share a cluster, and the arithmetic is exact here: 180*(pi/180)
        // is pi to the bit, and the angle between the two is exactly pi.
        let clusters = PinClustering.clusters(of: pins, thresholdDegrees: 180) { $0.direction }
        XCTAssertEqual(clusters.count, 1)
        XCTAssertEqual(clusters[0].count, 2)
        // The mean of two opposite directions is zero; the cluster keeps the
        // last meaningful centroid rather than a vector pointing nowhere.
        XCTAssertEqual(clusters[0].direction.length, 1, accuracy: 1e-12)
        XCTAssertEqual(clusters[0].center.latitude, 0, accuracy: 1e-9)
        XCTAssertEqual(clusters[0].center.longitude, 0, accuracy: 1e-9)
    }

    func testAntipodalPinsStayApartBelowOneHundredAndEighty() throws {
        let pins = [
            try pin("a", 0, 0),
            try pin("b", 0, 180),
        ]
        let clusters = PinClustering.clusters(of: pins, thresholdDegrees: 179.9) { $0.direction }
        XCTAssertEqual(clusters.count, 2)
        XCTAssertEqual(clusters.map(\.count), [1, 1])
    }

    func testNegativeAndNonFiniteThresholdsBehaveAsZero() throws {
        let pins = [
            try pin("a", 0, 0),
            try pin("a-again", 0, 0),
            try pin("b", 0, 10),
        ]
        for threshold in [-5.0, .nan, .infinity] {
            let clusters = PinClustering.clusters(of: pins, thresholdDegrees: threshold) { $0.direction }
            XCTAssertEqual(clusters.count, 2, "threshold \(threshold)")
            XCTAssertEqual(clusters.map(\.count), [2, 1], "threshold \(threshold)")
        }
    }

    func testCoincidentPinsClusterAtZeroThreshold() throws {
        let pins = [
            try pin("a", 45, 45),
            try pin("b", 45, 45),
        ]
        let clusters = PinClustering.clusters(of: pins, thresholdDegrees: 0) { $0.direction }
        XCTAssertEqual(clusters.count, 1)
        XCTAssertEqual(clusters[0].count, 2)
    }

    // MARK: - Zoom level to threshold

    func testThresholdShrinksAsTheFieldOfViewNarrows() {
        let wide = PinClustering.thresholdDegrees(fieldOfViewDegrees: 60, targetColumns: 6)
        let close = PinClustering.thresholdDegrees(fieldOfViewDegrees: 6, targetColumns: 6)
        XCTAssertEqual(wide, 10, accuracy: 1e-12)
        XCTAssertEqual(close, 1, accuracy: 1e-12)
        XCTAssertLessThan(close, wide)
    }

    func testThresholdRejectsNonsense() {
        XCTAssertEqual(PinClustering.thresholdDegrees(fieldOfViewDegrees: 0, targetColumns: 6), 0)
        XCTAssertEqual(PinClustering.thresholdDegrees(fieldOfViewDegrees: -10, targetColumns: 6), 0)
        XCTAssertEqual(PinClustering.thresholdDegrees(fieldOfViewDegrees: .nan, targetColumns: 6), 0)
        XCTAssertEqual(PinClustering.thresholdDegrees(fieldOfViewDegrees: 60, targetColumns: 0), 0)
        XCTAssertEqual(PinClustering.thresholdDegrees(fieldOfViewDegrees: 60, targetColumns: 0.5), 0)
        XCTAssertEqual(PinClustering.thresholdDegrees(fieldOfViewDegrees: 60, targetColumns: .infinity), 0)
    }

    func testThresholdFeedsClusteringAtTwoZoomLevels() throws {
        let pins = [
            try pin("a", 0, 0),
            try pin("b", 0, 2),
            try pin("c", 0, 4),
        ]
        let near = PinClustering.thresholdDegrees(fieldOfViewDegrees: 10, targetColumns: 10)
        let far = PinClustering.thresholdDegrees(fieldOfViewDegrees: 60, targetColumns: 5)
        XCTAssertEqual(PinClustering.clusters(of: pins, thresholdDegrees: near) { $0.direction }.count, 3)
        XCTAssertEqual(PinClustering.clusters(of: pins, thresholdDegrees: far) { $0.direction }.count, 1)
    }
}
