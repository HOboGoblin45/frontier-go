import SwiftUI
import UIKit
import AtlasCore
import AtlasScene
import FrontierCore

/// The Atlas on Apple TV.
///
/// Siri Remote:
///   swipe on the clickpad      spin the globe
///   click up / down            zoom in / out
///   click left / right         previous / next body (Earth, Moon, Mars)
///   click centre               open the place under the reticle
///   Play/Pause                 play everything at that place
///   Menu (Back)                back to the tabs
struct AtlasScreen: View {
    @Bindable var model: AppModel
    @State private var openPlace: AtlasPlace?
    @State private var showPicker = false

    private var atlas: AtlasController { model.atlas }

    var body: some View {
        ZStack {
            AtlasRealityView(controller: atlas)
                .ignoresSafeArea()
            RemoteSurface(
                onPan: { dx, dy in atlas.rotate(dLongitude: -dx * 0.06, dLatitude: dy * 0.06) },
                onPress: handle
            )
            .ignoresSafeArea()
            Reticle()
                .allowsHitTesting(false)
            hud
                .allowsHitTesting(false)
        }
        .sheet(item: $openPlace) { place in
            PlaceSheet(place: place) { list in
                openPlace = nil
                model.play(list)
            }
        }
    }

    private func handle(_ press: UIPress.PressType) -> Bool {
        switch press {
        case .upArrow: atlas.zoom(by: 0.7)
        case .downArrow: atlas.zoom(by: 1.0 / 0.7)
        case .leftArrow: atlas.nextBody(-1)
        case .rightArrow: atlas.nextBody(1)
        case .select:
            if let place = atlas.focusedPlace { openPlace = place }
        case .playPause:
            model.play(atlas.focusedPlace?.items ?? atlas.itemsNearFocus())
        default:
            return false
        }
        model.link.send(atlas.stateMessage)
        return true
    }

    private var hud: some View {
        VStack(alignment: .leading) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(atlas.body.displayName).font(.title2.weight(.semibold))
                    Text(bodySummary).font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 6) {
                    Text("Swipe to spin · click up or down to zoom · left or right for the Moon and Mars")
                    if model.link.isConnected { Text("iPhone controller connected") }
                }
                .font(.caption)
                .foregroundStyle(.secondary)
            }
            Spacer()
            HStack(alignment: .bottom) {
                if let place = atlas.focusedPlace {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(place.name).font(.title3.weight(.semibold))
                        Text("\(place.precision.label) · \(place.items.count) \(place.items.count == 1 ? "clip" : "clips")")
                            .font(.callout)
                        Text("Click to open · Play/Pause to play").font(.caption).foregroundStyle(.secondary)
                    }
                    .padding(24)
                    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 20))
                }
                Spacer()
                Text(imageryCredit).font(.caption2).foregroundStyle(.secondary)
            }
        }
        .padding(60)
    }

    private var bodySummary: String {
        let pinned = atlas.places.reduce(0) { $0 + $1.items.count }
        var parts = ["\(atlas.places.count) places, \(pinned) clips on the map"]
        if !atlas.unpinned.isEmpty { parts.append("\(atlas.unpinned.count) mission clips without a published point") }
        return parts.joined(separator: " · ")
    }

    private var imageryCredit: String {
        let surface = AtlasDataset.surface(for: atlas.body)?.credit ?? ""
        return "Imagery: \(surface). Stars: \(AtlasDataset.stars.credit)."
    }
}

extension Body {
    var displayName: String {
        switch self {
        case .earth: return "Earth"
        case .moon: return "The Moon"
        case .mars: return "Mars"
        default: return rawValue.capitalized
        }
    }
}

struct Reticle: View {
    var body: some View {
        ZStack {
            Circle().stroke(.white.opacity(0.85), lineWidth: 2).frame(width: 34, height: 34)
            Circle().fill(.white).frame(width: 4, height: 4)
        }
        .shadow(radius: 3)
    }
}

/// The places list for one pin: every clip filmed there, best first.
struct PlaceSheet: View {
    let place: AtlasPlace
    let play: ([MediaItem]) -> Void

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button("Play all \(place.items.count)") { play(place.items) }
                }
                Section(place.precision.label) {
                    ForEach(place.items) { item in
                        Button {
                            play([item])
                        } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(item.title ?? "Untitled")
                                Text([Geography.headline(item.location), item.creditLine.map { "Credit: \($0)" }]
                                    .compactMap { $0 }.joined(separator: " · "))
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
            .navigationTitle(place.name)
        }
    }
}

/// A transparent, focusable view that turns the Siri Remote's touch surface
/// and clicks into Atlas commands. Menu is passed through so Back still
/// leaves the Atlas.
struct RemoteSurface: UIViewRepresentable {
    var onPan: (Double, Double) -> Void
    var onPress: (UIPress.PressType) -> Bool

    func makeUIView(context: Context) -> RemoteInputView {
        let v = RemoteInputView()
        v.onPan = onPan
        v.onPress = onPress
        return v
    }

    func updateUIView(_ v: RemoteInputView, context: Context) {
        v.onPan = onPan
        v.onPress = onPress
    }
}

final class RemoteInputView: UIView {
    var onPan: ((Double, Double) -> Void)?
    var onPress: ((UIPress.PressType) -> Bool)?
    private var lastTranslation = CGPoint.zero
    private var leaving = false

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .clear
        let pan = UIPanGestureRecognizer(target: self, action: #selector(panned(_:)))
        addGestureRecognizer(pan)
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    override var canBecomeFocused: Bool { true }

    /// Swipes spin the globe instead of moving focus; only Menu leaves.
    override func shouldUpdateFocus(in context: UIFocusUpdateContext) -> Bool {
        if context.previouslyFocusedItem === self { return leaving }
        return true
    }

    override func didUpdateFocus(in context: UIFocusUpdateContext, with coordinator: UIFocusAnimationCoordinator) {
        if context.nextFocusedItem === self { leaving = false }
    }

    @objc private func panned(_ g: UIPanGestureRecognizer) {
        let t = g.translation(in: self)
        switch g.state {
        case .began:
            lastTranslation = t
        case .changed:
            onPan?(Double(t.x - lastTranslation.x), Double(t.y - lastTranslation.y))
            lastTranslation = t
        default:
            lastTranslation = .zero
        }
    }

    override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        var unhandled = Set<UIPress>()
        for press in presses {
            if press.type == .menu {
                leaving = true
                unhandled.insert(press)
            } else if onPress?(press.type) != true {
                unhandled.insert(press)
            }
        }
        if !unhandled.isEmpty { super.pressesBegan(unhandled, with: event) }
    }
}
