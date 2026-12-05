// swift-tools-version:5.10
import PackageDescription

// FrontierAds: the ad break rules and the Google IMA player for the native
// frontier go clients.
//
// FrontierAdsCore is Foundation-only (config, break policy, ad tag), so
// `swift test` runs anywhere, Linux included. It mirrors app/src/core/ads in
// the iPhone app and both are tested against Fixtures/ad-cases.json.
//
// FrontierAdsIMA wraps Google's Interactive Media Ads SDK, which is the only
// child-treatment-capable ad SDK that exists for tvOS. It is compiled for iOS
// and tvOS on macOS CI (frontier-ads.yml). The same AdBreakPlayer.swift is
// copied into the iPhone app's native plugin; a vitest check keeps the copies
// identical.
let package = Package(
    name: "FrontierAds",
    platforms: [
        .macOS(.v12),
        .iOS(.v15),
        .tvOS(.v15),
    ],
    products: [
        .library(name: "FrontierAdsCore", targets: ["FrontierAdsCore"]),
        .library(name: "FrontierAdsIMA", targets: ["FrontierAdsIMA"]),
    ],
    dependencies: [
        .package(url: "https://github.com/googleads/swift-package-manager-google-interactive-media-ads-ios", "3.34.1"..<"4.0.0"),
        .package(url: "https://github.com/googleads/swift-package-manager-google-interactive-media-ads-tvos", "4.18.1"..<"5.0.0"),
    ],
    targets: [
        .target(name: "FrontierAdsCore"),
        .target(
            name: "FrontierAdsIMA",
            dependencies: [
                "FrontierAdsCore",
                .product(
                    name: "GoogleInteractiveMediaAds",
                    package: "swift-package-manager-google-interactive-media-ads-ios",
                    condition: .when(platforms: [.iOS])),
                .product(
                    name: "GoogleInteractiveMediaAdsTvOS",
                    package: "swift-package-manager-google-interactive-media-ads-tvos",
                    condition: .when(platforms: [.tvOS])),
            ]),
        .testTarget(name: "FrontierAdsCoreTests", dependencies: ["FrontierAdsCore"]),
    ],
    swiftLanguageVersions: [.v5]
)
