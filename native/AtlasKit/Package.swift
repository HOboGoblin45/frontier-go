// swift-tools-version:5.10
import PackageDescription

// AtlasKit is the platform-independent globe math for the native frontier go
// client (iOS and tvOS, RealityKit). It deliberately has no dependency on
// RealityKit, UIKit, AppKit, CoreLocation or any other system framework: the
// only import in the whole target is Foundation, so `swift test` runs on any
// machine with a toolchain, including Linux CI.
let package = Package(
    name: "AtlasKit",
    platforms: [
        .macOS(.v12),
        .iOS(.v15),
        .tvOS(.v15),
    ],
    products: [
        .library(name: "AtlasCore", targets: ["AtlasCore"]),
    ],
    targets: [
        .target(name: "AtlasCore"),
        .testTarget(name: "AtlasCoreTests", dependencies: ["AtlasCore"]),
    ],
    swiftLanguageVersions: [.v5]
)
