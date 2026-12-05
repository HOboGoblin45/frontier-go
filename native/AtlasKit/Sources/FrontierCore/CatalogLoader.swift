import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Loads the catalog the way the iPhone app does: the copy bundled with the
/// build first, so something can play before the network answers, then the
/// newer catalog from the website. The website is a delivery route, never an
/// authority: every item is re-gated here, whatever the file says.
public struct CatalogLoader: Sendable {
    public static let siteURL = URL(string: "https://hobogoblin45.github.io/frontier-go")!
    public static var remoteCatalogURL: URL { siteURL.appendingPathComponent("catalog/frontier-catalog.json") }

    public let gates: Gates

    public init(gates: Gates = Gates()) { self.gates = gates }

    /// Decode and gate. Returns only production-eligible items.
    public func items(from data: Data) throws -> (generatedAt: String?, items: [MediaItem], rejected: Int) {
        let file = try JSONDecoder().decode(CatalogFile.self, from: data)
        let eligible = gates.productionItems(file.items)
        return (file.generatedAt, eligible, file.items.count - eligible.count)
    }

    /// `shouldAdopt` from catalog.ts: the candidate must be newer and hold at
    /// least 60 percent of the current eligible count (and never fewer than
    /// 50), so a truncated download cannot empty the channel.
    public static func shouldAdopt(current: (generatedAt: String?, count: Int), candidate: (generatedAt: String?, count: Int)) -> Bool {
        guard let newDate = parseDate(candidate.generatedAt) else { return false }
        // One deliberate difference from TypeScript: with no readable current
        // date (no bundled catalog at all) a valid remote catalog is adopted.
        if let oldDate = parseDate(current.generatedAt), newDate <= oldDate { return false }
        let floor = max(50, Int((Double(current.count) * 0.6).rounded(.down)))
        return candidate.count >= floor
    }

    static func parseDate(_ s: String?) -> Date? {
        guard let s else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: s) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: s)
    }

    public func fetchRemote(session: URLSession = .shared) async throws -> Data {
        var request = URLRequest(url: Self.remoteCatalogURL)
        request.timeoutInterval = 30
        request.cachePolicy = .reloadRevalidatingCacheData
        let (data, response) = try await session.data(for: request)
        if let http = response as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
            throw URLError(.badServerResponse)
        }
        return data
    }
}
