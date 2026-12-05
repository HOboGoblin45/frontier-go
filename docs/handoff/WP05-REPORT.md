# WP05 — NARA (National Archives) provider adapter, unregistered

Branch: `hermes/wp05-provider-nara` · worktree `C:/Dev/fg-wt/wp05` · 2026-12-05

## Summary

A National Archives Catalog adapter (`app/src/providers/nara/`) that fetches government film
(Bureau of Reclamation and TVA dam work, Corps of Engineers flood control, Signal Corps, factory
and machine-shop films, aviation, shipyards, rockets, national parks) and normalises it into the
canonical item, gated by a fail-closed rights rule built from NARA's own Use Restriction fields.
Rights clear only on "Unrestricted" plus a federal creator, or an unequivocal public-domain note;
everything else is rejected with a reason code. Live dry run against the real catalog: 1,500 records
fetched, 1,406 normalised, 66 rights-passed, 31 of those also safety-clear. Not registered in
`providers/index.ts` (one-line diff in §8); no API key was available, so the run used the catalog
UI's own JSON endpoint, documented below as undocumented and not the shipped default.

## Files changed (all new)

- `app/src/providers/nara/rights.ts` — NARA constants, federal-creator test, `naraRights()` (returns
  `{rights, reason}`), `recordMarksPublicDomain()`, `naraIsFootage()`, `naraSafety()`.
- `app/src/providers/nara/adapter.ts` — `NationalArchivesAdapter`, `NARA_QUERIES` (20),
  record types, `pickDigitalObject`, `naraLocation`, `naraEnvironment`, `naraYear`.
- `app/src/providers/nara/dry-run.ts` — live dry run (`npx tsx src/providers/nara/dry-run.ts`).
- `app/src/providers/__tests__/nara.test.ts` — 23 tests.
- `app/src/providers/__tests__/fixtures/nara/*.json` — 9 real records, trimmed to the fields the
  adapter reads (settings: 37540, 34590, 26406, 125849585, 37571, 276560103, 39085, 37532, 457363895).
- `docs/handoff/WP05-REPORT.md` — this file.

## Commands run and results

From `C:/Dev/fg-wt/wp05/app`:

```
npm ci        ->  exit 0
npm run typecheck
> tsc --noEmit
TYPECHECK_EXIT:0
npm run lint
> eslint .
LINT_EXIT:0
npm test
 Test Files  24 passed (24)
      Tests  357 passed (357)
   Duration  4.44s
git push -u origin hermes/wp05-provider-nara
fatal: could not read Username for 'https://github.com': No such file or directory
PUSH FAILED: no credentials in this environment (commit b5615d5 is local only)
```

Dry run (all output below is real, captured from the run):

