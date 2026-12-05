# WP01 — Library of Congress adapter fix

## Summary

The adapter could still read pages; it was publishing Cloudflare's rate-limit
challenge as "the collection has ended". loc.gov sits behind Cloudflare, and after
about fifteen rapid calls it answers HTTP 429 with `Cf-Mitigated: challenge` and a
"Just a moment..." HTML page, and keeps doing so for that IP for at least 25
minutes (measured). The adapter retried for 20-40-60 s, then treated the failure
as an empty page and moved on — which is how `byProvider.loc` fell 403 -> 1 -> 0
with no error in the catalog, the rejection log or the workflow. It now backs off
up to 15 minutes honouring `Retry-After`, paces pages at 10 a minute instead of
17, and **throws** rather than publishing a truncated collection.

## Files changed

- `app/src/providers/loc/adapter.ts` — fetch/retry/pacing only. Rights, safety and
  normalisation untouched.
- `app/src/providers/__tests__/loc-regression.test.ts` — new; 8 tests over a real
  (trimmed) page of the live collection and over the real challenge response.
- `app/src/providers/__tests__/fixtures/loc/page1.json` — 3 records from
  `?fo=json&c=100&sp=1` fetched 2026-12-05, 18 KB.
- `app/src/providers/__tests__/fixtures/loc/cloudflare-challenge.html` — the first
  1.2 KB of the real 429 body.
- `docs/handoff/WP01-REPORT.md` — this file.

## Root cause, with evidence

Only what was measured:

1. **The endpoint and the response shape are healthy.** On 2026-12-05 a page of
   `https://www.loc.gov/collections/national-screening-room/?fo=json&c=100&sp=1`
   answered `200`, 2,063,582 bytes, 100 results, `pagination.of = 1295`. The
   records still carry `item.genre`, `item.date`, `item.created_published`,
   `item.contributors`, `resources[].video_stream`, `resources[].video` and
   `location`. The pre-fix adapter ran at 14:00 UTC:
   `LoC: 400 records / fetched 400 in 11.6 s / normalized 200 / rightsClear 190`.
   That run finished **before** the IP was blocked and is the control.
2. **Nothing in the repo changed between the good and the bad runs.** `git log`
   for `app/src/providers/loc`, `app/src/providers/places.ts`,
   `app/data/places/gazetteer.json` and `app/src/core/catalog/eligibility.ts`
   since 2026-10-01 is empty; the commits in that window are catalog and dive
   index updates only.
