import Foundation

/// The tile pyramid the imagery workflow publishes, as `app/tools/atlas/tiles.ts`
/// defines it: level `z` is `2^(z+1)` tiles across and `2^z` down, 512 px
/// each, tile `y = 0` at the north pole and `x = 0` at 180 degrees W, served
/// at `<site>/atlas/<dataset>/<z>/<x>/<y>.jpg`.
public enum AtlasTiles {
    public static let tileSize = 512

    public static func columns(atLevel z: Int) -> Int { 1 << (z + 1) }
    public static func rows(atLevel z: Int) -> Int { 1 << z }
    public static func width(atLevel z: Int) -> Int { columns(atLevel: z) * tileSize }
    public static func height(atLevel z: Int) -> Int { rows(atLevel: z) * tileSize }

    /// Every tile of a level, row by row from the north.
    public static func tiles(atLevel z: Int) -> [(x: Int, y: Int)] {
        guard z >= 0, z <= 10 else { return [] }
        var out: [(x: Int, y: Int)] = []
        out.reserveCapacity(columns(atLevel: z) * rows(atLevel: z))
        for y in 0..<rows(atLevel: z) {
            for x in 0..<columns(atLevel: z) { out.append((x, y)) }
        }
        return out
    }

    public static func url(base: URL, dataset: String, z: Int, x: Int, y: Int) -> URL {
        base.appendingPathComponent("atlas")
            .appendingPathComponent(dataset)
            .appendingPathComponent(String(z))
            .appendingPathComponent(String(x))
            .appendingPathComponent("\(y).jpg")
    }

    /// The deepest level a renderer should composite into one texture, given
    /// the largest texture side the device accepts and the deepest level the
    /// dataset publishes.
    public static func compositeLevel(maxTextureSide: Int, publishedMaxLevel: Int) -> Int {
        var z = 0
        while z < publishedMaxLevel && width(atLevel: z + 1) <= maxTextureSide { z += 1 }
        return z
    }
}
