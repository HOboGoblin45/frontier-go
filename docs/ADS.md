# Ads in frontier go

Decided by Charlie, 2026-12-05: free app, a 15-second contextual video ad
between clips about every 10 minutes, plus sponsors; a family app for all ages
(not the Kids Category); no tracking and no advertising identifier. An ad-free
purchase may come later.

This document is how that is built and how to switch it on. The privacy
answers are in `PRIVACY-NUTRITION-LABEL.md`, the questions for a lawyer in
`legal/COPPA-COUNSEL-BRIEF.md`, the partner survey in
`research/AD-PARTNERS.md`.

**State on 2026-12-05: built, compiled in CI, switched off. No ad account
exists.**

## The network: Google Ad Manager with the IMA SDK

Confirmed against Google's and Apple's own pages on 2026-12-05.

| Need | Ad Manager + IMA | Source |
| --- | --- | --- |
| Apple TV | IMA has a tvOS SDK (4.18.1 on SPM). No kid-safe specialist ships one. | developers.google.com/interactive-media-ads/docs/sdks/tvos |
| Child treatment on a video request | `tfat=1` on the VAST tag: personalised ads and remarketing off, third-party ad vendors and measurement pixels off, IDFA not transmitted. Works the same on iOS and tvOS because it is part of the URL. | support.google.com/admanager/answer/3671211 |
| No stored identifier | `ltd=1` makes IMA treat the request as identifier-less and disallow storage; `IMASettings.sameAppKeyEnabled = false` turns off the persistent key on iOS. | answer/10678356 (`ltd`); IMASettings.h |
| 15 seconds | `max_ad_duration=15000` (milliseconds). | answer/10678356 |
| Sponsors | Direct-sold campaigns are what Ad Manager is built for; a sponsor's 15 s spot is a line item on the same ad unit. | answer/7084151 |
| Cost | Ad Manager (non-360), AdSense and IMA are free. | answer/7084151 |

The research had one open question: whether child treatment reaches the TV.
It does: `tfat` is a tag parameter, not an SDK flag.

### Two findings that change expectations

1. **Google's programmatic video demand may not serve this app.** Ad Exchange
   video requires that "content must be family safe and targeted to users age
   13 and older" (support.google.com/admanager/answer/2554762). frontier go is
   for all ages and treats every request as a child's. Expect little or no
   programmatic fill until counsel and a Google representative say otherwise.
   **Sponsors trafficked directly in Ad Manager are not affected** and are the
   realistic first revenue. This is question 1 in the counsel brief.
2. **The IMA SDK's own privacy manifest declares more than our configuration
   sends.** Both the iOS (3.34.1) and tvOS (4.18.1) frameworks declare Device
   ID as collected, linked and *used for tracking*, plus coarse location,
   advertising data, product interaction, performance data and other
   diagnostic data. Xcode's privacy report will show all of it. Our
   configuration (tfat=1, ltd=1, no ATT, no IDFA) is designed so the tracking
   line is not true in practice, but that is our reading, not Google's
   statement. This is question 2 in the counsel brief, and the reason the
   App Privacy answers change before any ads build ships.

## How a break happens

```
clip ends or Shuffle -> onItemChanged (next clip already loaded)
  -> decideAdBreak(config, ledger, context)      src/core/ads/policy.ts
  -> buildAdTagUrl(config, clip context, muted)  src/core/ads/adTag.ts
  -> FrontierPlayer.playAdBreak(tag)             native, AdBreakPlayer.swift
       pause footage, IMA overlay, ad, remove overlay, resume footage
  -> recordBreak(outcome)
```

Rules (`policy.ts`, mirrored in `native/FrontierAds/Sources/FrontierAdsCore`):

- Only at a transition between clips, never inside one.
- First break after 10 minutes of footage watched, then every 10 minutes of
  footage (`intervalSeconds`, floor 5 minutes).
- At most 4 breaks in any rolling hour (`maxBreaksPerHour`).
- Never during Picture in Picture or AirPlay (the ad would play on the phone
  while the TV sat paused), never in Dive Replay, never in the background.
- No fill or an error is not a break: try again after 3 more minutes of
  footage (`noFillRetrySeconds`), never at every clip.
- A break that has not started in 8 seconds is abandoned
  (`loadTimeoutSeconds`). The channel never stalls on an ad.
- The ledger that counts all this is in memory for one session. It is never
  stored and never sent, so frequency control needs no identifier.

What the request carries about the footage (`cust_params`): its environment
(`deepocean`, `space`, ...), up to three subjects (`fish`, `birds`, ...) and
its source (`noaa`, `nasa`, ...). Nothing about the viewer.

Every request opens with an age treatment, then `npa=1&rdp=1`. The native
side refuses any tag that does not start with
`https://pubads.g.doubleclick.net/gampad/ads?tfat=1&` or `...?tfat=2&`, so a
bug in the web layer cannot send an untreated request.

### Age treatment: child or teen (a published setting)

The app is rated 13+ (decided 2026-12-05, so historical combat footage can
stay), but its footage plainly draws children. `ads-config.json` therefore
carries `ageTreatment`:

