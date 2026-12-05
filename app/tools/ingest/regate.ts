/**
 * Re-run the production eligibility gate over the committed catalog, without
 * re-ingesting, and write the family-review queue beside it.
 *
 *   npx tsx tools/ingest/regate.ts
 *
 * Eligibility (rights, safety, family review, stream checks) runs in the
 * pipeline and again on the client. When a gate changes, the shipped file can
 * hold items the client would now refuse; this brings it in line in seconds.
 * The scheduled ingest would do the same on its next run. Nothing is added:
 * items are only ever removed, and the stats are recounted from what is left.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FrontierCatalog } from '../../src/core/types/media';
import { evaluateEligibility } from '../../src/core/catalog/eligibility';
import { reviewQueue } from '../../src/core/catalog/family';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, '../../public/catalog');
const FILE = path.join(DIR, 'frontier-catalog.json');
const META = path.join(DIR, 'catalog-meta.json');
const QUEUE = path.resolve(HERE, '../../../docs/review/family-queue.json');

const catalog = JSON.parse(fs.readFileSync(FILE, 'utf8')) as FrontierCatalog;
const before = catalog.items.length;
const queue = reviewQueue(catalog.items);
catalog.items = catalog.items.filter((item) => evaluateEligibility(item).eligible);

const s = catalog.stats;
s.published = catalog.items.length;
s.byProvider = {};
s.byChannel = {};
for (const i of catalog.items) {
  s.byProvider[i.provider] = (s.byProvider[i.provider] || 0) + 1;
  s.byChannel[i.channel] = (s.byChannel[i.channel] || 0) + 1;
}

fs.writeFileSync(FILE, `${JSON.stringify(catalog)}\n`);
fs.writeFileSync(
  META,
  `${JSON.stringify({ version: catalog.version, generatedAt: catalog.generatedAt, stats: catalog.stats }, null, 2)}\n`,
);
fs.mkdirSync(path.dirname(QUEUE), { recursive: true });
fs.writeFileSync(QUEUE, `${JSON.stringify({ generatedFrom: catalog.generatedAt, count: queue.length, items: queue }, null, 2)}\n`);
console.log(`${before - catalog.items.length} of ${before} items removed; ${catalog.items.length} published`);
console.log(`family review queue: ${queue.length} items -> ${path.relative(process.cwd(), QUEUE)}`);
