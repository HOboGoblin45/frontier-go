import SwiftUI

/// frontier go for Apple TV.
///
/// Open it and something is already playing: the Watch tab starts a shuffled
/// channel from the catalog bundled with the build, then swaps in the newer
/// catalog from the website when it arrives. The Atlas tab is the globe:
/// spin it with the Siri Remote, land the reticle on a place, and play what
/// was filmed there.
@main
struct FrontierTVApp: App {
    @State private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            RootView(model: model)
                .task { await model.start() }
        }
    }
}

struct RootView: View {
    @Bindable var model: AppModel

    var body: some View {
        TabView(selection: $model.tab) {
            Tab("Watch", systemImage: "play.rectangle", value: AppModel.Screen.watch) {
                WatchView(model: model)
            }
            Tab("Atlas", systemImage: "globe.americas", value: AppModel.Screen.atlas) {
                AtlasScreen(model: model)
            }
            Tab("About", systemImage: "info.circle", value: AppModel.Screen.about) {
                AboutView(model: model)
            }
        }
    }
}
