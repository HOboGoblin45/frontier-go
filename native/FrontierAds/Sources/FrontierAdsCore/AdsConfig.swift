import Foundation

/// Ad configuration, published by the website. Mirrors app/src/core/ads/config.ts.
///
/// Parsing fails closed: anything missing, out of range or of the wrong type
/// gives `AdsConfig.disabled`. Age treatment is child (`tfat=1`, the default)
/// or teen (`tfat=2`); there is no value that turns it off.
public enum AgeTreatment: String, Equatable, Sendable {
    case child
    case teen
}

public struct AdsConfig: Equatable, Sendable {
    public var enabled: Bool
    public var networkCode: String
    public var adUnit: String
    public var intervalSeconds: Int
    public var maxAdSeconds: Int
    public var maxBreaksPerHour: Int
    public var noFillRetrySeconds: Int
    public var loadTimeoutSeconds: Int
    public var limitedAds: Bool
    public var ageTreatment: AgeTreatment

    public init(enabled: Bool, networkCode: String, adUnit: String, intervalSeconds: Int,
                maxAdSeconds: Int, maxBreaksPerHour: Int, noFillRetrySeconds: Int,
                loadTimeoutSeconds: Int, limitedAds: Bool, ageTreatment: AgeTreatment = .child) {
        self.enabled = enabled
        self.networkCode = networkCode
        self.adUnit = adUnit
        self.intervalSeconds = intervalSeconds
        self.maxAdSeconds = maxAdSeconds
        self.maxBreaksPerHour = maxBreaksPerHour
        self.noFillRetrySeconds = noFillRetrySeconds
        self.loadTimeoutSeconds = loadTimeoutSeconds
        self.limitedAds = limitedAds
        self.ageTreatment = ageTreatment
    }

    public static let disabled = AdsConfig(
        enabled: false, networkCode: "", adUnit: "", intervalSeconds: 600, maxAdSeconds: 15,
        maxBreaksPerHour: 4, noFillRetrySeconds: 180, loadTimeoutSeconds: 8, limitedAds: true)

    /// Strict parse of a decoded JSON object. A missing file is `nil`.
    public static func parse(_ raw: [String: JSONValue]?) -> AdsConfig {
        guard let r = raw else { return .disabled }
        guard r["enabled"] == .bool(true) else { return .disabled }
        guard case .string(let network)? = r["networkCode"], isDigits(network, 3...20) else { return .disabled }
        guard case .string(let unit)? = r["adUnit"], unit.count <= 200, isAdUnit(unit) else { return .disabled }
        let d = AdsConfig.disabled
        guard
            let interval = int(r["intervalSeconds"], default: d.intervalSeconds, 300...3600),
            let maxAd = int(r["maxAdSeconds"], default: d.maxAdSeconds, 5...30),
            let perHour = int(r["maxBreaksPerHour"], default: d.maxBreaksPerHour, 1...12),
            let retry = int(r["noFillRetrySeconds"], default: d.noFillRetrySeconds, 60...3600),
            let timeout = int(r["loadTimeoutSeconds"], default: d.loadTimeoutSeconds, 2...20)
        else { return .disabled }
        var limited = d.limitedAds
        switch r["limitedAds"] {
        case nil: break
        case .bool(let b)?: limited = b
        default: return .disabled
        }
        var age = d.ageTreatment
        switch r["ageTreatment"] {
        case nil: break
        case .string(let s)?:
            guard let a = AgeTreatment(rawValue: s) else { return .disabled }
            age = a
        default: return .disabled
        }
        return AdsConfig(enabled: true, networkCode: network, adUnit: unit, intervalSeconds: interval,
                         maxAdSeconds: maxAd, maxBreaksPerHour: perHour, noFillRetrySeconds: retry,
                         loadTimeoutSeconds: timeout, limitedAds: limited, ageTreatment: age)
    }

    /// Parse raw JSON bytes. Bad JSON, or anything but an object, means no ads.
    public static func parse(data: Data) -> AdsConfig {
        guard case .object(let o)? = try? JSONDecoder().decode(JSONValue.self, from: data) else { return .disabled }
        return parse(o)
    }

    private static func int(_ v: JSONValue?, default def: Int, _ range: ClosedRange<Int>) -> Int? {
        guard let v else { return def }
        guard case .number(let d) = v, d.rounded() == d, let i = Int(exactly: d), range.contains(i) else { return nil }
        return i
    }

    private static func isDigits(_ s: String, _ count: ClosedRange<Int>) -> Bool {
        count.contains(s.count) && s.allSatisfy { $0.isASCII && $0.isNumber }
    }

    private static func isAdUnit(_ s: String) -> Bool {
        let parts = s.split(separator: "/", omittingEmptySubsequences: false)
        guard !parts.isEmpty else { return false }
        return parts.allSatisfy { part in
            !part.isEmpty && part.allSatisfy { c in
                c.isASCII && (c.isLetter || c.isNumber || c == "_" || c == "." || c == "-")
            }
        }
    }
}

/// A JSON value that keeps `true` and `1` apart, on every platform.
/// (JSONSerialization boxes both as NSNumber, which would let `"enabled": 1`
/// switch ads on.)
public enum JSONValue: Decodable, Equatable, Sendable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([JSONValue])
    case object([String: JSONValue])

    public init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() { self = .null; return }
        if let b = try? c.decode(Bool.self) { self = .bool(b); return }
        if let n = try? c.decode(Double.self) { self = .number(n); return }
        if let s = try? c.decode(String.self) { self = .string(s); return }
        if let a = try? c.decode([JSONValue].self) { self = .array(a); return }
        self = .object(try c.decode([String: JSONValue].self))
    }
}
