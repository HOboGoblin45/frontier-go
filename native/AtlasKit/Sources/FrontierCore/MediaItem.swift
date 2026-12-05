import Foundation

/// The catalog item as the TypeScript pipeline publishes it
/// (`app/src/core/types/media.ts`).
///
/// Every field the gates read is optional here even where the TypeScript type
/// says it is required. The catalog arrives over the network; a field that is
/// missing must reach the gate as missing and be rejected there, not crash the
/// decoder and take the whole catalog down with it.
public struct MediaItem: Decodable, Identifiable, Hashable, Sendable {
    public let id: String
    public let provider: String
    public let title: String?
    public let subtitle: String?
    public let description: String?
    public let stream: Stream?
    public let imagery: Imagery?
    public let channel: String?
    public let channels: [String]?
    public let tags: [String]?
    public let environment: String?
    public let availability: String?
    public let location: Location?
    public let source: Source?
    public let rights: Rights?
    public let safety: Safety?
    public let ranking: Ranking?
    public let subjects: [String]?
    public let health: Health?

    public static func == (lhs: MediaItem, rhs: MediaItem) -> Bool { lhs.id == rhs.id }
    public func hash(into hasher: inout Hasher) { hasher.combine(id) }

    public struct Stream: Decodable, Sendable {
        public let url: String?
        public let type: String?
        public let fallbackUrl: String?
        public let width: Double?
        public let height: Double?
        public let durationSeconds: Double?
    }

    public struct Imagery: Decodable, Sendable {
        public let posterUrl: String?
        public let thumbnailUrl: String?
    }

    public struct Location: Decodable, Sendable {
        public let type: String?
        public let latitude: Double?
        public let longitude: Double?
        public let depthMeters: Double?
        public let altitudeMeters: Double?
        public let displayName: String?
        public let regionName: String?
        public let celestialBody: String?
        public let accuracy: String?
        public let coordinateSource: String?
    }

    public struct Source: Decodable, Sendable {
        public let organization: String?
        public let assetUrl: String?
        public let mission: String?
        public let site: String?
    }

    public struct Rights: Decodable, Sendable {
        public let classification: String?
        public let commercialUseAllowed: Bool?
        public let attributionRequired: Bool?
        public let attributionText: String?
        public let sourceRightsUrl: String?

        public init(
            classification: String?,
            commercialUseAllowed: Bool?,
            attributionRequired: Bool?,
            attributionText: String? = nil,
            sourceRightsUrl: String? = nil
        ) {
            self.classification = classification
            self.commercialUseAllowed = commercialUseAllowed
            self.attributionRequired = attributionRequired
            self.attributionText = attributionText
            self.sourceRightsUrl = sourceRightsUrl
        }
    }

    /// Safety flags, kept as a dictionary so the list of blocking flags comes
    /// from the exported rules and not from a second copy in Swift.
    public struct Safety: Decodable, Sendable {
        public let flags: [String: Bool]

        public init(flags: [String: Bool]) { self.flags = flags }

        public init(from decoder: Decoder) throws {
            // Key by key: a flag that is present but not a JSON boolean is
            // left out, which the gate reads as not-false, which blocks.
            // Fail closed.
            var flags: [String: Bool] = [:]
            if let container = try? decoder.container(keyedBy: AnyKey.self) {
                for key in container.allKeys {
                    if let b = try? container.decode(StrictBool.self, forKey: key).value { flags[key.stringValue] = b }
                }
            }
            self.flags = flags
        }
    }

    public struct Ranking: Decodable, Sendable {
        public let contentQuality: Double?
        public let freshness: Double?
        public let baseWeight: Double?
    }

    public struct Health: Decodable, Sendable {
        public let streamReachable: Bool?
        public let earlyShuffleRate: Double?
        public let completionRate: Double?
        public let startupFailureRate: Double?
    }
}

struct AnyKey: CodingKey {
    let stringValue: String
    let intValue: Int? = nil
    init?(stringValue: String) { self.stringValue = stringValue }
    init?(intValue: Int) { return nil }
}

/// A JSON `true` or `false` and nothing else. Foundation's decoder on Apple
/// platforms will turn some non-boolean values into a Bool; this refuses
/// anything whose JSON form is not literally a boolean.
struct StrictBool: Decodable {
    let value: Bool
    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if (try? c.decode(String.self)) != nil { throw DecodingError.typeMismatch(Bool.self, .init(codingPath: c.codingPath, debugDescription: "string, not boolean")) }
        if let n = try? c.decode(Double.self), (try? c.decode(Bool.self)) == nil { _ = n
            throw DecodingError.typeMismatch(Bool.self, .init(codingPath: c.codingPath, debugDescription: "number, not boolean"))
        }
        value = try c.decode(Bool.self)
    }
}

/// The published catalog file (`frontier-catalog.json`).
public struct CatalogFile: Decodable, Sendable {
    public let version: Int?
    public let generatedAt: String?
    public let items: [MediaItem]

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        version = try? c.decode(Int.self, forKey: .version)
        generatedAt = try? c.decode(String.self, forKey: .generatedAt)
        // One malformed item must not cost the viewer the other seven thousand:
        // each is decoded on its own and a failure drops only that item.
        var list = try c.nestedUnkeyedContainer(forKey: .items)
        var items: [MediaItem] = []
        while !list.isAtEnd {
            if let item = try? list.decode(MediaItem.self) {
                items.append(item)
            } else {
                _ = try? list.decode(Skip.self)
            }
        }
        self.items = items
    }

    enum CodingKeys: String, CodingKey { case version, generatedAt, items }
    private struct Skip: Decodable {}
}

public extension MediaItem {
    /// Membership in a channel, as `inChannel` in media.ts.
    func isIn(channel: String) -> Bool {
        if channel == "everything" { return true }
        if self.channel == channel { return true }
        return channels?.contains(channel) ?? false
    }

    /// The credit line the rights record requires, when it requires one.
    var creditLine: String? {
        guard let rights else { return nil }
        if let text = rights.attributionText, !text.isEmpty { return text }
        return source?.organization
    }
}
