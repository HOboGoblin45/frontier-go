import type { FrontierRightsMetadata } from '../../core/types/rights';
import type { FrontierSafetyMetadata } from '../../core/types/safety';
import { SAFE_DEFAULTS } from '../../core/types/safety';

/**
 * National Archives and Records Administration (NARA), Catalog API.
 *
 * NARA's own statements, both checked 2026-12-05:
 *
 * - https://www.archives.gov/faqs: "In general, all government records are in
 *   the public domain and may be freely used." and "The vast majority of the
 *   digital images in the National Archives Catalog are in the public domain
 *   ... For the few images that remain copyrighted, please read the
 *   instructions noted in the 'Use Restriction(s)' field of each catalog
 *   record."
 * - https://www.archives.gov/research/catalog/lcdrg/elements/use-restriction-status:
 *   "Unrestricted" means "there are no copyright, donor, or other use
 *   restrictions on the archival materials"; "Undetermined" means it is
 *   unknown whether any exist.
 *
 * "The vast majority" is not every record, so this gate does not rest on it.
 * A record passes only when its own fields support one of two grounds:
 *
 * 1. Use Restriction Status is "Unrestricted", the record is a U.S. federal
 *    agency's own work (the creator on its series/record group is a federal
 *    body), and the record carries no Specific Use Restriction and no note
 *    that keeps a restriction alive. Federal authorship means no U.S.
 *    copyright (17 U.S.C. 105).
 * 2. The record's Use Restriction Note marks the material public domain
 *    outright - not "likely", not "portions", not "may be" - with status
 *    "Unrestricted" and no Specific Use Restriction. Several NARA notes read
 *    "All rights were conveyed to the U.S. Government on ..., however
 *    proprietary rights ... may exist": those are rejections, and the note
 *    matcher below refuses anything carrying such a qualification.
 *
 * Everything else is rejected with a reason code: "Restricted - Fully",
 * "Restricted - Partly", "Restricted - Possibly", "Undetermined", a Specific
 * Use Restriction (Copyright, Public Law 101-246, donor), an access
 * restriction, or a creator that is not a federal agency (Time, Inc., Ford
 * Motor Company, CBS News, ...).
 */

export const NARA_ORGANIZATION = 'National Archives and Records Administration';
export const NARA_RIGHTS_URL = 'https://www.archives.gov/research/catalog/lcdrg/elements/use-restriction-status';
export const NARA_TERMS_URL = 'https://www.archives.gov/faqs';
export const NARA_CREDIT = 'National Archives and Records Administration';

export interface NaraUseRestriction {
  status?: string;
  specificUseRestrictions?: string[];
  note?: string;
}

export interface NaraRecordFacts {
  useRestriction?: NaraUseRestriction;
  accessRestriction?: { status?: string };
  /** Creator headings from the record's series / record group ancestors. */
  creators?: string[];
}

/** A US federal body. Matched against the head of a creator heading. */
const FEDERAL_HEAD = /^(department of |department of the |office of |office for |bureau of |united states |u\.s\. |u\. s\. |national archives|national aeronautics|national park service|national oceanic|national science foundation|federal |tennessee valley authority|atomic energy commission|works progress administration|farm security administration|rural electrification administration|soil conservation service|forest service|government printing office|library of congress|congress of the united states|armed forces|air force|army|navy|marine corps|coast guard|signal corps|corps of engineers|smithsonian institution)/i;

/**
 * A creator that is a company, studio, network, foundation or school is not a
 * federal agency, whatever else its heading says. "National Broadcasting
 * Company" must not pass on the word "National".
 */
const NOT_FEDERAL = /(\binc\b|\bllc\b|\bltd\b|\bcorp\b|corporation|\bcompany\b|\bco\.|\bnews\b|broadcasting|network|foundation|institute|university|college|association|society|museum|studios?|productions?\b|\bfilms?\b)/i;

/** Strip the lifespan NARA appends to a heading: "... (1933 - )". */
export function creatorName(heading: string): string {
  return heading.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, ' ').trim();
}

