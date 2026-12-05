# WP07 report — kid-safe contextual ad partner research

## Summary

- Surveyed six candidate partners from their own docs: SuperAwesome (AwesomeAds),
  Kidoz, Google AdMob, Google Ad Manager + IMA, TotallyAwesome, Kids Corp.
- Only Google has a documented tvOS SDK (IMA); no kid-safe specialist covers
  tvOS, and Capacitor itself has no tvOS platform, so the TV app is a separate
  native target.
- Recommended: Ad Manager + IMA as the only iOS+tvOS stack with documented child
  treatment, with SuperAwesome (then Kidoz) as the iOS-only kid-safe option.

## Files changed

- `docs/research/AD-PARTNERS.md` (new) — sourced comparison, privacy-label map,
  ranked recommendation, five sales questions, 40 source URLs.
- `docs/handoff/WP07-REPORT.md` (new) — this report.

No code, config, dependency or workflow files touched.

Push status: PUSH FAILED: no credentials (git could not read a username for
https://github.com). The commit exists locally on
`hermes/wp07-ad-partner-research`.

## Commands run and results

```
cd app
npm ci          -> exit 0
npm test        -> Test Files 23 passed (23); Tests 334 passed (334)
```

Typecheck and lint were not run: no TypeScript, ESLint-relevant or build input
changed (markdown only).

## Verified facts with URLs

All read 2026-12-05.

- SuperAwesome SDK adds "COPPA-compliant banner, interstitial, and video
  advertisements"; platforms iOS/Android/Unity/Web —
  https://sdks.superawesome.com/docs/introduction
- SuperAwesome SPM manifest declares `platforms: [.iOS(.v13)]` only (no tvOS) —
  https://raw.githubusercontent.com/superawesome-org/sa-mobile-sdk-ios-spm/main/Package.swift
- SuperAwesome iOS install is SPM only, min 10.2.5 —
  https://sdks.superawesome.com/docs/ios/add-sdk
- SuperAwesome Apple-label table: Advertising Data (not linked, Third-Party
  Advertising) and Performance Data only; Device ID and location "Does not
  collect data" — https://sdks.superawesome.com/docs/data-collection
- SuperAwesome Ad Standards: human review, SAFE AD watermark, contextual only,
  no behavioural targeting/tracking/profiling —
  https://www.superawesome.com/superawesome-ad-standards/
- SuperAwesome is KidSAFE and ESRB COPPA Safe Harbor certified; Epic acquisition
  release — https://superawesome.com/superawesome-joins-the-epic-games-family
- Kidoz: "These SDKs were verified not to contain the Advertiser Identifier
  (IDFA)" —
  https://raw.githubusercontent.com/Kidoz-SDK/kidoz-mobile-sdk/master/README.md
- Kidoz SDK collects OS type, device type, language, country-level geo,
  timestamp; no behavioural targeting; manual review of every creative; PRIVO
  COPPA Safe Harbor — https://www.kidoz.net/privacy-policies
- Kidoz SPM manifest `platforms: [.iOS(.v14)]` (no tvOS) —
  https://raw.githubusercontent.com/Kidoz-SDK/kidoz-sdk-swift-package/main/Package.swift
- Kidoz iOS: iOS 14.0+, SPM exact 11.0.0 —
  https://raw.githubusercontent.com/Kidoz-SDK/kidoz-mobile-sdk/master/Direct/iOS/README.md
- Kidoz formats: watch-to-play video, playables, video frames, banners —
  https://www.kidoz.net/ad-units
- AdMob TFCD true "prevents the transmission of the Advertising Identifier,
  IDFA" — https://developers.google.com/admob/ios/targeting
- AdMob App Store disclosure list includes device ID, coarse location, crash,
  performance, product interaction —
  https://developers.google.com/admob/ios/privacy/data-disclosure
- AdMob prerequisites iOS 13.0+, platform selector has no tvOS —
  https://developers.google.com/admob/ios/quick-start
- AdMob payment thresholds: USD $100 payment, $10 payment method —
  https://support.google.com/admob/answer/2772208
- Ad Manager TFAT child: personalised ads and remarketing disabled,
  third-party ad vendors disabled, IDFA not transmitted —
  https://support.google.com/admanager/answer/3671211
- IMA SDK has a tvOS platform —
  https://developers.google.com/interactive-media-ads/docs/sdks/tvos/quickstart
- IMA data disclosure lists IP address, device ID, advertising data —
  https://developers.google.com/interactive-media-ads/docs/sdks/ios/client-side/data-disclosure
- Apple 1.3 requires "publicly documented practices and policies ... human
  review of ad creatives" for contextual ads —
  https://developer.apple.com/app-store/review/guidelines/
- COPPA final rule 90 FR 16918, effective 2025-06-23 —
  https://www.federalregister.gov/api/v1/documents/2025-05904.json
- COPPA text: separate verifiable parental consent for disclosures to third
  parties such as ad networks —
  https://www.federalregister.gov/documents/full_text/html/2025/04/22/2025-05904.html
- TotallyAwesome video spec: VAST 3.0, MP4, max 30 s, 6 s and 15 s cuts,
  Connected TV as a device class — https://totallyawesome.tv/ad-formats
- Kids Corp: no retargeting, kidSAFE, human moderation + AI filters —
  https://kidscorp.digital/compliance
- Capacitor docs cover iOS, Android, Web; no tvOS —
  https://capacitorjs.com/docs
- `@capacitor-community/admob` 7.0.0 built against `@capacitor/core` ^7.0.0 —
  https://registry.npmjs.org/@capacitor-community/admob

## UNVERIFIED items

- Whether IMA on tvOS carries a TFAT/age-treatment signal, or child treatment
  must be enforced in Ad Manager ad rules.
- Exact App Privacy label set for Google child mode: Google publishes only the
  general disclosure list.
- SuperAwesome and Kidoz payout minimums, revenue share, payment terms.
- Ad Manager USD payment threshold value (table did not render).
- Per-category blocking UI for SuperAwesome and Kidoz.
- Any partner guaranteeing a fixed 15-second creative; no publisher-side
  duration control found.
- All technical cells for TotallyAwesome and Kids Corp (no public SDK docs).
- Whether Apple counts IP-derived country as Coarse Location.

## Open questions

- Is a two-vendor design (IMA on tvOS, SuperAwesome or Kidoz on iOS) worth the
  doubled privacy-label surface, or is one Ad Manager account better?
- Does the Apple TV target reuse the same catalog and player state, or is it a
  separate app (which decides how much ad parity is needed)?

## Suggested diffs to forbidden files

`docs/PRIVACY-NUTRITION-LABEL.md` says "Do you or your third-party partners
collect data from this app? **No**". That answer stops being true when any of
these SDKs ships. Suggested replacement once a partner is chosen:

```diff
-> **No**
+> **Yes** — advertising data only, not linked to the user, used for
+> third-party advertising. See `docs/research/AD-PARTNERS.md` for which SDK
+> produces which label.
```

and add the SDK to the "No analytics or attribution SDK" row's verification
list so the claim keeps a checking step. That file is outside this WP's ALLOWED
FILES, so the diff is described here rather than applied.
