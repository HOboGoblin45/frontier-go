# Kid-safe contextual video ad partners

Research for frontier go (WP07). Question: which ad partner can serve a 15-second
video between clips, contextual only, no IDFA, no tracking, no ATT prompt, on
both iOS and tvOS, in an app rated 4+ and treated as if every viewer may be
under 13.

Every fact below was read on the partner's own documentation on 2026-12-05.
Each cell ends with a source id (`[S1]` and so on) or the word **UNVERIFIED**.
Sources with their exact URLs are listed at the end and repeated under each
partner table.

Two framing points that decide the recommendation:

1. **The app is not in the Kids Category.** Apple's guideline 1.3 governs apps
   that opt into that category; 5.1.4 governs apps "intended primarily for
   kids". This app is general audience 4+, so 1.3 is not binding, but 5.1.4(b)
   points back to it, and 1.3 is the standard Apple will reason from if a
   reviewer decides the audience is children. 1.3 says third-party contextual
   advertising is permitted only where the service has "publicly documented
   practices and policies for Kids Category apps that include human review of ad
   creatives for age appropriateness" `[S27]`. Kidoz and SuperAwesome document
   human review; Google documents policy enforcement but not per-app human
   pre-review of creatives.
2. **Capacitor has no tvOS platform.** The Capacitor docs cover iOS, Android and
   Web `[S32]`. Whatever ships on Apple TV is not this Capacitor app; it is a
   separate native target. That single fact removes the "just wrap the SDK in a
   Capacitor plugin" answer for tvOS and is why the ranking weights tvOS so
   heavily.

## Regulatory frame

- Apple 1.3: Kids Category apps "may not send personally identifiable
  information or device information to third parties"; third-party contextual
  advertising permitted in limited cases with documented human review `[S27]`.
- Apple 5.1.4(a)/(b): apps intended primarily for kids should not include
  third-party analytics or advertising; where permitted, the same terms as 1.3
  apply `[S27]`.
- FTC COPPA rule amendments: final rule, 90 FR 16918, published 2025-04-22,
  effective 2025-06-23 `[S28]`. The Commission's text states that the amendments
  "clarify that operators must obtain separate verifiable parental consent for
  disclosures to third parties, parents will have to provide consent for
  disclosures to third parties such as ad networks" `[S29]`.

Practically: a contextual, no-identifier, no-behavioural ad call is the only
kind of call this product can make without a parental-consent flow it does not
have and does not want.

## 1. SuperAwesome (AwesomeAds)

Vendor: SuperAwesome Ltd, acquired by Epic Games (press release dated 25/09/2020
on the page) `[S8]`. Certified through KidSAFE and ESRB COPPA Safe
Harbor `[S8]`.

| Question | Answer |
| --- | --- |
| COPPA mode | Always on, no toggle documented: the SDK "enables you to add COPPA-compliant banner, interstitial, and video advertisements" `[S1]`. Ads carry a SAFE AD watermark and are "served on a contextual basis only (no behavioral targeting, tracking cookies or user profiling), consistent with the requirements of COPPA and GDPR-K" `[S7]`. |
| Device data collected | Own Apple-label table: Advertising Data (collected, not linked to the user, purpose Third-Party Advertising); Performance Data (ad load timings, whether video plays correctly). Everything else in Apple's list, including Device ID and location, reads "Does not collect data" `[S6]`. The SDK also caches video to disk and stores cached ad info in UserDefaults `[S6]`. |
| IDFA | No Device ID is declared collected `[S6]`; no tracking cookies or user profiling `[S7]`. A sentence that literally says "we do not read IDFA" was not found, so the negative rests on the label table: **partly UNVERIFIED**. |
| tvOS | **No.** The SPM manifest declares `platforms: [.iOS(.v13)]` only, and ships iOS xcframeworks `[S4]`. Docs list iOS, Android, Unity, Web `[S1]`. |
| iOS install | Swift Package Manager only: `https://github.com/superawesome-org/sa-mobile-sdk-ios-spm`, minimum 10.2.5 `[S3]`. iOS 13.0+ `[S2]`. |
| Capacitor | No official Capacitor plugin found in the npm registry on 2026-12-05 `[S34]`. The SDK is a normal iOS framework, so a custom Swift Capacitor plugin can call `SAVideoAd.load/play` `[S4]` `[S5]`; effort and edge cases **UNVERIFIED**. |
| Video ad formats | Full-screen video ad with load/play callbacks, close-at-end or close button (with or without delay), mute-on-start, orientation lock, optional Bumper page and Parental gate `[S5]`. Fixed 15 s length: **UNVERIFIED** (no duration control in the docs fetched). |
| Payout / minimums | **UNVERIFIED.** No rate card, minimum or payment term on the publisher or developer pages fetched `[S7]` `[S9]`. Onboarding is through sales `[S9]`. |
| Creative review / blocking | Human review against the SuperAwesome Ad Standards; every ad in the marketplace carries the SAFE AD watermark `[S7]`. Per-category blocking controls in a publisher dashboard: **UNVERIFIED** (not in the fetched docs). |