| Value | Tag | What Google does | Status |
| --- | --- | --- | --- |
| `child` (default) | `tfat=1` | Child-directed treatment: no personalised ads or remarketing, no third-party ad vendors or measurement pixels, IDFA not sent (answer/3671211). | Shipped default. Safest reading of COPPA for an audience that includes children. |
| `teen` | `tfat=2` | Under-18 treatment: no personalised ads or remarketing, Google's teen ad protections. | Opt-in. Only after counsel says the 13+ rating makes this a general-audience app. |

`tfat=0` (no treatment) cannot be produced by the code, and anything else in
the file turns ads off. Changing the value needs no app update.

What the 13+ rating changes, and what it does not:

- It may open Ad Exchange video demand, which requires content "targeted to
  users age 13 and older" (answer/2554762). That is a reading of Google's
  policy, not a confirmation: requests under `tfat=1` still get only
  child-safe demand, so fill is expected to stay low until `teen` is chosen.
- It does not settle COPPA. COPPA looks at the audience a service actually
  attracts (subject matter, visual content, ads), not the store rating, so the
  counsel question stands (`legal/COPPA-COUNSEL-BRIEF.md`, question 1 and 9).
- The privacy answers do not change: the SDK's data types are the same under
  either treatment, and no identifier is sent under either.

## The two switches

Ads run only when both are on. Both are off.

1. **The build.** `FRONTIER_ADS=1` in the environment of `pod install`
   (`npx cap sync ios`) makes the FrontierPlayer pod depend on
   `GoogleAds-IMA-iOS-SDK`. Without it the SDK is not in the app at all, its
   privacy manifest does not reach the privacy report, and `playAdBreak`
   answers `unavailable`. `ios-check.yml` builds both ways and checks the app
   bundle for the SDK; `ios-release.yml` does not set the variable, so the
   release build has no ads.
2. **The website.** `app/data/ads/ads-config.json` is published as
   `https://hobogoblin45.github.io/frontier-go/ads-config.json`. The app reads
   it at launch. `enabled: false`, a missing file, bad JSON or any value out
   of range means no ads. Setting it back to `false` is the kill switch; it
   takes effect at the next launch without an app update.

Profile -> Diagnostics can show `adsSdk` (the IMA version, or empty) from
`getDiagnostics`.

## Apple TV

There is no tvOS app yet. `native/FrontierAds` is the part it will use:

- `FrontierAdsCore` (Foundation only): `AdsConfig.parse`, `AdBreakPolicy`,
  `AdTag.url`. `swift test` runs the same fixture as the iPhone's vitest
  suite (`native/FrontierAds/Fixtures/ad-cases.json`).
- `FrontierAdsIMA`: `AdBreakPlayer`, compiled for iOS and tvOS against the
  real IMA SDK by `frontier-ads.yml`. `LinkGuard.swift` makes a missing SDK a
  build error rather than an empty module.

The iPhone plugin carries a byte-identical copy of `AdBreakPlayer.swift`
(CocoaPods cannot reach outside the pod); `ad-break-player.test.ts` fails CI
if the copies differ.

## Switching ads on

Nothing here is done. Each step is Charlie's.

1. **Counsel review** (`legal/COPPA-COUNSEL-BRIEF.md`). Recommended before any
   ad serves to a real viewer.
2. **AdSense account** (free; Ad Manager requires one but it need not be used):
   https://www.google.com/adsense/start/
3. **Ad Manager account** (free): https://admanager.google.com, Create account.
   Google may ask to speak with you. Before creating any order, check Admin ->
   Global settings -> Network settings: time zone and currency lock with the
   first order.
4. In Ad Manager:
   - Admin -> Global settings: turn on **Restrict data processing** for the
     network, and set the network-level age treatment to child if offered.
   - Inventory -> Ad units: create `frontier_go/between_clips`, video, 640x480.
   - Protections: block sensitive categories (dating, gambling, alcohol,
     politics, religion, weight loss, cosmetic procedures, and the rest of
     Google's sensitive list). AdMob documents a maximum ad content rating
     (G); whether Ad Manager offers the same control for video was not
     verified.
   - For a sponsor: an order with a Standard line item targeting the ad unit,
     a 15 s VAST or uploaded MP4 creative.
5. Put the network code and ad unit in `app/data/ads/ads-config.json` with
   `enabled: false` first, and merge.
6. Build with `FRONTIER_ADS=1` for TestFlight only, and with `adtest=on`
   creatives check a break end to end on a device.
7. Change the App Privacy answers in App Store Connect and the privacy policy
   on the website (`PRIVACY-NUTRITION-LABEL.md`, "With ads"). These must be
   live before a build with the SDK is submitted for review.
8. Set `enabled: true`.

## Not verified

- Nothing here has run on a device or served a real ad. CI compiles the IMA
  player against the real SDK for iOS and tvOS; that is all.
- Whether `ltd=1` together with `tfat=1` reduces fill further, or whether
  Google treats the combination differently from `tfat=1` alone.
- The iPhone "Learn more" button IMA shows on some ads opens a browser inside
  the app. There is no parental gate in front of it. Apple requires one only
  in the Kids Category, which this app is not in. Counsel question 5.