export function isFederalAgency(heading: string | undefined): boolean {
  const name = creatorName(heading || '');
  if (!name) return false;
  if (NOT_FEDERAL.test(name)) return false;
  return FEDERAL_HEAD.test(name);
}

/** Any creator on the record's ancestor chain is a federal agency. */
export function hasFederalCreator(facts: NaraRecordFacts): boolean {
  return (facts.creators || []).some(isFederalAgency);
}

/**
 * The record states public domain outright. Hedged statements ("likely",
 * "portions", "may be", "some or all") never count: NARA writes those when it
 * is unsure, and this gate only accepts a positive mark.
 */
export function recordMarksPublicDomain(note: string | undefined): boolean {
  const n = (note || '').replace(/\s+/g, ' ').trim();
  if (!n || !/public domain/i.test(n)) return false;
  if (/\b(likely|possibly|may|might|some|portions?|partly|partially|unknown|unclear|appears?|probably|believed)\b/i.test(n)) return false;
  return /\b(is|are|in the)\s+(in the\s+)?public domain\b/i.test(n) || /^public domain\b/i.test(n);
}

/** A note that keeps a restriction alive even where the status reads Unrestricted. */
const RESTRICTING_NOTE = /copyright|restrict|proprietary|permission|licensed|licence|clearance|donor|may not be reproduced/i;

/** A note that removes one ("no known copyright restrictions"). */
const NEGATED_NOTE = /\b(no|without|not)\b[^.;]{0,40}\b(copyright|restriction|restrictions)\b/i;

export type NaraRightsReason =
  | 'no-use-restriction-status'
  | 'access-restricted'
  | 'use-restriction-restricted-fully'
  | 'use-restriction-restricted-partly'
  | 'use-restriction-restricted-possibly'
  | 'use-restriction-undetermined'
  | 'specific-use-restriction'
  | 'use-restriction-note'
  | 'creator-not-federal-agency'
  | 'no-creator';

export interface NaraRightsVerdict {
  rights: FrontierRightsMetadata;
  /** Stable slug for the dry run and the pipeline log. Empty when cleared. */
  reason: NaraRightsReason | '';
}

export function naraRights(facts: NaraRecordFacts, verifiedAt: string): NaraRightsVerdict {
  const base = {
    sourceTermsUrl: NARA_TERMS_URL,
    sourceRightsUrl: NARA_RIGHTS_URL,
    verifiedAt,
    cachingAllowed: false,
    attributionRequired: false,
    attributionText: NARA_CREDIT,
  };
  const reject = (reason: NaraRightsReason): NaraRightsVerdict => ({
    rights: { ...base, classification: 'unknown', commercialUseAllowed: false, basis: `nara:${reason}` },
    reason,
  });

  const use = facts.useRestriction || {};
  const status = (use.status || '').trim();
  if (!status) return reject('no-use-restriction-status');

  const access = (facts.accessRestriction || {}).status;
  if (access && !/^unrestricted$/i.test(access)) return reject('access-restricted');

  if (/^restricted\s*-\s*fully$/i.test(status)) return reject('use-restriction-restricted-fully');
  if (/^restricted\s*-\s*partly$/i.test(status)) return reject('use-restriction-restricted-partly');
  if (/^restricted\s*-\s*possibly$/i.test(status)) return reject('use-restriction-restricted-possibly');
  if (/^undetermined$/i.test(status)) return reject('use-restriction-undetermined');

  if ((use.specificUseRestrictions || []).length > 0) return reject('specific-use-restriction');

  const note = use.note;
  const restrictedByNote = !!note && RESTRICTING_NOTE.test(note) && !NEGATED_NOTE.test(note);
  if (restrictedByNote) return reject('use-restriction-note');

  if (!/^unrestricted$/i.test(status)) return reject('use-restriction-undetermined');

  if (recordMarksPublicDomain(note)) {
    return {
      rights: { ...base, classification: 'public_domain', commercialUseAllowed: true, basis: 'nara:record-public-domain-note' },
      reason: '',
    };
  }

  if (!(facts.creators || []).length) return reject('no-creator');
  if (!hasFederalCreator(facts)) return reject('creator-not-federal-agency');

  const creator = (facts.creators || []).find(isFederalAgency) || '';
  return {
    rights: {
      ...base,
      classification: 'government_work',
      commercialUseAllowed: true,
      basis: `nara:unrestricted-use + federal-creator (${creatorName(creator)})`,
    },
    reason: '',
  };
}

