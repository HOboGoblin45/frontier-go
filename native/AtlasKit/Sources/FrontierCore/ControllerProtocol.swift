import Foundation

/// What the iPhone sends the Apple TV when it is used as the controller, and
/// what the TV sends back so the phone can show the same place.
///
/// The transport is a DeviceDiscoveryUI / Network.framework connection, which
/// is a byte stream, so every message is framed: a 4-byte big-endian length,
/// then that many bytes of JSON. Frames above `maximumFrameBytes` are refused
/// and the connection is dropped: a phone that sends a megabyte of "rotate"
/// is broken or hostile, and neither gets a bigger buffer.
public enum ControllerMessage: Codable, Equatable, Sendable {
    /// Spin the globe by degrees of longitude and latitude.
    case rotate(dLongitude: Double, dLatitude: Double)
    /// Multiply the camera altitude (0.5 is twice as close).
    case zoom(factor: Double)
    /// Fly to a point on the current body.
    case flyTo(latitude: Double, longitude: Double)
    /// Switch body: "earth", "moon", "mars".
    case showBody(String)
    /// Open the place under the reticle.
    case select
    /// Play everything at the place under the reticle.
    case playPlace
    case playPause
    /// Free-text place search typed on the phone.
    case search(String)
    /// TV to phone: where the camera is now, and the name under the reticle.
    case state(body: String, latitude: Double, longitude: Double, altitudeKm: Double, placeName: String?)
    /// Protocol handshake; the side with the older version decides.
    case hello(version: Int)
}

public enum ControllerFraming {
    public static let protocolVersion = 1
    public static let maximumFrameBytes = 16 * 1024

    public enum FramingError: Error, Equatable {
        case frameTooLarge(Int)
        case undecodable
    }

    public static func encode(_ message: ControllerMessage) throws -> Data {
        let body = try JSONEncoder().encode(message)
        guard body.count <= maximumFrameBytes else { throw FramingError.frameTooLarge(body.count) }
        var length = UInt32(body.count).bigEndian
        var data = Data(bytes: &length, count: 4)
        data.append(body)
        return data
    }

    /// Takes as many complete frames as `buffer` holds and removes them from
    /// it. A partial frame is left for the next read.
    public static func decodeFrames(from buffer: inout Data) throws -> [ControllerMessage] {
        var messages: [ControllerMessage] = []
        while buffer.count >= 4 {
            let start = buffer.startIndex
            let length = buffer[start..<start + 4].reduce(0) { ($0 << 8) | Int($1) }
            guard length <= maximumFrameBytes else { throw FramingError.frameTooLarge(length) }
            guard buffer.count >= 4 + length else { break }
            let body = buffer[(start + 4)..<(start + 4 + length)]
            guard let message = try? JSONDecoder().decode(ControllerMessage.self, from: Data(body)) else {
                throw FramingError.undecodable
            }
            messages.append(message)
            buffer = Data(buffer[(start + 4 + length)...])
        }
        return messages
    }
}

public extension ControllerMessage {
    /// Values a phone could send that would wreck the camera are clamped or
    /// refused here, before the TV acts on them.
    var sanitized: ControllerMessage? {
        switch self {
        case let .rotate(dLon, dLat):
            guard dLon.isFinite, dLat.isFinite else { return nil }
            return .rotate(dLongitude: max(-180, min(180, dLon)), dLatitude: max(-90, min(90, dLat)))
        case let .zoom(factor):
            guard factor.isFinite, factor > 0 else { return nil }
            return .zoom(factor: max(0.1, min(10, factor)))
        case let .flyTo(lat, lon):
            guard lat.isFinite, lon.isFinite, abs(lat) <= 90, abs(lon) <= 180 else { return nil }
            return self
        case let .search(text):
            let trimmed = String(text.prefix(120)).trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? nil : .search(trimmed)
        default:
            return self
        }
    }
}
