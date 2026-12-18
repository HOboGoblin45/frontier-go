import XCTest
import AtlasCore
@testable import FrontierCore

final class PlacesTests: XCTestCase {

    func testItemsInOneCellBecomeOnePlaceWithTheBestPrecision() throws {
        let a = try item(id: "a", ["location": ["type": "underwater", "latitude": 60.741, "longitude": -146.881, "accuracy": "region", "regionName": "Gulf of Alaska", "coordinateSource": "t"]])
        let b = try item(id: "b", ["location": ["type": "underwater", "latitude": 60.746, "longitude": -146.882, "accuracy": "site", "displayName": "Bligh Island", "coordinateSource": "t"]])
        let c = try item(id: "c", ["location": ["type": "underwater", "latitude": 10, "longitude": 10, "accuracy": "region", "coordinateSource": "t"]])
        let places = AtlasIndex.places(on: .earth, from: [a, b, c])
        XCTAssertEqual(places.count, 2)
        XCTAssertEqual(places[0].items.count, 2)
        XCTAssertEqual(places[0].precision, .site)
        XCTAssertEqual(places[1].precision, .regionReference)
        XCTAssertEqual(places[1].precision.label, "Region reference point")
    }

    func testNoCoordinatesMeansNoPinEverAndOffEarthGoesToItsBody() throws {
        let mission = try item(id: "m", ["location": ["type": "moon", "celestialBody": "moon", "accuracy": "mission", "displayName": "The Moon"]])
        let unknown = try item(id: "u", ["location": ["type": "unknown", "accuracy": "unknown"]])
        XCTAssertTrue(AtlasIndex.places(on: .earth, from: [mission, unknown]).isEmpty)
        XCTAssertTrue(AtlasIndex.places(on: .moon, from: [mission, unknown]).isEmpty)
        XCTAssertEqual(AtlasIndex.unpinned(on: .moon, from: [mission, unknown]).items.map(\.id), ["m"])
        XCTAssertTrue(AtlasIndex.unpinned(on: .earth, from: [mission, unknown]).items.isEmpty)
    }

    func testOutOfRangeCoordinatesAreNotPlotted() throws {
        let bad = try item(id: "x", ["location": ["type": "underwater", "latitude": 95, "longitude": 10, "accuracy": "site"]])
        XCTAssertNil(Geography.point(of: bad.location))
    }

    func testItemsNearAreNearestFirst() throws {
        let near = try item(id: "near", ["location": ["type": "x", "latitude": 28.6, "longitude": -80.6, "accuracy": "site"]])
        let mid = try item(id: "mid", ["location": ["type": "x", "latitude": 28.0, "longitude": -80.6, "accuracy": "site"]])
        let far = try item(id: "far", ["location": ["type": "x", "latitude": 0, "longitude": 0, "accuracy": "site"]])
        let p = try XCTUnwrap(GeoPoint(latitude: 28.6, longitude: -80.6))
        XCTAssertEqual(AtlasIndex.itemsNear(p, in: [far, mid, near]).map(\.item.id), ["near", "mid"])
    }

    func testSeparationMirrorsGeoTs() throws {
        let orbit = try item(id: "o", ["location": ["type": "earth_orbit", "accuracy": "mission"]])
        let ksc = try item()
        XCTAssertEqual(Geography.separation(orbit.location, ksc.location), 1)
        XCTAssertEqual(Geography.separation(orbit.location, orbit.location), 0.25)
        XCTAssertEqual(Geography.separation(ksc.location, ksc.location), 0)
        XCTAssertEqual(Geography.separation(nil, ksc.location), 0.5)
    }

    func testHeadlines() throws {
        let deep = try item(["location": ["type": "underwater", "displayName": "Bligh Island", "depthMeters": 1234.4, "accuracy": "site"]])
        XCTAssertEqual(Geography.headline(deep.location), "Bligh Island · 1,234 m below sea level")
        XCTAssertEqual(Geography.accuracyNote(deep.location), "Dive site")
        XCTAssertEqual(Geography.headline(nil), "Location not recorded")
    }
}

