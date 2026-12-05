// AdBreakPlayer.swift is wrapped in `#if canImport(GoogleInteractiveMediaAds)`
// so the iPhone app can build without the SDK. In this package that guard
// must never be false on a device platform: if the IMA package failed to
// resolve or link, the class would quietly compile to nothing and the TV app
// would ship without ads and without an error. Referencing the type here,
// outside the guard, makes that a build failure instead.
#if os(iOS) || os(tvOS)
public let frontierAdBreakPlayerType: AdBreakPlayer.Type = AdBreakPlayer.self
#endif
