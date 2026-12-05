import Foundation

/// A latitude/longitude on a body, in degrees.
///
/// The only way to build one is the failable initialiser, so a `GeoPoint` that
/// exists is always valid: latitude within `-90...90`, longitude finite and
/// normalised to `-180..<180`, both finite. Downstream code never has to
/// re-check, and there is no "silently clamp a bad latitude" path that would
/// hide a bad ingest.
///
/// Longitude is *wrapped*, not clamped, because 190 E and 170 W name the same
/// meridian and both are meaningful input. Latitude is *rejected* above 90,
/// because 100 N is not a place.
public struct GeoPoint: Hashable, Sendable {

    /// Degrees, `-90...90`. Positive is north.
    public let latitude: Double

    /// Degrees, `-180..<180`. Positive is east. `-180` is used for the
    /// antimeridian so there is exactly one representation of it.
    public let longitude: Double

    /// Returns `nil` for a latitude outside `-90...90` or for any non-finite
    /// input.
    public init?(latitude: Double, longitude: Double) {
        guard latitude.isFinite, longitude.isFinite else { return nil }
        guard latitude >= -90.0, latitude <= 90.0 else { return nil }
        self.latitude = latitude
        self.longitude = GeoPoint.normalizedLongitude(longitude)
    }

    /// Wrap a longitude in degrees into `-180..<180`.
    ///
    /// `remainder(dividingBy:)` keeps the sign of the dividend, so the result
    /// lands in `(-360, 360)` and needs at most one correction. Exactly +180
    /// becomes -180, so the antimeridian has a single representation.
    public static func normalizedLongitude(_ degrees: Double) -> Double {
        var lon = degrees.remainder(dividingBy: 360.0)
        if lon >= 180.0 { lon -= 360.0 }
        if lon < -180.0 { lon += 360.0 }
        return lon
    }

    /// Direction on the unit sphere.
    public var unitVector: Vector3 {
        let lat = latitude * GeoPoint.degreesToRadians
        let lon = longitude * GeoPoint.degreesToRadians
        let c = cos(lat)
        return Vector3(x: c * sin(lon), y: sin(lat), z: c * cos(lon))
    }

    /// Cartesian position in kilometres in the body-fixed frame.
    public func positionKm(on body: Body, altitudeKm: Double = 0) -> Vector3 {
        let radius = body.meanRadiusKm + altitudeKm
        let lat = latitude * GeoPoint.degreesToRadians
        let lon = longitude * GeoPoint.degreesToRadians
        let c = cos(lat)
        return Vector3(x: radius * c * sin(lon), y: radius * sin(lat), z: radius * c * cos(lon))
    }

    /// The inverse of `unitVector`. Returns `nil` for a zero-length or
    /// non-finite vector.
    ///
    /// Longitude is undefined at the poles: every longitude names the same
    /// point there. Whatever `atan2` returns is accepted, and callers that
    /// care must compare directions rather than longitudes.
    public init?(unitVector v: Vector3) {
        guard let unit = v.normalized() else { return nil }
        // atan2 against the horizontal component, not asin(y): asin is
        // ill-conditioned near the poles and lost about 6e-13 there.
        let lat = atan2(unit.y, (unit.x * unit.x + unit.z * unit.z).squareRoot()) * GeoPoint.radiansToDegrees
        let lon = atan2(unit.x, unit.z) * GeoPoint.radiansToDegrees
        guard lat.isFinite, lon.isFinite else { return nil }
        self.latitude = min(max(lat, -90.0), 90.0)
        self.longitude = GeoPoint.normalizedLongitude(lon)
    }

    /// Central angle to another point, in degrees, `0...180`.
    public func angularDistanceDegrees(to other: GeoPoint) -> Double {
        GreatCircle.centralAngle(from: self, to: other) * GeoPoint.radiansToDegrees
    }

    /// Great-circle distance along the sphere surface, in kilometres.
    public func distanceKm(to other: GeoPoint, on body: Body) -> Double {
        GreatCircle.distanceKm(from: self, to: other, on: body)
    }

    static let degreesToRadians = Double.pi / 180.0
    static let radiansToDegrees = 180.0 / Double.pi
}

/// The two conversions named in the WP10 brief, spelled out as free functions
/// so the API is discoverable without knowing about `GeoPoint`.
public enum GeoMath {

    /// Latitude/longitude in degrees to a unit vector. `nil` if the latitude
    /// is outside `-90...90` or either input is not finite.
    public static func latLonToUnitVector(latitude: Double, longitude: Double) -> Vector3? {
        GeoPoint(latitude: latitude, longitude: longitude)?.unitVector
    }

    /// Unit vector to latitude/longitude in degrees. `nil` for a zero-length
    /// or non-finite vector.
    public static func unitVectorToLatLon(_ v: Vector3) -> (latitude: Double, longitude: Double)? {
        guard let point = GeoPoint(unitVector: v) else { return nil }
        return (point.latitude, point.longitude)
    }
}
