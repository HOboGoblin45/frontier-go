#!/usr/bin/env tsx
/**
 * Audio-presence probe over the shipped catalog.
 *
 *   npx tsx tools/audio/probe.ts --limit 50
 *   npx tsx tools/audio/probe.ts --limit 20 --providers nps,noaa_ocean_exploration
 *   npx tsx tools/audio/probe.ts --limit 200 --order catalog --concurrency 4
 *
 * Reads `public/catalog/frontier-catalog.json` (never writes it), asks ffprobe
 * whether each stream carries an audio track, and writes
 * `data/audio/probe-results.json` keyed by item id. ffprobe reads container
 * metadata over HTTP range requests; the media itself is not downloaded.
 *
 * ffprobe must be on PATH (https://ffmpeg.org/download.html). If it is not,
 * this exits 3 with a message rather than guessing.
 *
 * Exit codes: 0 run completed (probe failures are counted in the summary),
 * 2 bad arguments or unreadable catalog, 3 ffprobe missing.
 */
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FrontierCatalog, FrontierMediaItem, MediaProvider } from '../../src/core/types/media';
import { FfprobeParseError, parseFfprobeStreams } from './ffprobe';
import {
  selectItems,
  summariseProbe,
  type AudioProbeEntry,
  type AudioProbeSummary,
  type SelectOrder,
} from './select';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(HERE, '../..');
const DEFAULT_CATALOG = resolve(APP_ROOT, 'public/catalog/frontier-catalog.json');
const DEFAULT_OUT = resolve(APP_ROOT, 'data/audio/probe-results.json');
const DEFAULT_TIMEOUT_MS = 20_000;

/** Repo-relative where possible, so a committed results file is not machine-specific. */
function displayPath(path: string): string {
  const rel = relative(APP_ROOT, path);
  return rel && !rel.startsWith('..') ? rel.split('\\').join('/') : path;
}

const KNOWN_PROVIDERS: ReadonlyArray<MediaProvider> = [
  'noaa_ocean_exploration', 'nasa', 'nps', 'usgs', 'dvids', 'loc', 'archives',
];

interface Options {
  catalogPath: string;
  outPath: string;
  limit: number;
  offset: number;
  order: SelectOrder;
  providers?: MediaProvider[];
  concurrency: number;
  timeoutMs: number;
}

function usage(message: string): never {
  console.error(`audio probe: ${message}`);
  console.error(
    'usage: npx tsx tools/audio/probe.ts [--limit N] [--offset N] [--providers a,b] '
    + '[--order round-robin|catalog] [--concurrency N] [--timeout-ms N] [--catalog PATH] [--out PATH]',
  );
  process.exit(2);
}

function argValue(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx < 0) return undefined;
  const value = process.argv[idx + 1];
  if (!value || value.startsWith('--')) usage(`--${name} needs a value`);
  return value;
}

function intArg(name: string, fallback: number, min: number): number {
  const raw = argValue(name);
  if (raw === undefined) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < min) usage(`--${name} must be an integer >= ${min}`);
  return value;
}

function parseOptions(): Options {
  const orderRaw = argValue('order') ?? 'round-robin';
  if (orderRaw !== 'round-robin' && orderRaw !== 'catalog') {
    usage('--order must be round-robin or catalog');
  }

  let providers: MediaProvider[] | undefined;
  const providersRaw = argValue('providers');
  if (providersRaw) {
    providers = providersRaw.split(',').map((p) => p.trim()).filter(Boolean).map((p) => {
      if (!(KNOWN_PROVIDERS as ReadonlyArray<string>).includes(p)) {
        usage(`unknown provider "${p}" (known: ${KNOWN_PROVIDERS.join(', ')})`);
      }
      return p as MediaProvider;
    });
  }

  return {
    catalogPath: resolve(argValue('catalog') ?? DEFAULT_CATALOG),
    outPath: resolve(argValue('out') ?? DEFAULT_OUT),
    limit: intArg('limit', 50, 1),
    offset: intArg('offset', 0, 0),
    order: orderRaw,
    providers,
    concurrency: intArg('concurrency', 4, 1),
    timeoutMs: intArg('timeout-ms', DEFAULT_TIMEOUT_MS, 1000),
  };
}

interface RawRun {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

function runFfprobe(args: string[], timeoutMs: number): Promise<RawRun> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn('ffprobe', args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      if (stdout.length < 4 * 1024 * 1024) stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      if (stderr.length < 8 * 1024) stderr += chunk;
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({ code, stdout, stderr, timedOut });
    });
  });
}

function firstLine(text: string): string {
  const line = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
  return line ? line.slice(0, 300) : '';
}

async function ffprobeVersion(): Promise<string | undefined> {
  try {
    const run = await runFfprobe(['-version'], 15_000);
    if (run.code !== 0) return undefined;
    return firstLine(run.stdout) || 'ffprobe';
  } catch {
    return undefined;
  }
}

