import Foundation
import XCTest
@testable import FrontierAdsCore

/// The same cases the iPhone app's vitest suite runs
/// (app/src/core/__tests__/ads.test.ts). If either side changes behaviour,
/// one of the two suites fails.
final class FixtureTests: XCTestCase {
    private static let fixture: [String: JSONValue] = {
        let url = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("Fixtures/ad-cases.json")
        let data = try! Data(contentsOf: url)
        guard case .object(let o) = try! JSONDecoder().decode(JSONValue.self, from: data) else {
            fatalError("fixture is not an object")
        }
        return o
    }()

    private func list(_ key: String) -> [[String: JSONValue]] {
        guard case .array(let a)? = Self.fixture[key] else { XCTFail("missing \(key)"); return [] }
        return a.compactMap { if case .object(let o) = $0 { return o } else { return nil } }
    }

    private func config(_ name: JSONValue?) -> AdsConfig {
        guard case .string(let n)? = name else { XCTFail("config name"); return .disabled }
        if n == "off" { return .disabled }
        guard case .object(let configs)? = Self.fixture["configs"], case .object(let c)? = configs[n] else {
            XCTFail("unknown config \(n)"); return .disabled
        }
        let parsed = AdsConfig.parse(c)
        XCTAssertTrue(parsed.enabled, "shared config \(n) must parse")
        return parsed
    }

    private func str(_ v: JSONValue?) -> String? { if case .string(let s)? = v { return s }; return nil }
    private func num(_ v: JSONValue?) -> Double? { if case .number(let d)? = v { return d }; return nil }
    private func bool(_ v: JSONValue?) -> Bool? { if case .bool(let b)? = v { return b }; return nil }

    private func ledger(_ v: JSONValue?) -> AdLedger {
        guard case .object(let o)? = v else { return .empty }
        var times: [Double] = []
        if case .array(let a)? = o["breakTimes"] { times = a.compactMap { num($0) } }
        return AdLedger(watchedSinceBreak: num(o["watchedSinceBreak"]) ?? 0, breakTimes: times)
    }

    func testParse() {
        let cases = list("parse")
        XCTAssertGreaterThan(cases.count, 5)
        for c in cases {
            let name = str(c["name"]) ?? "?"
            var raw: [String: JSONValue]? = nil
            if case .object(let o)? = c["raw"] { raw = o }
            let parsed = AdsConfig.parse(raw)
            XCTAssertEqual(parsed.enabled, bool(c["enabled"]), name)
            if let i = num(c["intervalSeconds"]) { XCTAssertEqual(Double(parsed.intervalSeconds), i, name) }
            if let m = num(c["maxAdSeconds"]) { XCTAssertEqual(Double(parsed.maxAdSeconds), m, name) }
            if let l = bool(c["limitedAds"]) { XCTAssertEqual(parsed.limitedAds, l, name) }
        }
    }

    func testParseBytes() {
        XCTAssertFalse(AdsConfig.parse(data: Data("{not json".utf8)).enabled)
        XCTAssertFalse(AdsConfig.parse(data: Data("[]".utf8)).enabled)
        XCTAssertTrue(AdsConfig.parse(data: Data(#"{"enabled":true,"networkCode":"21234567","adUnit":"a"}"#.utf8)).enabled)
    }

    func testPolicy() {
        let cases = list("policy")
        XCTAssertGreaterThan(cases.count, 5)
        for c in cases {
            let name = str(c["name"]) ?? "?"
            var ctx = AdBreakContext(nowSeconds: 10000)
            if case .object(let o)? = c["ctx"] {
                if let v = num(o["nowSeconds"]) { ctx.nowSeconds = v }
                if let v = bool(o["sdkAvailable"]) { ctx.sdkAvailable = v }
                if let v = bool(o["suspended"]) { ctx.suspended = v }
                if let v = bool(o["pipActive"]) { ctx.pipActive = v }
                if let v = bool(o["airPlayActive"]) { ctx.airPlayActive = v }
                if let v = bool(o["foreground"]) { ctx.foreground = v }
            }
            let d = AdBreakPolicy.decide(config(c["config"]), ledger(c["ledger"]), ctx)
            if bool(c["due"]) == true {
                XCTAssertEqual(d, .due, name)
            } else {
                XCTAssertEqual(d, .blocked(AdBlocker(rawValue: str(c["reason"]) ?? "")!), name)
            }
        }
    }

    func testRecord() {
        for c in list("record") {
            let name = str(c["name"]) ?? "?"
            let outcome = AdOutcome(rawValue: str(c["outcome"]) ?? "")!
            let got = AdBreakPolicy.recordBreak(config(c["config"]), ledger(c["ledger"]), outcome,
                                                nowSeconds: num(c["now"]) ?? 0)
            XCTAssertEqual(got, ledger(c["expect"]), name)
        }
    }

    func testTags() {
        let cases = list("tags")
        XCTAssertGreaterThan(cases.count, 1)
        for c in cases {
            let name = str(c["name"]) ?? "?"
            var ctx = AdContext()
            if case .object(let o)? = c["ctx"] {
                ctx.environment = str(o["environment"])
                ctx.provider = str(o["provider"])
                ctx.descriptionUrl = str(o["descriptionUrl"])
                if case .array(let a)? = o["subjects"] { ctx.subjects = a.compactMap { str($0) } }
            }
            XCTAssertEqual(AdTag.url(config(c["config"]), ctx, muted: bool(c["muted"]) ?? false), str(c["url"]), name)
        }
    }

    func testChildTreatmentAlwaysFirst() {
        let cfg = AdsConfig.parse(data: Data(#"{"enabled":true,"networkCode":"21234567","adUnit":"a","limitedAds":false}"#.utf8))
        let query = AdTag.url(cfg, AdContext(), muted: false).components(separatedBy: "?")[1]
        XCTAssertTrue(query.hasPrefix("tfat=1&"))
        for banned in ["ppid", "rdid", "idtype", "is_lat", "tfat=0"] {
            XCTAssertFalse(query.components(separatedBy: "&").contains { $0.hasPrefix(banned) }, banned)
        }
    }

    func testTeenTreatmentFirstWhenPublished() {
        let cfg = AdsConfig.parse(data: Data(#"{"enabled":true,"networkCode":"21234567","adUnit":"a","ageTreatment":"teen"}"#.utf8))
        XCTAssertEqual(cfg.ageTreatment, .teen)
        let query = AdTag.url(cfg, AdContext(), muted: false).components(separatedBy: "?")[1]
        XCTAssertTrue(query.hasPrefix("tfat=2&"))
        XCTAssertEqual(query.components(separatedBy: "&").filter { $0.hasPrefix("tfat=") }, ["tfat=2"])
    }
}
