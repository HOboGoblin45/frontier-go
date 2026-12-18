import Foundation

/// The Google Ad Manager VAST request for one break. Mirrors
/// app/src/core/ads/adTag.ts, which documents every parameter and its source.
///
/// An age treatment is always first: `tfat=1` (child, the default) or
/// `tfat=2` (teen). `tfat=0` cannot be produced. No identifier parameter (ppid, rdid, idtype, is_lat) is ever sent.
public struct AdContext: Sendable {
    public var environment: String?
    public var subjects: [String]
    public var provider: String?
    public var descriptionUrl: String?

    public init(environment: String? = nil, subjects: [String] = [], provider: String? = nil,
                descriptionUrl: String? = nil) {
        self.environment = environment
        self.subjects = subjects
        self.provider = provider
        self.descriptionUrl = descriptionUrl
    }
}

public enum AdTag {
    public static let server = "https://pubads.g.doubleclick.net/gampad/ads"

    static func token(_ v: String) -> String {
        let kept = v.lowercased().unicodeScalars.filter { s in
            (s >= "a" && s <= "z") || (s >= "0" && s <= "9") || s == "_" || s == "-"
        }
        var out = ""
        out.unicodeScalars.append(contentsOf: kept.prefix(40))
        return out
    }

    /// Percent-encode everything outside the RFC 3986 unreserved set.
    public static func encodeUnreserved(_ v: String) -> String {
        var allowed = CharacterSet()
        allowed.insert(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        return v.addingPercentEncoding(withAllowedCharacters: allowed) ?? ""
    }

    static func isSafeURL(_ v: String) -> Bool {
        guard v.hasPrefix("https://"), v.count > 8 else { return false }
        return v.dropFirst(8).unicodeScalars.allSatisfy { s in
            (s >= "A" && s <= "Z") || (s >= "a" && s <= "z") || (s >= "0" && s <= "9")
                || s == "." || s == "_" || s == "~" || s == "-" || s == "/"
        }
    }

    public static func contextualParams(_ ctx: AdContext) -> String {
        var pairs: [String] = []
        if let e = ctx.environment.map(token), !e.isEmpty { pairs.append("env=\(e)") }
        let subjects = ctx.subjects.map(token).filter { !$0.isEmpty }.prefix(3)
        if !subjects.isEmpty { pairs.append("subj=\(subjects.joined(separator: ","))") }
        if let p = ctx.provider.map(token), !p.isEmpty { pairs.append("src=\(p)") }
        return pairs.joined(separator: "&")
    }

    public static func url(_ config: AdsConfig, _ ctx: AdContext, muted: Bool) -> String {
        var params: [(String, String)] = [("tfat", config.ageTreatment == .teen ? "2" : "1"), ("npa", "1"), ("rdp", "1")]
        if config.limitedAds { params.append(("ltd", "1")) }
        params += [
            ("iu", "/\(config.networkCode)/\(config.adUnit)"),
            ("sz", "640x480"),
            ("gdfp_req", "1"),
            ("output", "vast"),
            ("env", "vp"),
            ("impl", "s"),
            ("unviewed_position_start", "1"),
            ("plcmt", "1"),
            ("vpa", "auto"),
            ("vpmute", muted ? "1" : "0"),
            ("min_ad_duration", "1000"),
            ("max_ad_duration", String(config.maxAdSeconds * 1000)),
        ]
        var query = params.map { "\($0.0)=\($0.1)" }
        if let d = ctx.descriptionUrl, isSafeURL(d) { query.append("description_url=\(d)") }
        let cust = contextualParams(ctx)
        if !cust.isEmpty { query.append("cust_params=\(encodeUnreserved(cust))") }
        return "\(server)?\(query.joined(separator: "&"))"
    }
}
