import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NATIVE_DISTRIBUTABLE, buildGateRules, serializeGateRules } from '../native/gateRules';
import { rightsAreClear, type RightsClassification } from '../types/rights';

const RULES = path.resolve(__dirname, '../../../../native/AtlasKit/Sources/FrontierCore/Resources/gate-rules.json');

describe('native gate rules', () => {
  it('the committed JSON is exactly what the TypeScript gates export', () => {
    // If this fails, run: npx tsx tools/native/export.ts --rules
    expect(fs.readFileSync(RULES, 'utf8')).toBe(serializeGateRules());
  });

  it('the distributable list matches what rightsAreClear actually accepts', () => {
    const all: RightsClassification[] = [
      'public_domain', 'government_work', 'cc0', 'cc_by', 'cc_by_sa', 'commercial_license', 'unknown',
    ];
    const accepted = all.filter((classification) => rightsAreClear({
      classification, commercialUseAllowed: true, attributionRequired: false,
    }));
    expect(accepted).toEqual([...NATIVE_DISTRIBUTABLE]);
  });

  it('carries every family list and a label for every subject', () => {
    const rules = buildGateRules();
    expect(rules.family.blockTerms).toContain('execution');
    expect(rules.family.reviewTerms).toContain('suicide');
    expect(rules.family.placeGuards).toContain('kill devil hills');
    expect(Object.keys(rules.subjectLabels)).toContain('deep_sea');
    expect(rules.safetyBlockingFlags).toContain('uncertainRights');
  });
});