/**
 * Not what this product shows: talking-head recordings, ceremonies, training
 * and briefing material, and anything that is really a document. NARA's
 * audiovisual holdings are full of them.
 */
const NOT_FOOTAGE = /\b(interview(s|ed)?|press conference|conference|briefing|meeting|hearing|testimony|remarks|speech|address(es)? to|ceremon(y|ies)|funeral|memorial service|lying in state|graduation|commencement|dedication|groundbreaking|awards?|presentation|forum|town hall|panel|symposium|lecture|slide|training|instructional|safety (film|message)|newsreel outtakes?|outtakes?|sound (track|recording)|radio (address|program)|transcript|daily diary|diary)\b/i;

export function naraIsFootage(title: string): boolean {
  if (/^video recording of\b/i.test(title)) return false;
  return !NOT_FOOTAGE.test(title);
}

/** The attitudes of the period, named in the catalog's own headings. */
const DISTURBING_HEADING = /caricatures|blackface|minstrel|stereotypes|racism|lynching|executions?|atrocities|dead|corpses|massacres|cruelty|atomic bomb|hijack/i;
const SLUR = /\b(coons?|darkies|darkey|darky|pickaninn\w*|nigg\w*|chinks?|chinaman|japs?|squaws?|redskins?|savages?|wops?|dagos?)\b/i;
const DISTURBING_TITLE = /\b(lynch(ing|ed)?|massacres?|executions?|executed|atrocit(y|ies)|concentration camp|dead bodies|corpses?|graphic|suicide|assassination)\b/i;
/**
 * Combat and war reporting. The catalog is full of it - gun camera films,
 * bombing runs, front-line newsreels - and this feed is meant for families,
 * so the flag is set conservatively and the item stays out.
 */
const COMBAT = /\b(gun camera|combat|battle|battlefield|bombing|bombardment|bombs?|artillery|invasion|war crimes?|atomic bomb|nuclear (test|explosion|weapon)|air ?strikes?|air raids?|straf(e|ing)|torpedo|depth charge|shelling|shells?|front lines?|trench(es)?|prisoners? of war|wounded|flame[- ]?throw\w*|tanks?|grenades?|mortars?|machine ?guns?|rifles?|land ?mines?|dmz|infantry|paratroop\w*|sortie|iwo jima|normandy|pearl harbor|bataan|war|warfare)\b/i;
const MODERN_CONFLICT = /\b(iraq|afghanistan|ukraine|gaza|isis|taliban|syria|vietnam)\b/i;

export function naraSafety(title: string, headings: readonly string[], places: readonly string[] = []): FrontierSafetyMetadata {
  const blob = `${title} ${headings.join(' ')}`;
  return {
    ...SAFE_DEFAULTS,
    disturbingContent: SLUR.test(title) || DISTURBING_TITLE.test(title) || headings.some((h) => DISTURBING_HEADING.test(h) || SLUR.test(h)),
    identifiablePersons: /\b(interview|oral histor|remarks|speech|address|ceremony|testimony)\b/i.test(title),
    // A place name is only used for the conflict check: "Deadwood" is not
    // disturbing, but a 1960s Vietnam reel is a conflict even when its title
    // says nothing about one.
    sensitiveMilitaryContent: COMBAT.test(title) || MODERN_CONFLICT.test(blob) || places.some((p) => MODERN_CONFLICT.test(p)),
  };
}
