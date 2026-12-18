import XCTest
@testable import FrontierCore

/// The two gates must agree about every item that ships.
///
/// The TypeScript side writes its verdicts with
/// `npx tsx tools/native/export.ts --verdicts <file>` and passes the file in
/// `FRONTIER_TS_VERDICTS`; the native CI job does exactly that before
/// `swift test`. Without the variable, the comparison is skipped, but the
/// shipped catalog is still decoded and gated so a schema change cannot slip
/// past a local run.
final class ParityTests: XCTestCase {

    func testShippedCatalogDecodesWithoutDroppingAnything() throws {
        let data = try Data(contentsOf: shippedCatalogURL)
        let raw = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        let rawCount = try XCTUnwrap(raw["items"] as? [Any]).count
        let t0 = Date()
        let file = try JSONDecoder().decode(CatalogFile.self, from: data)
        let t1 = Date()
        XCTAssertEqual(file.items.count, rawCount, "items the Swift model could not decode")
        XCTAssertGreaterThan(Gates().productionItems(file.items).count, 1000)
        let t2 = Date()
        // Startup cost on a TV is decode plus gate; printed so CI shows it.
        print(String(format: "catalog: %d items, decode %.2f s, gate %.2f s (debug build)", file.items.count, t1.timeIntervalSince(t0), t2.timeIntervalSince(t1)))
    }

    func testSwiftAndTypeScriptGatesAgreeOnEveryShippedItem() throws {
        guard let path = ProcessInfo.processInfo.environment["FRONTIER_TS_VERDICTS"] else {
            throw XCTSkip("FRONTIER_TS_VERDICTS not set; run tools/native/export.ts --verdicts first")
        }
        struct Verdict: Decodable { let eligible: Bool; let reasons: [String] }
        struct Dump: Decodable { let count: Int; let verdicts: [String: Verdict] }
        let dump = try JSONDecoder().decode(Dump.self, from: Data(contentsOf: URL(fileURLWithPath: path)))
        let file = try JSONDecoder().decode(CatalogFile.self, from: Data(contentsOf: shippedCatalogURL))
        XCTAssertEqual(file.items.count, dump.count)

        let gates = Gates()
        var disagreements: [String] = []
        for item in file.items {
            guard let expected = dump.verdicts[item.id] else {
                disagreements.append("\(item.id): no TypeScript verdict")
                continue
            }
            let swift = gates.evaluate(item)
            if swift.eligible != expected.eligible || swift.reasons != expected.reasons {
                disagreements.append("\(item.id): ts=\(expected.reasons) swift=\(swift.reasons)")
            }
        }
        XCTAssertTrue(disagreements.isEmpty, "\(disagreements.count) disagreements, first: \(disagreements.prefix(5))")
    }

    /// The shipped file is all eligible (the pipeline filtered it), so the
    /// rejection paths are exercised on deliberately broken copies of real
    /// items too: same item, one field changed, both sides must reject.
    func testRealItemsWithOneFieldBrokenAreRejected() throws {
        let data = try Data(contentsOf: shippedCatalogURL)
        let raw = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        let items = try XCTUnwrap(raw["items"] as? [[String: Any]]).prefix(200)
        let gates = Gates()
        for var json in items {
            json["rights"] = ["classification": "unknown", "commercialUseAllowed": true, "attributionRequired": false]
            XCTAssertFalse(gates.evaluate(try makeItem(json)).eligible)
        }
    }
}