## 2. Kidoz

Vendor: Kidoz Inc. (TSXV: KDOZ), Vancouver `[S13]`. Member of the PRIVO COPPA
Safe Harbor programme `[S13]`.

| Question | Answer |
| --- | --- |
| COPPA mode | Always on: "We handle all COPPA and GDPR-K requirements" `[S15]`; "NO Behavioral Targeting or Re-marketing", "NO Personal Information shared with advertisers", all ads carry a Kidoz watermark `[S13]`. |
| Device data collected | "type of operating system, type of device, language preference, approximate geo-location (country), and the time and date you access our Services"; "Kidoz treats Identifiers as Personal Information" `[S13]`. |
| IDFA | **No.** "These SDKs were verified not to contain the Advertiser Identifier (IDFA) as required by Apple App Store regulation for apps of Kids category" `[S10]`. |
| tvOS | **No.** SPM manifest declares `platforms: [.iOS(.v14)]` `[S12]`; publisher page lists iOS, Android, Unity `[S15]`. |
| iOS install | Swift Package Manager, exact version 11.0.0, product `KidozSDK`; iOS 14.0+, Xcode 26.2+ `[S11]`. CocoaPods `pod 'KidozSDK'` is still documented in the frameworks repo `[S35]`. |
| Capacitor | No official Capacitor plugin found on npm 2026-12-05 `[S34]`. Objective-C/Swift framework, so a custom plugin is technically possible `[S11]`; **UNVERIFIED** in practice. |
| Video ad formats | "Watch-to-play video ads" with a claimed 85%+ completion rate; also playable ads, video frames, banners `[S14]`. SDK ad units documented as interstitial and rewarded `[S9]`. Fixed 15 s length: **UNVERIFIED**. |
| Payout / minimums | **UNVERIFIED.** The publisher page and FAQ carry no rate, minimum or payment term `[S15]` `[S36]`. |
| Creative review / blocking | Manual review of every campaign, in-house verification of every creative, ad content rating must match the referring app `[S13]`. Per-category blocking UI: **UNVERIFIED**. |

## 3. Google AdMob (child-directed treatment, max ad content rating G)

