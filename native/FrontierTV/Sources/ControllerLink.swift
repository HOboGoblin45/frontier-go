import DeviceDiscoveryUI
import Foundation
import Network
import Observation
import SwiftUI
import FrontierCore

/// The Apple TV end of "iPhone as controller".
///
/// DeviceDiscoveryUI shows Apple's own picker of nearby iPhones that have the
/// frontier go app, asks the person to approve on the phone, and hands back
/// an endpoint; Network.framework carries length-prefixed JSON messages
/// (`ControllerFraming`) both ways. The phone half is the next piece of work:
/// it advertises the `frontier-remote` application service from the iPhone
/// app. Until that ships, the picker finds no phone, which is honest.
@MainActor
@Observable
final class ControllerLink {
    static let serviceName = "frontier-remote"

    private(set) var isConnected = false
    private(set) var status = "Not connected"
    @ObservationIgnored var onMessage: ((ControllerMessage) -> Void)?
    @ObservationIgnored private var connection: NWConnection?
    @ObservationIgnored private var buffer = Data()

    func connect(to endpoint: NWEndpoint) {
        connection?.cancel()
        buffer = Data()
        let c = NWConnection(to: endpoint, using: .applicationService)
        connection = c
        status = "Connecting"
        c.stateUpdateHandler = { [weak self] state in
            Task { @MainActor in self?.update(state) }
        }
        c.start(queue: .main)
        receive(on: c)
    }

    func disconnect() {
        connection?.cancel()
        connection = nil
        isConnected = false
        status = "Not connected"
    }

    func send(_ message: ControllerMessage) {
        guard isConnected, let connection, let data = try? ControllerFraming.encode(message) else { return }
        connection.send(content: data, completion: .contentProcessed { _ in })
    }

    private func update(_ state: NWConnection.State) {
        switch state {
        case .ready:
            isConnected = true
            status = "Connected"
            send(.hello(version: ControllerFraming.protocolVersion))
        case .failed(let error):
            isConnected = false
            status = "Connection failed: \(error.localizedDescription)"
        case .cancelled:
            isConnected = false
            status = "Not connected"
        default:
            break
        }
    }

    private func receive(on c: NWConnection) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 64 * 1024) { [weak self] data, _, isComplete, error in
            Task { @MainActor in
                guard let self, self.connection === c else { return }
                if let data, !data.isEmpty {
                    self.buffer.append(data)
                    do {
                        for message in try ControllerFraming.decodeFrames(from: &self.buffer) {
                            if let clean = message.sanitized { self.onMessage?(clean) }
                        }
                    } catch {
                        // A malformed or oversized frame ends the session.
                        self.disconnect()
                        return
                    }
                }
                if isComplete || error != nil {
                    self.disconnect()
                } else {
                    self.receive(on: c)
                }
            }
        }
    }
}

/// Apple's device picker, in SwiftUI.
struct ControllerPickerButton: View {
    let link: ControllerLink

    var body: some View {
        if link.isConnected {
            Button("Disconnect iPhone controller") { link.disconnect() }
        } else {
            DevicePicker(
                .applicationService(name: ControllerLink.serviceName),
                onSelect: { endpoint in link.connect(to: endpoint) }
            ) {
                Label("Use an iPhone as the controller", systemImage: "iphone")
            } fallback: {
                Text("This Apple TV cannot look for iPhones.")
            } parameters: {
                .applicationService
            }
        }
    }
}
