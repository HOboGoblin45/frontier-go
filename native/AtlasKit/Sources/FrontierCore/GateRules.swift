import Foundation

/// The word lists and thresholds the client gates use, exported from the
/// TypeScript gates by `app/tools/native/export.ts --rules`.
///
/// Swift does not keep its own copy of any list: a second copy is a second
/// opinion, and the project rule is that there is none. `gateRules.test.ts`
/// fails when the committed JSON drifts from TypeScript, and the parity test
/// in this package fails when the two gates disagree about any shipped item.
public struct GateRules: Decodable, Sendable {
    public struct Family: Decodable, Sendable {
        public let blockTerms: [String]
        public let reviewTerms: [String]
        public let placeGuards: [String]
    }

    public struct Eligibility: Decodable, Sendable {
        public let minDurationSeconds: Double
        public let maxDurationSeconds: Double
        public let minWidth: Double
        public let minHeight: Double
    }

    public struct Rights: Decodable, Sendable {
        public let distributable: [String]
    }

    public let version: Int
    public let family: Family
    public let subjectLabels: [String: String]
    public let safetyBlockingFlags: [String]
    public let eligibility: Eligibility
    public let rights: Rights

    /// The rules bundled with this package.
    public static let bundled: GateRules = {
        guard
            let url = Bundle.module.url(forResource: "gate-rules", withExtension: "json"),
            let data = try? Data(contentsOf: url),
            let rules = try? JSONDecoder().decode(GateRules.self, from: data)
        else {
            // Without rules nothing can be judged, so nothing is eligible:
            // an empty distributable list rejects every item.
            return GateRules.rejectEverything
        }
        return rules
    }()

    /// Rules under which no item can pass. Used only if the bundled file is
    /// missing or unreadable, which is a build error, never a runtime state.
    public static let rejectEverything = GateRules(
        version: 0,
        family: Family(blockTerms: [], reviewTerms: [], placeGuards: []),
        subjectLabels: [:],
        safetyBlockingFlags: [],
        eligibility: Eligibility(minDurationSeconds: .infinity, maxDurationSeconds: 0, minWidth: .infinity, minHeight: .infinity),
        rights: Rights(distributable: [])
    )

    public init(
        version: Int,
        family: Family,
        subjectLabels: [String: String],
        safetyBlockingFlags: [String],
        eligibility: Eligibility,
        rights: Rights
    ) {
        self.version = version
        self.family = family
        self.subjectLabels = subjectLabels
        self.safetyBlockingFlags = safetyBlockingFlags
        self.eligibility = eligibility
        self.rights = rights
    }
}

extension GateRules.Family {
    public init(blockTerms: [String], reviewTerms: [String], placeGuards: [String]) {
        self.blockTerms = blockTerms
        self.reviewTerms = reviewTerms
        self.placeGuards = placeGuards
    }
}

extension GateRules.Eligibility {
    public init(minDurationSeconds: Double, maxDurationSeconds: Double, minWidth: Double, minHeight: Double) {
        self.minDurationSeconds = minDurationSeconds
        self.maxDurationSeconds = maxDurationSeconds
        self.minWidth = minWidth
        self.minHeight = minHeight
    }
}

extension GateRules.Rights {
    public init(distributable: [String]) { self.distributable = distributable }
}
