# WP06 — Internet Archive provider (Prelinger and usgovfilms), unregistered

## Summary

Built `app/src/providers/archive/` — a rights-gated Internet Archive adapter for the Prelinger
Archives and the U.S. Government Films collections — plus 25 fixture tests and a live dry run
script. Rights clear only on a CC0 deed URL, the Public Domain Mark URL, the retired Creative
Commons public-domain certification deed (the URL Prelinger actually used), or rights text that
says "public domain" without a qualifier; everything else is rejected with a recorded reason.
Live dry run: Prelinger 10,573 fetched / 1,886 cleared (17.8%), usgovfilms 24,830 fetched /
12,089 cleared (48.7%); 94.7% of sampled Prelinger items and 8.0% of sampled usgovfilms items
survive the product's own duration and resolution gates. Not registered in `providers/index.ts`
(diff below); every item is given `accuracy: 'mission'` with no coordinates.

## Files changed

All new, nothing existing modified:

| File | What |
| --- | --- |
| `app/src/providers/archive/rights.ts` | Rights gate, rights record, subject keywords, environment heuristic, safety flags |
| `app/src/providers/archive/adapter.ts` | `InternetArchiveAdapter` (two collections), scraping-API enumeration, metadata hydration, derivative selection, normalisation |
| `app/src/providers/archive/dry-run.ts` | Live dry run: counts, funnel, sample items with licence URLs |
| `app/src/providers/__tests__/archive.test.ts` | 25 tests (rights, derivatives, normalisation, fetching, safety) |
| `app/src/providers/__tests__/fixtures/archive/*.json` | 8 real item metadata responses + one real scrape page, captured 2026-12-05 and trimmed to the fields the adapter reads |

`docs/handoff/WP06-REPORT.md` — this file.

Committed on branch `hermes/wp06-provider-internet-archive` (single commit, "wp06: Internet
Archive provider (Prelinger, usgovfilms), unregistered"). **PUSH FAILED: no
credentials** — `git push -u origin hermes/wp06-provider-internet-archive` answered `fatal: could
not read Username for 'https://github.com': No such file or directory`. The commit is local only.

## Commands run and results

From `C:/Dev/fg-wt/wp06/app`:

```
$ npm ci
added 604 packages in 48s

$ npm run typecheck
> frontier-go@4.4.2 typecheck
> tsc --noEmit
(no output; exit 0)

$ npm run lint
> frontier-go@4.4.2 lint
> eslint .
(no output, no warnings; exit 0)

$ npm test
 Test Files  24 passed (24)
      Tests  359 passed (359)
```

334 tests existed before this work package; the 25 archive tests are the difference.

```
$ HYDRATE=150 npx tsx src/providers/archive/dry-run.ts
```
Full output in the two count blocks quoted below.

## How the endpoints are used

All of these were fetched on 2026-12-05.

**Collection count** — `https://archive.org/advancedsearch.php`

```
https://archive.org/advancedsearch.php?q=collection%3Aprelinger+AND+mediatype%3Amovies&rows=0&output=json
https://archive.org/advancedsearch.php?q=collection%3Ausgovfilms+AND+mediatype%3Amovies&rows=0&output=json
```
Answers `response.numFound` = 10,573 and 24,830. Used for the log line and the cross-check.

**Enumeration** — `https://archive.org/services/search/v1/scrape`

```
https://archive.org/services/search/v1/scrape?q=collection%3Aprelinger+AND+mediatype%3Amovies
  &fields=identifier,title,description,subject,date,creator,runtime,licenseurl,rights,publicdate,addeddate
  &count=5000&cursor=<opaque>
```

This is the enumeration path, and the reason is a measured server response rather than a
preference. `advancedsearch` caps at 10,000 results: page 11 at 1,000 rows answers **HTTP 507**
with

```
{"error":"[DEEP_PAGING] Requested results would exceed the deep paging limit for this service,
10000 results; scraping is supported through the Scraping API, ..."}
```

and usgovfilms holds 24,830 films, so `advancedsearch` alone cannot see the collection. The
scraping API pages by opaque cursor with no such ceiling: 8 requests enumerate both collections
(10,573 + 24,830). Two documented quirks, both handled in `enumerate()` and covered by tests:

- `count` below 100 is refused (`RangeException`); the adapter asks for 5,000.
- The response's `total` is the number of items **remaining**, not the collection size (page 2 of
  Prelinger answers `total: 5573`), so the walk stops on the cursor, never on `total`.

**Item metadata** — `https://archive.org/metadata/<identifier>`

Gives the file list: format, name, size in bytes, duration in seconds (`length`), width and
height. Fetched only for items that pass the rights gate, at 250 ms spacing.

