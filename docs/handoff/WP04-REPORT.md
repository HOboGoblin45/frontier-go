# WP04 — Family-safety gate: report

## Summary
Added `familyReview()` (block / review / pass) over title, description and subject text, with documented whole-word term lists, place-name guards and fail-closed handling of missing text. Wired it into `evaluateEligibility`, so both `block` and `review` keep an item out of the published feed and the reason is recorded as `family:<verdict>:<term>` alongside the existing rejection reasons. Measured against the real shipped catalog: 700 of 7,175 items (9.76%) leave the feed, all of them because of the new gate; the only failing test is the shipped-catalog guard, which is expected until the catalog is regenerated.

## Files changed
- `app/src/core/catalog/family.ts` (new) — `familyReview`, `reviewQueue`, `familyText`, `FAMILY_BLOCK_TERMS`, `FAMILY_REVIEW_TERMS`, `FAMILY_PLACE_GUARDS`.
- `app/src/core/catalog/eligibility.ts` — runs `familyReview` and appends `family:<reason>` tokens; no other gate changed.
- `app/src/core/__tests__/family.test.ts` (new) — 14 tests, 32 realistic titles (11 pass, 10 block, 11 review) plus guard, case-folding, compound, description-only and eligibility/queue tests.
- `docs/handoff/WP04-REPORT.md` (this file).

## Design decisions (documented in the module header)
- **Whole-word, case-folded matching.** Substring matching would turn `battleship` into `battle` and `warm` into `war`; compounds that matter (`battlefield`, `battleship`) are listed explicitly and there is a test that `battleship` does not also report `battle`.
- **`block` vs `review` is about recoverability.** `block` is reserved for words no context can make acceptable (massacre, execution, corpse, autopsy, racial slur, blackface, nude). `review` covers war, prison, disaster, killing, slavery, segregation, suicide. Both keep the item out of the feed; only `review` can be cleared by a person.
- **`casualty` / `concentration camp` live in `review`, not `block`.** The policy puts casualties out, but the real catalog shows the words in legitimate interpretation: "no casualties" in a shipwreck report, and the Japanese American incarceration mentioned in an art film (`Obata's Yosemite`, `Episode 10: Henry Miyatake`). Hard-blocking them would make a false positive unrecoverable; review still keeps them out of the feed.
- **`Battle Creek` is not a block.** `battle` is a review term and never a block term, so a place name cannot block an item. Place names that contain a trigger are masked before matching: `battle creek`, `battle mountain`, `kill devil hills`, `kill devil hill`. `Kill Devil Hills` is real in this catalog (three Wright Brothers items) and would otherwise be a false review. The guard list is short and each entry is a place, not an event.
- **Terms deliberately excluded:** `marine` (marine biology), `dead`/`death` (Death Valley, Dead Horse Point), `blood` (blood samples; `bloodbath` is blocked), `hunt` (fossil hunt, hunt for water — the kill is caught by `kill`/`carcass`), `lynch` (a NASA scientist's surname; only `lynching`/`lynched` are listed), weather and geology words (`hurricane`, `flood`, `eruption`, `earthquake`, `disease`) which are science, not disaster footage by themselves.
- **Fail closed:** all three text fields empty → `review:missing-text`. A blank description alone is not "missing text" (the title is still evidence); a run that has neither title nor description nor subjects goes to a person.
- **`reviewQueue(items)`** returns `{ id, title, provider, reasons }` for review-verdict items only; no runner was touched, as allowed.

## Catalog impact (measured against `app/public/catalog/frontier-catalog.json`, 7,175 items)
- pass 6,475 · block 0 · review 700 · removed 700 (9.76%).
- All 700 fail only the family gate (nothing else would have excluded them).
- By provider: NPS 651 of 4,684, NASA 31 of 2,017, NOAA 18 of 474.
- Top 20 reasons (counts are items, not matches): `review:war` 223, `review:battle` 185, `review:battlefield` 94, `review:soldiers` 64, `review:confederate` 57, `review:military` 52, `review:army` 51, `review:enslaved` 38, `review:gettysburg` 38, `review:navy` 26, `review:soldier` 24, `review:slavery` 23, `review:troops` 20, `review:artillery` 19, `review:musket` 18, `review:killed` 16, `review:veterans` 13, `review:battles` 12, `review:pearl harbor` 10, `review:slave` 10.
- No block term matches the current catalog: it ships no newsreels or early film yet. The block list exists for the sources being added; the review list does the work today (Civil War and Second World War park content).

## Commands run and results (from `C:/Dev/fg-wt/wp04/app`)
- `npm ci` → `added 604 packages, and audited 606 packages in 46s`
- `npm run typecheck` → `> tsc --noEmit` (exit 0, no diagnostics)
- `npm run lint` → `> eslint .` (exit 0, no diagnostics)
- `npm test` → `Test Files  1 failed | 23 passed (24)` · `Tests  1 failed | 347 passed (348)`

The one failure is `src/core/__tests__/shipped-catalog.test.ts:77` ("passes the full eligibility gate on every single item"): 700 `{ id, reasons }` entries, every one of them `family:review:*`. This is the gate doing its job on a catalog generated before the gate existed, and the acceptance clause anticipated it. It is not weakened here. Regenerating the catalog with the ingest (out of scope for this work package — `app/public/catalog/` is a forbidden path) publishes 6,475 items and the guard then passes; the 700 leave as a review queue. No other test changed state: 347 pass, including all 14 new family tests.

## Verified facts with URLs
- No external facts were asserted in code or docs. Term lists are editorial policy from the work package, not claims about any source.
- Catalog figures above are read from the repository file itself (`app/public/catalog/frontier-catalog.json`, generated 4.4.2), not estimated.

## UNVERIFIED items
- UNVERIFIED: whether any of the 700 review items actually contains footage that a person would reject. The gate reads text only; the queue exists to answer that.
- UNVERIFIED: the block list's behaviour on Library of Congress and newsreel metadata, which is not in this catalog and could not be sampled here.
- UNVERIFIED: playback impact on a device from the smaller feed (6,475 vs 7,175). Not testable in this environment.

## Open questions
1. Should the ingest write the review queue to a file (e.g. `docs/review/family-queue.json`) on every run? `reviewQueue()` is exported and ready, but `tools/ingest/run.ts` was out of scope.
2. Should `review` items be restorable without a catalog edit? Today a human clears one by adding the item to a future allowlist or by correcting the text; there is no per-item override channel yet.
3. Is a 9.76% cut of the current feed acceptable at launch, given it is almost all Civil War battlefield parks? The alternative — publishing battlefields without review — is what this gate exists to prevent.

## Suggested diffs to forbidden files (not applied)
1. `app/package.json` — none required.
2. `app/src/core/catalog/pipeline.ts` — optional dedicated stage so the counters separate family rejections from quality ones, and so the queue is written each run:
   ```ts
   // after the safety stage
   import { familyReview, reviewQueue } from './family';
   const afterFamily = afterSafety.filter((item) => {
     const { verdict, reasons } = familyReview(item);
     if (verdict === 'pass') return true;
     stats.safetyRejected += 1;
     rejected.push({ id: item.id, title: item.title, provider: item.provider, reasons });
     return false;
   });
   ```
   and return `reviewQueue: reviewQueue(afterFamily.concat(...))` from `runPipeline`. Today the reasons are recorded through `evaluateEligibility` in the quality stage, which is correct but labelled `qualityRejected`.
3. `app/public/catalog/frontier-catalog.json` — regenerate with the gate; do not hand-edit.
