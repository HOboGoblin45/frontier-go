import Foundation

/// A group of pins that are close enough together to draw as one marker.
public struct PinCluster<T> {

    /// Members in input order.
    public let members: [T]

    /// Direction of the cluster, on the unit sphere.
    public let direction: Vector3

    /// The same direction as a latitude/longitude, for labels and for the
    /// camera to target when the cluster is selected.
    public let center: GeoPoint

    public var count: Int { members.count }
}

/// Grouping pins by angular distance.
///
/// Angular rather than screen-space distance matters for the same reason it
/// does in `PinFocus`: a fixed number of degrees is a fixed distance on the
/// ground, while a fixed number of pixels is a wildly different distance at
/// the pole and at the equator. Clustering in angle also means the grouping is
/// stable while the globe turns.
public enum PinClustering {

    /// Greedy angular clustering.
    ///
    /// Each candidate in turn joins the first existing cluster whose centroid
    /// is within `thresholdDegrees` of it, and otherwise starts a new one. The
    /// algorithm is order-dependent by design: it is O(n * k), allocation-light
    /// and deterministic for a given input order, which matters more here than
    /// an optimal partition. Changing the input order can change the grouping,
    /// never the membership count of the whole set.
    ///
    /// A threshold that is negative or not finite is treated as zero, which
    /// clusters only exactly coincident pins. Candidates with a zero-length or
    /// non-finite direction are skipped: they cannot be drawn.
    ///
    /// When a cluster's members are spread so widely that their mean direction
    /// cancels out (exactly antipodal pins), the centroid holds the last
    /// direction that did have a meaning rather than becoming a zero vector.
    public static func clusters<T>(
        of candidates: [T],
        thresholdDegrees: Double,
        direction: (T) -> Vector3
    ) -> [PinCluster<T>] {
        let threshold = (thresholdDegrees.isFinite && thresholdDegrees > 0) ? thresholdDegrees : 0.0
        let limit = threshold * (Double.pi / 180.0)

        var sums: [Vector3] = []
        var centroids: [Vector3] = []
        var members: [[T]] = []

        for candidate in candidates {
            guard let unit = direction(candidate).normalized() else { continue }

            var placed = false
            for index in 0..<centroids.count where centroids[index].angle(to: unit) <= limit {
                sums[index] = sums[index] + unit
                members[index].append(candidate)
                if let refined = sums[index].normalized() {
                    centroids[index] = refined
                }
                placed = true
                break
            }

            if !placed {
                sums.append(unit)
                centroids.append(unit)
                members.append([candidate])
            }
        }

        return centroids.indices.compactMap { index -> PinCluster<T>? in
            // `centroids` only ever holds vectors that came back from
            // `normalized()`, so this cannot fail; the optional is honoured
            // rather than force-unwrapped so a future change cannot crash.
            guard let center = GeoPoint(unitVector: centroids[index]) else { return nil }
            return PinCluster(members: members[index], direction: centroids[index], center: center)
        }
    }

    /// Degrees of separation that should be drawn as one cluster, from the
    /// camera's vertical field of view and the number of cluster columns the
    /// design wants across the screen.
    ///
    /// This is a presentation rule, not physics: it says "do not draw more
    /// than `targetColumns` markers across the view", so the threshold shrinks
    /// as the camera zooms in. Zero field of view, or fewer than one column,
    /// gives zero.
    public static func thresholdDegrees(fieldOfViewDegrees: Double, targetColumns: Double) -> Double {
        guard fieldOfViewDegrees.isFinite, fieldOfViewDegrees > 0 else { return 0 }
        guard targetColumns.isFinite, targetColumns >= 1 else { return 0 }
        return fieldOfViewDegrees / targetColumns
    }
}
