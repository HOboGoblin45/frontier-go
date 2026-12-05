import Foundation

/// A point in the body-fixed frame, in kilometres.
///
/// Conventions, fixed once so every other type in this package can rely on
/// them:
///
/// - `+Y` is the north pole.
/// - Longitude 0 points along `+Z`.
/// - Longitude +90 (east) points along `+X`.
///
/// That frame is right-handed: east x north = up. A camera that starts at
/// (lat 0, lon 0) and looks down `-Z` is looking at the prime meridian with
/// north to its left, which is the orientation the globe has in the web
/// build.
public struct Vector3: Hashable, Sendable {

    public var x: Double
    public var y: Double
    public var z: Double

    public init(x: Double, y: Double, z: Double) {
        self.x = x
        self.y = y
        self.z = z
    }

    public static let zero = Vector3(x: 0, y: 0, z: 0)

    /// The direction of the north pole on a unit sphere.
    public static let north = Vector3(x: 0, y: 1, z: 0)

    /// True when every component is a finite number. A vector that fails this
    /// is never usable as a direction or a position.
    public var isFinite: Bool {
        x.isFinite && y.isFinite && z.isFinite
    }

    public var lengthSquared: Double {
        x * x + y * y + z * z
    }

    public var length: Double {
        lengthSquared.squareRoot()
    }

    /// True when the vector is short enough that its direction is meaningless.
    public var isDegenerate: Bool {
        !isFinite || lengthSquared <= 1e-24
    }

    public func dot(_ other: Vector3) -> Double {
        x * other.x + y * other.y + z * other.z
    }

    public func cross(_ other: Vector3) -> Vector3 {
        Vector3(
            x: y * other.z - z * other.y,
            y: z * other.x - x * other.z,
            z: x * other.y - y * other.x
        )
    }

    public func scaled(by factor: Double) -> Vector3 {
        Vector3(x: x * factor, y: y * factor, z: z * factor)
    }

    /// The unit vector in the same direction, or `nil` if this vector is
    /// zero-length or not finite. Callers that cannot continue without a
    /// direction are expected to treat `nil` as a hard failure rather than
    /// substituting a made-up axis.
    public func normalized() -> Vector3? {
        guard isFinite else { return nil }
        let l = length
        guard l > 1e-12 else { return nil }
        return Vector3(x: x / l, y: y / l, z: z / l)
    }

    /// Angle in radians between this vector and another, in `0...pi`.
    ///
    /// `atan2(|a x b|, a . b)` is used rather than `acos(a . b)` because acos
    /// loses most of its precision for the near-zero angles that dominate a
    /// globe at street scale: at 1e-8 rad, `a . b` rounds to 1 and acos
    /// returns 0.
    public func angle(to other: Vector3) -> Double {
        let denominator = dot(other)
        let numerator = cross(other).length
        guard denominator.isFinite, numerator.isFinite else { return .nan }
        return atan2(numerator, denominator)
    }

    public static func + (lhs: Vector3, rhs: Vector3) -> Vector3 {
        Vector3(x: lhs.x + rhs.x, y: lhs.y + rhs.y, z: lhs.z + rhs.z)
    }

    public static func - (lhs: Vector3, rhs: Vector3) -> Vector3 {
        Vector3(x: lhs.x - rhs.x, y: lhs.y - rhs.y, z: lhs.z - rhs.z)
    }

    public static func * (lhs: Vector3, rhs: Double) -> Vector3 {
        lhs.scaled(by: rhs)
    }

    public static func * (lhs: Double, rhs: Vector3) -> Vector3 {
        rhs.scaled(by: lhs)
    }

    public static func / (lhs: Vector3, rhs: Double) -> Vector3 {
        Vector3(x: lhs.x / rhs, y: lhs.y / rhs, z: lhs.z / rhs)
    }

    /// Rotate this vector about `axis` (which must be unit length) by `angle`
    /// radians, using Rodrigues' rotation formula.
    public func rotated(about axis: Vector3, by angle: Double) -> Vector3 {
        let c = cos(angle)
        let s = sin(angle)
        return scaled(by: c) + axis.cross(self).scaled(by: s) + axis.scaled(by: axis.dot(self) * (1 - c))
    }

    /// A unit vector perpendicular to this one, chosen deterministically.
    ///
    /// Used only where a rotation axis is genuinely arbitrary (the antipodal
    /// case of slerp). Determinism matters: the same camera fly-to must
    /// produce the same path on every device and every run.
    public func deterministicPerpendicular() -> Vector3? {
        guard let unit = normalized() else { return nil }
        let ax = abs(unit.x)
        let ay = abs(unit.y)
        let az = abs(unit.z)
        // Cross with whichever basis axis this vector is least aligned with.
        let basis: Vector3
        if ax <= ay && ax <= az {
            basis = Vector3(x: 1, y: 0, z: 0)
        } else if ay <= az {
            basis = Vector3(x: 0, y: 1, z: 0)
        } else {
            basis = Vector3(x: 0, y: 0, z: 1)
        }
        return unit.cross(basis).normalized()
    }
}
