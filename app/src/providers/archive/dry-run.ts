/* eslint-disable no-console -- this script's whole output is its deliverable */
/**
 * Live dry run for the Internet Archive adapter: no catalog is written, nothing
 * is registered, no media is downloaded.
 *
 *   cd app
 *   npx tsx src/providers/archive/dry-run.ts
 *   SAMPLES=5 HYDRATE=30 npx tsx src/providers/archive/dry-run.ts
 *
 * For each collection:
 *
 *   1. enumerates every film item with the scraping API and runs the rights
 *      gate over the whole set: fetched / passed by ground / rejected by reason
 *   2. hydrates a deterministic stride of the cleared items (metadata + the
 *      derivative choice) and reports the funnel: no MP4, outside the product's
 *      duration window, rejected by resolution, eligible
 *   3. prints the first SAMPLES items that normalise and pass production
 *      eligibility, with the licence URL exactly as archive.org returned it,
 *      the derivative, its size and duration, subjects, tags and the location
 *      record (which must carry no coordinates)
 *
 * The numbers in docs/handoff/WP06-REPORT.md are this script's output.
 */
import { InternetArchiveAdapter, parseRuntime, resolveArchiveStream } from './adapter';
import type { ArchiveSearchDoc } from './adapter';
import { ARCHIVE_COLLECTION_LABELS, ARCHIVE_RIGHTS_BASIS, classifyArchiveRights } from './rights';
import type { ArchiveCollection, ArchiveRightsReason } from './rights';
import { evaluateEligibility, MAX_DURATION_SECONDS } from '../../core/catalog/eligibility';
import type { FrontierMediaItem } from '../../core/types/media';

const SAMPLES = Number(process.env.SAMPLES ?? 10);
const HYDRATE = Number(process.env.HYDRATE ?? 60);
const PASSING: ReadonlyArray<ArchiveRightsReason> = [
  'cc0', 'public_domain_mark', 'public_domain_certification', 'rights_text_public_domain',
];

function pct(n: number, total: number): string {
  return total ? `${((n / total) * 100).toFixed(1)}%` : '0.0%';
}

interface Hydrated {
  doc: ArchiveSearchDoc;
  item: FrontierMediaItem | null;
  stream: ReturnType<typeof resolveArchiveStream>;
  failure: 'metadata' | 'no-mp4' | null;
}

