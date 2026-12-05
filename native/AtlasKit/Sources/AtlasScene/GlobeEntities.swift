#if canImport(RealityKit) && canImport(UIKit)
import Foundation
import RealityKit
import UIKit
import AtlasCore

/// RealityKit entities for the Atlas, built from AtlasCore's geometry.
@available(iOS 26.0, tvOS 26.0, visionOS 26.0, *)
@MainActor
public enum GlobeEntities {

    /// Texture origin convention. RealityKit follows USD, where texture
    /// coordinate v = 0 is the bottom row of the image, so the north pole
    /// (row 0 of every source) is v = 1. Not yet verified on a device: if the
    /// globe draws upside down, this is the one line to flip. Profile ->
    /// Atlas check on the TV shows a pin at Greenwich and one at Cairo to
    /// make that visible in seconds.
    public static let textureOriginIsBottomLeft = true

    public static func sphereMesh(segments: Int = 96, insideOut: Bool = false) throws -> MeshResource {
        guard let data = SphereMesh.generate(latitudeSegments: segments, longitudeSegments: segments * 2, insideOut: insideOut) else {
            throw AtlasSceneError.meshFailed
        }
        var descriptor = MeshDescriptor(name: insideOut ? "sky" : "globe")
        let positions = data.positions.map { SIMD3<Float>(Float($0.x), Float($0.y), Float($0.z)) }
        descriptor.positions = MeshBuffers.Positions(positions)
        descriptor.normals = MeshBuffers.Normals(insideOut ? positions.map { -$0 } : positions)
        descriptor.textureCoordinates = MeshBuffers.TextureCoordinates(data.textureCoordinates.map {
            SIMD2<Float>(Float($0.u), Float(textureOriginIsBottomLeft ? 1 - $0.rowFromTop : $0.rowFromTop))
        })
        descriptor.primitives = .triangles(data.indices)
        return try MeshResource.generate(from: [descriptor])
    }

    public static func material(_ texture: TextureResource?, fallback: UIColor = UIColor(white: 0.18, alpha: 1)) -> UnlitMaterial {
        var m = UnlitMaterial()
        if let texture {
            m.color = .init(tint: .white, texture: .init(texture))
        } else {
            m.color = .init(tint: fallback)
        }
        return m
    }

    public static func globe(mesh: MeshResource, texture: TextureResource?) -> ModelEntity {
        let e = ModelEntity(mesh: mesh, materials: [material(texture)])
        e.name = "globe"
        return e
    }

    /// A star sphere around the scene, seen from inside. Declination maps to
    /// latitude, so the sky's north is the globe's north.
    public static func sky(mesh: MeshResource, texture: TextureResource?, radius: Float = 60) -> ModelEntity {
        let e = ModelEntity(mesh: mesh, materials: [material(texture, fallback: .black)])
        e.name = "sky"
        e.scale = SIMD3<Float>(repeating: radius)
        return e
    }

    /// One marker per cluster of places. Sites and exact points are solid;
    /// region reference points are smaller and translucent, so a reference
    /// point never reads as the place a clip was filmed.
    public static func marker(for cluster: PinCluster<AtlasPlaceRef>, pinRadius: Float, focused: Bool) -> ModelEntity {
        let best = cluster.members.map(\.precision).max() ?? 0
        let isReference = best == 0
        let countScale = Float(1 + log2(Double(max(1, cluster.count))) * 0.35)
        let radius = pinRadius * countScale * (isReference ? 0.75 : 1) * (focused ? 1.6 : 1)
        let colour: UIColor = focused
            ? UIColor(red: 1.0, green: 0.86, blue: 0.45, alpha: 1)
            : (isReference ? UIColor(white: 1, alpha: 0.55) : UIColor(red: 1.0, green: 0.62, blue: 0.24, alpha: 1))
        let e = ModelEntity(mesh: .generateSphere(radius: radius), materials: [UnlitMaterial(color: colour)])
        let d = cluster.direction
        e.position = SIMD3<Float>(Float(d.x), Float(d.y), Float(d.z)) * 1.004
        return e
    }
}

/// What the scene needs to know about a place to draw it; kept small so the
/// clustering runs on plain values.
public struct AtlasPlaceRef: Sendable {
    public let id: String
    public let direction: Vector3
    /// AtlasPlace.Precision raw value: 0 region reference ... 3 exact.
    public let precision: Int
    public init(id: String, direction: Vector3, precision: Int) {
        self.id = id
        self.direction = direction
        self.precision = precision
    }
}

public enum AtlasSceneError: Error { case meshFailed }
#endif