**Media** — `https://archive.org/download/<identifier>/<file name>`, with each path segment
percent-encoded (Archive file names contain spaces: `4-2%20Food%20Conservation.mp4`).

## Rights rule, and what it does with real data

`classifyArchiveRights()` reads `licenseurl` first, then `rights` text, and never looks at the
collection name. The grounds that clear an item:

| Ground | Basis string | What the record carries |
| --- | --- | --- |
| CC0 1.0 deed | `archive:cc0-1.0` | `http://creativecommons.org/publicdomain/zero/1.0/` |
| Public Domain Mark 1.0 | `archive:public-domain-mark-1.0` | `http://creativecommons.org/publicdomain/mark/1.0/` |
| CC public-domain certification | `archive:cc-public-domain-certification-1.0-us` | `http://creativecommons.org/licenses/publicdomain/` and its spellings |
| Rights text says public domain | `archive:rights-text-public-domain` | `"Copyright 1921 F. S. Wythe Pictures Corporation." Public domain.` |

Everything else is rejected, with one of `archive:no-rights-record`,
`archive:rights-text-not-public-domain`, `archive:creative-commons-license-not-public-domain`,
`archive:license-not-public-domain`.

Two decisions worth a reviewer's attention:

1. **`http://creativecommons.org/licenses/publicdomain/` is the retired CC public-domain deed.**
   Fetched 2026-12-05 it 302s to `https://creativecommons.org/publicdomain/certification/1.0/us/`,
   "Copyright-Only Dedication (based on United States law) or Public Domain Certification 1.0
   United States", whose page carries the notice *"2010-10-11: Creative Commons has retired this
   legal tool and does not recommend that it be applied to works"* and whose operative words are
   that the certifier *"certifies that, to the best of his knowledge, the work of authorship
   identified is in the public domain"*. It is an uploader certification, not a dedication. It is
   also the only mark 1,873 Prelinger items carry, so rejecting it would leave Prelinger with 13
   cleared items. It passes here, every cleared item records that exact URL in `sourceRightsUrl`,
   and the basis string names the certification. To refuse it instead, delete
   `'public_domain_certification'` from `PASSING` in `rights.ts`: nothing else changes.
   All spellings (`/licenses/publicdomain`, `/licenses/publicdomain/prelinger/`,
   `/licenses/publicdomain/zero/1.0/`) redirect to the same deed and are treated the same.
2. **"No known copyright" is not a licence.** 8,312 Prelinger items carry no `licenseurl` and no
   `rights` text at all; 337 more carry text that never says public domain ("no notice on film",
   "Copyright owned by Prelinger Archives."). All are rejected. Rejected items never reach the
   metadata endpoint, so the rejection costs one search result, not one request.

## Live dry run — counts

```
=== Prelinger Archives (collection:prelinger) ===
fetched                          10573
rights passed                    1886 (17.8%)
  rejected   8312  archive:no-rights-record
  passed     1873  archive:cc-public-domain-certification-1.0-us
  rejected    337  archive:rights-text-not-public-domain
  rejected     38  archive:creative-commons-license-not-public-domain
  passed       10  archive:rights-text-public-domain
  passed        2  archive:public-domain-mark-1.0
  passed        1  archive:cc0-1.0
declared runtime, over 25min     28 (1.5%)
declared runtime, inside window  1562 (82.8%)
no runtime declared              296 (15.7%)

hydrated 150 cleared items (stride 12):
  metadata failed              0
  no MP4 derivative            1
  outside the 8s-25min window  5
  safety:identifiablePersons   1
  safety:sensitiveMilitaryContent 1
  eligible for production      142 (94.7%)
```

```
=== U.S. Government Films (collection:usgovfilms) ===
fetched                          24830
rights passed                    12089 (48.7%)
  rejected  12246  archive:no-rights-record
  passed     6940  archive:cc0-1.0
  passed     5142  archive:cc-public-domain-certification-1.0-us
  rejected    495  archive:creative-commons-license-not-public-domain
  passed        7  archive:public-domain-mark-1.0
declared runtime, over 25min     1395 (11.5%)
declared runtime, inside window  286 (2.4%)
no runtime declared              10408 (86.1%)

hydrated 150 cleared items (stride 80):
  metadata failed              0
  no MP4 derivative            0
  outside the 8s-25min window  92
  quality:resolution           46
  eligible for production      12 (8.0%)
```

Reading of the funnel, for the product decision rather than the code review:

- **Prelinger is the good half.** 94.7% of sampled cleared items pass eligibility at 640x480 or
  better, with subjects and keyword tags. This is the collection to ship first.
