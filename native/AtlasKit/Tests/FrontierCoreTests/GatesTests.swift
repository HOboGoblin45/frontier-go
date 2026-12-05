import XCTest
@testable import FrontierCore

final class GatesTests: XCTestCase {
    let gates = Gates()

    func testBundledRulesLoaded() {
        let rules = GateRules.bundled
        XCTAssertEqual(rules.version, 1)
        XCTAssertFalse(rules.rights.distributable.isEmpty)
        XCTAssertTrue(rules.family.blockTerms.contains("execution"))
        XCTAssertEqual(rules.eligibility.minDurationSeconds, 8)
    }

    func testACleanItemIsEligible() throws {
        let verdict = gates.evaluate(try item())
        XCTAssertEqual(verdict.reasons, [])
        XCTAssertTrue(verdict.eligible)
    }

    // MARK: Rights fail closed

    func testRightsFailClosed() throws {
        let cases: [([String: Any], String)] = [
            (["classification": "unknown", "commercialUseAllowed": true, "attributionRequired": false], "rights:unknown"),
            (["classification": "cc_by_nc", "commercialUseAllowed": true, "attributionRequired": false], "rights:cc_by_nc"),
            (["classification": "public_domain", "commercialUseAllowed": false, "attributionRequired": false], "rights:public_domain"),
            (["classification": "public_domain", "attributionRequired": false], "rights:public_domain"),
            (["classification": "cc_by", "commercialUseAllowed": true, "attributionRequired": true], "rights:cc_by"),
            (["commercialUseAllowed": true, "attributionRequired": false], "rights:missing"),
        ]
        for (rights, reason) in cases {
            let v = gates.evaluate(try item(["rights": rights]))
            XCTAssertFalse(v.eligible, "\(rights)")
            XCTAssertEqual(v.reasons.first, reason)
        }
        var json = cleanItemJSON()
        json.removeValue(forKey: "rights")
        XCTAssertEqual(gates.evaluate(try makeItem(json)).reasons.first, "rights:missing")
    }

    func testEmptyRulesRejectEverything() throws {
        XCTAssertFalse(Gates(rules: .rejectEverything).evaluate(try item()).eligible)
    }

    // MARK: Safety

    func testSafetyMissingOrFlaggedOrMalformedBlocks() throws {
        var json = cleanItemJSON()
        json.removeValue(forKey: "safety")
        XCTAssertEqual(gates.evaluate(try makeItem(json)).reasons, ["safety:missing"])

        var flagged = cleanItemJSON()["safety"] as! [String: Any]
        flagged["graphicContent"] = true
        XCTAssertEqual(gates.evaluate(try item(["safety": flagged])).reasons, ["safety:graphicContent"])

        // A flag that is not a boolean is not "false", so the record is not clear.
        var malformed = cleanItemJSON()["safety"] as! [String: Any]
        malformed["explicitContent"] = "no"
        let decoded = try item(["safety": malformed])
        XCTAssertNil(decoded.safety?.flags["explicitContent"], "a string must not decode as a flag")
        XCTAssertEqual(gates.evaluate(decoded).reasons, ["safety:incomplete"])
    }

    // MARK: Family

    func testFamilyBlockAndReviewAndPass() throws {
        XCTAssertEqual(gates.familyReview(try item(["title": "Execution of a prisoner"])).verdict, .block)
        XCTAssertEqual(gates.familyReview(try item(["description": "Contains graphic footage of the aftermath."])).verdict, .review)
        XCTAssertEqual(gates.familyReview(try item(["title": "The battleship USS Missouri", "description": "Combat footage from 1945."])).verdict, .pass)
    }

    func testFamilyMatchesWholeWordsOnly() throws {
        // 'gore' must not fire inside 'gorey' or 'gored', nor 'nude' inside 'nudes'.
        XCTAssertEqual(gates.familyReview(try item(["title": "Gorey harbour", "description": "Nudes and gored? No: whole words only."])).verdict, .pass)
        XCTAssertEqual(gates.familyReview(try item(["title": "Gore", "description": "x"])).verdict, .block)
        XCTAssertEqual(gates.familyReview(try item(["title": "x", "description": "(gore)"])).verdict, .block)
    }

    func testPlaceGuardsMaskPlaceNamesOnly() throws {
        let rules = GateRules.bundled
        XCTAssertTrue(rules.family.placeGuards.contains("kill devil hills"))
        XCTAssertEqual(gates.familyReview(try item(["title": "Wright brothers at Kill Devil Hills"])).verdict, .pass)
    }

    func testMissingTextGoesToReview() throws {
        let v = gates.familyReview(try item(["title": "", "description": "", "subjects": []]))
        XCTAssertEqual(v, Gates.FamilyResult(verdict: .review, reasons: ["review:missing-text"]))
    }

    func testBlockReasonsListReviewReasonsAfterThem() throws {
        let v = gates.familyReview(try item(["title": "Massacre and execution"]))
        XCTAssertEqual(v.verdict, .block)
        XCTAssertEqual(v.reasons, ["block:execution", "review:massacre"])
    }

    // MARK: Stream and quality

    func testStreamAndQualityReasonsInTypeScriptOrder() throws {
        let v = gates.evaluate(try item([
            "title": "ab",
            "stream": ["url": "http://example.org/a.mp4", "type": "webm", "width": 320, "height": 240, "durationSeconds": 3],
            "imagery": [String: Any](),
            "health": ["streamReachable": false],
        ]))
        XCTAssertEqual(v.reasons, [
            "stream:not-https", "stream:type", "quality:too-short", "quality:resolution",
            "quality:no-title", "quality:no-artwork", "health:unreachable",
        ])
    }

    func testNoDurationIsAllowedOnlyForLive() throws {
        let noDuration: [String: Any] = ["url": "https://example.org/a.m3u8", "type": "hls"]
        XCTAssertEqual(gates.evaluate(try item(["stream": noDuration])).reasons, ["quality:no-duration"])
        XCTAssertTrue(gates.evaluate(try item(["stream": noDuration, "availability": "live"])).eligible)
    }

    func testTooLong() throws {
        let v = gates.evaluate(try item(["stream": ["url": "https://e.org/a.mp4", "type": "mp4", "durationSeconds": 60 * 26]]))
        XCTAssertEqual(v.reasons, ["quality:too-long"])
    }

    func testAMalformedItemDropsOnlyItself() throws {
        let good = cleanItemJSON(id: "a")
        let bad: [String: Any] = ["title": "no id or provider"]
        let file: [String: Any] = ["version": 1, "generatedAt": "2026-12-01T00:00:00.000Z", "items": [good, bad, cleanItemJSON(id: "b")]]
        let data = try JSONSerialization.data(withJSONObject: file)
        let decoded = try JSONDecoder().decode(CatalogFile.self, from: data)
        XCTAssertEqual(decoded.items.map(\.id), ["a", "b"])
    }
}
