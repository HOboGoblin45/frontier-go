#if canImport(RealityKit) && canImport(UIKit)
import Foundation
import Observation
import AtlasCore
import FrontierCore

/// The Atlas camera and selection, independent of any input device. The Siri
/// Remote, the iPhone controller and touch all end up as calls on this type,
/// so every input path moves the same camera by the same rules.
///
/// The camera always looks at the centre of the body, and the point under the
/// centre of the screen is `focus`. That point is the reticle: picking a pin
/// is `PinFocus.snap` from `focus`, which is a pure angular test and behaves
/// the same at the poles as at the equator.
@available(iOS 26.0, tvOS 26.0, visionOS 26.0, *)
@MainActor
@Observable
public final class AtlasController {
    public private(set) var body: Body = .earth
    public private(set) var focus: GeoPoint = GeoPoint(latitude: 20, longitude: -40)!
    public private(set) var altitudeKm: Double = 14_000
    public private(set) var places: [AtlasPlace] = []
    public private(set) var unpinned: [MediaItem] = []
    /// The place the reticle has snapped to, if any.
    public private(set) var focusedPlace: AtlasPlace?
    /// Bumped whenever markers must be rebuilt (body, data or zoom band).
    public private(set) var markerGeneration = 0
    public private(set) var isFlying = false

    private var allItems: [MediaItem] = []
    private var flight: [CameraKeyframe] = []
    private var flightIndex = 0
    private var zoomBand = 0

    public init() {}

    // MARK: Limits

    /// Closest approach, as a fraction of the body's radius above the surface.
    public var minimumAltitudeKm: Double { body.meanRadiusKm * 0.04 }
    public var maximumAltitudeKm: Double { body.meanRadiusKm * 4.0 }
    public static let fieldOfViewDegrees = 40.0

    /// Camera distance from the body centre in scene units (radius = 1).
    public var cameraDistance: Double { 1 + altitudeKm / body.meanRadiusKm }

    /// Angular size of the view on the surface, roughly: used to cluster.
    public var visibleSpanDegrees: Double {
        let fraction = altitudeKm / body.meanRadiusKm
        return max(1.5, min(120, fraction * 57.3 * 0.75))
    }

    // MARK: Data

    public func load(items: [MediaItem]) {
        allItems = items
        rebuildPlaces()
    }

    private func rebuildPlaces() {
        places = AtlasIndex.places(on: body, from: allItems)
        unpinned = AtlasIndex.unpinned(on: body, from: allItems).items
        markerGeneration += 1
        refocus()
    }

    /// Places clustered for the current zoom, with the reticle's choice.
    public func clusters() -> [PinCluster<AtlasPlaceRef>] {
        let refs = places.map { AtlasPlaceRef(id: $0.id, direction: $0.point.unitVector, precision: $0.precision.rawValue) }
        let threshold = PinClustering.thresholdDegrees(fieldOfViewDegrees: visibleSpanDegrees, targetColumns: 14)
        return PinClustering.clusters(of: refs, thresholdDegrees: threshold, direction: \.direction)
    }

    // MARK: Movement

    public func rotate(dLongitude: Double, dLatitude: Double) {
        guard !isFlying else { return }
        // Slower near the surface: a swipe moves the view, not the planet.
        let scale = min(1, altitudeKm / body.meanRadiusKm)
        let lat = max(-85, min(85, focus.latitude + dLatitude * scale))
        let lon = GeoPoint.normalizedLongitude(focus.longitude + dLongitude * scale)
        if let next = GeoPoint(latitude: lat, longitude: lon) { focus = next }
        refocus()
    }

    public func zoom(by factor: Double) {
        guard factor.isFinite, factor > 0, !isFlying else { return }
        altitudeKm = max(minimumAltitudeKm, min(maximumAltitudeKm, altitudeKm * factor))
        let band = Int((log2(altitudeKm / minimumAltitudeKm)).rounded(.down))
        if band != zoomBand {
            zoomBand = band
            markerGeneration += 1
        }
        refocus()
    }

    /// Animated move along a great circle (AtlasCore's CameraPath).
    public func fly(to point: GeoPoint, altitudeKm target: Double? = nil, frames: Int = 90) {
        let goal = max(minimumAltitudeKm, min(maximumAltitudeKm, target ?? altitudeKm))
        guard
            let from = CameraState(body: body, point: focus, altitudeKm: altitudeKm),
            let to = CameraState(body: body, point: point, altitudeKm: goal),
            let path = try? CameraPath.flyTo(from: from, to: to, keyframes: frames)
        else { return }
        flight = path
        flightIndex = 0
        isFlying = true
    }

    /// Advance an in-progress flight by one frame. Returns true while flying.
    @discardableResult
    public func step() -> Bool {
        guard isFlying, flightIndex < flight.count else {
            if isFlying { finishFlight() }
            return false
        }
        let state = flight[flightIndex].state
        focus = state.point
        altitudeKm = state.altitudeKm
        flightIndex += 1
        if flightIndex >= flight.count { finishFlight() }
        return true
    }

    private func finishFlight() {
        isFlying = false
        flight = []
        markerGeneration += 1
        refocus()
    }

    public func show(body next: Body) {
        guard next != body, AtlasDataset.surface(for: next) != nil else { return }
        body = next
        altitudeKm = next.meanRadiusKm * 2.2
        focus = GeoPoint(latitude: 10, longitude: 0)!
        isFlying = false
        flight = []
        rebuildPlaces()
    }

    public func nextBody(_ delta: Int) {
        let list = AtlasDataset.bodies
        guard let i = list.firstIndex(of: body) else { return }
        show(body: list[(i + delta + list.count) % list.count])
    }

    // MARK: Picking

    private func refocus() {
        let reticle = focus.unitVector
        // A cone that widens with altitude, so the reticle is easy to land
        // from orbit and precise up close.
        let cone = max(0.6, min(8, visibleSpanDegrees / 10))
        let hit = PinFocus.nearest(to: reticle, candidates: places, maxAngleDegrees: cone) { $0.point.unitVector }
        if hit?.id != focusedPlace?.id {
            focusedPlace = hit
            markerGeneration += 1
        }
    }

    /// Everything near the reticle, for "Play all" when no pin is focused.
    public func itemsNearFocus(radiusKm: Double = 300) -> [MediaItem] {
        guard body == .earth else { return focusedPlace?.items ?? unpinned }
        return AtlasIndex.itemsNear(focus, in: allItems, radiusKm: radiusKm).map(\.item)
    }

    // MARK: Remote control

    public func apply(_ message: ControllerMessage) {
        guard let message = message.sanitized else { return }
        switch message {
        case let .rotate(dLon, dLat): rotate(dLongitude: dLon, dLatitude: dLat)
        case let .zoom(factor): zoom(by: factor)
        case let .flyTo(lat, lon): if let p = GeoPoint(latitude: lat, longitude: lon) { fly(to: p) }
        case let .showBody(name): if let b = Body(rawValue: name) { show(body: b) }
        default: break
        }
    }

    /// Where the camera is, to send back to a connected phone.
    public var stateMessage: ControllerMessage {
        .state(body: body.rawValue, latitude: focus.latitude, longitude: focus.longitude, altitudeKm: altitudeKm, placeName: focusedPlace?.name)
    }
}
#endif