| Question | Answer |
| --- | --- |
| COPPA mode | Age treatment `.child` on `GADRequestConfiguration` (the replacement for the deprecated TFCD/TFUA tags) `[S16]`. AdMob's Families-policy article explains when to call it `[S17]`. |
| Device data collected | Google's own App Store disclosure page lists, for the SDK generally: IP-derived coarse location, non-user crash logs, performance data, "A Device ID, such as the device's advertising identifier", advertising data, product interactions `[S20]`. That page is not written for child-directed mode, so the exact child-mode label set is **UNVERIFIED**. |
| IDFA | Setting TFCD true "prevents the transmission of the Advertising Identifier, IDFA" `[S16]`; the Ad Manager equivalent TFAT "child" says the IDFA "is not transmitted" `[S22]`. The SDK does not raise the ATT prompt itself: the app has to add the usage string and request authorisation, and if the user declines the SDK simply omits the IDFA `[S38]`. |
| tvOS | **No SDK.** The docs' platform selector offers Android, iOS, Unity, Flutter only, and prerequisites are iOS 13.0+ `[S21]`. Any tvOS route through Google is the separate IMA SDK `[S25]`. |
| iOS install | Swift Package Manager (recommended), CocoaPods, or manual download `[S21]`. |
| Capacitor | `@capacitor-community/admob` 7.0.0 is built against `@capacitor/core` ^7.0.0, matching this app's Capacitor 7 `[S33]`. It is a community plugin, not a Google product. |
| Video ad formats | Interstitial and rewarded full-screen formats `[S39]` `[S40]`, plus rewarded interstitial and native video `[S37]`. AdMob's own campaign spec requires rewarded videos to be shorter than 30 s `[S37]`. Publisher-side fixed 15 s: **UNVERIFIED**. |
| Payout / minimums | USD payment threshold $100; payment-method selection threshold $10 `[S19]`. |
| Creative review / blocking | Maximum ad content rating can be set per account or per app, cumulative (G blocks PG/T/MA) `[S18]`; category blocking lives in Blocking controls `[S18]`. Human pre-review of individual creatives per app: **UNVERIFIED**. |

## 4. Google Ad Manager (+ IMA for video)

| Question | Answer |
| --- | --- |
| COPPA mode | TFAT `child` (replaces TFCD/TFUA): "Personalized ads and remarketing are disabled", "Requests to third-party ad vendors, such as ad measurement pixels and third-party ad servers, are disabled", and "the iOS Identifier for Advertisers (IDFA) are not transmitted" `[S22]` `[S23]`. |
| Device data collected | In-app (GMA SDK): as AdMob above `[S20]`. Video (IMA SDK): IP address, crash logs, performance data, device ID, advertising data, product interactions `[S26]`. Child-mode-specific set: **UNVERIFIED**. |
| IDFA | Not transmitted under TFAT child `[S22]`. |
| tvOS | **Yes, via the IMA SDK for tvOS**, which is a documented platform alongside HTML5, Android and iOS `[S25]`. |
| iOS install | IMA via CocoaPods, Swift Package Manager or manual download `[S25]`; display/native in-app via the GMA SDK `[S23]`. |
| Capacitor | No Capacitor plugin. On iOS it must be wrapped in a native plugin; on tvOS Capacitor does not exist, so the TV app is native `[S32]`. |
| Video ad formats | IMA requests ads from any VAST-compliant ad server and manages playback over your content player `[S25]`. Duration and skippability come from the creative; publisher-side fixed 15 s: **UNVERIFIED**. |
| Payout / minimums | Ad Manager documents payment thresholds per currency; the USD values did not render in the fetched page, so the numbers are **UNVERIFIED** `[S24]`. |
| Creative review / blocking | Ad Manager/Ad Exchange policy review plus ad rules and category blocking; documented per-app human pre-review of creatives: **UNVERIFIED** (not found in the fetched pages). |

## 5. TotallyAwesome

Contextual-first youth media platform, APAC focus `[S30]`.

| Question | Answer |
| --- | --- |
| COPPA mode | **UNVERIFIED.** The site describes itself as kid-safe and contextual; no COPPA mode or SDK flag is documented on the pages fetched `[S30]`. |
| Device data collected | **UNVERIFIED.** |
| IDFA | **UNVERIFIED.** |
| tvOS | **UNVERIFIED** as an SDK. Their creative spec lists "Connected TV" as a device class, which is a media placement, not an SDK `[S30]`. |
| iOS install | **UNVERIFIED.** No public SDK or publisher integration docs found. |
| Capacitor | **UNVERIFIED**; with no public SDK the question does not apply yet. |
| Video ad formats | VAST 3.0, MP4, max 8 MB, max 30 s, 16:9 / 9:16 / 1:1; standard video 6 s or 15 s `[S30]`. |
| Payout / minimums | **UNVERIFIED.** |
| Creative review / blocking | Kid-safe campaign review is implied by the product positioning; specifics **UNVERIFIED** `[S30]`. |

