#if canImport(RealityKit) && canImport(UIKit)
import Foundation
import AtlasCore

/// The imagery each body draws, by dataset id in
/// `app/tools/atlas/manifest.json`. Only bodies with imagery that has cleared
/// the rights check are listed; a body with none is not offered at all
/// (fail closed: an untextured or borrowed surface is not shown as a planet).
public struct AtlasDataset: Sendable, Hashable {
    public let id: String
    /// Deepest level the imagery workflow publishes for this dataset.
    public let publishedMaxLevel: Int
    /// Credit line requested by the source (Blue Marble asks for one).
    public let credit: String

    public static let earthDay = AtlasDataset(id: "earth-day", publishedMaxLevel: 4, credit: "NASA Earth Observatory")
    public static let earthNight = AtlasDataset(id: "earth-night", publishedMaxLevel: 3, credit: "NASA Earth Observatory")
    public static let moon = AtlasDataset(id: "moon", publishedMaxLevel: 3, credit: "NASA Scientific Visualization Studio, LRO LROC")
    public static let mars = AtlasDataset(id: "mars", publishedMaxLevel: 4, credit: "USGS Astrogeology Science Center, Viking MDIM 2.1")
    public static let stars = AtlasDataset(id: "stars", publishedMaxLevel: 3, credit: "NASA Scientific Visualization Studio, Deep Star Maps 2020")

    public static func surface(for body: Body) -> AtlasDataset? {
        switch body {
        case .earth: return .earthDay
        case .moon: return .moon
        case .mars: return .mars
        default: return nil
        }
    }

    /// Bodies the Atlas offers, in travel order.
    public static let bodies: [Body] = [.earth, .moon, .mars]
}
#endif
