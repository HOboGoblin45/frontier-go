/**
 * Live dry run for the NARA adapter. Writes a report to stdout; changes nothing.
 *
 *   cd app
 *   npx tsx src/providers/nara/dry-run.ts
 *
 * Environment:
 *   NARA_API_KEY   read-only Catalog API key (Catalog_API@nara.gov). Required
 *                  for the documented endpoint.
 *   NARA_API_BASE  base URL override. The documented base needs a key; the
 *                  catalog's own UI endpoint,
 *                  https://catalog.archives.gov/proxy/records/search
 *                  answers the same JSON without one, but it is undocumented
 *                  and must not be relied on for the shipped ingest.
 */

import { naraAdapter, NARA_QUERIES, NARA_API_BASE, recordFacts } from './adapter';
import { naraRights, type NaraRightsReason } from './rights';
import type { FrontierMediaItem } from '../../core/types/media';
import { rightsAreClear } from '../../core/types/rights';
import { safetyIsClear } from '../../core/types/safety';
import { evaluateEligibility } from '../../core/catalog/eligibility';

/** stdout only: this is a CLI report, not app code. */
function say(line = ''): void {
  process.stdout.write(`${line}\n`);
}

async function run(): Promise<void> {
  const key = process.env.NARA_API_KEY || '';
  const base = process.env.NARA_API_BASE || NARA_API_BASE;
  say(`NARA dry run · ${NARA_QUERIES.length} queries · key ${key ? 'present' : 'ABSENT'}`);
  say(`endpoint: ${base}`);

  const raws = await naraAdapter.fetchItems({
    limit: Number(process.env.NARA_LIMIT || 400),
    logger: { info: (m) => say(`  ${m}`), warn: (m) => say(`  WARN ${m}`) },
  });

  const rejected: Record<string, number> = {};
  const passed: FrontierMediaItem[] = [];
  const eligibility: Record<string, number> = {};
  let normalized = 0;
  let notNormalized = 0;
  let eligible = 0;

  for (const raw of raws) {
    const item = naraAdapter.normalize(raw);
    if (!item) { notNormalized += 1; continue; }
    normalized += 1;
    const result = evaluateEligibility(item);
    for (const reason of result.reasons) eligibility[reason] = (eligibility[reason] || 0) + 1;
    if (result.eligible) eligible += 1;
    // The reason code comes from the same gate normalize used.
    const verdict = naraRights(recordFacts(raw.record), raw.fetchedAt);
    if (rightsAreClear(item.rights) && !verdict.reason) passed.push(item);
    else {
      const reason: NaraRightsReason | 'not-clear' = verdict.reason || 'not-clear';
      rejected[reason] = (rejected[reason] || 0) + 1;
    }
  }

  say();
  say(`items fetched        ${raws.length}`);
  say(`normalized           ${normalized}`);
  say(`dropped in normalize ${notNormalized}`);
  say();
  say(`rights passed        ${passed.length}`);
  const publishable = passed.filter((i) => safetyIsClear(i.safety));
  say(`safety clear         ${publishable.length} of the rights-passed items`);
  say(`production eligible  ${eligible} (needs a runtime and artwork the catalog does not publish)`);
  say('rejected by reason');
  for (const [reason, n] of Object.entries(rejected).sort((a, b) => b[1] - a[1])) {
    say(`  ${reason.padEnd(36)} ${n}`);
  }

  say('eligibility blockers across normalized items');
  for (const [reason, n] of Object.entries(eligibility).sort((a, b) => b[1] - a[1])) {
    say(`  ${reason.padEnd(36)} ${n}`);
  }

  const agencies: Record<string, number> = {};
  for (const item of publishable) {
    const by = item.subtitle || item.source.organization;
    agencies[by] = (agencies[by] || 0) + 1;
  }
  say();
  say(`publishable ${publishable.length} record(s) across ${Object.keys(agencies).length} series/year labels`);

  say();
  say('sample passed titles (rights and safety clear, evenly spaced)');
  const step = Math.max(1, Math.floor(publishable.length / 10));
  for (let i = 0; i < publishable.length && i / step < 10; i += step) {
    const item = publishable[i];
    say(`  ${item.title}`);
    say(`    ${item.stream.url}`);
    say(`    ${item.source.assetUrl} · ${item.location?.displayName || item.location?.accuracy} · ${item.rights.classification} · ${item.environment}`);
  }
}

void run();