async function hydrate(adapter: InternetArchiveAdapter, collection: ArchiveCollection, doc: ArchiveSearchDoc): Promise<Hydrated> {
  const identifier = String(doc.identifier);
  const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`);
  if (!res.ok) return { doc, item: null, stream: null, failure: 'metadata' };
  const meta = await res.json();
  const stream = resolveArchiveStream(meta, identifier);
  const item = adapter.normalize({
    identifier, collection, doc, meta, stream, decision: classifyArchiveRights(doc), fetchedAt: new Date().toISOString(),
  });
  return { doc, item, stream, failure: stream ? null : 'no-mp4' };
}

async function run(collection: ArchiveCollection): Promise<void> {
  const adapter = new InternetArchiveAdapter(collection);
  console.log(`\n=== ${ARCHIVE_COLLECTION_LABELS[collection]} (collection:${collection}) ===`);

  const docs = await adapter.enumerate(fetch, console);
  console.log(`fetched                          ${docs.length}`);

  const byReason = new Map<ArchiveRightsReason, number>();
  const cleared: ArchiveSearchDoc[] = [];
  for (const doc of docs) {
    const d = classifyArchiveRights(doc);
    byReason.set(d.reason, (byReason.get(d.reason) ?? 0) + 1);
    if (d.cleared) cleared.push(doc);
  }
  console.log(`rights passed                    ${cleared.length} (${pct(cleared.length, docs.length)})`);
  for (const [reason, count] of [...byReason.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${(PASSING.includes(reason) ? 'passed' : 'rejected').padEnd(8)} ${String(count).padStart(6)}  ${ARCHIVE_RIGHTS_BASIS[reason]}`);
  }

  // The item record often declares a runtime before any metadata is fetched,
  // which is enough to see how much of the collection fits the product window.
  const declared = { over25min: 0, within: 0, none: 0 };
  for (const doc of cleared) {
    const d = parseRuntime(doc.runtime);
    if (d === undefined) declared.none += 1;
    else if (d > MAX_DURATION_SECONDS) declared.over25min += 1;
    else declared.within += 1;
  }
  console.log(`declared runtime, over 25min     ${declared.over25min} (${pct(declared.over25min, cleared.length)})`);
  console.log(`declared runtime, inside window  ${declared.within} (${pct(declared.within, cleared.length)})`);
  console.log(`no runtime declared              ${declared.none} (${pct(declared.none, cleared.length)})`);

  const stride = Math.max(1, Math.floor(cleared.length / HYDRATE));
  const picks: ArchiveSearchDoc[] = [];
  for (let i = 0; i < cleared.length && picks.length < HYDRATE; i += stride) picks.push(cleared[i]);

  const funnel = {
    sampled: picks.length,
    metadataFailed: 0,
    noMp4: 0,
    tooLongOrShort: 0,
    ineligible: {} as Record<string, number>,
    eligible: 0,
  };
  const good: Hydrated[] = [];
  for (const doc of picks) {
    const h = await hydrate(adapter, collection, doc);
    if (h.failure === 'metadata') { funnel.metadataFailed += 1; continue; }
    if (h.failure === 'no-mp4') { funnel.noMp4 += 1; continue; }
    if (!h.item) { funnel.tooLongOrShort += 1; continue; }
    const e = evaluateEligibility(h.item);
    if (e.eligible) {
      funnel.eligible += 1;
      if (good.length < SAMPLES) good.push(h);
    } else {
      for (const r of e.reasons) funnel.ineligible[r] = (funnel.ineligible[r] ?? 0) + 1;
    }
  }

  console.log(`\nhydrated ${funnel.sampled} cleared items (stride ${stride}):`);
  console.log(`  metadata failed              ${funnel.metadataFailed}`);
  console.log(`  no MP4 derivative            ${funnel.noMp4}`);
  console.log(`  outside the 8s-25min window  ${funnel.tooLongOrShort}`);
  for (const [reason, count] of Object.entries(funnel.ineligible)) console.log(`  ${reason.padEnd(28)} ${count}`);
  console.log(`  eligible for production      ${funnel.eligible} (${pct(funnel.eligible, funnel.sampled)})`);

  console.log(`\n${good.length} eligible sample items; licence URL exactly as archive.org returned it`);
  for (const [index, h] of good.entries()) {
    const identifier = String(h.doc.identifier);
    const decision = classifyArchiveRights(h.doc);
    const item = h.item!;
    const stream = h.stream!;
    const licence = decision.licenseUrl
      ? `"${decision.licenseUrl}"`
      : `(none - cleared on rights text "${decision.evidence}")`;
    const size = stream.bytes ? `${(stream.bytes / 1024 / 1024).toFixed(1)} MB` : 'size unknown';
    const dims = stream.width && stream.height ? `${stream.width}x${stream.height}` : 'dimensions unknown';
    console.log(`\n  ${index + 1}. ${identifier}  ${item.title}`);
    console.log(`     licence    ${licence}`);
    console.log(`     basis      ${ARCHIVE_RIGHTS_BASIS[decision.reason]}   rightsAreClear=true`);
    console.log(`     derivative ${stream.url}`);
    console.log(`                ${dims}  ${size}  ${Math.round(stream.durationSeconds ?? 0)}s`);
    console.log(`     subjects   [${(item.subjects ?? []).join(',')}]   environment=${item.environment}`);
    console.log(`     tags       [${item.tags.slice(0, 8).join(' | ')}]`);
    console.log(`     location   type=${item.location?.type} accuracy=${item.location?.accuracy} lat=${String(item.location?.latitude)} lon=${String(item.location?.longitude)}`);
    if (item.rights.classification !== decision.classification) console.log('     !! rights classification drift');
  }
}

for (const collection of ['prelinger', 'usgovfilms'] as ArchiveCollection[]) {
  await run(collection);
}