- **usgovfilms is mostly not product footage.** It is FedFlix, NARA and public.resource.org
  material: 61% of the sample is a congressional hearing or a full committee meeting longer than
  25 minutes (`MAX_DURATION_SECONDS` in `core/catalog/eligibility.ts`), and 31% more is a 320x240
  512 kb derivative below `MIN_WIDTH`/`MIN_HEIGHT`. 12,089 rights-clear items are worth roughly
  8% in the feed, about 950 items. That is still real volume, and the 1,080p NARA transfers are
  the best-looking footage either collection holds.
- Nothing in the funnel is specific to rights: a revoked licence cannot enter through these paths.

## Ten sample cleared items, licence URL exactly as archive.org returned it

Prelinger:

| identifier | licence URL | derivative |
| --- | --- | --- |
| `1965Para1965_2` | `http://creativecommons.org/licenses/publicdomain/` | 640x480, 818s |
| `6393_HM_Can_10890_San_Francisco_01_08_09_00` | `http://creativecommons.org/publicdomain/mark/1.0/` | 640x480, 828s |
| `AlaskasS1936` | `http://creativecommons.org/licenses/publicdomain/` | 640x480, 1028s, subjects history/fish/landscapes |
| `American1955_2` | `http://creativecommons.org/licenses/publicdomain/` | 640x480, 1000s |
| `AstheTwi1943` | `http://creativecommons.org/licenses/publicdomain/` | 640x480, 649s |

usgovfilms:

| identifier | licence URL | derivative |
| --- | --- | --- |
| `4-2-food-conservation` | `https://creativecommons.org/publicdomain/mark/1.0/` | 1920x1080, 615s |
| `edu.nmsu.eat.3` | `http://creativecommons.org/publicdomain/zero/1.0/` | 640x480, 340s |
| `gov.archives.arc.647192` | `http://creativecommons.org/publicdomain/zero/1.0/` | 640x480, 802s |
| `gov.hhs.cdc.screening.3` | `http://creativecommons.org/publicdomain/zero/1.0/` | 640x480, 233s |
| `gov.ntis.ava21314vnb1` | `http://creativecommons.org/licenses/publicdomain/` | 655x480, 907s |

("Bomb Damage in Hanoi", `gov.dod.dimoc.701607` "Duds - Beware" and a House committee business
meeting also appear in the dry run's ten; they clear rights and the product's own safety flags,
and are flagged in Open questions below rather than quietly dropped.)

Every one of these came out of `normalize()` with
`location: { type: 'mission', accuracy: 'mission' }`, `latitude` and `longitude` undefined and no
`coordinateSource`.

## Verified facts with URLs

Fetched 2026-12-05 (all by `curl` or by the adapter itself):

- `https://archive.org/advancedsearch.php?q=collection%3Aprelinger+AND+mediatype%3Amovies&rows=0&output=json`
  → `numFound: 10573`.
- `https://archive.org/advancedsearch.php?q=collection%3Ausgovfilms+AND+mediatype%3Amovies&rows=0&output=json`
  → `numFound: 24830`. (The WP's earlier note of ~6,983 usgovfilms items is out of date: the
  collection now holds 24,830 film items.)
- `https://archive.org/advancedsearch.php?...&rows=1000&page=11&output=json` → HTTP 507,
  `[DEEP_PAGING] ... 10000 results`.
- `https://archive.org/services/search/v1/scrape?q=...&count=5000` → cursor-paged, `total` counts
  remaining items; the full 10,573 and 24,830 were enumerated this way.
- `https://archive.org/metadata/changing_city` → `licenseurl:
  "http://creativecommons.org/licenses/publicdomain/"`, files include `changing_city.mp4`
  (h.264, 100,583,635 bytes, 480x640, length 965.18) and `changing_city.asr.vtt`.
- `https://archive.org/metadata/4-2-food-conservation` → a single `MPEG4` derivative named
  `4-2 Food Conservation.mp4`, 1920x1080, 182,920,303 bytes, length 614.87.
- `https://archive.org/metadata/200384_Hypnosis` → no `licenseurl`, `rights: "Public domain."`,
  one MP4 (`200384_Hypnosis_master.intros.mp4`) and `__ia_thumb.jpg`.
- `http://creativecommons.org/licenses/publicdomain/` → 302 to
  `https://creativecommons.org/publicdomain/certification/1.0/us/` (200). The deed page states
  the 2010-10-11 retirement notice and the "certifies ... in the public domain" language quoted
  above.
- `https://creativecommons.org/publicdomain/zero/1.0/` → 200, CC0 deed.
- `https://creativecommons.org/publicdomain/mark/1.0/` → 200, Public Domain Mark.
- `https://archive.org/about/terms` → 200 (302 from `https://archive.org/about/terms.php`).

## UNVERIFIED

