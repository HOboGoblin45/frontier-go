import Foundation

/// Port of the shuffle engine (`core/shuffle/engine.ts`): "where should we
/// take the viewer next", scored on quality, freshness, novelty, session
/// diversity and geographic and environmental contrast.
///
/// Exploration constraints (collections, places) are not ported yet: the
/// Apple TV app shuffles by channel and plays a place's list directly, so
/// neither needs the constraint path. Everything that is ported keeps the
/// TypeScript constants and clamps.
public struct ShuffleContext {
    public var channel: String
    public var sessionPlayedIds: [String]
    public var recentlyPlayedIds: [String]
    public var lastItem: MediaItem?

    public init(channel: String = "everything", sessionPlayedIds: [String] = [], recentlyPlayedIds: [String] = [], lastItem: MediaItem? = nil) {
        self.channel = channel
        self.sessionPlayedIds = sessionPlayedIds
        self.recentlyPlayedIds = recentlyPlayedIds
        self.lastItem = lastItem
    }
}

public struct ShuffleEngine {
    static let recentMemory = 120.0

    public let gates: Gates

    public init(gates: Gates = Gates()) { self.gates = gates }

    static func clamp(_ n: Double, _ lo: Double, _ hi: Double) -> Double { max(lo, min(hi, n)) }

    public static func qualityWeight(_ item: MediaItem) -> Double {
        let base = clamp(item.ranking?.contentQuality ?? 0.5, 0, 1)
        var behavioural = 1.0
        if let h = item.health {
            if let early = h.earlyShuffleRate { behavioural *= clamp(1.15 - early * 1.1, 0.25, 1.15) }
            if let completion = h.completionRate { behavioural *= clamp(0.8 + completion * 0.45, 0.8, 1.25) }
            if let failure = h.startupFailureRate, failure > 0.15 { behavioural *= clamp(1 - failure, 0.1, 1) }
        }
        return clamp((0.45 + base * 0.75) * behavioural, 0.05, 1.35)
    }

    public static func freshnessWeight(_ item: MediaItem) -> Double {
        clamp(0.85 + (item.ranking?.freshness ?? 0.5) * 0.3, 0.85, 1.15)
    }

    public static func noveltyWeight(_ item: MediaItem, recent: [String]) -> Double {
        guard !recent.isEmpty, let idx = recent.firstIndex(of: item.id) else { return 1 }
        let depth = min(Double(idx), recentMemory) / recentMemory
        return clamp(0.12 + depth * 0.88, 0.12, 1)
    }

    public static func geographicContrastWeight(_ item: MediaItem, last: MediaItem?) -> Double {
        guard let last else { return 1 }
        let sep = Geography.separation(last.location, item.location)
        return clamp(0.6 + sep * 0.8, 0.6, 1.4)
    }

    public static func environmentContrastWeight(_ item: MediaItem, last: MediaItem?) -> Double {
        guard let last else { return 1 }
        let a = last.environment ?? "unknown"
        let b = item.environment ?? "unknown"
        if a == "unknown" || b == "unknown" { return 1 }
        return a == b ? 0.55 : 1.25
    }

    public static func sessionDiversityWeight(_ item: MediaItem, recentItems: [MediaItem]) -> Double {
        guard !recentItems.isEmpty else { return 1 }
        let window = Array(recentItems.suffix(5))
        let n = Double(window.count)
        let providerShare = Double(window.filter { $0.provider == item.provider }.count) / n
        let tags = item.tags ?? []
        let tagOverlap = Double(window.filter { ($0.tags ?? []).contains(where: tags.contains) }.count) / n
        return clamp(1.2 - providerShare * 0.45 - tagOverlap * 0.35, 0.5, 1.2)
    }

    public static func score(_ item: MediaItem, context: ShuffleContext, recentItems: [MediaItem]) -> Double {
        clamp(item.ranking?.baseWeight ?? 1, 0.05, 3)
            * qualityWeight(item)
            * freshnessWeight(item)
            * noveltyWeight(item, recent: context.recentlyPlayedIds)
            * sessionDiversityWeight(item, recentItems: recentItems)
            * geographicContrastWeight(item, last: context.lastItem)
            * environmentContrastWeight(item, last: context.lastItem)
    }

    /// Production-eligible, in-channel, and unseen this session; session
    /// exclusion is dropped only when it would leave nothing to play.
    public func eligibleUniverse(_ items: [MediaItem], context: ShuffleContext) -> (pool: [MediaItem], exhausted: Bool) {
        let played = Set(context.sessionPlayedIds)
        let inScope = items.filter { gates.evaluate($0).eligible && $0.isIn(channel: context.channel) }
        let unseen = inScope.filter { !played.contains($0.id) }
        if !unseen.isEmpty { return (unseen, false) }
        return (inScope, !inScope.isEmpty)
    }

    /// The next `count` items; each pick is the reference point for the next.
    ///
    /// `items` should already have passed `Gates.productionItems`; the gate
    /// runs again here anyway, as it does in TypeScript.
    public func buildDeck(
        _ items: [MediaItem],
        context: ShuffleContext,
        count: Int = 6,
        random: () -> Double
    ) -> [MediaItem] {
        let byId = Dictionary(items.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        var trail = context.sessionPlayedIds.suffix(8).compactMap { byId[$0] }
        var working = context
        var deck: [MediaItem] = []
        let universe = items.filter { gates.evaluate($0).eligible }

        for _ in 0..<max(0, count) {
            let (pool, _) = ShuffleEngine(gates: gates).eligibleUniverseUnchecked(universe, context: working)
            let deckIds = Set(deck.map(\.id))
            let fresh = pool.filter { !deckIds.contains($0.id) }
            let candidates = fresh.isEmpty ? pool : fresh
            guard !candidates.isEmpty else { break }

            let scores = candidates.map { ShuffleEngine.score($0, context: working, recentItems: trail) }
            guard let picked = ShuffleEngine.drawWeighted(candidates, scores: scores, random: random) else { break }
            deck.append(picked)
            trail.append(picked)
            working.lastItem = picked
            working.sessionPlayedIds.append(picked.id)
        }
        return deck
    }

    /// `eligibleUniverse` over items already known to be eligible.
    func eligibleUniverseUnchecked(_ items: [MediaItem], context: ShuffleContext) -> (pool: [MediaItem], exhausted: Bool) {
        let played = Set(context.sessionPlayedIds)
        let inScope = items.filter { $0.isIn(channel: context.channel) }
        let unseen = inScope.filter { !played.contains($0.id) }
        if !unseen.isEmpty { return (unseen, false) }
        return (inScope, !inScope.isEmpty)
    }

    /// One weighted draw. A pool whose weights sum to zero is drawn uniformly.
    static func drawWeighted(_ items: [MediaItem], scores: [Double], random: () -> Double) -> MediaItem? {
        guard !items.isEmpty, items.count == scores.count else { return nil }
        let total = scores.reduce(0, +)
        guard total > 0 else {
            return items[min(items.count - 1, Int(random() * Double(items.count)))]
        }
        var target = random() * total
        for (i, s) in scores.enumerated() {
            target -= s
            if target <= 0 { return items[i] }
        }
        return items[items.count - 1]
    }
}
