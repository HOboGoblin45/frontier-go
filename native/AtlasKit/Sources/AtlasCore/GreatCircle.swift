import Foundation

/// Distances on a spherical body.
public enum GreatCircle {

    /// Central angle between two points, in radians, `0...pi`.
    ///
    /// Haversine, which stays accurate for the very small angles a globe at
    /// street scale produces (the law-of-cosines form collapses to zero there)
    /// and is naturally antimeridian-safe: the longitude difference is wrapped
    /// into `-180...180` before use, and `sin^2` is even, so a 358 degree gap
    /// and a 2 degree gap give the same answer.
    public static func centralAngle(from a: GeoPoint, to b: GeoPoint) -> Double {
        let phi1 = a.latitude * GeoPoint.degreesToRadians
        let phi2 = b.latitude * GeoPoint.degreesToRadians
        let dPhi = (b.latitude - a.latitude) * GeoPoint.degreesToRadians
        let dLambda = GeoPoint.normalizedLongitude(b.longitude - a.longitude) * GeoPoint.degreesToRadians

        let sinPhi = sin(dPhi / 2.0)
        let sinLambda = sin(dLambda / 2.0)
        let h = sinPhi * sinPhi + cos(phi1) * cos(phi2) * sinLambda * sinLambda
        let clamped = min(max(h, 0.0), 1.0)
        let c = 2.0 * asin(clamped.squareRoot())
        return min(max(c, 0.0), Double.pi)
    }

    /// Central angle between two direction vectors, in radians, `0...pi`.
    public static func centralAngle(from a: Vector3, to b: Vector3) -> Double {
        guard let ua = a.normalized(), let ub = b.normalized() else { return .nan }
        let angle = ua.angle(to: ub)
        return min(max(angle, 0.0), Double.pi)
    }

    /// Surface distance for a central angle, in kilometres.
    public static func distanceKm(centralAngle radians: Double, on body: Body) -> Double {
        guard radians.isFinite else { return .nan }
        return radians * body.meanRadiusKm
    }

    /// Surface distance between two points, in kilometres.
    public static func distanceKm(from a: GeoPoint, to b: GeoPoint, on body: Body) -> Double {
        distanceKm(centralAngle: centralAngle(from: a, to: b), on: body)
    }

    /// Distance along the sphere at a given altitude above the surface.
    ///
    /// Used for camera work: two points held at 400 km over the ground are
    /// further apart than the same two on the ground, in proportion to the
    /// radius the camera is actually travelling on.
    public static func distanceKm(
        from a: GeoPoint,
        to b: GeoPoint,
        on body: Body,
        altitudeKm: Double
    ) -> Double {
        guard altitudeKm.isFinite, altitudeKm >= 0 else { return .nan }
        return centralAngle(from: a, to: b) * (body.meanRadiusKm + altitudeKm)
    }
}
