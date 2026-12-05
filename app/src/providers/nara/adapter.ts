import type { FrontierChannel, FrontierMediaItem } from '../../core/types/media';
import type { FrontierEnvironment, FrontierLocation } from '../../core/types/location';
import { ANIMAL_SUBJECTS } from '../../core/types/subjects';
import type { FrontierSubject } from '../../core/types/subjects';
import { rightsAreClear } from '../../core/types/rights';
import { classifySubjects } from '../../core/catalog/subjects';
import { cleanTitle } from '../../core/catalog/text';
import type { FetchOptions, FrontierProviderAdapter, RawProviderItem } from '../types';
import { DEFAULT_USER_AGENT } from '../types';
import type { Gazetteer } from '../places';
import { PlaceResolver } from '../places';
import {
  NARA_ORGANIZATION,
  NARA_RIGHTS_URL,
  naraIsFootage,
  naraRights,
  naraSafety,
  type NaraRecordFacts,
  type NaraRightsReason,
} from './rights';

/**
 * National Archives and Records Administration, Catalog API (v2).
 *
 * Government film from the agencies that built the country: Bureau of
 * Reclamation dam and canal construction, Tennessee Valley Authority
 * electrification, Army Corps of Engineers flood control, Army Signal Corps
 * footage, Office of War Information "United News" newsreels, NASA history.
 * Direct MP4s on catalog.archives.gov, up to a few hundred MB a reel.
 *
 * API, verified 2026-12-05:
 *   endpoint  https://catalog.archives.gov/api/v2/records/search
 *   docs      https://www.archives.gov/research/catalog/help/api
 *             https://github.com/usnationalarchives/Catalog-API
 *   auth      x-api-key header; a read-only key comes from Catalog_API@nara.gov
 *             (no self-service signup). Without a valid key the endpoint
 *             answers the catalog's HTML shell, not JSON.
 *   limits    10,000 queries a month per key; over the limit the key is
 *             blocked until the first of the next month.
 *   params    q, limit, page, objectType, availableOnline, naId, ...
 *
 * The key is read from NARA_API_KEY. It is never committed.
 *
 * Field names used below were read off live responses (fixtures in
 * __tests__/fixtures/nara/): record.naId, record.title, record.audiovisual,
 * record.generalRecordsTypes, record.useRestriction{status, note,
 * specificUseRestrictions}, record.accessRestriction.status,
 * record.productionDates[].year, record.subjects[].{heading, authorityType},
 * record.ancestors[].{levelOfDescription, title, recordGroupNumber, creators[]},
 * record.digitalObjects[].{objectType, objectUrl, objectFilename}.
 *
 * Two things the catalog does NOT publish for these records: a runtime and an
 * artwork frame. Both are left undefined rather than guessed; the eligibility
 * gate then reports quality:no-duration / quality:no-artwork until something
 * measures them. See docs/handoff/WP05-REPORT.md.
 */

export const NARA_API_BASE = 'https://catalog.archives.gov/api/v2/records/search';
export const NARA_PAGE_SIZE = 100;
export const NARA_PAGES_PER_QUERY = 2;

/**
 * Twenty queries over the brief: construction, manufacturing, machines,
 * aviation, ships, space history, national-park history. Measured against the
 * live catalog on 2026-12-05: every one returns MP4 records (totals in
 * brackets are the catalog's own hit counts for the query, not our fetch).
 */
export const NARA_QUERIES: ReadonlyArray<string> = [
  'dam construction',            //   60
  'canal',                       //  290
  'bridge construction',         //  156
  'highway construction',        //   81
  'irrigation',                  //   43
  'flood control',
  'factory',                     //  421
  'assembly line',               //  324
  'manufacturing',               //  151
  'machine shop',                //  143
  'steel mill',                  //   72
  'Army Corps of Engineers',     //  280
  'Tennessee Valley Authority',  //   40
  'aviation',                    //  601
  'aircraft',                    // 2581
  'ship launching',              //  131
  'shipyard',                    //  155
  'rocket launch',               //   61
  'space',                       // 1968
  'national park',               // 25173
];

export interface NaraDigitalObject {
  objectType?: string;
  objectUrl?: string;
  objectFilename?: string;
  objectFileSize?: number;
}

export interface NaraAncestor {
  levelOfDescription?: string;
  title?: string;
  recordGroupNumber?: number;
  creators?: Array<{ heading?: string; authorityType?: string }>;
}

