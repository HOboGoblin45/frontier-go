import Foundation

/// Where the camera is: a body, a point on it, and an altitude above the
/// sphere.
///
/// Altitude is measured from the volumetric mean radius, in kilometres. It is
/// never negative: a camera below the surface is a bug in the caller, not a
/// valid state, so the initialiser refuses it.
public struct CameraState: Hashable, Sendable {

    public let body: Body
    public let point: GeoPoint
    public let altitudeKm: Double

    public init?(body: Body, point: GeoPoint, altitudeKm: Double) {
        guard altitudeKm.isFinite, altitudeKm >= 0 else { return nil }
        self.body = body
        self.point = point
        self.altitudeKm = altitudeKm
    }

    /// Unvalidated construction, for values this package has already checked
    /// (interpolated radii that are provably between two valid endpoints).
    init(unchecked body: Body, point: GeoPoint, altitudeKm: Double) {
        self.body = body
        self.point = point
        self.altitudeKm = altitudeKm
    }

    /// Distance from the body centre, in kilometres.
    public var radiusKm: Double {
        body.meanRadiusKm + altitudeKm
    }

    /// Cartesian position in kilometres in the body-fixed frame.
    public var positionKm: Vector3 {
        point.positionKm(on: body, altitudeKm: altitudeKm)
    }

    /// Direction from the body centre.
    public var direction: Vector3 {
        point.unitVector
    }
}

public enum FlyToError: Error, Equatable {
    /// A path between two different bodies has no meaning: there is no great
    /// circle that joins them. The caller must cut to the new body instead.
    case bodyMismatch(from: Body, to: Body)
    /// Fewer than 2 keyframes cannot describe a path, and more than
    /// `CameraPath.maximumKeyframes` is a caller bug.
    case invalidKeyframeCount(Int)
    /// An interpolated direction collapsed to zero length. Not reachable for
    /// valid endpoints; reported rather than papered over.
    case degenerateDirection(index: Int)
}

/// One step of a camera fly-to.
public struct CameraKeyframe: Equatable, Sendable {
    /// Position in the returned array.
    public let index: Int
    /// Linear progress along the path, `0...1`.
    public let progress: Double
    /// Eased progress, `0...1`. This is what the direction and radius were
    /// interpolated with.
    public let eased: Double
    public let state: CameraState
}

/// Easing curves, exposed so the UI can drive anything else that should move
/// in step with the camera.
public enum Easing {

    /// Smooth ease-in-out: cosine easing, `f(0) = 0`, `f(1) = 1`,
    /// `f(0.5) = 0.5`, and zero velocity at both ends.
    ///
    /// Chosen over a cubic smoothstep because a cosine ease has a continuous
    /// second derivative at the ends, so a camera that starts and stops on a
    /// stationary globe does not visibly kink at `t = 0` or `t = 1`.
    public static func easeInOut(_ t: Double) -> Double {
        guard t.isFinite else { return 0 }
        let clamped = min(max(t, 0.0), 1.0)
        return 0.5 - 0.5 * cos(Double.pi * clamped)
    }
}

/// Great-circle camera paths.
///
/// The direction is slerped on the unit sphere, so the camera travels along a
/// great circle at a constant angular rate (before easing), and the radius is
/// interpolated linearly in the same eased parameter. That combination means
/// the camera closes on the ground and swings across the surface at the same
/// time, which is what makes a fly-to read as one movement rather than two.
public enum CameraPath {

    /// Upper bound on keyframes. At 60 fps this is over a minute of path; a
    /// larger number is a caller bug, and unbounded allocation on a remote
    /// input would be a denial of service on the render thread.
    public static let maximumKeyframes = 4096

    /// Keyframes from one camera state to another.
    ///
    /// The first keyframe is exactly `from` and the last is exactly `to`.
    /// `count` includes both ends, so `count == 2` is a straight two-point
    /// move and `count == 61` is about a second at 60 fps.
    public static func flyTo(
        from start: CameraState,
        to end: CameraState,
        keyframes count: Int = 60
    ) throws -> [CameraKeyframe] {
        guard start.body == end.body else {
            throw FlyToError.bodyMismatch(from: start.body, to: end.body)
        }
        guard count >= 2, count <= maximumKeyframes else {
            throw FlyToError.invalidKeyframeCount(count)
        }

        let body = start.body
        let d0 = start.direction
        let d1 = end.direction
        let theta = d0.angle(to: d1)

        var frames: [CameraKeyframe] = []
        frames.reserveCapacity(count)

        for i in 0..<count {
            let progress = Double(i) / Double(count - 1)
            let eased = Easing.easeInOut(progress)

            let direction = slerpDirection(from: d0, to: d1, angle: theta, t: eased)
            guard let point = GeoPoint(unitVector: direction) else {
                throw FlyToError.degenerateDirection(index: i)
            }

            let radius = start.radiusKm + (end.radiusKm - start.radiusKm) * eased
            let altitude = max(0.0, radius - body.meanRadiusKm)
            let state = CameraState(unchecked: body, point: point, altitudeKm: altitude)

            frames.append(
                CameraKeyframe(index: i, progress: progress, eased: eased, state: state)
            )
        }

        return frames
    }

    /// Unit direction at parameter `t` along the great circle from `d0` to
    /// `d1`.
    ///
    /// Three cases:
    ///
    /// - Coincident endpoints: the answer is `d0`, unchanged.
    /// - Ordinary separation: spherical linear interpolation.
    /// - Antipodal endpoints: slerp is undefined because every great circle
    ///   through `d0` also passes through `d1`. The rotation axis is the
    ///   body's north axis made perpendicular to `d0`, so the camera travels
    ///   east along the parallel-like great circle instead of tumbling over a
    ///   pole (from the equator it stays on the equator). Only when `d0` is at
    ///   a pole, where that projection vanishes, is a deterministic
    ///   perpendicular used. Either way the path is a great circle and is
    ///   identical on every device and every run.
    static func slerpDirection(
        from d0: Vector3,
        to d1: Vector3,
        angle theta: Double,
        t: Double
    ) -> Vector3 {
        if theta < 1e-9 { return d0 }

        let sinTheta = sin(theta)
        if sinTheta < 1e-9 {
            let towardNorth = Vector3.north - d0.scaled(by: Vector3.north.dot(d0))
            guard let axis = towardNorth.normalized() ?? d0.deterministicPerpendicular() else { return d1 }
            return d0.rotated(about: axis, by: theta * t).normalized() ?? d1
        }

        let a = sin((1.0 - t) * theta) / sinTheta
        let b = sin(t * theta) / sinTheta
        let blended = d0.scaled(by: a) + d1.scaled(by: b)
        return blended.normalized() ?? d1
    }
}
