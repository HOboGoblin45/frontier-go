import { FAMILY_BLOCK_TERMS, FAMILY_PLACE_GUARDS, FAMILY_REVIEW_TERMS } from '../catalog/family';
import {
  MAX_DURATION_SECONDS,
  MIN_DURATION_SECONDS,
  MIN_HEIGHT,
  MIN_WIDTH,
} from '../catalog/eligibility';
import { BLOCKING_FLAGS } from '../types/safety';
import { SUBJECT_LABELS } from '../types/subjects';

/**
 * The data half of the client gates, exported for the native Apple TV app.
 *
 * The rule is that eligibility runs twice, in the pipeline and again on the
 * client, with no second opinion anywhere. The Apple TV app is a client that
 * is not TypeScript, so it cannot import eligibility.ts. Instead the word
 * lists and thresholds below are written to
 * native/AtlasKit/Sources/FrontierCore/Resources/gate-rules.json, the Swift
 * port reads that file, and two tests keep the halves together:
 *
 *   - gateRules.test.ts fails when the committed JSON differs from this
 *     function's output (a word was added here and the export not re-run);
 *   - the Swift parity test runs both gates over the whole shipped catalog on
 *     every native CI run and fails on the first item they disagree about.
 *
 * Regenerate with `npx tsx tools/native/export.ts --rules`.
 */
export interface NativeGateRules {
  version: 1;
  family: {
    blockTerms: string[];
    reviewTerms: string[];
    placeGuards: string[];
  };
  subjectLabels: Record<string, string>;
  safetyBlockingFlags: string[];
  eligibility: {
    minDurationSeconds: number;
    maxDurationSeconds: number;
    minWidth: number;
    minHeight: number;
  };
  rights: {
    distributable: string[];
  };
}

/** Mirrors DISTRIBUTABLE in core/types/rights.ts; the rights test pins it. */
export const NATIVE_DISTRIBUTABLE = [
  'public_domain',
  'government_work',
  'cc0',
  'cc_by',
  'cc_by_sa',
  'commercial_license',
] as const;

export function buildGateRules(): NativeGateRules {
  return {
    version: 1,
    family: {
      blockTerms: [...FAMILY_BLOCK_TERMS],
      reviewTerms: [...FAMILY_REVIEW_TERMS],
      placeGuards: [...FAMILY_PLACE_GUARDS],
    },
    subjectLabels: { ...SUBJECT_LABELS },
    safetyBlockingFlags: [...BLOCKING_FLAGS],
    eligibility: {
      minDurationSeconds: MIN_DURATION_SECONDS,
      maxDurationSeconds: MAX_DURATION_SECONDS,
      minWidth: MIN_WIDTH,
      minHeight: MIN_HEIGHT,
    },
    rights: { distributable: [...NATIVE_DISTRIBUTABLE] },
  };
}

/** The exact bytes written to disk, so the drift test compares like with like. */
export function serializeGateRules(rules: NativeGateRules = buildGateRules()): string {
  return `${JSON.stringify(rules, null, 2)}\n`;
}
