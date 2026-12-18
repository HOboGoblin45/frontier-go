# App Store privacy answers — frontier go

What to enter in App Store Connect → App Privacy. These answers must stay true
to `docs/PRIVACY-POLICY.md`, to `app/ios/App/App/PrivacyInfo.xcprivacy` and to
the code.

There are two sets of answers, because the app can be built two ways
(`docs/ADS.md`, "The two switches"):

- **Without ads** — every build today, including `ios-release.yml`.
  `FRONTIER_ADS` is unset, so the Google IMA SDK is not in the app.
- **With ads** — a build made with `FRONTIER_ADS=1`. Not shipped. The answers
  below must be entered, and the privacy policy changed, **before** such a
  build is submitted for review.

`ios-check.yml` builds both and checks the app bundle for the SDK, so which
build is which is a fact, not a convention.

---

## Without ads (current)

**"Do you or your third-party partners collect data from this app?"**

> **No**

That answer is only correct because all of the following are true, and each one
should be re-checked before it is submitted:

| Claim | Where to verify |
| --- | --- |
| No analytics or attribution SDK | `app/package.json` dependencies |
| No crash reporter | same |
| No ad SDK | the build was made without `FRONTIER_ADS=1`; `ios-check.yml` (ads=0) proves the IMA framework is absent |
| No advertising identifier, no App Tracking Transparency prompt | no `AppTrackingTransparency` import anywhere in `app/ios/` or the plugin (`ad-break-player.test.ts` checks the plugin) |
| No account, no sign-in | there is no auth code in the repo |
| No location permission requested | `Info.plist` contains no `NSLocation*UsageDescription` key |
| Telemetry never leaves the device | `core/analytics/analytics.ts` — an in-memory ring buffer with no sink attached |
| History and saved items never leave the device | `core/platform/storage.ts` — Capacitor Preferences only |
| The ad switch request carries nothing about the user | `core/ads/config.ts` — one GET of a static file, same for everyone |

**If any of those stops being true, this answer must change before release.**

---

## With ads (Google IMA, child treatment) — not shipped

### Where the answers come from

Apple asks for the data the app **and its third-party partners** collect.
The partner here is Google, through the IMA SDK. Google's own disclosure page
for the iOS SDK (developers.google.com/interactive-media-ads/docs/sdks/ios/client-side/data-disclosure,
updated 2026-11-03) lists IP address (general location), crash logs,
performance data, a device ID, advertising data and product interactions, and
says the SDK's privacy manifest is authoritative. The manifest inside the
frameworks, read on 2026-12-05:

| Apple data type | IMA iOS 3.34.1 and tvOS 4.18.1 manifest | Linked | Tracking | Purposes |
| --- | --- | --- | --- | --- |
| Device ID | collected | yes | **yes** | Third-Party Advertising, Developer's Advertising, Analytics |
| Coarse Location | collected | yes | no | same three |
| Advertising Data | collected | yes | no | same three |
| Product Interaction | collected | yes | no | same three |
| Performance Data | collected | no | no | same three |
| Other Diagnostic Data | collected | no | no | same three |

The manifest describes the SDK in its default configuration. Ours is not the
default: every request carries `tfat=1` (no IDFA transmitted, no third-party
vendors, no personalisation), `npa=1`, `rdp=1` and `ltd=1` (identifier-less,
no storage); the persistent same-app key is off; the app never shows the App
Tracking Transparency prompt, so the IDFA is zeros on every device.

### Recommended answers

Conservative: declare everything the SDK's manifest declares, with one
exception that counsel must confirm (brief, question 2).

**"Do you or your third-party partners collect data from this app?"** → **Yes**

| Data type | Collected | Linked to the user | Used for tracking | Purposes to tick |
| --- | --- | --- | --- | --- |
| Identifiers → Device ID | Yes | Yes | **No** (see below) | Third-Party Advertising, Analytics |
| Location → Coarse Location | Yes | Yes | No | Third-Party Advertising, Analytics |
| Usage Data → Advertising Data | Yes | Yes | No | Third-Party Advertising, Analytics |
| Usage Data → Product Interaction | Yes | Yes | No | Third-Party Advertising, Analytics |
| Diagnostics → Performance Data | Yes | No | No | Third-Party Advertising, Analytics |
| Diagnostics → Other Diagnostic Data | Yes | No | No | Third-Party Advertising, Analytics |

Do not tick Developer's Advertising or App Functionality: frontier go itself
receives none of this data and serves no ads of its own beyond the break.

**Why Device ID is answered "not used for tracking".** Apple defines tracking
as linking data from this app with data from other companies' apps or sites
for targeted advertising or measurement, or sharing it with a data broker.
With `tfat=1` Google states the IDFA is not transmitted and personalised ads
and remarketing are off; with `ltd=1` IMA treats the request as having no
identifier; the IDFA is unavailable anyway without the ATT prompt, which this
app never shows. If counsel or Google does not accept that reading, the
answer becomes "used for tracking", Apple then requires the ATT prompt
(guideline 5.1.2), and the right response for a family app is not to ship
ads with this SDK rather than to show a child a tracking prompt.

**Unverified:** whether Apple's review compares these answers with the
privacy report Xcode builds from the SDK manifest, which will show Device ID
under "Data Used to Track You".

### Privacy manifest of the app itself

`PrivacyInfo.xcprivacy` keeps `NSPrivacyTracking` false and its own collected
types empty: the app collects nothing; the SDK's manifest travels inside the
SDK's framework and is merged into the report by Xcode. Required-reason APIs
the SDK declares in its own manifest (SystemBootTime 35F9.1, UserDefaults
CA92.1) need nothing from us.

### Other App Store Connect fields that change with ads

- **Privacy policy URL**: unchanged, but the page must be replaced first with
  the "With ads" text in `docs/PRIVACY-POLICY-WITH-ADS.md`.
- **Age rating**: 13+ (decided 2026-12-05 for the footage, not for ads).
  Not verified: whether the current age-rating questionnaire asks about
  advertising; answer it truthfully if it does. The answers above hold under
  both child (`tfat=1`) and teen (`tfat=2`) treatment.
- **Kids Category**: not selected. Selecting it would bring guideline 1.3,
  which allows third-party ads only from networks that publicly document
  human review of every creative for age appropriateness. Google does not
  document that (`research/AD-PARTNERS.md`).

---

## Permissions declared

| Permission | Requested | Why |
| --- | --- | --- |
| Location | No | The globe shows where the footage came from, not where you are. |
| Camera, microphone, photos, contacts, calendars, health | No | Nothing in the product uses them. |
| App Tracking Transparency | No | Never, with or without ads. |
| Background audio (`UIBackgroundModes: audio`) | Yes | Playback continues with the screen locked, and Picture in Picture requires it. Not a privacy permission and not prompted. Ads never play in the background. |

## Age rating

**13+** (decided 2026-12-05): historical footage includes real combat, shown
at a classroom standard. No user-generated content, no chat, no web browser,
no purchases, no gambling. The footage is published by U.S. federal agencies
and the Library of Congress, filtered against graphic and disturbing content at ingest
(`core/types/safety.ts`, `core/catalog/family.ts`).

## Export compliance

`ITSAppUsesNonExemptEncryption` is `false`. The app uses HTTPS and nothing else.
