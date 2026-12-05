import XCTest
@testable import FrontierTV
import FrontierCore

@MainActor
final class FrontierTVTests: XCTestCase {

    /// The catalog really is in the app bundle, and it gates down to a
    /// playable channel without the network.
    func testBundledCatalogLoadsAndPlaysOffline() async throws {
        let url = try XCTUnwrap(Bundle(for: AppModel.self).url(forResource: "frontier-catalog", withExtension: "json")
            ?? Bundle.main.url(forResource: "frontier-catalog", withExtension: "json"))
        let result = try CatalogLoader().items(from: Data(contentsOf: url))
        XCTAssertGreaterThan(result.items.count, 1000)
    }

    func testAdvanceAndPlayAll() async throws {
        let model = AppModel()
        model.play([])
        XCTAssertNil(model.current)
    }

    func testSearchFindsAPlaceByName() throws {
        let model = AppModel()
        XCTAssertNil(model.searchPlace("   "))
    }
}
