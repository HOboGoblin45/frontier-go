import AVFoundation
import AVKit
import SwiftUI
import FrontierCore

/// Full-screen native playback. AVPlayerViewController gives the Siri Remote
/// its standard behaviour (scrub, info panel, subtitles, AirPlay, audio
/// routes) with no code of ours in the way; the app adds Shuffle and "Show on
/// the Atlas" to the transport bar and the clip's title, place and credit to
/// the info panel.
struct WatchView: View {
    @Bindable var model: AppModel
    @State private var showCaption = false

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            PlayerHost(model: model, token: model.playToken)
                .ignoresSafeArea()
            if showCaption, let item = model.current {
                CaptionCard(item: item)
                    .padding(60)
                    .transition(.opacity)
            }
            if model.current == nil {
                VStack(spacing: 16) {
                    ProgressView()
                    Text(model.catalogSource == "loading" ? "Finding something to watch" : "Nothing to play: \(model.catalogSource)")
                        .font(.headline)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .task(id: model.playToken) {
            // The credit line is shown on every clip, not only in the info
            // panel: several sources require attribution, and "required"
            // means seen, not merely available.
            withAnimation { showCaption = true }
            try? await Task.sleep(nanoseconds: 7_000_000_000)
            withAnimation { showCaption = false }
        }
    }
}

struct CaptionCard: View {
    let item: MediaItem

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(item.title ?? "")
                .font(.title3.weight(.semibold))
                .lineLimit(2)
            Text(Geography.headline(item.location))
                .font(.callout)
            if let note = Geography.accuracyNote(item.location) {
                Text(note).font(.caption).foregroundStyle(.secondary)
            }
            if let credit = item.creditLine {
                Text("Credit: \(credit)").font(.caption).foregroundStyle(.secondary)
            }
        }
        .padding(28)
        .frame(maxWidth: 900, alignment: .leading)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 24))
    }
}

/// Owns the AVQueuePlayer and keeps it in step with `AppModel.current`.
struct PlayerHost: UIViewControllerRepresentable {
    let model: AppModel
    /// Passed in so SwiftUI calls `updateUIViewController` on every new clip.
    let token: Int

    func makeCoordinator() -> Coordinator { Coordinator(model: model) }

    func makeUIViewController(context: Context) -> AVPlayerViewController {
        let vc = AVPlayerViewController()
        vc.player = context.coordinator.player
        vc.transportBarCustomMenuItems = [
            UIAction(title: "Shuffle", image: UIImage(systemName: "shuffle")) { _ in
                Task { @MainActor in model.shuffleNow() }
            },
            UIAction(title: "Show on the Atlas", image: UIImage(systemName: "globe.americas")) { _ in
                Task { @MainActor in model.showCurrentOnAtlas() }
            },
        ]
        context.coordinator.controller = vc
        context.coordinator.sync()
        return vc
    }

    func updateUIViewController(_ vc: AVPlayerViewController, context: Context) {
        context.coordinator.sync()
    }

    @MainActor
    final class Coordinator: NSObject {
        let model: AppModel
        let player = AVQueuePlayer()
        weak var controller: AVPlayerViewController?
        private var playingToken = -1
        private var triedFallback = false
        private var observers: [NSObjectProtocol] = []
        private var statusObservation: NSKeyValueObservation?

        init(model: AppModel) {
            self.model = model
            super.init()
            let center = NotificationCenter.default
            observers.append(center.addObserver(forName: AVPlayerItem.didPlayToEndTimeNotification, object: nil, queue: .main) { [weak self] note in
                MainActor.assumeIsolated {
                    guard let self, (note.object as? AVPlayerItem) === self.player.currentItem else { return }
                    self.model.advance()
                }
            })
            observers.append(center.addObserver(forName: .frontierTogglePlayback, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated {
                    guard let self else { return }
                    if self.player.timeControlStatus == .playing { self.player.pause() } else { self.player.play() }
                }
            })
        }

        deinit {
            for o in observers { NotificationCenter.default.removeObserver(o) }
        }

        func sync() {
            guard model.playToken != playingToken, let item = model.current else { return }
            playingToken = model.playToken
            triedFallback = false
            load(item, url: item.stream?.url)
        }

        private func load(_ item: MediaItem, url string: String?) {
            // Only https reaches the player: the gate already insists on it,
            // and this is the last place a hand-edited URL could slip through.
            guard let string, let url = URL(string: string), url.scheme?.lowercased() == "https" else {
                model.advance()
                return
            }
            let playerItem = AVPlayerItem(url: url)
            playerItem.externalMetadata = metadata(for: item)
            statusObservation = playerItem.observe(\.status, options: [.new]) { [weak self] observed, _ in
                guard observed.status == .failed else { return }
                Task { @MainActor in self?.failed(item) }
            }
            player.removeAllItems()
            player.insert(playerItem, after: nil)
            player.play()
        }

        /// A clip that will not start tries its fallback rendition once, then
        /// the channel moves on: a channel that stops is worse than a skip.
        private func failed(_ item: MediaItem) {
            guard model.current?.id == item.id else { return }
            if !triedFallback, let fallback = item.stream?.fallbackUrl {
                triedFallback = true
                load(item, url: fallback)
            } else {
                model.advance()
            }
        }

        private func metadata(for item: MediaItem) -> [AVMetadataItem] {
            var description = Geography.headline(item.location)
            if let note = Geography.accuracyNote(item.location) { description += " (\(note))" }
            if let text = item.description, !text.isEmpty { description += "\n\n" + text }
            if let credit = item.creditLine { description += "\n\nCredit: \(credit)" }
            return [
                Self.metadataItem(.commonIdentifierTitle, item.title ?? ""),
                Self.metadataItem(.commonIdentifierDescription, description),
            ]
        }

        private static func metadataItem(_ identifier: AVMetadataIdentifier, _ value: String) -> AVMetadataItem {
            let m = AVMutableMetadataItem()
            m.identifier = identifier
            m.value = value as NSString
            m.extendedLanguageTag = "und"
            return m.copy() as! AVMetadataItem
        }
    }
}