## 6. Kids Corp (Kidscorp)

U18 advertising platform, LATAM-first `[S31]`.

| Question | Answer |
| --- | --- |
| COPPA mode | "Privacy by design", "No retargeting or user-level tracking", "Only compliant impression and click trackers allowed; no invasive third-party tags", kidSAFE certified `[S31]`. No SDK-level COPPA mode documented, because no public SDK is documented. |
| Device data collected | **UNVERIFIED.** |
| IDFA | No user-level tracking per its compliance page `[S31]`; identifier specifics **UNVERIFIED**. |
| tvOS | **UNVERIFIED.** |
| iOS install | **UNVERIFIED.** It presents itself as a DSP/creative platform, not a publisher SDK `[S31]`. |
| Capacitor | **UNVERIFIED**; no SDK to integrate. |
| Video ad formats | **UNVERIFIED** on the pages fetched. |
| Payout / minimums | **UNVERIFIED.** |
| Creative review / blocking | "Human moderation + AI filters" for brand safety `[S31]`. |

## App Privacy label answers each would require

Apple's categories as used on the App Store product page. "Not linked" and
"Third-Party Advertising" are the purpose strings the partners themselves use.

| Data type | SuperAwesome | Kidoz | AdMob (child) | Ad Manager + IMA | TotallyAwesome / Kids Corp |
| --- | --- | --- | --- | --- | --- |
| Device ID | No `[S6]` | No — IDFA absent `[S10]`; non-ID device facts only `[S13]` | Declared by Google generally `[S20]`; IDFA not transmitted in child mode `[S16]`. Net label **UNVERIFIED** | Same as AdMob for in-app `[S20]`; IMA lists device ID `[S26]`. Net label **UNVERIFIED** | **UNVERIFIED** |
| Advertising Data | Yes, not linked, Third-Party Advertising `[S6]` | Ads delivered/seen; not itemised in Apple terms `[S13]` — **UNVERIFIED** exact category | Yes `[S20]` | Yes `[S20]` `[S26]` | **UNVERIFIED** |
| Coarse Location | No `[S6]` | Country-level geo collected `[S13]`; Apple category mapping **UNVERIFIED** | Yes, IP-derived `[S20]` | Yes `[S20]` `[S26]` | **UNVERIFIED** |
| Product Interaction | No `[S6]` | **UNVERIFIED** | Yes `[S20]` | Yes `[S20]` `[S26]` | **UNVERIFIED** |
| Crash Data | No `[S6]` | **UNVERIFIED** | Yes `[S20]` | Yes `[S20]` `[S26]` | **UNVERIFIED** |
| Performance Data | Yes `[S6]` | **UNVERIFIED** | Yes `[S20]` | Yes `[S20]` `[S26]` | **UNVERIFIED** |
| Other Diagnostic Data | No `[S6]` | **UNVERIFIED** | **UNVERIFIED** | **UNVERIFIED** | **UNVERIFIED** |

