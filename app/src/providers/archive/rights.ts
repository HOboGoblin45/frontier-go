import type { FrontierRightsMetadata, RightsClassification } from '../../core/types/rights';
import type { FrontierSafetyMetadata } from '../../core/types/safety';
import { SAFE_DEFAULTS } from '../../core/types/safety';
import type { FrontierEnvironment } from '../../core/types/location';

/**
 * Internet Archive: the Prelinger Archives collection and the U.S. Government
 * Films collection (usgovfilms).
 *
 * Rights on archive.org are per item, and they are not uniform. Three fields
 * matter and they disagree with each other often enough that the gate reads
 * only the two machine-readable ones:
 *
 *   licenseurl - a URL the uploader chose from a fixed list. This is the item's
 *                own licence mark.
 *   rights     - free text. Sometimes a statement ("Public domain."), often a
 *                credit line to a rights holder ("Copyright owned by Prelinger
 *                Archives."), occasionally nothing at all.
 *
 * Prelinger is the collection the archive.org rights field exists for, and its
 * older deposits carry the Creative Commons public-domain deed URL rather than
 * CC0. That URL (http://creativecommons.org/licenses/publicdomain/) now
 * redirects to https://creativecommons.org/publicdomain/certification/1.0/us/
 * - the "Copyright-Only Dedication (based on United States law) or Public
 * Domain Certification 1.0 United States" deed, which Creative Commons retired
 * on 2010-10-11 and no longer recommends. The deed's own words: the certifier
 * "certifies that, to the best of his knowledge, the work of authorship
 * identified is in the public domain". It is an uploader certification rather
 * than a dedication, which is why every item cleared on it records the exact
 * URL it came from in `sourceRightsUrl` and a basis string naming the
 * certification. A reviewer who wants only CC0 and the Public Domain Mark can
 * drop `public_domain_certification` from PASSING_REASONS and nothing else
 * changes.
 *
 * The trap this gate exists for: 8,312 of the 10,573 Prelinger film items carry
 * no licenseurl and no rights text at all, and a further 337 carry rights text
 * that never says "public domain" ("no notice on film", "Copyright owned by
 * Prelinger Archives."). "No known copyright" is not a licence, and a
 * downloadable file is not a licence. Both are rejected, with the reason
 * recorded.
 *
 * The rules, in order:
 *
 *   1. licenseurl is the CC0 1.0 deed            -> cc0
 *   2. licenseurl is the Public Domain Mark 1.0  -> public_domain
 *   3. licenseurl is the CC public-domain
 *      certification deed path (any spelling,
 *      including .../licenses/publicdomain/...)   -> public_domain
 *   4. no licenseurl, and the rights text says
 *      "public domain" without a qualifier        -> public_domain
 *   5. anything else, including any other CC
 *      licence (BY, BY-SA, BY-NC, BY-NC-SA)       -> rejected
 *
 * Nothing here infers a licence from the collection the item sits in. The
 * collection query only decides which items are looked at.
 */

export type ArchiveCollection = 'prelinger' | 'usgovfilms';

export const ARCHIVE_ORGANIZATION = 'Internet Archive';
/** Site terms of use; fetched 2026-12-05, redirects from /about/terms.php. */
export const ARCHIVE_TERMS_URL = 'https://archive.org/about/terms';
/** Search API, used for the collection count. */
export const ARCHIVE_SEARCH_URL = 'https://archive.org/advancedsearch.php';
/** Scraping API, used for enumeration (advancedsearch cannot page past 10,000). */
export const ARCHIVE_SCRAPE_URL = 'https://archive.org/services/search/v1/scrape';
/** Item metadata, including the derivative file list. */
export const ARCHIVE_METADATA_URL = 'https://archive.org/metadata';
export const ARCHIVE_DOWNLOAD_BASE = 'https://archive.org/download';
export const ARCHIVE_DETAILS_BASE = 'https://archive.org/details';

export const ARCHIVE_COLLECTION_LABELS: Readonly<Record<ArchiveCollection, string>> = Object.freeze({
  prelinger: 'Prelinger Archives',
  usgovfilms: 'U.S. Government Films',
});

export const ARCHIVE_CREDITS: Readonly<Record<ArchiveCollection, string>> = Object.freeze({
  prelinger: 'Prelinger Archives, Internet Archive',
  usgovfilms: 'Internet Archive, U.S. Government Films collection',
});

/** The deeds these licence URLs resolve to; each fetched 2026-12-05. */
export const CC0_DEED_URL = 'https://creativecommons.org/publicdomain/zero/1.0/';
export const CC_PD_MARK_URL = 'https://creativecommons.org/publicdomain/mark/1.0/';
export const CC_PD_CERTIFICATION_URL = 'https://creativecommons.org/publicdomain/certification/1.0/us/';