3. **The drop is a fetch-side loss, not a filter-side one.** Catalog stats:
   2026-10-26 `fetched 16040`, `loc: 403`; 2026-11-09 `fetched 14876` (down
   1,164, about loc's whole share), `loc: 1`; 2026-11-30 `loc` absent from
   `byProvider`. `rightsRejected` (2107) and `safetyRejected` (609) did not move,
   and `docs/CATALOG-REJECTIONS.md` (truncated at 400 rows, filled by the other
   providers) has no loc rows in any of those commits — loc never reached the
   gates.
4. **The failure mode the adapter cannot survive is a Cloudflare challenge.**
   `curl` against the collection endpoint in quick succession: requests 1-15 ->
   `200`, requests 16-24 -> `429`. The 429 carries `Server: cloudflare`,
   `Cf-Mitigated: challenge`, `Content-Type: text/html` and a 5.6 KB
   "Just a moment..." body, i.e. a managed challenge, not JSON. It survived 30 s,
   75 s, 180 s and 300 s of quiet on this IP, with a browser User-Agent and with
   the ingest User-Agent alike; at 20:14 UTC, 25+ minutes after the burst, both
   the collection URL and an item URL still answered 429. The pre-fix adapter
   gave a page up after three retries totalling 120 s, counted it as a failed
   page, and after three such pages returned whatever it had — one record in the
   best week, nothing in the worst.
5. **One response detail also wasted requests, though it changed nothing.**
   Beyond the last page the API answers `404` with a 2,260-byte body: `sp=12` ->
   100 results, `sp=13` -> 95 results with `pagination.next = null`, `sp=14`,
   `sp=15`, `sp=20` -> `404`. The adapter already stopped on `next = null`, so
   this was a latent trap in the retry loop, not the cause.

Not claimed: the exact HTTP status the GitHub Actions runner received on
2026-11-09 and 2026-11-30. There is no workflow-log access from here. The
challenge mechanism above is the only failure mode reproduced that produces the
observed counts, and the fix makes it fatal and loud instead of silent.

## The fix

- `PAGE_DELAY_MS` 3500 -> 6000: ten requests a minute, half the published
  ceiling, so a 13-page run (~80 s) stays out of the burst window that trips the
  challenge.
- Backoff now 15 s / 60 s / 180 s (capped at 300 s), `Retry-After` honoured when
  present, instead of 20/40/60 s. Four attempts.
- A 429/403 challenge, a 5xx, an unparseable body, or a 200 without a `results`
  array is retried and then **thrown**. It is no longer read as the end of the
  collection.
- An empty first page, or an empty collection, throws
  (`LoC: the collection answered with no records`) instead of returning `[]`.
- Page requests stop when `pagination.next` is null, as before; a single 404 page
  is still skipped (the 2026-09-23 incident), two in a row end the walk.
- `fetchItems` throwing fails `npm run ingest`, so the workflow goes red and the
  previous catalog stays in place: the catalog fails closed, like rights do.

Consequence worth stating: a blocked LoC also costs that week's NPS/NASA/NOAA
refresh, because the pipeline is one process. That is deliberate — the
alternative was five weeks of a silently shrinking catalog.

## Commands run and results

From `C:/Dev/fg-wt/wp01/app`:

```
npm ci                      # ok
npm run typecheck           # ok, no output
npm run lint                # ok, no output
npm test                    # Test Files 24 passed (24) / Tests 342 passed (342)
npx vitest run src/providers/__tests__/loc-regression.test.ts src/providers/__tests__/loc.test.ts
                            # loc-regression 8 passed, loc 12 passed
```

Proof the new tests bite: with the pre-fix `adapter.ts` restored from `HEAD`
(`git show HEAD:app/src/providers/loc/adapter.ts > src/providers/loc/adapter.ts`),
`loc-regression.test.ts` gave **4 failed | 4 passed (8)**. The four failures are
the challenge/empty/Retry-After/non-JSON cases that now throw; with the fix all
8 pass. The four fixture tests pass on both, which is the point of a fixture:
they pin the real response shape.

Live adapter run (pre-fix code, control, 14:00 UTC, before the block):

```
LoC: 400 records
fetched 400 in 11.6 s
normalized 200 rightsClear 190
```

That run used `--limit 400` (100 records a page, 4 pages). At the ingest's real
`--limit 20000` the same code pages all 1,295 records.

## Verified facts with URLs

- Collection JSON, `200`, 100 results, `pagination.of = 1295`, 2,063,582 bytes:
  https://www.loc.gov/collections/national-screening-room/?fo=json&c=100&sp=1
  (fetched 2026-12-05, ~13:40 UTC)
- Page tail, `200`, 95 results, `next: null`:
  https://www.loc.gov/collections/national-screening-room/?fo=json&c=100&sp=13
- Beyond the tail, `404`, 2,260 bytes:
  https://www.loc.gov/collections/national-screening-room/?fo=json&c=100&sp=14
- 429 challenge: `Cf-Mitigated: challenge`, `Server: cloudflare`,
  `Content-Type: text/html`, body `Just a moment...`, from the collection URL
  after a burst of 24 requests; still 429 at 20:14 UTC (25+ min later).
- API documentation the adapter cites:
  https://www.loc.gov/apis/json-and-yaml/

## UNVERIFIED items

- Post-fix live yield of more than 300 items: **UNVERIFIED**. loc.gov has
  answered 429 to every request from this IP since the 14:00 UTC burst, with
  three User-Agents and with and without the proxy. The >300-item acceptance
  check must be re-run from a clean egress, i.e. in GitHub Actions
  (`workflow_dispatch`, `providers: loc`).
- The exact status the 2026-11-09 and 2026-11-30 CI runs received: UNVERIFIED
  (no Actions log access). The inference from the catalog stats is labelled as
  such above.
- Whether Cloudflare's limit is a per-minute rate or a per-request budget:
  UNVERIFIED. 15 fast requests tripped it; 13 pages 6 s apart were not tested
  live.

## Open questions

- If the Actions runner IP range is itself flagged, backing off will not help and
  the run will keep failing loudly. The durable alternative would be a bulk export
  or a keyed endpoint; neither was researched here.
- 6 s a page is a judgement, not a measurement: half the published limit. Tighten
  or loosen only against a clean-IP measurement.

## Push

`git push -u origin hermes/wp01-loc-fix` failed: `fatal: could not read
Username for 'https://github.com'` — **PUSH FAILED: no credentials**. The commit
is local on `hermes/wp01-loc-fix` (70b6085 and its amendment). No token was
guessed or stored.

## Suggested diffs to forbidden files

None. `app/package.json`, the workflows and `app/src/providers/index.ts` are
untouched, and CI needs no change: `npm run ingest -- --providers loc` runs the
new code. Note for the reviewer: `ingest-catalog.yml` passes `--limit 20000`, so
a full LoC run is 13 pages at 6 s (~80 s) plus transfer, well inside the
120-minute job timeout.