Consequence for `docs/PRIVACY-NUTRITION-LABEL.md`: the current answer ("No data
collected") becomes false the moment any of these SDKs ships. SuperAwesome is
the only partner whose own label table lets us keep the answer small and
precise. Google's pages tell you to declare more, and do not publish a
child-directed variant of the disclosure list.

## Ranked recommendation

Ranked for this product's actual constraint: contextual, no IDFA, 15 s video,
iOS **and** tvOS, general-audience 4+ app treating all viewers as children.

1. **Google Ad Manager + IMA SDK** — the only surveyed stack that documents a
   tvOS SDK `[S25]` and a child treatment that switches off personalised ads,
   third-party ad vendors and the IDFA `[S22]`. Weakness: no documented human
   pre-review of creatives, so it does not meet Apple 1.3's bar if the app is
   ever moved into the Kids Category `[S27]`. Mitigation: own ad-rule and
   category blocking, G ceiling `[S18]`, and a written policy of our own.
2. **SuperAwesome AwesomeAds** — the best-documented kid-safe iOS SDK: Apple
   label table already written `[S6]`, human review and SAFE AD watermark `[S7]`,
   COPPA Safe Harbor `[S8]`, video with bumper and parental gate `[S5]`. No
   tvOS binary `[S4]` and SPM-only `[S3]`. Best choice for the iOS app once a
   sales conversation confirms rates; not a TV answer.
3. **Kidoz** — equally strong COPPA story and an explicit "no IDFA" statement
   `[S10]`, manual creative review `[S13]`, but game-oriented inventory and no
   tvOS `[S12]`. Second iOS-only option, and the better one if fill rate matters
   more than brand fit.
4. **AdMob with age treatment child and max rating G** — fastest to ship on iOS
   because a Capacitor 7 plugin exists `[S33]`, and the smallest commercial
   lift ($100 threshold `[S19]`). But it has no tvOS SDK `[S21]`, and its label
   list is the broadest of the four `[S20]`. Acceptable as a bridge, not as the
   family-safe story.
5. **TotallyAwesome** — good format discipline (VAST 3.0, 15 s cutdowns,
   Connected TV as a placement) `[S30]`, but no public SDK, so nothing to
   integrate and nothing to audit.
6. **Kids Corp** — a U18 DSP, not a publisher SDK `[S31]`; irrelevant until
   there is a sales relationship and a VAST endpoint.

The honest conclusion: no kid-safe specialist covers tvOS, and the only tvOS
SDK in this survey is Google's. A two-vendor design (IMA on tvOS, SuperAwesome
or Kidoz on iOS) is coherent but doubles the privacy-label surface. A
one-vendor design is Ad Manager + IMA everywhere, accepting weaker creative
review and compensating with our own blocking rules.

## Five questions for the sales team

1. Do you expose a **VAST tag** we can render with Google IMA on tvOS, and is
   child treatment preserved end to end on that tag? (Ad Manager `[S22]`,
   IMA `[S25]`)
2. Show us a **current Apple privacy-manifest and label mapping** for the
   child-directed configuration, not the general one. Google's own page is the
   general case `[S20]`; SuperAwesome publishes its table `[S6]`.
3. Confirm in writing that in your kid mode the SDK **never reads IDFA**, never
   calls ATT, and makes no requests to third-party measurement pixels.
   (Ad Manager states this for TFAT `[S22]`; Kidoz states it for the binary
   `[S10]`.)
4. What is the **minimum payout, revenue share and payment term**, and is there
   a minimum impression commitment? (Only AdMob publishes a threshold `[S19]`;
   the rest are UNVERIFIED.)
5. Can we **block categories** (food and beverage, toys, entertainment
   franchises) and require **human pre-review of every creative** against a
   published standard, with the review log available to us? (Apple 1.3 language
   `[S27]`; SuperAwesome `[S7]`, Kidoz `[S13]`.)

## Open questions

Follow-up 2026-12-05 (`docs/ADS.md` has the decision and sources):

- **Resolved:** child treatment reaches tvOS. `tfat=1` is a VAST tag
  parameter (support.google.com/admanager/answer/10678356, `tfat`), and the
  TFAT page says video requests take it by appending it to the ad tag
  (answer/3671211, "Google Interactive Media Ads SDK").
- **Resolved:** a fixed ceiling is possible: `min_ad_duration` /
  `max_ad_duration` in milliseconds (answer/10678356).
- **New:** Ad Exchange video requires content "targeted to users age 13 and
  older" (answer/2554762). Programmatic fill for a family app is doubtful;
  direct-sold sponsors are not affected.