const CC0 = /^https?:\/\/(www\.)?creativecommons\.org\/publicdomain\/zero\/1\.0\/?$/i;
const PD_MARK = /^https?:\/\/(www\.)?creativecommons\.org\/publicdomain\/mark\/1\.0\/?$/i;
/**
 * The retired public-domain deed. archive.org items use it in several
 * spellings - /licenses/publicdomain/, /licenses/publicdomain/prelinger/,
 * /licenses/publicdomain/zero/1.0/ - and every one of them redirects to the
 * certification deed (checked 2026-12-05).
 */
const PD_CERTIFICATION = /^https?:\/\/(www\.)?creativecommons\.org\/licenses\/publicdomain(\/.*)?$/i;
const ANY_CC = /^https?:\/\/(www\.)?creativecommons\.org\//i;

/** Words that turn "public domain" into a statement about something else. */
const QUALIFIER = /\b(not|no|never|unknown|unclear|unless|except|reserved|copyrighted|restricted|probably|perhaps|may|might|status)\b/i;
const PUBLIC_DOMAIN = /\bpublic[\s-]*domain\b/i;

export type ArchiveRightsReason =
  | 'cc0'
  | 'public_domain_mark'
  | 'public_domain_certification'
  | 'rights_text_public_domain'
  | 'no_rights_record'
  | 'rights_text_not_public_domain'
  | 'cc_license_not_public_domain'
  | 'other_license';

export interface ArchiveRightsDecision {
  classification: RightsClassification;
  reason: ArchiveRightsReason;
  /** False unless the reason above is one of the passing ones. */
  cleared: boolean;
  /** The licence URL exactly as the item record carried it. Never rewritten. */
  licenseUrl?: string;
  /** The rights text that decided it, whitespace-collapsed and trimmed. */
  evidence?: string;
}

export interface ArchiveRightsInput {
  licenseurl?: unknown;
  rights?: unknown;
}

/** Stable machine-readable basis per reason, or the reason itself. */
export const ARCHIVE_RIGHTS_BASIS: Readonly<Record<ArchiveRightsReason, string>> = Object.freeze({
  cc0: 'archive:cc0-1.0',
  public_domain_mark: 'archive:public-domain-mark-1.0',
  public_domain_certification: 'archive:cc-public-domain-certification-1.0-us',
  rights_text_public_domain: 'archive:rights-text-public-domain',
  no_rights_record: 'archive:no-rights-record',
  rights_text_not_public_domain: 'archive:rights-text-not-public-domain',
  cc_license_not_public_domain: 'archive:creative-commons-license-not-public-domain',
  other_license: 'archive:license-not-public-domain',
});

const PASSING: ReadonlySet<ArchiveRightsReason> = new Set<ArchiveRightsReason>([
  'cc0',
  'public_domain_mark',
  'public_domain_certification',
  'rights_text_public_domain',
]);

function text(value: unknown): string {
  if (typeof value === 'string') return value.replace(/\s+/g, ' ').trim();
  if (Array.isArray(value)) return value.map((v) => (typeof v === 'string' ? v : '')).join(' ').replace(/\s+/g, ' ').trim();
  return '';
}

/**
 * The gate. Pure, so the ingest, the dry run and the tests all read the same
 * fields through the same code.
 */
export function classifyArchiveRights(input: ArchiveRightsInput | undefined): ArchiveRightsDecision {
  const licenseUrl = text(input?.licenseurl);
  const rightsText = text(input?.rights);
  const decide = (reason: ArchiveRightsReason, classification: RightsClassification): ArchiveRightsDecision => ({
    classification,
    reason,
    cleared: PASSING.has(reason),
    licenseUrl: licenseUrl || undefined,
    evidence: rightsText || undefined,
  });

  if (licenseUrl) {
    if (CC0.test(licenseUrl)) return decide('cc0', 'cc0');
    if (PD_MARK.test(licenseUrl)) return decide('public_domain_mark', 'public_domain');
    if (PD_CERTIFICATION.test(licenseUrl)) return decide('public_domain_certification', 'public_domain');
    if (ANY_CC.test(licenseUrl)) return decide('cc_license_not_public_domain', 'unknown');
    return decide('other_license', 'unknown');
  }

  if (rightsText) {
    if (PUBLIC_DOMAIN.test(rightsText) && !QUALIFIER.test(rightsText)) {
      return decide('rights_text_public_domain', 'public_domain');
    }
    return decide('rights_text_not_public_domain', 'unknown');
  }

  return decide('no_rights_record', 'unknown');
}

/**
 * The rights record stored on the item. `sourceRightsUrl` is the licence URL
 * the item itself carried, so a reviewer can open the mark that was applied
 * rather than a collection page that describes the collection.
 */
