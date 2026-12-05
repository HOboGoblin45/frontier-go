import SwiftUI
import AtlasCore
import AtlasScene
import FrontierCore

/// Credits, the catalog's state, the iPhone controller, and the Atlas check.
struct AboutView: View {
    @Bindable var model: AppModel

    var body: some View {
        NavigationStack {
            List {
                Section("frontier go") {
                    Text("Real public-domain footage from national parks, the Library of Congress, NOAA and NASA, every clip placed where it was filmed. No account, no algorithm feed.")
                    LabeledContent("Version", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")
                }
                Section("iPhone controller") {
                    ControllerPickerButton(link: model.link)
                    Text(model.link.status).foregroundStyle(.secondary)
                }
                Section("Catalog") {
                    LabeledContent("Clips that passed the rights and family checks on this device", value: "\(model.items.count)")
                    LabeledContent("Rejected on this device", value: "\(model.rejectedCount)")
                    LabeledContent("Source", value: model.catalogSource)
                    LabeledContent("Published", value: model.catalogDate ?? "unknown")
                }
                Section("Atlas check") {
                    // A one-glance test of the texture orientation, which has
                    // not yet been seen on a television: the Atlas should put
                    // the reticle on the Nile delta, and Greenwich just north
                    // of the English Channel.
                    Button("Fly to Cairo") { fly(30.0444, 31.2357) }
                    Button("Fly to Greenwich") { fly(51.4779, 0.0) }
                }
                Section("Imagery credits") {
                    Text(AtlasDataset.earthDay.credit + ", Blue Marble Next Generation")
                    Text(AtlasDataset.moon.credit)
                    Text(AtlasDataset.mars.credit)
                    Text(AtlasDataset.stars.credit)
                }
            }
            .navigationTitle("About")
        }
    }

    private func fly(_ lat: Double, _ lon: Double) {
        guard let p = GeoPoint(latitude: lat, longitude: lon) else { return }
        if model.atlas.body != .earth { model.atlas.show(body: .earth) }
        model.tab = .atlas
        model.atlas.fly(to: p, altitudeKm: 900)
    }
}