```
NARA dry run · 20 queries · key ABSENT
endpoint: https://catalog.archives.gov/proxy/records/search
  NARA: "dam construction" -> 60 records (60 unique so far)
  NARA: "canal" -> 195 records (255 unique so far)
  NARA: "bridge construction" -> 134 records (389 unique so far)
  NARA: "highway construction" -> 60 records (449 unique so far)
  NARA: "irrigation" -> 35 records (484 unique so far)
  NARA: "flood control" -> 47 records (531 unique so far)
  NARA: "factory" -> 181 records (712 unique so far)
  NARA: "assembly line" -> 181 records (893 unique so far)
  NARA: "manufacturing" -> 123 records (1016 unique so far)
  NARA: "machine shop" -> 95 records (1111 unique so far)
  NARA: "steel mill" -> 35 records (1146 unique so far)
  NARA: "Army Corps of Engineers" -> 138 records (1284 unique so far)
  NARA: "Tennessee Valley Authority" -> 29 records (1313 unique so far)
  NARA: "aviation" -> 169 records (1482 unique so far)
  NARA: "aircraft" -> 18 records (1500 unique so far)
  NARA: 1500 unique records

items fetched        1500
normalized           1406
dropped in normalize 94

rights passed        66
safety clear         31 of the rights-passed items
production eligible  0 (needs a runtime and artwork the catalog does not publish)
rejected by reason
  use-restriction-restricted-possibly  1016
  use-restriction-undetermined         284
  access-restricted                    32
  creator-not-federal-agency           7
  specific-use-restriction             1
eligibility blockers across normalized items
  quality:no-duration                  1406
  quality:no-artwork                   1406
  rights:unknown                       1340
  safety:sensitiveMilitaryContent      199
  safety:disturbingContent             13

publishable 31 record(s) across 16 series/year labels

sample passed titles (rights and safety clear, evenly spaced)
  Panama Canal Zone
    https://catalog.archives.gov/medialz/mopix/111/lc/111-lc-33584.mp4
    https://catalog.archives.gov/id/26409 · Panama · government_work · coast
  General Westmoreland's visit to Canal Zone, Panama, Canal Zone
    https://catalog.archives.gov/medialz/mopix/111/lc/111-lc-53437.mp4
    https://catalog.archives.gov/id/32190 · mission · government_work · freshwater
  Vital Installations in the Canal Zone of the Republic of Panama
    https://catalog.archives.gov/medialz/mopix/111/lc/111-lc-55061.mp4
    https://catalog.archives.gov/id/33191 · Canal Zone · government_work · freshwater
  Coast Guards cruise South America, 1939
    https://catalog.archives.gov/medialz/mopix/428/NPC/428-npc-6674.mp4
    https://catalog.archives.gov/id/77888 · Chile · government_work · coast
  Civic Action, Guatemala, Central America
    https://catalog.archives.gov/medialz/mopix/111/lc/111-lc-46732.mp4
    https://catalog.archives.gov/id/29004 · Guatemala · government_work · historic_site
  US aid to Iran, Iran
    https://catalog.archives.gov/medialz/mopix/111/lc/111-lc-45011.mp4
    https://catalog.archives.gov/id/28509 · Iran · government_work · grassland
  Rhine River Flood, Germersheim, Germany
    https://catalog.archives.gov/medialz/mopix/111/lc/111-lc-30487.mp4
    https://catalog.archives.gov/id/25590 · Germersheim (Germany), Rhine River · government_work · freshwater
  USAREUR screen digest NR 6-1959.: Rememberance Day 1959, Ettelbruck, Luxembourg ; Schramberg flood, Germany ;…
    https://catalog.archives.gov/medialz/mopix/111/lc/111-lc-44442.mp4
    https://catalog.archives.gov/id/28316 · Ethiopia · government_work · freshwater
  Historic and Scenic Views
    https://catalog.archives.gov/medialz/mopix/111/lc/111-lc-58534.mp4
    https://catalog.archives.gov/id/35073 · Puerto Rico · government_work · historic_site
  Mustanga in Korea
    https://catalog.archives.gov/medialz/mopix/342/342-usaf/342-usaf-19367.mp4
    https://catalog.archives.gov/id/65890 · Korea · government_work · historic_site
```

## Verified facts with URLs

- **Endpoint**: `https://catalog.archives.gov/api/v2/records/search`, JSON, GET with query
  parameters (`q`, `limit`, `page`, `objectType`, `availableOnline`, `naId`, ...).
  Fetched: https://www.archives.gov/research/catalog/help/api and
  https://github.com/usnationalarchives/Catalog-API (README: "The URL path for the API is
  https://catalog.archives.gov/api/v2/api-docs"; example call
  `GET https://catalog.archives.gov/api/v2/records/search?q=constitution` with
  `--header "x-api-key: YOUR_API_KEY"`).
- **Auth**: API key in the `x-api-key` header; a read-only key is requested by email from
  `Catalog_API@nara.gov` (no self-service). Same GitHub README.
- **Rate limit**: "NARA limits the number of Catalog API requests to a default rate of 10,000
  queries per month per API key. Exceeding this limit will cause the API key to be temporarily
  blocked until the first of the following month." Same GitHub README.
- **No key, no JSON**: `GET .../api/v2/records/search?q=constitution&limit=1` with no key and with
  `x-api-key: bogus123` both answer **HTTP 200 `text/html`** (the catalog SPA shell, 5,454 bytes),
  not 401/403. The adapter treats a non-JSON content type as "no results" and logs it.
- **Use Restriction Status semantics** ("Unrestricted" = "there are no copyright, donor, or other
  use restrictions on the archival materials"; "Undetermined" = unknown; three "Restricted" values;
  Specific Use Restriction and Note are dependent fields).
  Fetched: https://www.archives.gov/research/catalog/lcdrg/elements/use-restriction-status
- **Authority list** (Restricted - Fully / Partly / Possibly, Undetermined, Unrestricted).
  Fetched: https://www.archives.gov/research/catalog/lcdrg/authority-lists/use-restriction-status
- **NARA copyright statement**: "The vast majority of the digital images in the National Archives
  Catalog are in the public domain ... For the few images that remain copyrighted, please read the
  instructions noted in the 'Use Restriction(s)' field of each catalog record." and "In general, all
  government records are in the public domain and may be freely used."
  Fetched: https://www.archives.gov/faqs (Copyright section).
