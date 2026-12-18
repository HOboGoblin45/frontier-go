import Foundation
import Observation
import AtlasCore
import AtlasScene
import FrontierCore

/// The only place the catalog, the shuffle, the player queue and the Atlas
/// meet, as `useFrontier.ts` is on iPhone.
@MainActor
@Observable
final class AppModel {
    enum Screen: Hashable { case watch, atlas, about }

    var tab: Screen = .watch
    private(set) var items: [MediaItem] = []
    private(set) var catalogDate: String?
    private(set) var catalogSource = "loading"
    private(set) var rejectedCount = 0
    private(set) var current: MediaItem?
    /// Bumped on every new clip, so the player swaps items even when the same
    /// clip is chosen twice in a row.
    private(set) var playToken = 0
    private(set) var upNext: [MediaItem] = []
    var channel = "everything"

    let atlas = AtlasController()
    let link = ControllerLink()

    private var sessionPlayed: [String] = []
    private var started = false
    private let loader = CatalogLoader()
    private var random = SystemRandomNumberGenerator()

    init() {
        link.onMessage = { [weak self] message in self?.handle(message) }
    }

    func start() async {
        guard !started else { return }
        started = true
        await loadBundled()
        if current == nil { advance() }
        await refreshRemote()
    }

    private func loadBundled() async {
        guard let url = Bundle.main.url(forResource: "frontier-catalog", withExtension: "json") else {
            catalogSource = "no bundled catalog"
            return
        }
        let loader = self.loader
        let result = await Task.detached(priority: .userInitiated) { () -> (String?, [MediaItem], Int)? in
            guard let data = try? Data(contentsOf: url), let r = try? loader.items(from: data) else { return nil }
            return (r.generatedAt, r.items, r.rejected)
        }.value
        guard let (date, list, rejected) = result else {
            catalogSource = "bundled catalog unreadable"
            return
        }
        adopt(list, date: date, rejected: rejected, source: "bundled")
    }

    private func refreshRemote() async {
        let loader = self.loader
        guard let data = try? await loader.fetchRemote() else { return }
        let result = await Task.detached(priority: .utility) { try? loader.items(from: data) }.value
        guard let r = result else { return }
        let candidate = (generatedAt: r.generatedAt, count: r.items.count)
        if CatalogLoader.shouldAdopt(current: (catalogDate, items.count), candidate: candidate) {
            adopt(r.items, date: r.generatedAt, rejected: r.rejected, source: "website")
        }
    }

    private func adopt(_ list: [MediaItem], date: String?, rejected: Int, source: String) {
        items = list
        catalogDate = date
        rejectedCount = rejected
        catalogSource = source
        upNext.removeAll()
        atlas.load(items: list)
    }

    // MARK: Playback queue

    /// Move to the next clip: the explicit queue first (a place's "Play
    /// all"), then the shuffled channel.
    func advance() {
        if upNext.isEmpty { refill() }
        guard !upNext.isEmpty else { return }
        let next = upNext.removeFirst()
        current = next
        playToken += 1
        sessionPlayed.append(next.id)
        if sessionPlayed.count > 500 { sessionPlayed.removeFirst(sessionPlayed.count - 500) }
    }

    func shuffleNow() {
        upNext.removeAll()
        advance()
    }

    private func refill() {
        var rng = random
        let deck = ShuffleEngine(gates: loader.gates).buildDeck(
            items,
            context: ShuffleContext(channel: channel, sessionPlayedIds: sessionPlayed, lastItem: current),
            count: 6
        ) { Double.random(in: 0..<1, using: &rng) }
        random = rng
        upNext = deck
    }

    /// Play a list (a place on the Atlas), then carry on with the channel.
    func play(_ list: [MediaItem]) {
        guard !list.isEmpty else { return }
        upNext = list
        tab = .watch
        advance()
    }

    /// Show the current clip's place on the Atlas, when it has one.
    func showCurrentOnAtlas() {
        guard let item = current else { return }
        if let body = Geography.body(of: item.location), body != atlas.body { atlas.show(body: body) }
        tab = .atlas
        if let point = Geography.point(of: item.location) {
            atlas.fly(to: point, altitudeKm: atlas.body.meanRadiusKm * 0.6)
        }
    }

    // MARK: iPhone controller

    private func handle(_ message: ControllerMessage) {
        switch message {
        case .select, .playPlace:
            let list = atlas.focusedPlace?.items ?? atlas.itemsNearFocus()
            if case .playPlace = message { play(list) } else { tab = .atlas }
        case .playPause:
            NotificationCenter.default.post(name: .frontierTogglePlayback, object: nil)
        case let .search(text):
            if let place = searchPlace(text) {
                tab = .atlas
                if place.body != atlas.body { atlas.show(body: place.body) }
                atlas.fly(to: place.point, altitudeKm: atlas.body.meanRadiusKm * 0.5)
            }
        default:
            tab = .atlas
            atlas.apply(message)
        }
        link.send(atlas.stateMessage)
    }

    /// The first place whose name, or a clip's region or site, contains the
    /// text (`placeMatches` in nearby.ts).
    func searchPlace(_ text: String) -> AtlasPlace? {
        let q = text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return nil }
        for body in AtlasDataset.bodies {
            let places = AtlasIndex.places(on: body, from: items)
            if let hit = places.first(where: { place in
                place.name.lowercased().contains(q) || place.items.contains {
                    ($0.location?.regionName ?? "").lowercased().contains(q) || ($0.source?.site ?? "").lowercased().contains(q)
                }
            }) { return hit }
        }
        return nil
    }
}

extension Notification.Name {
    static let frontierTogglePlayback = Notification.Name("frontierTogglePlayback")
}
