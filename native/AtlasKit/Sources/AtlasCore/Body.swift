import Foundation

/// A body the client can put footage on.
///
/// Every radius below is the *volumetric mean radius* published on the NASA
/// NSSDC fact sheet for that body. Volumetric mean is used rather than the
/// equatorial radius because a globe is drawn as a sphere, and the volumetric
/// mean is the radius of the sphere with the same volume as the real,
/// flattened body.
///
/// Sources (fetched and checked when this file was written):
///
/// - https://nssdc.gsfc.nasa.gov/planetary/factsheet/mercuryfact.html
/// - https://nssdc.gsfc.nasa.gov/planetary/factsheet/venusfact.html
/// - https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html
/// - https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html
/// - https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html
/// - https://nssdc.gsfc.nasa.gov/planetary/factsheet/jupiterfact.html
/// - https://nssdc.gsfc.nasa.gov/planetary/factsheet/saturnfact.html
///
/// Adding a body means fetching its fact sheet first and quoting the figure
/// from it. No radius is ever estimated.
public enum Body: String, CaseIterable, Sendable {
    case mercury
    case venus
    case earth
    case moon
    case mars
    case jupiter
    case saturn

    /// Volumetric mean radius in kilometres.
    public var meanRadiusKm: Double {
        switch self {
        case .mercury:
            return 2439.7
        case .venus:
            return 6051.8
        case .earth:
            return 6371.0
        case .moon:
            return 1737.4
        case .mars:
            return 3389.5
        case .jupiter:
            return 69911
        case .saturn:
            return 58232
        }
    }

    /// The fact sheet this body's radius was read from. Kept next to the
    /// number so a reviewer can check it without leaving the source.
    public var factSheetURL: URL? {
        URL(string: "https://nssdc.gsfc.nasa.gov/planetary/factsheet/\(rawValue)fact.html")
    }
}
