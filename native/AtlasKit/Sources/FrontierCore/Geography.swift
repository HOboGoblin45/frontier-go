import Foundation
import AtlasCore

/// Location helpers, ported from `types/location.ts` and `util/geo.ts`.
///
/// The geography rule carries over unchanged: a pin is drawn only where the
/// source published coordinates, and every pin says how good its coordinates
/// are. A region reference point is drawn differently from a site and is
/// labelled as a reference point, never as the place the clip was filmed.
public enum Geography {
    public static let earthRadiusKm = 6371.0088

    /// True when the item can be pinned on the globe at all (`isPlottable`).
    public static func point(of location: MediaItem.Location?) -> GeoPoint? {
        guard
            let lat = location?.latitude, let lon = location?.longitude,
            lat.isFinite, lon.isFinite, abs(lat) <= 90, abs(lon) <= 180
        else { return nil }
        return GeoPoint(latitude: lat, longitude: lon)
    }

    /// Off-Earth items get a scene of their own rather than a pin (`isOffEarth`).
    public static func isOffEarth(_ location: MediaItem.Location?) -> Bool {
        guard let location else { return false }
        switch location.type {
        case "earth_orbit", "moon", "mars", "deep_space": return true
        default: break
        }
        if let body = location.celestialBody, !body.isEmpty { return body != "earth" }
        return false
    }

    /// The body an off-Earth item belongs on, when the record names one.
    public static func body(of location: MediaItem.Location?) -> Body? {
        guard let location else { return nil }
        if let named = location.celestialBody, let body = Body(rawValue: named) { return body }
        switch location.type {
        case "moon": return .moon
        case "mars": return .mars
        default: return isOffEarth(location) ? nil : .earth
        }
    }

    /// Great-circle distance in kilometres (`haversineKm`).
    public static func haversineKm(_ aLat: Double, _ aLon: Double, _ bLat: Double, _ bLon: Double) -> Double {
        let toRad = Double.pi / 180
        let dLat = (bLat - aLat) * toRad
        let dLon = (bLon - aLon) * toRad
        let lat1 = aLat * toRad
        let lat2 = bLat * toRad
        let h = pow(sin(dLat / 2), 2) + cos(lat1) * cos(lat2) * pow(sin(dLon / 2), 2)
        return 2 * earthRadiusKm * asin(min(1, h.squareRoot()))
    }

    public static var maxSurfaceKm: Double { Double.pi * earthRadiusKm }

    /// Separation normalised to 0..1 (`locationSeparation`).
    public static func separation(_ a: MediaItem.Location?, _ b: MediaItem.Location?) -> Double {
        guard let a, let b else { return 0.5 }
        let aOff = isOffEarth(a)
        let bOff = isOffEarth(b)
        if aOff != bOff { return 1 }
        if aOff && bOff {
            let sameBody = (nonEmpty(a.celestialBody) ?? a.type) == (nonEmpty(b.celestialBody) ?? b.type)
            return sameBody ? 0.25 : 1
        }
        guard let pa = point(of: a), let pb = point(of: b) else {
            if let ra = nonEmpty(a.regionName), let rb = nonEmpty(b.regionName) { return ra == rb ? 0.15 : 0.7 }
            return 0.5
        }
        let km = haversineKm(pa.latitude, pa.longitude, pb.latitude, pb.longitude)
        return min(1, km / maxSurfaceKm)
    }

    /// The qualifier shown under a place name (`accuracyNote`).
    public static func accuracyNote(_ location: MediaItem.Location?) -> String? {
        guard let location else { return nil }
        switch location.accuracy {
        case "exact": return nil
        case "approximate": return "Approximate position"
        case "site": return "Dive site"
        case "region": return "Region reference point"
        case "mission": return "Mission location"
        default: return "Position not recorded"
        }
    }

    /// The one-line place label (`locationHeadline`).
    public static func headline(_ location: MediaItem.Location?) -> String {
        guard let location, location.type != "unknown" else { return "Location not recorded" }
        var parts: [String] = []
        if let name = nonEmpty(location.displayName) ?? nonEmpty(location.regionName) { parts.append(name) }
        if let depth = location.depthMeters, depth > 0 {
            parts.append("\(metres(depth)) below sea level")
        } else if let alt = location.altitudeMeters, alt > 0 {
            let km = alt / 1000
            parts.append(km >= 10 ? "~\(grouped(km.rounded())) km altitude" : "\(metres(alt)) altitude")
        }
        return parts.isEmpty ? "Location not recorded" : parts.joined(separator: " · ")
    }

    private static func metres(_ m: Double) -> String { "\(grouped(m.rounded())) m" }

    private static func grouped(_ value: Double) -> String {
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.locale = Locale(identifier: "en_US")
        f.maximumFractionDigits = 0
        return f.string(from: NSNumber(value: value)) ?? String(Int(value))
    }

    static func nonEmpty(_ s: String?) -> String? {
        guard let s, !s.isEmpty else { return nil }
        return s
    }
}