- **archive.org's terms of use, read clause by clause.** `https://archive.org/about/terms` is
  JavaScript-rendered; `curl` returns only "Javascript is required for this site" and the browser
  harness was unavailable in this environment. Nothing in this adapter depends on those terms
  (rights come from each item's own mark), but hotlinking archive.org derivatives at product scale
  is **UNVERIFIED** and should be confirmed by a human before launch.
- **The legal weight of the retired CC public-domain certification** for any individual Prelinger
  item. It is an uploader certification ("to the best of his knowledge"), retired by CC in 2010.
  Whether the Prelinger Archives' certification is good title for a given film is a rights-review
  question this adapter records but cannot answer.
- **Playback on a device or in the browser harness.** No file was downloaded; the adapter streams
  archive.org's derivative URLs. `archive.org/download/...` redirects to a per-item host
  (`ia######.us.archive.org`); AVPlayer handles that, the headless harness was not exercised.
- **Whether every Prelinger item's `runtime` matches its derivative's `length`.** The adapter uses
  the chosen file's `length` first and `runtime` only as a fallback, but the two were not compared
  across the collection.

## Open questions

1. **Safety, not rights, is the real filter on usgovfilms.** "Bomb Damage in Hanoi", "Duds -
   Beware" and chemical-contamination training films all clear the current flags. The flags are
   word-based on the item's own title and keywords. Should the child-facing feed take a harder
   line on war and weapons footage than the LoC adapter does? If yes it is one regex in
   `archiveSafety()` (`MILITARY` / `GRAPHIC`).
2. **Prelinger inclines old.** 640x480 4:3, 1930s-1960s industrial films, many with a narrator.
   That is on brief ("history") and off brief ("child friendly" is a stretch for a 1950s social
   hygiene film). Worth an editorial page before this ships rather than a code change.
3. **Duration.** 25 minutes is the pipeline's ceiling; Prelinger's median film is 10-16 minutes,
   so most of the collection is a single long clip, not a shuffle-friendly fragment. Does the
   product want a clip extractor before archive footage is usable as channel programming? Nothing
   in this adapter cuts footage (R6 forbids generated media anyway).
4. **Should `provider` be its own value?** The adapter reports `provider: 'archives'` because that
   is the only member of `MediaProvider` that fits; `PROVIDER_LABELS.archives` currently reads
   "National Archives", which is wrong for the Internet Archive. See the diff below.

## Suggested diffs to forbidden files

**1. `app/src/providers/index.ts`** — register both collections (deliberately not done here):

```diff
--- a/app/src/providers/index.ts
+++ b/app/src/providers/index.ts
@@ -1,14 +1,16 @@
 import type { FrontierProviderAdapter } from './types';
 import { noaaAdapter } from './noaa/adapter';
 import { nasaAdapter } from './nasa/adapter';
 import { npsAdapter } from './nps/adapter';
 import { locAdapter } from './loc/adapter';
+import { archiveAdapters } from './archive/adapter';
 
 /**
  * The provider registry. Adding a source means adding an adapter here and
  * nothing else — no downstream system knows the list.
  */
-export const ADAPTERS: FrontierProviderAdapter[] = [noaaAdapter, nasaAdapter, npsAdapter, locAdapter];
+export const ADAPTERS: FrontierProviderAdapter[] = [noaaAdapter, nasaAdapter, npsAdapter, locAdapter, ...archiveAdapters];
 
-export { noaaAdapter, nasaAdapter, npsAdapter, locAdapter };
+export { noaaAdapter, nasaAdapter, npsAdapter, locAdapter, archiveAdapters };
 export * from './types';
```

Two adapters share `provider: 'archives'`, so `stats.byProvider` and any per-provider limit in
`tools/ingest/run.ts` will merge them. If that matters, give each collection its own `MediaProvider`
value (a larger change, and `media.ts` is also outside this work package).

**2. `app/src/core/types/media.ts`** — the label, if `'archives'` is kept:

```diff
-  archives: 'National Archives',
+  archives: 'Internet Archive',
```

If a distinct value is wanted instead, `MediaProvider` needs `'internet_archive'` added to the
union, a `PROVIDER_LABELS` entry, and `provider` changed in `archive/adapter.ts` from `'archives'`
to `'internet_archive'`.

**3. `app/package.json`** — a script for the dry run, if wanted (the script runs today via
`npx tsx`):

```diff
-    "ingest": "tsx tools/ingest/run.ts"
+    "ingest": "tsx tools/ingest/run.ts",
+    "dryrun:archive": "tsx src/providers/archive/dry-run.ts"
```

No `CHANGELOG.md` entry was written (forbidden file); if this ships, the entry belongs under a
4.5.0 "new provider" heading.