export interface NaraSubject {
  heading?: string;
  authorityType?: string;
}

export interface NaraRecord {
  naId?: number | string;
  title?: string;
  levelOfDescription?: string;
  recordType?: string;
  audiovisual?: string;
  generalRecordsTypes?: string[];
  localIdentifier?: string;
  useRestriction?: { status?: string; specificUseRestrictions?: string[]; note?: string };
  accessRestriction?: { status?: string };
  productionDates?: Array<{ year?: number; month?: number; day?: number; logicalDate?: string }>;
  generalNotes?: string[];
  subjects?: NaraSubject[];
  ancestors?: NaraAncestor[];
  digitalObjects?: NaraDigitalObject[];
}

export interface NaraRawItem extends RawProviderItem {
  record: NaraRecord;
  /** Resolved from the record's own place names; null when they name no one point. */
  place?: FrontierLocation | null;
  query?: string;
  fetchedAt: string;
}

const NATURE: ReadonlyArray<FrontierSubject> = [...ANIMAL_SUBJECTS, 'plants', 'landscapes'];

/** The one MP4 that stands for the record. Reels beyond the first are dropped. */
export function pickDigitalObject(objs: NaraDigitalObject[] | undefined): NaraDigitalObject | undefined {
  const mp4 = (objs || []).filter((d) => !!d.objectUrl && /^https:\/\//i.test(d.objectUrl) && /\.mp4(\?|$)/i.test(d.objectUrl));
  return mp4.find((d) => /audio\/visual|video/i.test(d.objectType || '')) || mp4[0];
}

/** Every creator heading on the record's ancestor chain, nearest first. */
export function creatorsOf(record: NaraRecord): string[] {
  return (record.ancestors || [])
    .flatMap((a) => (a.creators || []).map((c) => c.heading || ''))
    .filter(Boolean);
}

export function recordFacts(record: NaraRecord): NaraRecordFacts {
  return {
    useRestriction: record.useRestriction,
    accessRestriction: record.accessRestriction,
    creators: creatorsOf(record),
  };
}

export function geographicHeadings(record: NaraRecord): string[] {
  return (record.subjects || [])
    .filter((s) => s.authorityType === 'geographicPlaceName' && s.heading)
    .map((s) => s.heading as string);
}

function topicalHeadings(record: NaraRecord): string[] {
  return (record.subjects || [])
    .filter((s) => s.authorityType === 'topicalSubject' && s.heading)
    .map((s) => s.heading as string);
}

export function naraYear(record: NaraRecord): number | undefined {
  const d = (record.productionDates || [])[0];
  if (d && typeof d.year === 'number') return d.year;
  const m = (d?.logicalDate || '').match(/^(\d{4})/);
  return m ? Number(m[1]) : undefined;
}

/** "Records of the Tennessee Valley Authority" -> "Tennessee Valley Authority". */
export function recordGroupName(title: string | undefined): string | undefined {
  if (!title) return undefined;
  const m = title.match(/^Records of the (.+)$/i);
  return (m ? m[1] : title).trim() || undefined;
}

export function naraEnvironment(text: string): FrontierEnvironment {
  const b = text.toLowerCase();
  if (/\b(underwater|diver?s?|coral|submarine|submersible)\b/.test(b)) return 'shallow_ocean';
  if (/\b(glaciers?|arctic|antarctic|polar|alaska|ice ?field)\b/.test(b)) return 'polar';
  if (/\b(volcan\w*|lava|geysers?|hot springs?)\b/.test(b)) return 'volcanic';
  if (/\b(harbou?r|ships?|steamships?|boats?|naval|navy|shipyard|launching|dry ?dock|coast|ocean|sea)\b/.test(b)) return 'coast';
  if (/\b(canals?|rivers?|dams?|reservoirs?|lakes?|irrigation|flood|aqueduct|waterfall)\b/.test(b)) return 'freshwater';
  if (/\b(mountains?|canyons?|peaks?|summit)\b/.test(b)) return 'mountain';
  if (/\b(deserts?|dunes?)\b/.test(b)) return 'desert';
  if (/\b(forests?|lumber\w*|logging|timber|trees)\b/.test(b)) return 'forest';
  if (/\b(farms?|ranch\w*|cattle|wheat|harvest\w*|prairies?|plains|agricultur\w*)\b/.test(b)) return 'grassland';
  if (/\b(rocket|launch ?pad|spacecraft|lunar|missile|astronaut)\b/.test(b)) return 'launch_site';
  return 'historic_site';
}

/** Where the clip goes, from the record's own geographic headings only. */
export function naraLocation(record: NaraRecord, place: FrontierLocation | null | undefined, environment: FrontierEnvironment): FrontierLocation {
  if (place) {
    return { ...place, type: environment === 'shallow_ocean' ? 'underwater' : place.type };
  }
  const names = geographicHeadings(record);
  const said = names.length ? names.join(', ') : undefined;
  return {
    // A published place with no published coordinates is named, never plotted.
    type: said ? 'earth_surface' : 'mission',
    accuracy: 'mission',
    displayName: said,
    coordinateSource: said
      ? `NARA catalog geographic reference "${said}"; the record publishes no coordinates, so no point is shown`
      : 'NARA catalog record publishes no place',
  };
}

export type { NaraRightsReason };

export class NationalArchivesAdapter implements FrontierProviderAdapter {
  readonly provider = 'archives' as const;
  readonly organization = NARA_ORGANIZATION;
  readonly rightsUrl = NARA_RIGHTS_URL;

  constructor(
    private readonly loadGazetteer: () => Promise<Gazetteer | null> = defaultGazetteer,
    /** Documented base by default; overridable only for a keyless local probe. */
    private readonly apiBase: string = (typeof process !== 'undefined' && process.env?.NARA_API_BASE) || NARA_API_BASE,
  ) {}

  private key(): string {
    return (typeof process !== 'undefined' && process.env?.NARA_API_KEY) || '';
  }

  private async get<T>(url: string, opts: FetchOptions): Promise<T | null> {
    const f = opts.fetchImpl ?? fetch;
    const key = this.key();
    const headers: Record<string, string> = { accept: 'application/json', 'user-agent': DEFAULT_USER_AGENT };
    if (key) headers['x-api-key'] = key;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const res = await f(url, { headers });
        if (res.status === 401 || res.status === 403) {
          opts.logger?.warn(`NARA: ${res.status} — the API key was refused (${url})`);
          return null;
        }
        if (res.status === 429) {
          opts.logger?.warn('NARA: rate limited (429); the default allowance is 10,000 queries a month per key');
          return null;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const type = res.headers.get('content-type') || '';
        // Without a valid key the catalog answers its HTML shell with status
        // 200. Treat that as "no more results", not as data.
        if (!/json/i.test(type)) {
          opts.logger?.warn(`NARA: non-JSON response (content-type ${type || 'none'}) at ${url}`
            + (key ? '' : ' — set NARA_API_KEY; a read-only key comes from Catalog_API@nara.gov'));
          return null;
        }
        return (await res.json()) as T;
      } catch (err) {
        if (attempt === 2) { opts.logger?.warn(`NARA: GET failed: ${url}`, err); return null; }
        await new Promise((r) => setTimeout(r, (opts.fetchImpl ? 1 : 1500) * (attempt + 1)));
      }
    }
    return null;
  }

  async fetchItems(opts: FetchOptions = {}): Promise<NaraRawItem[]> {
    const log = opts.logger;
    const limit = opts.limit ?? Infinity;
    const fetchedAt = new Date().toISOString();
    const delay = opts.fetchImpl ? 0 : 750;

    const seen = new Set<string>();
    const raws: NaraRawItem[] = [];
    for (const q of NARA_QUERIES) {
      let got = 0;
      for (let page = 1; page <= NARA_PAGES_PER_QUERY; page += 1) {
        if (raws.length >= limit) break;
        const url = `${this.apiBase}?q=${encodeURIComponent(q)}&limit=${NARA_PAGE_SIZE}&page=${page}`
          + '&objectType=MP4&availableOnline=true';
        const body = await this.get<{ body?: { hits?: { hits?: Array<{ _source?: { record?: NaraRecord } }> } }; hits?: { hits?: Array<{ _source?: { record?: NaraRecord } }> } }>(url, opts);
        const hits = body?.body?.hits?.hits ?? body?.hits?.hits ?? [];
        if (!hits.length) break;
        let fresh = 0;
        for (const hit of hits) {
          const record = hit?._source?.record;
          const id = record?.naId === undefined ? '' : String(record.naId);
          if (!record || !id || seen.has(id)) continue;
          seen.add(id);
          raws.push({ record, query: q, fetchedAt });
          fresh += 1;
          if (raws.length >= limit) break;
        }
        got += fresh;
        if (fresh === 0) break;
        if (delay) await new Promise((r) => setTimeout(r, delay));
      }
      log?.info(`NARA: "${q}" -> ${got} records (${raws.length} unique so far)`);
      if (raws.length >= limit) break;
    }
    log?.info(`NARA: ${raws.length} unique records`);

    const gazetteer = await this.loadGazetteer();
    const resolver = gazetteer ? new PlaceResolver(gazetteer) : null;
    if (!resolver) log?.warn('NARA: gazetteer not found; records keep their place names but get no coordinates');
    for (const raw of raws) {
      const names = geographicHeadings(raw.record);
      raw.place = resolver && names.length ? resolver.resolve(names) : null;
    }
    return raws;
  }

  normalize(raw: RawProviderItem): FrontierMediaItem | null {
    const { record: r, place, fetchedAt } = raw as NaraRawItem;
    if (!r || r.naId === undefined) return null;
    if (r.levelOfDescription && r.levelOfDescription !== 'item') return null;
    const isMoving = (r.generalRecordsTypes || []).some((t) => /moving image/i.test(t))
      || /true/i.test(r.audiovisual || '');
    if (!isMoving) return null;

    const title = cleanTitle(r.title || '');
    if (!title || !naraIsFootage(title)) return null;

    const obj = pickDigitalObject(r.digitalObjects);
    if (!obj?.objectUrl) return null;

    const headings = topicalHeadings(r);
    const geo = geographicHeadings(r);
    const year = naraYear(r);
    const environment = naraEnvironment(`${title} ${headings.join(' ')} ${geo.join(' ')}`);
    const location = naraLocation(r, place, environment);

    const series = (r.ancestors || []).find((a) => a.levelOfDescription === 'series');
    const group = (r.ancestors || []).find((a) => a.levelOfDescription === 'recordGroup');
    const tags = [...new Set([
      ...headings.slice(0, 8),
      ...geo.slice(0, 4),
      recordGroupName(group?.title) || '',
      series?.title || '',
      year ? `${Math.floor(year / 10) * 10}s` : '',
    ].filter(Boolean))];

    const subjects = classifySubjects({ title, tags, headings });
    const channels: FrontierChannel[] = ['archives'];
    if (subjects.includes('space') || /\b(rocket|spacecraft|satellite|lunar|astronaut|nasa)\b/i.test(`${title} ${headings.join(' ')}`)) channels.push('space');
    if (subjects.some((s) => NATURE.includes(s))) channels.push('wild_earth');

    const verdict = naraRights(recordFacts(r), fetchedAt);

    return {
      id: `nara:${r.naId}`,
      provider: this.provider,
      providerAssetId: String(r.naId),
      title,
      subtitle: year ? String(year) : recordGroupName(group?.title),
      stream: {
        url: obj.objectUrl.replace(/^http:\/\//i, 'https://'),
        type: 'mp4',
        mimeType: 'video/mp4',
        // The catalog publishes no runtime for these objects. Left undefined
        // rather than estimated: the eligibility gate will say so.
        durationSeconds: undefined,
      },
      imagery: {},
      temporal: year ? { publishedAt: `${year}-01-01T00:00:00.000Z` } : {},
      channel: 'archives',
      channels: [...new Set(channels)],
      tags,
      subjects,
      environment,
      availability: 'on_demand',
      location,
      source: {
        organization: NARA_ORGANIZATION,
        assetUrl: `https://catalog.archives.gov/id/${r.naId}`,
        metadataUrl: `${NARA_API_BASE}?naId=${r.naId}`,
        site: location.displayName,
      },
      rights: verdict.rights,
      safety: naraSafety(title, headings, geo),
      ranking: { contentQuality: 0, freshness: 0, baseWeight: 1 },
    };
  }

  validateRights(item: FrontierMediaItem): boolean {
    return rightsAreClear(item.rights);
  }
}

/** Node only: the ingest reads the gazetteer from the repository. */
async function defaultGazetteer(): Promise<Gazetteer | null> {
  try {
    const fs = await import('node:fs/promises');
    const url = new URL('../../../data/places/gazetteer.json', import.meta.url);
    return JSON.parse(await fs.readFile(url, 'utf8')) as Gazetteer;
  } catch {
    return null;
  }
}

export const naraAdapter = new NationalArchivesAdapter();
