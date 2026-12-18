// AdBreakPlayer: plays one Google IMA ad break over the app's own player.
//
// THIS FILE EXISTS TWICE, BYTE FOR BYTE:
//   native/FrontierAds/Sources/FrontierAdsIMA/AdBreakPlayer.swift  (Apple TV, Swift package)
//   app/local-plugins/frontier-player/ios/Plugin/AdBreakPlayer.swift (iPhone, CocoaPods plugin)
// app/src/player/__tests__/ad-break-player.test.ts fails CI if they differ.
// Edit one, copy it over the other.
//
// It compiles to nothing unless Google's IMA SDK is linked, so the iPhone
// app builds without the SDK (and without the SDK's privacy manifest) until
// ads are switched on with FRONTIER_ADS=1 at `pod install`.
//
// The ad request itself (child treatment, no identifiers, 15 s ceiling) is
// built by the caller: FrontierAdsCore.AdTag on the TV, src/core/ads/adTag.ts
// on the iPhone. This class only plays what it is given, and promises:
//   - the completion runs exactly once, on the main queue;
//   - a break that has not started within `timeout` is abandoned;
//   - the overlay is gone when the completion runs;
//   - no persistent IMA key (sameAppKeyEnabled = false, iOS only: the
//     property does not exist on tvOS).

#if canImport(GoogleInteractiveMediaAds) && canImport(UIKit)
import UIKit
import GoogleInteractiveMediaAds

public final class AdBreakPlayer: NSObject, IMAAdsLoaderDelegate, IMAAdsManagerDelegate {

    public enum Outcome: String {
        case played
        case noFill = "no-fill"
        case error
        case timeout
    }

    public static let sdkVersion: String = IMAAdsLoader.sdkVersion()

    private let loader: IMAAdsLoader
    private var manager: IMAAdsManager?
    private var overlay: UIView?
    private var displayContainer: IMAAdDisplayContainer?
    private weak var presenter: UIViewController?
    private var completion: ((Outcome, String?) -> Void)?
    private var timeoutWork: DispatchWorkItem?
    private var started = false

    public var isActive: Bool { completion != nil }

    public override init() {
        let settings = IMASettings()
        #if os(iOS)
        settings.sameAppKeyEnabled = false
        #endif
        settings.enableBackgroundPlayback = false
        // The lock screen keeps describing the footage; an ad never plays in
        // the background, so there is nothing for it to describe there.
        settings.disableNowPlayingInfo = true
        settings.language = Locale.preferredLanguages.first ?? "en"
        loader = IMAAdsLoader(settings: settings)
        super.init()
        loader.delegate = self
    }

    /// Play one break full-screen over `host`. The caller pauses its own
    /// content first and resumes it in the completion.
    public func play(
        adTagUrl: String,
        over host: UIView,
        presenter: UIViewController,
        timeout: TimeInterval,
        completion: @escaping (Outcome, String?) -> Void
    ) {
        guard self.completion == nil else {
            completion(.error, "a break is already playing")
            return
        }
        self.completion = completion
        self.presenter = presenter
        started = false

        let view = UIView(frame: host.bounds)
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.backgroundColor = .black
        host.addSubview(view)
        host.bringSubviewToFront(view)
        overlay = view

        let container = IMAAdDisplayContainer(adContainer: view, viewController: presenter)
        displayContainer = container
        let request = IMAAdsRequest(
            adTagUrl: adTagUrl, adDisplayContainer: container, contentPlayhead: nil, userContext: nil)

        let work = DispatchWorkItem { [weak self] in
            guard let self, !self.started else { return }
            self.finish(.timeout, "no ad within \(Int(timeout)) s")
        }
        timeoutWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + timeout, execute: work)

        loader.requestAds(with: request)
    }

    /// Abandon the break (the app went to the background, the user left).
    public func cancel(reason: String = "cancelled") {
        finish(started ? .played : .error, reason)
    }

    private func finish(_ outcome: Outcome, _ message: String?) {
        guard let done = completion else { return }
        completion = nil
        timeoutWork?.cancel()
        timeoutWork = nil
        manager?.delegate = nil
        manager?.destroy()
        manager = nil
        displayContainer = nil
        overlay?.removeFromSuperview()
        overlay = nil
        if Thread.isMainThread {
            done(outcome, message)
        } else {
            DispatchQueue.main.async { done(outcome, message) }
        }
    }

    // MARK: IMAAdsLoaderDelegate

    public func adsLoader(_ loader: IMAAdsLoader, adsLoadedWith adsLoadedData: IMAAdsLoadedData) {
        guard completion != nil, let m = adsLoadedData.adsManager else {
            finish(.noFill, "no ads manager")
            return
        }
        manager = m
        m.delegate = self
        let rendering = IMAAdsRenderingSettings()
        #if os(iOS)
        rendering.linkOpenerPresentingController = presenter
        #endif
        m.initialize(with: rendering)
    }

    public func adsLoader(_ loader: IMAAdsLoader, failedWith adErrorData: IMAAdLoadingErrorData) {
        let error = adErrorData.adError
        // 1009: VAST_EMPTY_RESPONSE, Ad Manager had nothing to serve.
        finish(error.code.rawValue == 1009 ? .noFill : .error, error.message)
    }

    // MARK: IMAAdsManagerDelegate

    public func adsManager(_ adsManager: IMAAdsManager, didReceive event: IMAAdEvent) {
        switch event.type {
        case .LOADED:
            adsManager.start()
        case .STARTED:
            started = true
            timeoutWork?.cancel()
        case .ALL_ADS_COMPLETED:
            finish(started ? .played : .noFill, nil)
        default:
            break
        }
    }

    public func adsManager(_ adsManager: IMAAdsManager, didReceive error: IMAAdError) {
        finish(started ? .played : .error, error.message)
    }

    public func adsManagerDidRequestContentPause(_ adsManager: IMAAdsManager) {
        // The caller paused its content before asking for the break.
    }

    public func adsManagerDidRequestContentResume(_ adsManager: IMAAdsManager) {
        if started { finish(.played, nil) }
    }
}
#endif
