import Foundation

/// Swift port of the client gates: `rightsAreClear` (types/rights.ts),
/// `safetyIsClear` (types/safety.ts), `familyReview` (catalog/family.ts) and
/// `evaluateEligibility` (catalog/eligibility.ts).
///
/// Reason strings are spelled exactly as TypeScript spells them, in the same
/// order, so the parity test can compare verdicts as values and a reviewer can
/// read either side's output with the other side's code open.
public struct Gates: Sendable {
    public let rules: GateRules
    private let blockTerms: [String]
    private let reviewTerms: [String]

    public init(rules: GateRules = .bundled) {
        self.rules = rules
        self.blockTerms = rules.family.blockTerms
        self.reviewTerms = rules.family.reviewTerms
    }

    // MARK: Rights

    /// Fails closed on anything it has not been told explicitly.
    public func rightsAreClear(_ rights: MediaItem.Rights?) -> Bool {
        guard let rights, let classification = rights.classification else { return false }
        guard rules.rights.distributable.contains(classification) else { return false }
        guard classification != "unknown" else { return false }
        guard rights.commercialUseAllowed == true else { return false }
        if rights.attributionRequired == true {
            guard let text = rights.attributionText, !text.isEmpty else { return false }
        }
        return true
    }

    // MARK: Safety

    public func safetyIsClear(_ safety: MediaItem.Safety?) -> Bool {
        guard let safety else { return false }
        return rules.safetyBlockingFlags.allSatisfy { safety.flags[$0] == false }
    }

    /// The flags set to true, as `blockingSafetyFlags`. A missing record is
    /// `["missing"]`. A flag that is absent is neither listed here nor clear,
    /// exactly as in TypeScript, where `undefined === true` is false.
    public func blockingSafetyFlags(_ safety: MediaItem.Safety?) -> [String] {
        guard let safety else { return ["missing"] }
        return rules.safetyBlockingFlags.filter { safety.flags[$0] == true }
    }

    // MARK: Family

    public enum FamilyVerdict: String, Sendable { case pass, block, review }

    public struct FamilyResult: Equatable, Sendable {
        public let verdict: FamilyVerdict
        public let reasons: [String]
    }

    /// The text the family gate reads: title, description and subject tags.
    public func familyText(_ item: MediaItem) -> String {
        let subjects = (item.subjects ?? [])
            .map { "\($0) \(rules.subjectLabels[$0] ?? "")" }
            .joined(separator: " ")
        return [item.title ?? "", item.description ?? "", subjects]
            .joined(separator: " \n ")
            .lowercased()
    }

    public func familyReview(_ item: MediaItem) -> FamilyResult {
        let raw = familyText(item)
        if raw.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return FamilyResult(verdict: .review, reasons: ["review:missing-text"])
        }
        var text = raw
        // Literal, as JavaScript's split/join is: no Unicode normalisation.
        for place in rules.family.placeGuards {
            text = text.replacingOccurrences(of: place, with: " ", options: .literal)
        }
        let block = blockTerms.filter { Gates.containsWholeWord(text, $0) }.map { "block:\($0)" }
        let review = reviewTerms.filter { Gates.containsWholeWord(text, $0) }.map { "review:\($0)" }
        if !block.isEmpty { return FamilyResult(verdict: .block, reasons: block + review) }
        if !review.isEmpty { return FamilyResult(verdict: .review, reasons: review) }
        return FamilyResult(verdict: .pass, reasons: [])
    }

    /// The TypeScript matcher is `(^|[^a-z0-9])term($|[^a-z0-9])` over the
    /// lower-cased text: a hit needs a non-ASCII-alphanumeric (or the edge) on
    /// both sides. The search is a literal (no normalisation) substring search,
    /// and the boundary test looks at the neighbouring unicode scalar, which
    /// is what a JavaScript regex character class sees.
    static func containsWholeWord(_ text: String, _ term: String) -> Bool {
        guard !term.isEmpty else { return false }
        let scalars = text.unicodeScalars
        var from = text.startIndex
        while from < text.endIndex, let r = text.range(of: term, options: .literal, range: from..<text.endIndex) {
            let beforeOK = r.lowerBound == text.startIndex || !isWordScalar(scalars[scalars.index(before: r.lowerBound)])
            let afterOK = r.upperBound == text.endIndex || !isWordScalar(scalars[r.upperBound])
            if beforeOK && afterOK { return true }
            from = scalars.index(after: r.lowerBound)
        }
        return false
    }

    static func isWordScalar(_ s: Unicode.Scalar) -> Bool {
        (s >= "a" && s <= "z") || (s >= "0" && s <= "9")
    }

    // MARK: Eligibility

    public struct Eligibility: Equatable, Sendable {
        public let eligible: Bool
        public let reasons: [String]
    }

    public func evaluate(_ item: MediaItem) -> Eligibility {
        var reasons: [String] = []
        let e = rules.eligibility

        if !rightsAreClear(item.rights) {
            reasons.append("rights:\(item.rights?.classification ?? "missing")")
        }
        if !safetyIsClear(item.safety) {
            let flags = blockingSafetyFlags(item.safety)
            for flag in flags { reasons.append("safety:\(flag)") }
            // Not clear with no flag set: one is missing or not a boolean.
            if flags.isEmpty { reasons.append("safety:incomplete") }
        }
        for reason in familyReview(item).reasons { reasons.append("family:\(reason)") }

        let s = item.stream
        if let url = s?.url, !url.isEmpty {
            if !url.lowercased().hasPrefix("https://") { reasons.append("stream:not-https") }
            if s?.type != "hls" && s?.type != "mp4" { reasons.append("stream:type") }
        } else {
            reasons.append("stream:missing")
        }

        if let d = s?.durationSeconds, d > 0 {
            if d < e.minDurationSeconds { reasons.append("quality:too-short") }
            if d > e.maxDurationSeconds { reasons.append("quality:too-long") }
        } else if item.availability != "live" {
            reasons.append("quality:no-duration")
        }

        if let w = s?.width, let h = s?.height {
            if w < e.minWidth || h < e.minHeight { reasons.append("quality:resolution") }
        }

        let title = item.title?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        // utf16, because JavaScript string length counts UTF-16 code units.
        if title.utf16.count < 3 { reasons.append("quality:no-title") }
        let poster = item.imagery?.posterUrl ?? ""
        let thumb = item.imagery?.thumbnailUrl ?? ""
        if poster.isEmpty && thumb.isEmpty { reasons.append("quality:no-artwork") }

        if item.health?.streamReachable == false { reasons.append("health:unreachable") }

        return Eligibility(eligible: reasons.isEmpty, reasons: reasons)
    }

    /// The client-side filter: anything failing here never reaches a viewer.
    public func productionItems(_ items: [MediaItem]) -> [MediaItem] {
        items.filter { evaluate($0).eligible }
    }
}