- **New:** the IMA iOS 3.34.1 and tvOS 4.18.1 frameworks' own privacy
  manifests declare Device ID as linked and used for tracking, plus coarse
  location, advertising data, product interaction, performance and other
  diagnostic data. See `PRIVACY-NUTRITION-LABEL.md`.

Original list:

- Whether IMA on tvOS carries an age-treatment signal equivalent to TFAT, or
  whether child treatment has to be enforced in Ad Manager ad rules only.
  **UNVERIFIED** — the TFAT page describes ad requests generally `[S22]`.
- Whether a 15-second fixed length is achievable with any partner. No fetched
  doc offers publisher-side duration control.
- Whether Apple treats IP-derived country as "Coarse Location" for label
  purposes. Google discloses it `[S20]`; Kidoz does not use the term `[S13]`.
- Whether SuperAwesome or Kidoz will license to a small independent publisher
  without a minimum volume. Both onboarding paths are sales-led `[S9]` `[S15]`.

## Sources

All fetched 2026-12-05.

- S1 https://sdks.superawesome.com/docs/introduction
- S2 https://sdks.superawesome.com/docs/ios/index
- S3 https://sdks.superawesome.com/docs/ios/add-sdk
- S4 https://raw.githubusercontent.com/superawesome-org/sa-mobile-sdk-ios-spm/main/Package.swift
- S5 https://sdks.superawesome.com/docs/ios/video-ads
- S6 https://sdks.superawesome.com/docs/data-collection
- S7 https://www.superawesome.com/superawesome-ad-standards/
- S8 https://superawesome.com/superawesome-joins-the-epic-games-family
- S9 https://www.superawesome.com/developers/
- S10 https://raw.githubusercontent.com/Kidoz-SDK/kidoz-mobile-sdk/master/README.md
- S11 https://raw.githubusercontent.com/Kidoz-SDK/kidoz-mobile-sdk/master/Direct/iOS/README.md
- S12 https://raw.githubusercontent.com/Kidoz-SDK/kidoz-sdk-swift-package/main/Package.swift
- S13 https://www.kidoz.net/privacy-policies
- S14 https://www.kidoz.net/ad-units
- S15 https://www.kidoz.net/publishers/
- S16 https://developers.google.com/admob/ios/targeting
- S17 https://support.google.com/admob/answer/6223431
- S18 https://support.google.com/admob/answer/7562142
- S19 https://support.google.com/admob/answer/2772208
- S20 https://developers.google.com/admob/ios/privacy/data-disclosure
- S21 https://developers.google.com/admob/ios/quick-start
- S22 https://support.google.com/admanager/answer/3671211
- S23 https://support.google.com/admanager/answer/4442399
- S24 https://support.google.com/admanager/answer/2731681
- S25 https://developers.google.com/interactive-media-ads/docs/sdks/tvos/quickstart
- S26 https://developers.google.com/interactive-media-ads/docs/sdks/ios/client-side/data-disclosure
- S27 https://developer.apple.com/app-store/review/guidelines/
- S28 https://www.federalregister.gov/api/v1/documents/2025-05904.json
- S29 https://www.federalregister.gov/documents/full_text/html/2025/04/22/2025-05904.html
- S30 https://totallyawesome.tv/ad-formats
- S31 https://kidscorp.digital/compliance
- S32 https://capacitorjs.com/docs
- S33 https://registry.npmjs.org/@capacitor-community/admob
- S34 https://registry.npmjs.org/-/v1/search?text=superawesome and the same query for kidoz
- S35 https://github.com/Kidoz-SDK/kidoz-ios-frameworks
- S36 https://www.kidoz.net/faq
- S37 https://support.google.com/admob/answer/6375245
- S38 https://developers.google.com/admob/ios/privacy/idfa
- S39 https://developers.google.com/admob/ios/interstitial
- S40 https://developers.google.com/admob/ios/rewarded
