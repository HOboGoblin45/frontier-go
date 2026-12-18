// swift-tools-version:5.10
import PackageDescription

// AtlasKit is the shared native code for the frontier go Apple TV app and the
// native globe on iPhone.
//
//   AtlasCore     globe maths: coordinates, great circles, camera fly-to,
//                 reticle snapping, clustering, the sphere mesh and the tile
//                 pyramid. Foundation only.
//   FrontierCore  the catalog model and the client gates (rights, safety,
//                 family, eligibility), the shuffle engine, places on a globe
//                 and the iPhone controller protocol. Foundation only; the
//                 gate word lists are exported from TypeScript, not copied.
//   AtlasScene    the RealityKit renderer (iOS and tvOS 26). Compiles to
//                 nothing where RealityKit or UIKit is missing, so `swift test`
//                 still runs AtlasCore and FrontierCore on Linux and macOS.
let package = Package(
    name: "AtlasKit",
    platforms: [
        .macOS(.v13),
        .iOS(.v16),
        .tvOS(.v16),
    ],
    products: [
        .library(name: "AtlasCore", targets: ["AtlasCore"]),
        .library(name: "FrontierCore", targets: ["FrontierCore"]),
        .library(name: "AtlasScene", targets: ["AtlasScene"]),
    ],
    targets: [
        .target(name: "AtlasCore"),
        .target(
            name: "FrontierCore",
            dependencies: ["AtlasCore"],
            resources: [.copy("Resources/gate-rules.json")]
        ),
        .target(name: "AtlasScene", dependencies: ["AtlasCore", "FrontierCore"]),
        .testTarget(name: "AtlasCoreTests", dependencies: ["AtlasCore"]),
        .testTarget(name: "FrontierCoreTests", dependencies: ["FrontierCore", "AtlasCore"]),
    ],
    swiftLanguageVersions: [.v5]
)
