import Foundation

/// Picking the pin a Siri Remote reticle is closest to.
///
/// The remote reports a ray; the globe turns that into a direction. Snapping
/// is a pure angular test, so it behaves the same at the pole as at the
/// equator, where screen-space distance does not (a degree of longitude is
/// 111 km at the equator and nothing at all at the pole).
public enum PinFocus {

    /// The nearest candidate within `maxAngleDegrees` of `reticle`, with the
    /// angle that was used.
    ///
    /// Ties go to the earliest candidate in the array, so callers get a stable
    /// answer from a stable input order. Candidates whose direction is zero or
    /// not finite are skipped rather than snapping the reticle to nowhere.
    ///
    /// The reticle does not need to be unit length; only its direction matters.
    public static func snap<T>(
        to reticle: Vector3,
        candidates: [T],
        maxAngleDegrees: Double,
        direction: (T) -> Vector3
    ) -> (item: T, angleDegrees: Double)? {
        guard maxAngleDegrees.isFinite, maxAngleDegrees >= 0 else { return nil }
        guard let focus = reticle.normalized() else { return nil }

        let limit = maxAngleDegrees * (Double.pi / 180.0)
        var bestIndex: Int?
        var bestAngle = Double.infinity

        for (index, candidate) in candidates.enumerated() {
            guard let unit = direction(candidate).normalized() else { continue }
            let angle = focus.angle(to: unit)
            guard angle.isFinite, angle <= limit else { continue }
            if angle < bestAngle {
                bestAngle = angle
                bestIndex = index
            }
        }

        guard let index = bestIndex else { return nil }
        return (candidates[index], bestAngle * (180.0 / Double.pi))
    }

    /// Convenience wrapper returning just the candidate.
    public static func nearest<T>(
        to reticle: Vector3,
        candidates: [T],
        maxAngleDegrees: Double,
        direction: (T) -> Vector3
    ) -> T? {
        snap(to: reticle, candidates: candidates, maxAngleDegrees: maxAngleDegrees, direction: direction)?.item
    }
}