export function archiveRights(
  decision: ArchiveRightsDecision,
  collection: ArchiveCollection,
  verifiedAt: string,
): FrontierRightsMetadata {
  return {
    classification: decision.classification,
    commercialUseAllowed: decision.cleared,
    attributionRequired: false,
    attributionText: ARCHIVE_CREDITS[collection],
    sourceTermsUrl: ARCHIVE_TERMS_URL,
    sourceRightsUrl: decision.licenseUrl ?? ARCHIVE_TERMS_URL,
    verifiedAt,
    // We stream from archive.org and keep no local copy of the media.
    cachingAllowed: false,
    basis: ARCHIVE_RIGHTS_BASIS[decision.reason],
  };
}

/**
 * Subject keywords the item carries, kept for subject mapping downstream. The
 * field is a single ';'-separated string on most Prelinger items and an array
 * on some; commas are left alone because they are part of the heading
 * ("Agriculture, Cooperative").
 */
export function archiveSubjectKeywords(subject: unknown, limit = 10): string[] {
  const chunks = Array.isArray(subject)
    ? subject.filter((s): s is string => typeof s === 'string')
    : [text(subject)];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const chunk of chunks) {
    for (const part of chunk.split(';')) {
      const clean = part.replace(/\s+/g, ' ').trim().replace(/[.,;]+$/, '');
      // Uploader placeholders. Prelinger's cataloguing tool wrote "need meta"
      // into 4,000-odd items, and it is not a subject.
      if (clean.length < 2 || /^(need meta|no meta|n\/a|none|unknown|misc\.?|unidentified)$/i.test(clean)) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/** The kind of place the footage is of, from the film's own words. */
export function archiveEnvironment(textIn: string): FrontierEnvironment {
  const t = textIn.toLowerCase();
  if (/\b(underwater|diver?s?|coral|submarine|ocean floor)\b/.test(t)) return 'shallow_ocean';
  if (/\b(glaciers?|arctic|antarctic|polar|alaska|ice ?fields?)\b/.test(t)) return 'polar';
  if (/\b(volcan\w*|lava|geysers?)\b/.test(t)) return 'volcanic';
  if (/\b(harbou?rs?|ships?|steamers?|boats?|naval|navy|beach(es)?|coast|ocean|sea)\b/.test(t)) return 'coast';
  if (/\b(rivers?|lakes?|canals?|dams?|irrigation|water)\b/.test(t)) return 'freshwater';
  if (/\b(mountains?|canyons?|peaks?)\b/.test(t)) return 'mountain';
  if (/\b(deserts?|dunes?)\b/.test(t)) return 'desert';
  if (/\b(forests?|lumber\w*|logging|trees|timber)\b/.test(t)) return 'forest';
  if (/\b(farms?|ranch\w*|cattle|wheat|harvest\w*|prairies?|plains|agricultur\w*|crops?)\b/.test(t)) return 'grassland';
  return 'historic_site';
}

/**
 * Safety, read from the item's own title and keywords.
 *
 * This product is meant to sit in front of a family, and the Prelinger
 * collection is a genuine historical record: it holds war films, racial
 * caricature, animal-suffering footage and 1950s "social hygiene" films. The
 * flags are set from words the record itself publishes, and every flag blocks
 * the item from the default feed.
 */
const SLUR = /\b(coons?|darkies?|darkeys?|darkys?|pickaninn\w*|nigg\w*|chinks?|chinamen|japs?|squaws?|redskins?|savages?|wops?|dagos?)\b/i;
const DISTURBING = /\b(caricatures?|blackface|minstrel\w*|stereotypes?|lynchings?|terror|torture|deformed|freaks?|cruelty|cruel|suffering)\b/i;
const GRAPHIC = /\b(corpses?|dead bodies|executions?|executed|atrocit\w*|massacres?|gore|autops(y|ies)|dissection|concentration camps?)\b/i;
const EXPLICIT = /\b(sex(ual)? (education|intercourse|hygiene)|venereal|syphilis|gonorrhea|nud(ity|ist|ism)|naked|prostitut\w*|birth control|contracept\w*|abortion|masturbat\w*|puberty)\b/i;
const MILITARY = /\b(nuclear (test|tests|weapons?|bomb)|atomic bomb|hydrogen bomb|classified|top secret|missiles?|warheads?|weapons? test)\b/i;
const IDENTIFIABLE = /\b(interviews?|testimony|hearing|hearings|press conference|speech|speeches|debate|debates|oral history)\b/i;

export function archiveSafety(title: string, headings: readonly string[], description?: string): FrontierSafetyMetadata {
  const strong = [title, ...headings].join(' ');
  const weak = description || '';
  return {
    ...SAFE_DEFAULTS,
    disturbingContent: SLUR.test(strong) || DISTURBING.test(strong) || SLUR.test(weak),
    graphicContent: GRAPHIC.test(strong),
    explicitContent: EXPLICIT.test(strong) || EXPLICIT.test(weak),
    sensitiveMilitaryContent: MILITARY.test(strong),
    identifiablePersons: IDENTIFIABLE.test(strong),
  };
}
