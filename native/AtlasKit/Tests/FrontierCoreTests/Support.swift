import Foundation
import XCTest
@testable import FrontierCore

/// The repository root, from this file's location.
let repoRoot = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent() // FrontierCoreTests
    .deletingLastPathComponent() // Tests
    .deletingLastPathComponent() // AtlasKit
    .deletingLastPathComponent() // native
    .deletingLastPathComponent()

let shippedCatalogURL = repoRoot.appendingPathComponent("app/public/catalog/frontier-catalog.json")

/// A catalog item that passes every gate, as JSON, so a test can break one
/// field at a time.
func cleanItemJSON(id: String = "nasa:test", overrides: [String: Any] = [:]) -> [String: Any] {
    var item: [String: Any] = [
        "id": id,
        "provider": "nasa",
        "title": "Saturn V rollout",
        "description": "The rocket rolls out to the pad.",
        "stream": ["url": "https://example.org/a.mp4", "type": "mp4", "width": 1920, "height": 1080, "durationSeconds": 60],
        "imagery": ["posterUrl": "https://example.org/a.jpg"],
        "channel": "space",
        "tags": ["Apollo"],
        "environment": "launch_site",
        "availability": "on_demand",
        "location": ["type": "launch_site", "latitude": 28.6, "longitude": -80.6, "accuracy": "approximate", "displayName": "Kennedy Space Center", "coordinateSource": "test"],
        "rights": ["classification": "government_work", "commercialUseAllowed": true, "attributionRequired": true, "attributionText": "NASA"],
        "safety": ["graphicContent": false, "disturbingContent": false, "identifiablePersons": false, "sensitiveMilitaryContent": false, "explicitContent": false, "uncertainRights": false],
        "ranking": ["contentQuality": 0.7, "freshness": 0.5, "baseWeight": 1],
        "subjects": ["space"],
        "health": ["streamReachable": true],
    ]
    for (k, v) in overrides { item[k] = v }
    return item
}

func makeItem(_ json: [String: Any]) throws -> MediaItem {
    let data = try JSONSerialization.data(withJSONObject: json)
    return try JSONDecoder().decode(MediaItem.self, from: data)
}

func item(id: String = "nasa:test", _ overrides: [String: Any] = [:]) throws -> MediaItem {
    try makeItem(cleanItemJSON(id: id, overrides: overrides))
}

/// Deterministic random numbers for the shuffle tests.
struct SeededRandom {
    private var state: UInt64
    init(seed: UInt64) { state = seed &+ 0x9E3779B97F4A7C15 }
    mutating func next() -> Double {
        state = state &* 6364136223846793005 &+ 1442695040888963407
        return Double(state >> 11) / Double(1 << 53)
    }
}
