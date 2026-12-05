# Brief for privacy counsel: advertising in frontier go

Prepared 2026-12-05 for a fixed-scope review. About two pages. Engineering
detail is in `docs/ADS.md`; the proposed App Store answers in
`docs/PRIVACY-NUTRITION-LABEL.md` ("With ads"); the proposed policy text in
`docs/PRIVACY-POLICY-WITH-ADS.md`. All three are in the public repository
github.com/HOboGoblin45/frontier-go.

## What we are asking for

A written answer to the eight questions below, and a mark-up of the draft
privacy policy section. We would like a flat-fee quote before work starts.

## The product

- **frontier go**, a free iPhone app (Apple TV app planned) from an individual
  developer in the United States. It plays a continuous channel of
  public-domain footage from U.S. federal agencies (NASA, NOAA, the National
  Park Service, the Library of Congress), each clip placed on a globe.
- Audience: general, explicitly including families and children. Rated 13+
  on the App Store because historical footage includes real combat (shown at
  a classroom standard, nothing graphic). Not in Apple's Kids Category. No
  age gate.
- No account, no sign-in, no profile, no free text entry, no chat, no user
  content, no location permission, no camera or microphone.
- Today the app collects nothing. Viewing history and saved clips stay on the
  device. The live policy says so: hobogoblin45.github.io/frontier-go/privacy

## The proposed change

A 15-second video advertisement between clips, about once per 10 minutes of
viewing, at most four an hour, never inside a clip. Served by **Google Ad
Manager** through Google's **IMA SDK** (the only ad SDK we found that runs on
Apple TV and offers a child treatment). Revenue mainly from **direct
sponsors** booked in Ad Manager; Google's programmatic demand if available.

How each request is configured (all Google-documented parameters):

| Setting | Effect as Google documents it |
| --- | --- |
| `tfat=1` on every request by default; `tfat=2` (teen) only if we publish that setting; never no treatment | Child age treatment: personalised ads and remarketing disabled; requests to third-party ad vendors and measurement pixels disabled; IDFA not transmitted |
| `npa=1`, `rdp=1` | Non-personalised; restricted data processing |
| `ltd=1` | "Limited ads": IMA treats the request as identifier-less and disallows storage |
| SDK `sameAppKeyEnabled = false` | No persistent IMA key on the device |
| No App Tracking Transparency prompt, ever | The IDFA is zeros on every device |
| `cust_params` | Only facts about the footage (e.g. `env=deepocean&subj=fish&src=noaa`) |

What leaves the device when an ad is requested: the request above; the
device's IP address and user agent (as with any web request); and whatever
Google's SDK itself sends. Google's SDK privacy manifest declares Device ID
(linked, **used for tracking**), coarse location, advertising data, product
interaction, performance and diagnostic data. That manifest describes the SDK
in general, not under `tfat=1` and `ltd=1`, and Google publishes no
child-mode version.

The app's own record of "time since the last ad" is in memory for one
session, never stored, never sent.

## Questions

1. **COPPA status.** Is this service "directed to children" (16 CFR 312.2
   factors), "mixed audience", or general audience? If directed to children,
   does Google's receipt of the IP address and any identifier the SDK uses
   fall within the "support for the internal operations" exception (which
   lists serving contextual advertising and frequency capping), so that no
   verifiable parental consent is needed? What must the online notice say to
   rely on that exception under the 2025 amendments (90 FR 16918; please
   confirm the compliance date that applies to us)?
2. **App Store privacy label.** We propose declaring everything Google's SDK
   manifest declares, but Device ID as "not used for tracking", on the basis
   of the configuration above. Is that defensible? If it must be "used for
   tracking", Apple requires the tracking prompt, and we would rather not
   ship ads with this SDK than show that prompt in a family app. Should we
   first get Google's written confirmation of what the SDK sends under
   `tfat=1` + `ltd=1`?
3. **Google's eligibility terms.** Ad Exchange video requires content
   "targeted to users age 13 and older" (support.google.com/admanager/answer/2554762).
   Can a family app that marks every request `tfat=1` accept Ad Exchange
   demand at all, or should we restrict to direct-sold sponsors? Anything in
   the Ad Manager Partner Guidelines we should read the same way?
4. **Sponsors.** What do we need in a sponsor agreement and creative
   standard for ads that children will see (FTC guidance on advertising to
   children, CARU guidelines, disclosure that it is an ad, product categories
   to refuse)?
5. **Link-outs.** On iPhone some IMA ads show a "Learn more" button that opens
   a web page inside the app, with no parental gate. Apple requires a gate
   only in the Kids Category. Should we add one, or disable click-through?
6. **States and other countries.** Which state laws on children's or teens'
   privacy and design (age-appropriate design codes and similar) apply to a
   free app with no accounts and these ads? If the app stays available
   outside the U.S. (EU/UK GDPR and the UK Children's Code), is `ltd=1`
   sufficient, or should ads run only in the U.S.?
7. **Notices.** Review the draft policy text. Is anything beyond the privacy
   policy needed (in-app notice, store description wording)?
8. **Safe harbor.** Is joining an FTC-approved COPPA safe harbor programme
   worth it at this size?
9. **Child or teen treatment.** The App Store rating is 13+ (for combat
   footage), but the subject matter (animals, space, the deep sea) draws
   children. May we treat the app as general audience and send Google's teen
   treatment (`tfat=2`, no personalised ads), which would likely make Ad
   Exchange demand available, or must every request keep child treatment
   (`tfat=1`)? The app switches between the two without an update.

## What we are not asking

Content rights (every clip is U.S. government public-domain footage, with its
own documented review), or the App Store submission itself.
