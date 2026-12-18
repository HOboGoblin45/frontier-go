/**
 * Exports for the native Apple TV app.
 *
 *   npx tsx tools/native/export.ts --rules
 *       rewrite native/AtlasKit/Sources/FrontierCore/Resources/gate-rules.json
 *
 *   npx tsx tools/native/export.ts --verdicts <out.json> [--catalog <file>]
 *       write the TypeScript eligibility verdict for every item in the shipped
 *       catalog, for the Swift parity test (FRONTIER_TS_VERDICTS)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateEligibility } from '../../src/core/catalog/eligibility';
import { serializeGateRules } from '../../src/core/native/gateRules';
import type { FrontierMediaItem } from '../../src/core/types/media';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '../..');
const REPO = path.resolve(APP, '..');
export const RULES_PATH = path.join(REPO, 'native/AtlasKit/Sources/FrontierCore/Resources/gate-rules.json');
const DEFAULT_CATALOG = path.join(APP, 'public/catalog/frontier-catalog.json');

function main(argv: string[]): void {
  let wrote = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--rules') {
      fs.mkdirSync(path.dirname(RULES_PATH), { recursive: true });
      fs.writeFileSync(RULES_PATH, serializeGateRules());
      console.log(`wrote ${path.relative(REPO, RULES_PATH)}`);
      wrote = true;
    } else if (a === '--verdicts') {
      const out = argv[++i];
      if (!out) throw new Error('--verdicts needs an output path');
      const ci = argv.indexOf('--catalog');
      const catalogPath = ci >= 0 && argv[ci + 1] ? argv[ci + 1] : DEFAULT_CATALOG;
      const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as { items: FrontierMediaItem[] };
      const verdicts: Record<string, { eligible: boolean; reasons: string[] }> = {};
      for (const item of catalog.items) verdicts[item.id] = evaluateEligibility(item);
      fs.writeFileSync(out, JSON.stringify({ catalog: path.resolve(catalogPath), count: catalog.items.length, verdicts }));
      const eligible = Object.values(verdicts).filter((v) => v.eligible).length;
      console.log(`wrote ${catalog.items.length} verdicts (${eligible} eligible) to ${out}`);
      wrote = true;
    } else if (a === '--catalog') {
      i++;
    } else {
      throw new Error(`unknown argument ${a}`);
    }
  }
  if (!wrote) throw new Error('nothing to do: pass --rules and/or --verdicts <out>');
}

main(process.argv.slice(2));
