import Foundation
import AtlasCore

/// One place on a globe: every clip whose published coordinates fall in the
/// same ~11 km cell (`placeKey` in util/geo.ts rounds to 0.1 degree).
public struct AtlasPlace: Identifiable, Sendable {
    public enum Precision: Int, Comparable, Sendable {
        /// Only a region reference point is known. Drawn as a ring, labelled
        /// "Region reference point", never presented as the filming location.
        case regionReference = 0
        case approximate = 1
        case site = 2
        case exact = 3

        public static func < (a: Precision, b: Precision) -> Bool { a.rawValue < b.rawValue }

        init(accuracy: String?) {
            switch accuracy {
            case "exact": self = .exact
            case "site": self = .site
            case "approximate": self = .approximate
            default: self = .regionReference
            }
        }

        public var label: String {
            switch self {
            case .exact: return "Exact position"
            case .site: return "Dive site"
            case .approximate: return "Approximate position"
            case .regionReference: return "Region reference point"
            }
        }
    }

    public let id: String
    public let body: Body
    public let point: GeoPoint
    public let name: String
    public let precision: Precision
    /// Best first: content quality, then title, so the order is stable.
    public let items: [MediaItem]
}

/// Footage that belongs to a body but has no published point on it
/// (a mission, an orbit). Listed with the body; never pinned.
public struct BodyFootage: Sendable {
    public let body: Body
    public let items: [MediaItem]
}

public enum AtlasIndex {
    /// The ~11 km cell key, as `placeKey` builds it for plottable locations.
    public static func cellKey(_ p: GeoPoint) -> String {
        "geo:\(String(format: "%.1f", p.latitude)),\(String(format: "%.1f", p.longitude))"
    }

    /// Pinnable places for a body. Items must already be production-eligible.
    public static func places(on body: Body, from items: [MediaItem]) -> [AtlasPlace] {
        var groups: [String: [MediaItem]] = [:]
        var order: [String] = []
        for item in items {
            guard Geography.body(of: item.location) == body, let p = Geography.point(of: item.location) else { continue }
            let key = cellKey(p)
            if groups[key] == nil { order.append(key) }
            groups[key, default: []].append(item)
        }
        return order.compactMap { key -> AtlasPlace? in
            guard let members = groups[key], let first = members.first else { return nil }
            let points = members.compactMap { Geography.point(of: $0.location) }
            // Mean of the member directions: every member is inside one 0.1
            // degree cell, so this never moves a pin outside its own data.
            let sum = points.reduce(Vector3.zero) { $0 + $1.unitVector }
            guard let point = GeoPoint(unitVector: sum) ?? Geography.point(of: first.location) else { return nil }
            let precision = members.map { AtlasPlace.Precision(accuracy: $0.location?.accuracy) }.max() ?? .regionReference
            let name = members.lazy.compactMap { Geography.nonEmpty($0.location?.displayName) ?? Geography.nonEmpty($0.location?.regionName) }.first
                ?? "Unnamed place"
            let sorted = members.sorted {
                let qa = $0.ranking?.contentQuality ?? 0
                let qb = $1.ranking?.contentQuality ?? 0
                return qa != qb ? qa > qb : ($0.title ?? "") < ($1.title ?? "")
            }
            return AtlasPlace(id: "\(body.rawValue):\(key)", body: body, point: point, name: name, precision: precision, items: sorted)
        }
    }

    /// Off-Earth footage with no point on its body.
    public static func unpinned(on body: Body, from items: [MediaItem]) -> BodyFootage {
        let list = items.filter { Geography.body(of: $0.location) == body && Geography.point(of: $0.location) == nil && body != .earth }
        return BodyFootage(body: body, items: list)
    }

    /// Everything within `radiusKm` of a point, nearest first (`itemsNear`).
    public static func itemsNear(_ point: GeoPoint, in items: [MediaItem], radiusKm: Double = 120) -> [(item: MediaItem, distanceKm: Double)] {
        var out: [(MediaItem, Double)] = []
        for item in items {
            guard Geography.body(of: item.location) == .earth, let p = Geography.point(of: item.location) else { continue }
            let d = Geography.haversineKm(point.latitude, point.longitude, p.latitude, p.longitude)
            if d <= radiusKm { out.append((item, d)) }
        }
        return out.sorted {
            $0.1 != $1.1 ? $0.1 < $1.1 : ($0.0.ranking?.contentQuality ?? 0) > ($1.0.ranking?.contentQuality ?? 0)
        }.map { (item: $0.0, distanceKm: $0.1) }
    }
}
