# WP02 — Source-drop guard

## Summary

The ingest now compares each provider's published count against the previous
`catalog-meta.json` and refuses to publish when any source lost more than 20% of
its items or vanished, unless `ALLOW_SOURCE_DROP=1` is set. A pure, unit-tested
`compareProviderCounts` does the comparison; the runner change is 33 added lines.

## Files changed

- `app/src/core/catalog/sourceGuard.ts` — new. `compareProviderCounts(previous, next, threshold = 0.2)` returns `ProviderDrop[]` (`provider`, `previous`, `current`, `dropFraction`). Missing provider counts as 0 and a 100% drop. New providers and an absent previous file pass. The threshold is strict: exactly 20% off passes, more fails.
- `app/src/core/__tests__/sourceGuard.test.ts` — new. 10 tests covering no change, 19% passes, 21% fails, provider missing fails, new provider passes, previous file absent passes, threshold boundary, custom threshold, already-empty provider, multiple drops sorted.
- `app/tools/ingest/run.ts` — reads `public/catalog/catalog-meta.json` before it is overwritten, runs the guard after the stats are final (including the `--keep-others` merge), prints an error block per dropped provider and exits 1 unless `ALLOW_SOURCE_DROP=1`. A `--providers` run compares only the providers that run refreshed, so a partial refresh does not look like every other source disappeared.
- `docs/handoff/WP02-REPORT.md` — this file.

## Commands run and results

From `C:/Dev/fg-wt/wp02/app`:

```
npm ci            -> exit 0 (audit warnings only)
npm run typecheck -> tsc --noEmit, clean
npm run lint      -> eslint ., no problems
npm test          -> Test Files 24 passed (24), Tests 344 passed (344)
```

Push: `git push -u origin hermes/wp02-source-drop-alert` -> PUSH FAILED: no credentials (git could not read a GitHub username; commit is local on the branch).

Targeted run:

```
npx vitest run src/core/__tests__/sourceGuard.test.ts
-> 10 passed (10)
```

## Verified facts with URLs

- No new external facts were introduced. The 20% threshold and exit behaviour are defined by this work package, not by a source.
- The previous meta shape (`stats.byProvider`) was verified against the actual file `app/public/catalog/catalog-meta.json` in the worktree (no URL; local artifact).

## Env override

`ALLOW_SOURCE_DROP=1` lets a deliberate drop through (retiring a provider, a
known upstream outage). Any other value, including unset, fails the run with
exit 1 and no catalog overwrite. The reviewer will add it to the workflow.

PowerShell 5.1 example for a deliberate run:

```
$env:ALLOW_SOURCE_DROP = "1"
npm run ingest
Remove-Item Env:\ALLOW_SOURCE_DROP
```

## UNVERIFIED

- The guard was not exercised against a live failing ingest run: a full
  `npm run ingest` hits provider APIs and rewrites `app/public/catalog/`, which
  is outside this work package and not appropriate to run here. The behaviour is
  proven by the pure-function tests plus typecheck/lint, not by a real failing
  fetch.
- The workflow that runs the ingest was not inspected or changed (forbidden
  file). Whether the job honours a non-zero exit as a failed run depends on
  that workflow; the `::error::` annotation is emitted so it shows in the
  Actions log if it does.

## Open questions

- None blocking. If a provider is intentionally retired, the workflow should be
  run once with `ALLOW_SOURCE_DROP=1`; the guard needs no code change.

## Suggested diffs to forbidden files

`.github/workflows/*` (ingest workflow): document the override next to the ingest
step so the next person knows how to publish a deliberate drop.

```
      - name: Ingest catalog
        env:
          # Set to 1 only for a deliberate provider retirement or a known
          # upstream outage; otherwise a >20% source drop fails the run.
          ALLOW_SOURCE_DROP: "0"
        run: npm run ingest
```

No change is required for normal operation; the guard defaults to failing
closed when the variable is unset.