async function probeItem(item: FrontierMediaItem, timeoutMs: number): Promise<AudioProbeEntry> {
  const checkedAt = new Date().toISOString();
  const base = { checkedAt, method: 'ffprobe' as const };
  const args = [
    '-v', 'error',
    '-print_format', 'json',
    '-show_streams',
    // ffmpeg's own network read timeout, in microseconds. The process kill
    // below is the backstop for protocols that ignore it.
    '-rw_timeout', String(timeoutMs * 1000),
    item.stream.url,
  ];

  let run: RawRun;
  try {
    run = await runFfprobe(args, timeoutMs + 2_000);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ...base, present: null, error: `could not start ffprobe: ${message}` };
  }

  if (run.timedOut) {
    return { ...base, present: null, error: `timed out after ${timeoutMs} ms` };
  }
  if (run.code !== 0) {
    const detail = firstLine(run.stderr) || `ffprobe exited with code ${run.code ?? 'null'}`;
    return { ...base, present: null, error: detail };
  }

  try {
    const summary = parseFfprobeStreams(run.stdout);
    if (!summary.present) return { ...base, present: false };
    return {
      ...base,
      present: true,
      codec: summary.codec,
      channels: summary.channels,
      channelLayout: summary.channelLayout,
      sampleRate: summary.sampleRate,
      bitRate: summary.bitRate,
    };
  } catch (error) {
    const detail = error instanceof FfprobeParseError ? error.message : String(error);
    return { ...base, present: null, error: detail };
  }
}

function statusLabel(entry: AudioProbeEntry): string {
  if (entry.present === true) return 'present';
  if (entry.present === false) return 'absent ';
  return 'error  ';
}

function detailLabel(entry: AudioProbeEntry): string {
  if (entry.present === true) {
    const quality = [entry.codec ?? 'unknown codec'];
    if (entry.channels) quality.push(`${entry.channels}ch`);
    return quality.join(' ');
  }
  return entry.error ?? '';
}

function printSummary(summary: AudioProbeSummary): void {
  const rows = Object.entries(summary.byProvider).sort(([a], [b]) => a.localeCompare(b));
  const width = Math.max(8, ...rows.map(([provider]) => provider.length), 'provider'.length);
  console.log('');
  console.log(`${'provider'.padEnd(width)}  probed  present  absent   error`);
  for (const [provider, counts] of rows) {
    console.log(
      `${provider.padEnd(width)}  ${String(counts.probed).padStart(6)}  ${String(counts.present).padStart(7)}`
      + `  ${String(counts.absent).padStart(6)}  ${String(counts.error).padStart(6)}`,
    );
  }
  console.log(
    `${'total'.padEnd(width)}  ${String(summary.probed).padStart(6)}  ${String(summary.present).padStart(7)}`
    + `  ${String(summary.absent).padStart(6)}  ${String(summary.error).padStart(6)}`,
  );
}

async function mapWithConcurrency<T, R>(
  values: T[],
  concurrency: number,
  work: (value: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(values.length);
  let next = 0;
  async function worker(): Promise<void> {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= values.length) return;
      results[index] = await work(values[index], index);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, values.length) }, worker);
  await Promise.all(workers);
  return results;
}

async function main(): Promise<void> {
  const options = parseOptions();

  const version = await ffprobeVersion();
  if (!version) {
    console.error(
      'ffprobe was not found on PATH (or did not run). ffprobe ships with ffmpeg:\n'
      + '  https://ffmpeg.org/download.html\n'
      + 'Install it, reopen the shell so PATH picks it up, then run this again.',
    );
    process.exit(3);
  }

  let catalog: FrontierCatalog;
  try {
    catalog = JSON.parse(await readFile(options.catalogPath, 'utf8')) as FrontierCatalog;
  } catch (error) {
    console.error(`audio probe: cannot read catalog at ${options.catalogPath}: ${String(error)}`);
    process.exit(2);
  }
  if (!Array.isArray(catalog.items)) {
    console.error(`audio probe: ${options.catalogPath} has no items array`);
    process.exit(2);
  }

  const selected = selectItems(catalog.items, {
    limit: options.limit,
    offset: options.offset,
    providers: options.providers,
    order: options.order,
  });
  if (selected.length === 0) {
    console.error('audio probe: no items matched the selection');
    process.exit(2);
  }

  console.log(`${version}`);
  console.log(
    `probing ${selected.length} of ${catalog.items.length} items `
    + `(order ${options.order}, concurrency ${options.concurrency}, timeout ${options.timeoutMs} ms)`,
  );

  let done = 0;
  const results = await mapWithConcurrency(selected, options.concurrency, async (item) => {
    const entry = await probeItem(item, options.timeoutMs);
    done += 1;
    const label = statusLabel(entry);
    const detail = detailLabel(entry);
    console.log(
      `[${String(done).padStart(String(selected.length).length)}/${selected.length}] ${label} `
      + `${item.provider.padEnd(22)} ${item.id}${detail ? `  ${detail}` : ''}`,
    );
    return [item.id, entry] as const;
  });

  const resultMap: Record<string, AudioProbeEntry> = {};
  for (const [id, entry] of results) resultMap[id] = entry;
  const summary = summariseProbe(selected, resultMap);

  const payload = {
    generatedAt: new Date().toISOString(),
    catalog: {
      path: displayPath(options.catalogPath),
      generatedAt: catalog.generatedAt,
      itemCount: catalog.items.length,
    },
    probe: {
      tool: 'ffprobe',
      version,
      timeoutMs: options.timeoutMs,
      order: options.order,
      limit: options.limit,
      offset: options.offset,
      providers: options.providers ?? null,
    },
    summary,
    results: resultMap,
  };

  await mkdir(dirname(options.outPath), { recursive: true });
  const json = `${JSON.stringify(payload, null, 2)}\n`;
  await writeFile(options.outPath, json, 'utf8');
  console.log(`\nwrote ${Object.keys(resultMap).length} results to ${options.outPath} (${json.length} bytes)`);
  printSummary(summary);
}

main().catch((error: unknown) => {
  console.error(`audio probe failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  process.exit(1);
});
