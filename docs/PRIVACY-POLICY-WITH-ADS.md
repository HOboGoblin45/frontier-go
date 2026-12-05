# Privacy policy, with ads — DRAFT, not published

The text below replaces the "No analytics, no tracking, no advertising"
section and the "Children" section of `landing-page/privacy.html` (source:
`docs/PRIVACY-POLICY.md`) **before** any build with ads is submitted for
review. Everything else on the page stays. Counsel reviews this text first
(`legal/COPPA-COUNSEL-BRIEF.md`). Not published; the live page still says
there is no advertising, which is true of every build that exists.

---

## Advertising

frontier go is free because it shows a short video advertisement between clips,
about once every ten minutes of viewing and never in the middle of a clip.

The advertisements come from Google, through Google Ad Manager. Every request
the app makes for an advertisement tells Google to treat the viewer as a child,
whoever is watching. Under that setting Google does not show personalised
advertising, does not use remarketing, does not pass the request to other ad
companies, and does not receive your device's advertising identifier. The app
also asks Google not to use any identifier for the request and not to store
anything on your device, and it never asks permission to track you.

What the request tells Google about the footage: the kind of place it shows
(the deep ocean, space, a national park), up to three subjects (birds, fish,
volcanoes) and which public agency published it. That is what decides which
advertisement you see.

What the request tells Google about you: nothing the app knows, because the app
knows nothing about you. Google's servers, like any server, see the internet
address the request comes from, which indicates roughly where in the world it
was made, and Google's software reports whether the advertisement played
properly. Google describes what its software collects at
developers.google.com/interactive-media-ads/docs/sdks/ios/client-side/data-disclosure
and how it treats requests marked for children at
support.google.com/admanager/answer/3671211.

The app keeps a count of how long you have watched since the last
advertisement, so it does not show them too often. The count lives in memory
and is forgotten when the app closes. It is never stored and never sent.

There is still no analytics SDK, no crash reporter and no attribution framework.

## Children

frontier go is made for everyone, children included, and every advertisement
request is marked as if the viewer were a child under 13. The app has no
account and asks nothing about anyone; the app itself keeps nothing about
anyone, and what Google's servers receive when an advertisement is requested
is described above. If you are a parent and have a question, contact us at the
address on the support page.

[Counsel: whether COPPA's notice and consent rules apply to what Google
receives (internet address, any device identifier its software uses) is
question 1 of the brief. Rewrite this section to match the answer.]

---

The date at the top of the page changes when this is published.