- **Field names** used by the adapter, read off live responses and saved in
  `__tests__/fixtures/nara/`: `record.naId`, `record.title`, `record.levelOfDescription`,
  `record.audiovisual`, `record.generalRecordsTypes`, `record.useRestriction.status`,
  `record.useRestriction.note`, `record.useRestriction.specificUseRestrictions`,
  `record.accessRestriction.status`, `record.productionDates[].year`, `record.subjects[].heading`
  with `authorityType` values `geographicPlaceName` / `topicalSubject` / `person` / `organization`,
  `record.ancestors[].creators[].heading`, `record.digitalObjects[].objectType` =
  `"Audio/Visual File (MP4)"`, `.objectUrl` (direct `https://catalog.archives.gov/medialz/...mp4`).
- **No runtime, no artwork**: no duration/runtime/timecode key exists anywhere in 500 records
  scanned across five queries, and `digitalObjects` carry no poster. `stream.durationSeconds` and
  `imagery` are therefore left empty rather than estimated.
- **Media is reachable without auth**: `HEAD https://catalog.archives.gov/medialz/mopix/111/lc/111-lc-57327.mp4`
  -> `HTTP 200`, `Server: AmazonS3`, `Content-Length: 373503687`, `Accept-Ranges: bytes`.
  `Content-Type` is `binary/octet-stream` (AVPlayer sniffs by extension, so `.mp4` still plays; no
  `crossOrigin` is set anywhere, per the project rule).

## UNVERIFIED items

- **Authenticated v2 JSON shape.** The documented endpoint never answered JSON to me (no key), so
  its authenticated response envelope is UNVERIFIED. The adapter accepts both the `{ body: { hits } }`
  envelope seen on the catalog's own UI endpoint and a bare `{ hits }`.
- **`https://catalog.archives.gov/proxy/records/search`** — the endpoint used for the live dry run.
  It answers the same Elasticsearch-shaped JSON with no key, but it is **undocumented**, is what the
  catalog SPA calls, and is not in the API docs. It is only reachable via the `NARA_API_BASE`
  override; the shipped default is the documented v2 URL. Do not rely on it for the weekly ingest.
- **Object size field.** `digitalObjects.objectFileSize` is unreliable (record 34590 reports 189,623
  for a file whose `Content-Length` is 373,503,687). The adapter ignores it.
- **NPS/LoC-style eligibility.** No NARA item can pass `evaluateEligibility` yet: `quality:no-duration`
  and `quality:no-artwork` are set for all of them. That is a measurement gap, not a rights gap.

## Open questions

1. **Runtime and artwork.** The catalog publishes neither. Options: (a) add a probe step at ingest
   (ffprobe on a ranged fetch of the first megabyte gives the moov atom without downloading the
   whole reel; a frame grab gives the poster), or (b) relax the gate for `archives` items whose
   duration is unknown. (a) is honest; (b) weakens the "no slates" rule. Recommend (a) as a
   separate WP, since it changes the pipeline, not this provider.
2. **Volume.** 66 rights-passed out of 1,500 records (4.4%) is the real distribution: NARA marks most
   moving-image series "Restricted - Possibly" (Army Library copy collection, donated stock, March of
   Time), and this gate refuses those. More records means more queries/pages (each query currently
   takes 2 pages of 100), not a looser rule.
3. **Safety breadth.** Combat and war reporting is now flagged (`sensitiveMilitaryContent`) and kept
   out of a family feed: 199 of 1,406 normalised items. If History-channel combat footage is wanted
   later, that needs an explicit editorial decision and a non-default channel, not a regex change.
4. **Presidential libraries.** Items such as "Video Recording of President ... at the Summer of
   Service Forum" are dropped as non-footage. Some presidential library film (travel, ceremonies of
   place) may still be worth a targeted query later.

## Suggested diff to a forbidden file

`app/src/providers/index.ts` — register the adapter (not applied, per WP scope):

```diff
 import { npsAdapter } from './nps/adapter';
 import { locAdapter } from './loc/adapter';
+import { naraAdapter } from './nara/adapter';

-export const ADAPTERS: FrontierProviderAdapter[] = [noaaAdapter, nasaAdapter, npsAdapter, locAdapter];
+export const ADAPTERS: FrontierProviderAdapter[] = [noaaAdapter, nasaAdapter, npsAdapter, locAdapter, naraAdapter];

-export { noaaAdapter, nasaAdapter, npsAdapter, locAdapter };
+export { noaaAdapter, nasaAdapter, npsAdapter, locAdapter, naraAdapter };
```

`NARA_API_KEY` then needs adding as a repository secret for the ingest workflow (the adapter reads
it from the environment and never contains it). No other forbidden file needs to change.
