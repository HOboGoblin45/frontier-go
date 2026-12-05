#if canImport(RealityKit) && canImport(UIKit)
import CoreGraphics
import Foundation
import ImageIO
import AtlasCore

/// Loads a body's surface image: the small copy bundled with the app first,
/// so the globe is never blank, then a sharper composite of published tiles.
///
/// Tiles are composited into one equirectangular image rather than drawn as
/// separate meshes. At the levels a television needs (8192 x 4096 for Mars,
/// the decided launch resolution) one texture is simpler, has no seams, and
/// is well inside the 16384 px texture limit of every Apple TV that runs
/// tvOS 26. Streaming deeper levels per view is the next step, not this one.
public actor AtlasTextureLoader {
    public static let shared = AtlasTextureLoader()

    private let session: URLSession
    private let base: URL
    private var cache: [String: CGImage] = [:]

    public init(base: URL = URL(string: "https://hobogoblin45.github.io/frontier-go")!, session: URLSession = .shared) {
        self.base = base
        self.session = session
    }

    /// The bundled 2048 x 1024 base image (`Atlas/<id>.jpg` in the main bundle).
    public func bundledImage(_ dataset: AtlasDataset, bundle: Bundle = .main) -> CGImage? {
        let url = bundle.url(forResource: dataset.id, withExtension: "jpg", subdirectory: "Atlas")
            ?? bundle.url(forResource: dataset.id, withExtension: "jpg")
        guard let url, let data = try? Data(contentsOf: url) else { return nil }
        return Self.decode(data)
    }

    /// The tiles of one level composited into a single image, or nil if any
    /// tile is missing: a globe with a hole in it is worse than the softer
    /// image it would have replaced.
    public func composite(_ dataset: AtlasDataset, level: Int) async -> CGImage? {
        let key = "\(dataset.id)/\(level)"
        if let hit = cache[key] { return hit }
        let width = AtlasTiles.width(atLevel: level)
        let height = AtlasTiles.height(atLevel: level)
        guard let context = CGContext(
            data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB(),
            bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
        ) else { return nil }

        let tiles = AtlasTiles.tiles(atLevel: level)
        let size = AtlasTiles.tileSize
        let base = self.base
        let session = self.session
        var complete = true
        // Eight requests at a time: enough to fill the pipe, few enough not
        // to starve video playback that may be running alongside.
        for start in stride(from: 0, to: tiles.count, by: 8) {
            let batch = tiles[start..<min(start + 8, tiles.count)]
            let results = await withTaskGroup(of: (Int, Int, CGImage?).self) { group -> [(Int, Int, CGImage?)] in
                for t in batch {
                    let url = AtlasTiles.url(base: base, dataset: dataset.id, z: level, x: t.x, y: t.y)
                    group.addTask {
                        guard let (data, response) = try? await session.data(from: url),
                              (response as? HTTPURLResponse)?.statusCode == 200 else { return (t.x, t.y, nil) }
                        return (t.x, t.y, AtlasTextureLoader.decode(data))
                    }
                }
                var out: [(Int, Int, CGImage?)] = []
                for await r in group { out.append(r) }
                return out
            }
            for (x, y, image) in results {
                guard let image else { complete = false; continue }
                // CoreGraphics' origin is bottom-left; tile y = 0 is the top row.
                context.draw(image, in: CGRect(x: x * size, y: height - (y + 1) * size, width: size, height: size))
            }
            if !complete { return nil }
        }
        let ok = complete
        guard ok, let image = context.makeImage() else { return nil }
        cache[key] = image
        return image
    }

    nonisolated static func decode(_ data: Data) -> CGImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, nil)
    }
}
#endif
