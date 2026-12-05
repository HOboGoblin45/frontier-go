# WP03 — Audio probe — report

## Summary

Added an optional `audio` field to `FrontierMediaItem` (`{ present, checkedAt, method: 'ffprobe' }`) and a
catalog audio-presence probe at `app/tools/audio/probe.ts` that runs `ffprobe` on each stream URL (metadata
over HTTP range requests, no media download) and writes `app/data/audio/probe-results.json`.
The parser is unit-tested against real ffprobe output (audio, video-only, error); 15 tests, and a live
`--limit 50` run covered all three catalog providers: 50 probed, 50 present, 0 absent, 0 error.

## Files changed

- `app/src/core/types/media.ts` — added exported `FrontierAudioPresence` and optional `audio?: FrontierAudioPresence`.
  That is the only change to the file; no eligibility, quality or scoring code was touched.
- `app/tools/audio/ffprobe.ts` — pure parser for `ffprobe -print_format json -show_streams` output.
  Returns the first audio stream's codec / channels / channel layout / sample rate, or `{ present: false }`
  when ffprobe listed streams and none is audio. Throws `FfprobeParseError` when stdout is not the expected
  document, so a failed probe can never be recorded as a silent clip.
- `app/tools/audio/select.ts` — pure selection and counting: round-robin sampling across providers (the
  default, because the first 50 catalog items are all NASA), catalog-order slicing, `--providers` filter,
  and the `AudioProbeEntry` / `AudioProbeSummary` shapes written to the results file.
- `app/tools/audio/probe.ts` — CLI. Flags: `--limit` (default 50), `--offset`, `--providers`, `--order`
  (`round-robin`|`catalog`), `--concurrency` (default 4), `--timeout-ms` (default 20000), `--catalog`, `--out`.
  Detects ffprobe on PATH first and exits 3 with an install message if missing; bad arguments exit 2.
  Each probe gets `-rw_timeout <timeout>*1000` plus a hard process kill at timeout+2 s as backstop.
  Writes `{ generatedAt, catalog, probe, summary, results: { [itemId]: entry } }`.
- `app/tools/audio/fixtures/with-audio.json` — real ffprobe output for a NASA AAC clip.
- `app/tools/audio/fixtures/video-only.json` — real ffprobe output for a video-only MP4 built with ffmpeg.
- `app/tools/audio/fixtures/error-stderr.txt` — real ffprobe output for an unreachable host (exit 1, stderr plus a truncated JSON fragment).
- `app/src/core/__tests__/audioProbe.test.ts` — 15 tests: parser (audio, video-only, error, empty, missing
  streams array, empty streams array, video-first, non-numeric sample rate), `selectItems`, `summariseProbe`.
- `app/data/audio/probe-results.json` — committed output of the live `--limit 50` run, 14,667 bytes (limit 2 MB).

## Commands run and results

All from `C:/Dev/fg-wt/wp03/app`.

```
npm ci
  -> exit 0

npm run typecheck
  > frontier-go@4.4.2 typecheck
  > tsc --noEmit
  -> exit 0

npm run lint
  > frontier-go@4.4.2 lint
  > eslint .
  -> exit 0

npm test
  Test Files  24 passed (24)
       Tests  349 passed (349)
  -> exit 0
```

Live probe (the required run):

```
npx tsx tools/audio/probe.ts --limit 50
ffprobe version 9.0.2-full_build-www.gyan.dev Copyright (c) 2007-2026 the FFmpeg developers
probing 50 of 7175 items (order round-robin, concurrency 4, timeout 20000 ms)
...
wrote 50 results to ...\app\data\audio\probe-results.json (14667 bytes)

provider                probed  present  absent   error
nasa                        17       17       0       0
noaa_ocean_exploration      17       17       0       0
nps                         16       16       0       0
total                       50       50       0       0
```

Additional exploratory run, written to a scratch path and not committed:

```
npx tsx tools/audio/probe.ts --limit 200 --out C:/tmp/audio-200.json

provider                probed  present  absent   error
nasa                        67       66       1       0
noaa_ocean_exploration      67       67       0       0
nps                         66       66       0       0
total                      200      199       1       0
```

The one absent item was `nasa:ARC-20130816-AAV3521-Drone-Returns-After-Studying-Atlantic-Storms`, recorded
as `{"checkedAt":"2026-12-05T20:02:06.937Z","method":"ffprobe","present":false}`. This exercises the
video-only path against live catalog data, not only against a fixture.

Other paths exercised:

- `--providers nps --limit 10` -> probed 10, all NPS, exit 0 (argument parsing and filter verified).
- No ffprobe on PATH (ran node with a PATH containing only the Node install dir):
  printed the ffmpeg download URL and exited 3.
- `--limit 0` -> `audio probe: --limit must be an integer >= 1`, exit 2.

## Verified facts with URLs

- `ffprobe` is part of ffmpeg; the download page is https://ffmpeg.org/download.html (fetched 2026-12-05).
- `-rw_timeout` is a generic protocol option: "Maximum time to wait for (network) read/write operations to
  complete, in microseconds" — https://ffmpeg.org/ffmpeg-protocols.html (fetched 2026-12-05).
- `ffprobe -version` on this machine reports `ffprobe version 9.0.2-full_build-www.gyan.dev`.
- Probing a remote MP4 with `-show_streams` took 0.5-1.0 s per item here and does not download the media;
  it reads container headers via HTTP range requests (observed: 50 items in 8.2 s at concurrency 4).

## UNVERIFIED items

- Behavior against HLS (`stream.type: 'hls'`) stream URLs. The shipped catalog contains only `mp4` items
  today (checked: every item has `stream.type === 'mp4'`), so this path is implemented but untested against
  a real manifest.
- Probing through a corporate proxy that refuses HTTP range requests; ffprobe would fall back to a full GET,
  which this tool cannot prevent. Not tested in this sandbox.
- The results of any run beyond the committed 50 (the 200-item sample) are not committed and can drift.

## Open questions

- The media field is exactly the three fields specified (`present`, `checkedAt`, `method`). The results file
  also records `codec`, `channels`, `channelLayout`, `sampleRate`, `bitRate` for the reviewer's benefit; if
  those should survive into the catalog item, the type needs two optional fields or the reviewer maps only
  the three. Stated here rather than widening the approved type change.
- Whether a re-probe should be re-run on a schedule or only when the catalog changes; the tool is idempotent
  per item but writes the whole file for the selected sample, so a full-catalog re-probe would need to merge
  into an existing results file (not implemented, not requested).

## Suggested diffs to forbidden files

None. No change is needed to `app/package.json`, `app/package-lock.json`, `app/src/providers/index.ts`,
`app/public/catalog/` or `.github/workflows/` for this work package. Wiring the results into the eligibility
or quality scorer is the reviewer's step and was deliberately not started.
