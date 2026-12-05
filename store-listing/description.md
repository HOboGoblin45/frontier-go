# App Store listing — frontier go

Everything below is what App Store Connect should say. `asc-store.mjs` reads
the fenced blocks under each `##` heading and applies them; text outside the
blocks is for people.

Rewritten 2026-12-05 for the decided direction (the overhaul plan,
https://claude.ai/artifact/8X3GYzKHLrhxowBUMoALVo): the best continuous
history, nature, science and space channel, for the whole family, with every
clip from a public archive. It replaces the 4.2.0 copy, which sold deep sea
and space only.

Rules this copy follows:

- **It describes the build it ships with, and nothing later.** No Apple TV
  app, no channels by their planned names, no ad-free purchase, until the
  build attached to the version has them (Apple 2.3.1, 2.3.2). The lines to
  add when those ship are under "When the overhaul ships" at the end.
- **Every source the description names must be in the shipped catalog.**
  `apply` and `submit` refuse to run when the description names a source
  (National Park Service, Library of Congress, National Archives, NOAA, NASA)
  that has no clips in `app/public/catalog/catalog-meta.json`. Take the name
  out, or wait for its ingest, rather than overriding it.
- **No "NASA" or "NOAA" in the name, subtitle or keywords.** NASA's
  advertising guidelines prohibit its name alongside a product name, Apple
  forbids company names in keywords (2.3.7). The agencies are credited,
  factually, in the description.
- **No implied endorsement**, and a plain statement that there is none.
- **No "no ads" promise.** Ads are the decided business model; a promise made
  now would have to be broken in the listing later.
- **Terms and privacy links at the end of the description**, because the app
  uses Apple's standard licence agreement, which product pages do not link on
  their own.

## Name (30) — 29

```
frontier go: History & Nature
```

The home-screen name stays `frontier go` (decided by Charlie 2026-12-05). The
store name carries the two pillars a parent searches for; space and science
are in the subtitle, so all four are indexed without repeating a word.

## Subtitle (30) — 28

```
Real space & science footage
```

## Keywords (100 bytes) — 100

```
documentary,tv,wildlife,animals,parks,ocean,deep sea,earth,planet,mars,moon,rocket,ships,planes,kids
```

Apple combines words across name, subtitle and keywords, so "history
documentary", "nature tv", "space videos", "wildlife documentary", "kids
documentary" and "earth from space" are all covered without repeating a word
already in the name or subtitle. "kids" is accurate for a 4+/9+ family app and
is a keyword only; the app is not in the Kids Category (overhaul plan,
"Rules a child-friendly app with ads must follow").

## Promotional text (170) — 158

```
History, nature, science and space, playing the moment you open it. Real footage from public archives, checked before it plays. Free, with no account to make.
```

## Description

```
frontier go is a continuous channel of real footage from history, nature, science and space, with every clip placed where it was filmed on an interactive globe.

Open it and you are already somewhere: elk bugling in the Rockies, a Civil War battlefield, three kilometres down a Pacific seamount, a hurricane seen from orbit. Tap Shuffle and you are somewhere else.

Free. No account. Nothing to sign up for.

NOTHING FROM AN ALGORITHM
There are no creators, no comments and no recommendation rabbit holes. Every clip comes from a public archive, and every clip passes a rights check and a content check before it can play. Anything whose rights could not be confirmed, and anything graphic, is left out.

MADE FOR THE WHOLE FAMILY
Wildlife, national parks, landmarks, historic sites, early film, rockets, the Moon, Mars and the deep sea: the kind of footage a classroom would show, playing like a channel for as long as you leave it on.

SHUFFLE IS TRAVEL
Every jump is somewhere genuinely different: a deep-sea octopus, then a battlefield, then desert tortoises, then Mars. The app deliberately puts distance between one place and the next.

COLLECTIONS
When you want more of something, stay a while. Bears, birds of prey, turtles and tortoises, wildflowers. Canyons, geysers, caves, volcanoes, lighthouses. The Civil War, the American Revolution and some of the first films ever made. Apollo, Artemis, spacewalks, rocket launches and engines on the test stand. Whole deep-sea expeditions, shipwrecks and bioluminescence. New footage arrives every week.

THE GLOBE
An interactive Earth showing where there is something to watch. Filter it to animals, plants, landscapes, landmarks or history, tap any place, and see everything filmed there and nearby. Every pin comes from the source's own records and says how precise it is.

MADE FOR THE TELEVISION
AirPlay to the big screen, Picture in Picture, lock-screen controls and background audio. Turn on Ambient mode to hide everything but the picture, and set the sleep timer to drift off three kilometres down.

YOUR DISCOVERY PASSPORT
A quiet record of the places you have been. No points, no streaks, no badges.

WHERE THE FOOTAGE COMES FROM
Every clip is public-domain footage published by the National Park Service, the Library of Congress, NASA or NOAA Ocean Exploration, shown with its credit line and a link to its source. frontier go is an independent app and is not affiliated with, sponsored by or endorsed by any of them or by any government agency.

Terms of Use: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/
Privacy Policy: https://hobogoblin45.github.io/frontier-go/privacy
```

The "WHERE THE FOOTAGE COMES FROM" line names the four sources with clips in
the catalog on 2026-12-05 (National Park Service 4,682, NASA 2,017, Library of
Congress 399, NOAA 474). When the National Archives feed is publishing, add
"the National Archives," after "the National Park Service,". `apply` refuses
that line until the catalog has National Archives clips.

## URLs

- Support: https://hobogoblin45.github.io/frontier-go/support
- Marketing: https://hobogoblin45.github.io/frontier-go/
- Privacy policy: https://hobogoblin45.github.io/frontier-go/privacy

## Categories

- Primary: **Entertainment** — it is watched like television.
- Secondary: **Education** — history, nature and science from public archives.

## Age rating

- Rating: 9+
- Advertising: no

The rating follows what the catalog may show, and the catalog follows the
classroom standard Charlie set on 2026-12-05: historical footage of weapons,
ships, aircraft and armies is in; graphic material (gore, executions, corpses,
torture, sexual content, demeaning portrayals) is excluded at ingest by the
safety gate, which fails closed.

- **9+** (Apple: "infrequent guns or other weapons"): the catalog shows
  weapons, warships and troops (NPS musket and cannon demonstrations; Library
  of Congress films of the 1898 war such as "Troops embarking at San
  Francisco" and "Wreck of the battleship Maine"), but no fighting on screen.
  Checked 2026-12-05 against the 7,572-clip catalog: 250 titles mention war,
  troops, guns or battle, none of them combat footage.
- **13+** would be required if the catalog showed realistic violence, even
  infrequently (Apple: "infrequent realistic violence" is 13+). The wave-1
  family gate (`core/catalog/family.ts`) admits historical combat footage,
  so the first National Archives or DVIDS combat film would make 9+ untrue.
  Before those sources ship, either the gate keeps on-screen fighting out
  (9+) or the rating moves to 13+. That choice is Charlie's.
- **4+** is not honest for the current catalog because of the weapons
  demonstrations.

`Advertising: yes` when the first ad SDK or sponsor card ships. App Privacy
changes at the same time (see `docs/PRIVACY-NUTRITION-LABEL.md`).

Apple added two declarations (Shared Location, Dating and Relationships) that
every app must answer by 2027-01-12. Both are "No" for frontier go. The
script does not set them, because their API attribute names were not verified;
answer them by hand in App Store Connect (App Information, Age Rating).

## App Privacy

**Data Not Collected**, for the build as it is today. The app has no account,
no analytics SDK, no advertising identifier and no server of its own. Its only
network requests are for the video being played (the archives' own servers)
and for the public catalog file (GitHub Pages), neither of which carries
anything about the user. This changes when ads ship.

## Screenshots

`store-listing/screenshots/iphone-6.9/` (1320 x 2868) and
`store-listing/screenshots/ipad-13/` (2064 x 2752), six each, generated from
the real app by `app/tools/screenshots/capture.mjs` (run by the
`store-screenshots.yml` workflow, because the sandbox cannot reach nps.gov).
No agency insignia or emblem, no recognisable astronaut, no agency name in a
caption.

## When the overhaul ships

Add these, in this order, only when the attached build has them:

- Apple TV app: a section "ON YOUR TELEVISION" ("A native Apple TV app that
  opens straight into playback. The Siri Remote swipes between places.") and
  Apple TV screenshots (`store-listing/screenshots/appletv/`, 3840 x 2160).
- Channels by name: Machines, Military, Space, Megaprojects, How things are
  made, National parks, Aviation, Earth and weather.
- The Atlas: "Earth, the Moon, Mars, the planets and the stars" replaces the
  globe paragraph.
- Ads: "Free, with short breaks between clips, never in the middle of one"
  replaces "Free. No account. Nothing to sign up for." Set
  `Advertising: yes` above.
- The ad-free purchase, if and when it exists.
