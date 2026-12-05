import XCTest
@testable import FrontierCore

final class ShuffleTests: XCTestCase {

    func pool() throws -> [MediaItem] {
        var out: [MediaItem] = []
        for i in 0..<30 {
            let channel: String = i % 3 == 0 ? "deep_sea" : "space"
            let environment: String = i % 2 == 0 ? "orbit" : "deep_ocean"
            let latitude = Double(i * 5 - 70)
            let longitude = Double(i * 11 - 160)
            let location: [String: Any] = [
                "type": "underwater", "latitude": latitude, "longitude": longitude,
                "accuracy": "site", "coordinateSource": "t",
            ]
            out.append(try item(id: "nasa:\(i)", ["channel": channel, "environment": environment, "location": location]))
        }
        return out
    }

    func testDeckIsDeterministicForASeedAndHasNoRepeats() throws {
        let items = try pool()
        let engine = ShuffleEngine()
        var a = SeededRandom(seed: 7)
        var b = SeededRandom(seed: 7)
        let d1 = engine.buildDeck(items, context: ShuffleContext(), count: 10) { a.next() }
        let d2 = engine.buildDeck(items, context: ShuffleContext(), count: 10) { b.next() }
        XCTAssertEqual(d1.map(\.id), d2.map(\.id))
        XCTAssertEqual(Set(d1.map(\.id)).count, 10)
    }

    func testChannelFilterAndSessionExclusion() throws {
        let items = try pool()
        var rng = SeededRandom(seed: 1)
        let played = items.filter { $0.channel == "deep_sea" }.prefix(5).map(\.id)
        let deck = ShuffleEngine().buildDeck(items, context: ShuffleContext(channel: "deep_sea", sessionPlayedIds: Array(played)), count: 5) { rng.next() }
        XCTAssertEqual(deck.count, 5)
        XCTAssertTrue(deck.allSatisfy { $0.channel == "deep_sea" })
        XCTAssertTrue(Set(deck.map(\.id)).isDisjoint(with: played))
    }

    func testAnExhaustedChannelRepeatsRatherThanStops() throws {
        let items = try pool().filter { $0.channel == "deep_sea" }
        var rng = SeededRandom(seed: 3)
        let deck = ShuffleEngine().buildDeck(items, context: ShuffleContext(sessionPlayedIds: items.map(\.id)), count: 3) { rng.next() }
        XCTAssertEqual(deck.count, 3)
    }

    func testIneligibleItemsNeverEnterADeck() throws {
        var items = try pool()
        items.append(try item(id: "bad", ["rights": ["classification": "unknown", "commercialUseAllowed": true, "attributionRequired": false]]))
        var rng = SeededRandom(seed: 9)
        let deck = ShuffleEngine().buildDeck(items, context: ShuffleContext(), count: 31) { rng.next() }
        XCTAssertFalse(deck.contains { $0.id == "bad" })
    }

    func testWeightsMatchTheTypeScriptClamps() throws {
        let i = try item()
        XCTAssertEqual(ShuffleEngine.qualityWeight(i), 0.45 + 0.7 * 0.75, accuracy: 1e-12)
        XCTAssertEqual(ShuffleEngine.freshnessWeight(i), 1.0, accuracy: 1e-12)
        XCTAssertEqual(ShuffleEngine.noveltyWeight(i, recent: [i.id]), 0.12, accuracy: 1e-12)
        XCTAssertEqual(ShuffleEngine.environmentContrastWeight(i, last: i), 0.55, accuracy: 1e-12)
        XCTAssertEqual(ShuffleEngine.geographicContrastWeight(i, last: i), 0.6, accuracy: 1e-12)
    }

    func testZeroWeightsDrawUniformly() throws {
        let items = try pool()
        let picked = ShuffleEngine.drawWeighted(items, scores: Array(repeating: 0, count: items.count)) { 0.999 }
        XCTAssertEqual(picked?.id, items.last?.id)
    }
}
