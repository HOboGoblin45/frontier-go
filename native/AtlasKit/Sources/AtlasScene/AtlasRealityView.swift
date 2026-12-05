#if canImport(RealityKit) && canImport(UIKit)
import SwiftUI
import RealityKit
import AtlasCore

/// The Atlas scene: a textured body, a star sky, and pins, viewed by a camera
/// that `AtlasController` drives. Input is not handled here; the TV and the
/// phone each attach their own and call the controller.
@available(iOS 26.0, tvOS 26.0, visionOS 26.0, *)
public struct AtlasRealityView: View {
    @Bindable var controller: AtlasController
    @State private var scene = AtlasSceneState()

    public init(controller: AtlasController) {
        self.controller = controller
    }

    public var body: some View {
        RealityView { content in
            content.camera = .virtual
            content.add(scene.root)
            scene.build()
            scene.updateCamera(controller)
            scene.rebuildMarkers(controller)
        } update: { _ in
            scene.updateCamera(controller)
            if scene.markerGeneration != controller.markerGeneration {
                scene.rebuildMarkers(controller)
            }
        }
        .task(id: controller.body) {
            await scene.loadSurface(for: controller.body)
        }
        .task {
            await scene.loadSky()
        }
        .task(id: controller.isFlying) {
            // Drive a flight at display rate; the update closure above moves
            // the camera because `focus` and `altitudeKm` are observed.
            while controller.isFlying {
                controller.step()
                try? await Task.sleep(nanoseconds: 16_666_667)
            }
        }
    }
}

@available(iOS 26.0, tvOS 26.0, visionOS 26.0, *)
@MainActor
final class AtlasSceneState {
    let root = Entity()
    let camera = PerspectiveCamera()
    var globe: ModelEntity?
    var sky: ModelEntity?
    let markers = Entity()
    var markerGeneration = -1
    private var loadedBody: Body?

    func build() {
        guard globe == nil else { return }
        camera.camera.fieldOfViewInDegrees = Float(AtlasController.fieldOfViewDegrees)
        camera.camera.near = 0.0005
        camera.camera.far = 200
        root.addChild(camera)
        if let mesh = try? GlobeEntities.sphereMesh() {
            let g = GlobeEntities.globe(mesh: mesh, texture: nil)
            root.addChild(g)
            globe = g
        }
        if let mesh = try? GlobeEntities.sphereMesh(segments: 32, insideOut: true) {
            let s = GlobeEntities.sky(mesh: mesh, texture: nil)
            root.addChild(s)
            sky = s
        }
        root.addChild(markers)
    }

    func updateCamera(_ c: AtlasController) {
        let d = c.focus.unitVector
        let r = Float(c.cameraDistance)
        let position = SIMD3<Float>(Float(d.x), Float(d.y), Float(d.z)) * r
        // Up is north, projected off the view direction; at a pole, any
        // perpendicular will do, and AtlasCore picks one deterministically.
        let north = Vector3.north - d.scaled(by: Vector3.north.dot(d))
        let up = north.normalized() ?? d.deterministicPerpendicular() ?? Vector3(x: 0, y: 0, z: 1)
        camera.look(at: .zero, from: position, upVector: SIMD3<Float>(Float(up.x), Float(up.y), Float(up.z)), relativeTo: nil)
    }

    func rebuildMarkers(_ c: AtlasController) {
        markerGeneration = c.markerGeneration
        markers.children.removeAll()
        let pinRadius = Float(max(0.002, min(0.02, c.altitudeKm / c.body.meanRadiusKm * 0.012)))
        let focusedId = c.focusedPlace?.id
        for cluster in c.clusters() {
            let focused = focusedId.map { id in cluster.members.contains { $0.id == id } } ?? false
            markers.addChild(GlobeEntities.marker(for: cluster, pinRadius: pinRadius, focused: focused))
        }
    }

    func loadSurface(for body: Body) async {
        guard let dataset = AtlasDataset.surface(for: body), let globe else { return }
        loadedBody = body
        // Softer bundled image at once, then the composited tiles.
        if let base = await AtlasTextureLoader.shared.bundledImage(dataset),
           let texture = try? await TextureResource(image: base, options: .init(semantic: .color)),
           loadedBody == body {
            globe.model?.materials = [GlobeEntities.material(texture)]
        }
        let level = AtlasTiles.compositeLevel(maxTextureSide: 8192, publishedMaxLevel: dataset.publishedMaxLevel)
        if let sharp = await AtlasTextureLoader.shared.composite(dataset, level: level),
           let texture = try? await TextureResource(image: sharp, options: .init(semantic: .color)),
           loadedBody == body {
            globe.model?.materials = [GlobeEntities.material(texture)]
        }
    }

    func loadSky() async {
        guard let sky else { return }
        let dataset = AtlasDataset.stars
        if let base = await AtlasTextureLoader.shared.bundledImage(dataset),
           let texture = try? await TextureResource(image: base, options: .init(semantic: .color)) {
            sky.model?.materials = [GlobeEntities.material(texture, fallback: .black)]
        }
        let level = AtlasTiles.compositeLevel(maxTextureSide: 4096, publishedMaxLevel: dataset.publishedMaxLevel)
        if let sharp = await AtlasTextureLoader.shared.composite(dataset, level: level),
           let texture = try? await TextureResource(image: sharp, options: .init(semantic: .color)) {
            sky.model?.materials = [GlobeEntities.material(texture, fallback: .black)]
        }
    }
}
#endif