final class ControllerProtocolTests: XCTestCase {

    func testRoundTripAndPartialFrames() throws {
        let messages: [ControllerMessage] = [
            .hello(version: 1), .rotate(dLongitude: 4, dLatitude: -2), .zoom(factor: 0.8),
            .flyTo(latitude: 28.6, longitude: -80.6), .showBody("mars"), .select, .playPlace, .playPause,
            .search("Yellowstone"),
            .state(body: "earth", latitude: 1, longitude: 2, altitudeKm: 3, placeName: nil),
        ]
        var stream = Data()
        for m in messages { stream.append(try ControllerFraming.encode(m)) }

        // Deliver the bytes in awkward pieces, as a socket does.
        var buffer = Data()
        var received: [ControllerMessage] = []
        var offset = 0
        while offset < stream.count {
            let end = min(stream.count, offset + 7)
            buffer.append(stream[offset..<end])
            received += try ControllerFraming.decodeFrames(from: &buffer)
            offset = end
        }
        XCTAssertEqual(received, messages)
        XCTAssertTrue(buffer.isEmpty)
    }

    func testOversizeAndGarbageFramesAreRefused() {
        var huge = Data([0x7F, 0xFF, 0xFF, 0xFF])
        XCTAssertThrowsError(try ControllerFraming.decodeFrames(from: &huge)) {
            XCTAssertEqual($0 as? ControllerFraming.FramingError, .frameTooLarge(0x7FFF_FFFF))
        }
        var garbage = Data([0, 0, 0, 3, 0x41, 0x42, 0x43])
        XCTAssertThrowsError(try ControllerFraming.decodeFrames(from: &garbage))
        XCTAssertThrowsError(try ControllerFraming.encode(.search(String(repeating: "x", count: 20_000))))
    }

    func testSanitize() {
        XCTAssertNil(ControllerMessage.zoom(factor: 0).sanitized)
        XCTAssertNil(ControllerMessage.zoom(factor: .nan).sanitized)
        XCTAssertEqual(ControllerMessage.zoom(factor: 1000).sanitized, .zoom(factor: 10))
        XCTAssertEqual(ControllerMessage.rotate(dLongitude: 900, dLatitude: -900).sanitized, .rotate(dLongitude: 180, dLatitude: -90))
        XCTAssertNil(ControllerMessage.flyTo(latitude: 91, longitude: 0).sanitized)
        XCTAssertNil(ControllerMessage.search("   ").sanitized)
        XCTAssertEqual(ControllerMessage.search(String(repeating: "a", count: 500)).sanitized, .search(String(repeating: "a", count: 120)))
    }
}

final class CatalogLoaderTests: XCTestCase {
    func testShouldAdoptMirrorsCatalogTs() {
        let now = (generatedAt: "2026-11-30T19:11:11.245Z" as String?, count: 7000)
        XCTAssertTrue(CatalogLoader.shouldAdopt(current: now, candidate: ("2026-12-07T00:00:00.000Z", 7100)))
        XCTAssertFalse(CatalogLoader.shouldAdopt(current: now, candidate: ("2026-11-01T00:00:00.000Z", 7100)), "older")
        XCTAssertFalse(CatalogLoader.shouldAdopt(current: now, candidate: ("2026-12-07T00:00:00.000Z", 4199)), "under 60 percent")
        XCTAssertTrue(CatalogLoader.shouldAdopt(current: now, candidate: ("2026-12-07T00:00:00.000Z", 4200)))
        XCTAssertFalse(CatalogLoader.shouldAdopt(current: (nil, 0), candidate: ("2026-12-07T00:00:00Z", 49)), "floor of 50")
        XCTAssertTrue(CatalogLoader.shouldAdopt(current: (nil, 0), candidate: ("2026-12-07T00:00:00Z", 50)))
        XCTAssertFalse(CatalogLoader.shouldAdopt(current: now, candidate: (nil, 7100)))
    }
}
