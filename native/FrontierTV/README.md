# frontier go for Apple TV

The native tvOS app: a shuffled channel of public-domain footage that starts
playing on launch, and the Atlas, a RealityKit globe of Earth, the Moon and
Mars under a NASA star sky, driven by the Siri Remote.

It is built from `native/AtlasKit` (globe maths, the Swift port of the catalog
gates and shuffle, and the RealityKit renderer) and the catalog in
`app/public/catalog/`. There is no Xcode project in the repository: the
project is generated from `project.yml` by XcodeGen on the macOS CI runner
(`.github/workflows/tvos.yml`), because development is on Windows.

## Siri Remote on the Atlas

| Input | Does |
| --- | --- |
| Swipe on the clickpad | Spin the globe |
| Click up / down | Zoom in / out |
| Click left / right | Previous / next body (Earth, Moon, Mars) |
| Click centre | Open the place under the reticle |
| Play/Pause | Play everything at that place |
| Menu | Back to the tabs |

The reticle is the centre of the screen. Picking is `PinFocus.snap` from the
point under it, so it behaves the same at the poles as at the equator.

## The rules carried over from the iPhone app

- **Rights fail closed, on the device too.** Every catalog item is re-gated by
  `FrontierCore.Gates`, whose word lists and thresholds are exported from the
  TypeScript gates (`app/tools/native/export.ts --rules`), never copied by
  hand. CI runs both gates over the whole shipped catalog and fails on the
  first item they disagree about.
- **No fabricated geography.** Only published coordinates become pins; region
  reference points are drawn smaller and translucent and labelled as
  reference points; mission footage with no point is listed with its body.
- **Credit is shown on every clip**, in the caption card and in the info panel.

## Imagery

The globe bundles a 2048 x 1024 base image per body (`Resources/Atlas/`,
written by `.github/workflows/atlas-tiles.yml`) and then composites the
published tiles from the website into one texture: 8192 x 4096 for Earth, the
Moon and Mars. Until the imagery workflow has run, the bundle folder is empty
and the globe shows a plain grey sphere with the pins on it.

## Not verified yet

Everything here has been compiled and unit-tested on GitHub's macOS runners
in the tvOS simulator. Nothing has run on an Apple TV. First-run checks:

1. About -> Atlas check -> Fly to Cairo: the reticle should sit on the Nile
   delta. If the map is upside down, flip `textureOriginIsBottomLeft` in
   `AtlasKit/Sources/AtlasScene/GlobeEntities.swift`.
2. Swipe on the Atlas spins the globe and does not move focus to the tab bar;
   Menu does.
3. A clip plays, the caption card shows its credit, and the next clip starts
   on its own.

The iPhone half of the controller (advertising the `frontier-remote`
application service from the iPhone app) is not built yet, so the picker in
About finds no phone.
