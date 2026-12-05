import Foundation

/// Distances on a spherical body.
public enum GreatCircle {

    /// Central angle between two points, in radians, `0...pi`.
    ///
    /// The Vincenty special case for a sphere (`atan2` of the cross and dot
    /// magnitudes, written in latitude and longitude). Haversine was used
    /// first and is accurate for small angles but ill-conditioned near
    /// antipodal points, where it disagreed with the vector form by up to
    /// 2.4e-11 rad. This form is well-conditioned everywhere. The longitude
    /// difference is wrapped into `-180...180`, so a 358 degree gap and a 2
    /// degree gap give the same answer.
    public static func centralAngle(from a: GeoPoint, to b: GeoPoint) -> Double {
        let phi1 = a.latitude * GeoPoint.degreesToRadians
        let phi2 = b.latitude * GeoPoint.degreesToRadians
        let dLambda = GeoPoint.normalizedLongitude(b.longitude - a.longitude) * GeoPoint.degreesToRadians

        let sin1 = sin(phi1), cos1 = cos(phi1)
        let sin2 = sin(phi2), cos2 = cos(phi2)
        let cosL = cos(dLambda)
        let east = cos2 * sin(dLambda)
        let north = cos1 * sin2 - sin1 * cos2 * cosL
        let y = (east * east + north * north).squareRoot()
        let x = sin1 * sin2 + cos1 * cos2 * cosL
        let c = atan2(y, x)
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
