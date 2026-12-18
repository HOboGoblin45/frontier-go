import Foundation

/// When an ad break may happen. Mirrors app/src/core/ads/policy.ts; both are
/// tested against Fixtures/ad-cases.json.
///
/// Breaks only happen at a transition between clips. The ledger lives in
/// memory for one session and is never stored or sent: frequency control
/// without any identifier.
public struct AdLedger: Equatable, Sendable {
    /// Seconds of footage watched since the last break (or since launch).
    public var watchedSinceBreak: Double
    /// Start times, in seconds, of breaks that played in the last hour.
    public var breakTimes: [Double]

    public init(watchedSinceBreak: Double = 0, breakTimes: [Double] = []) {
        self.watchedSinceBreak = watchedSinceBreak
        self.breakTimes = breakTimes
    }

    public static let empty = AdLedger()
}

public struct AdBreakContext: Sendable {
    public var nowSeconds: Double
    public var sdkAvailable: Bool
    public var suspended: Bool
    public var pipActive: Bool
    public var airPlayActive: Bool
    public var foreground: Bool

    public init(nowSeconds: Double, sdkAvailable: Bool = true, suspended: Bool = false,
                pipActive: Bool = false, airPlayActive: Bool = false, foreground: Bool = true) {
        self.nowSeconds = nowSeconds
        self.sdkAvailable = sdkAvailable
        self.suspended = suspended
        self.pipActive = pipActive
        self.airPlayActive = airPlayActive
        self.foreground = foreground
    }
}

public enum AdBlocker: String, Sendable {
    case disabled
    case noSdk = "no-sdk"
    case suspended
    case pip
    case airplay
    case background
    case tooSoon = "too-soon"
    case hourlyCap = "hourly-cap"
}

public enum AdDecision: Equatable, Sendable {
    case due
    case blocked(AdBlocker)
}

public enum AdOutcome: String, Sendable {
    case played
    case noFill = "no-fill"
    case error
}

public enum AdBreakPolicy {
    static let hour: Double = 3600

    public static func recordWatched(_ ledger: AdLedger, seconds: Double) -> AdLedger {
        guard seconds.isFinite, seconds > 0 else { return ledger }
        var l = ledger
        l.watchedSinceBreak += seconds
        return l
    }

    public static func decide(_ config: AdsConfig, _ ledger: AdLedger, _ ctx: AdBreakContext) -> AdDecision {
        if !config.enabled { return .blocked(.disabled) }
        if !ctx.sdkAvailable { return .blocked(.noSdk) }
        if ctx.suspended { return .blocked(.suspended) }
        if ctx.pipActive { return .blocked(.pip) }
        if ctx.airPlayActive { return .blocked(.airplay) }
        if !ctx.foreground { return .blocked(.background) }
        if ledger.watchedSinceBreak < Double(config.intervalSeconds) { return .blocked(.tooSoon) }
        let recent = ledger.breakTimes.filter { ctx.nowSeconds - $0 < hour }
        if recent.count >= config.maxBreaksPerHour { return .blocked(.hourlyCap) }
        return .due
    }

    public static func recordBreak(_ config: AdsConfig, _ ledger: AdLedger, _ outcome: AdOutcome,
                                   nowSeconds: Double) -> AdLedger {
        let times = ledger.breakTimes.filter { nowSeconds - $0 < hour }
        if outcome == .played { return AdLedger(watchedSinceBreak: 0, breakTimes: times + [nowSeconds]) }
        return AdLedger(
            watchedSinceBreak: max(0, Double(config.intervalSeconds - config.noFillRetrySeconds)),
            breakTimes: times)
    }
}
