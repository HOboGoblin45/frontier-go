import type { FrontierChannel, FrontierMediaItem } from '../../core/types/media';
import { rightsAreClear } from '../../core/types/rights';
import { MAX_DURATION_SECONDS, MIN_DURATION_SECONDS } from '../../core/catalog/eligibility';
import { cleanTitle } from '../../core/catalog/text';
import { classifySubjects } from '../../core/catalog/subjects';
import { getJson, stripHtml } from '../types';
import type { FetchOptions, FrontierProviderAdapter, RawProviderItem } from '../types';
import {
  ARCHIVE_COLLECTION_LABELS,
  ARCHIVE_DETAILS_BASE,
  ARCHIVE_DOWNLOAD_BASE,
  ARCHIVE_METADATA_URL,
  ARCHIVE_ORGANIZATION,
  ARCHIVE_SCRAPE_URL,
  ARCHIVE_SEARCH_URL,
  ARCHIVE_TERMS_URL,
  archiveEnvironment,
  archiveRights,
  archiveSafety,
  archiveSubjectKeywords,
  classifyArchiveRights,
} from './rights';
import type { ArchiveCollection, ArchiveRightsDecision } from './rights';

/**
 * Internet Archive: Prelinger Archives and the U.S. Government Films
 * collection.
 *
 * Endpoints, all fetched 2026-12-05:
 *
 *   collection count
 *     https://archive.org/advancedsearch.php?q=collection:prelinger+AND+mediatype:movies&rows=0&output=json
 *     returns response.numFound. Used for the log line and the sanity check
 *     against the enumerated count.
 *
 *   enumeration
 *     https://archive.org/services/search/v1/scrape?q=collection:prelinger+AND+mediatype:movies
 *       &fields=identifier,title,description,subject,date,creator,runtime,licenseurl,rights,publicdate,addeddate
 *       &count=5000&cursor=<opaque>
 *     Cursor-paged, no deep-paging ceiling. This is the enumeration path, not
 *     advancedsearch, because advancedsearch refuses to page past 10,000
 *     results: page 11 at 1,000 rows answers HTTP 507 with
 *     "[DEEP_PAGING] ... would exceed the deep paging limit for this service,
 *     10000 results; scraping is supported through the Scraping API".
 *     usgovfilms holds 24,830 films, so advancedsearch alone cannot see the
 *     collection.
 *
 *   item metadata (derivative file list, sizes, dimensions)
 *     https://archive.org/metadata/<identifier>
 *
 *   media
 *     https://archive.org/download/<identifier>/<file name>
 *
 * Enumeration is cheap (8 requests for both collections together); metadata is
 * one request per item and is fetched only for items that pass the rights gate.
 * That is 1,886 requests for Prelinger and 12,046 for usgovfilms at the counts
 * this adapter measured on 2026-12-05, so `limit` matters and the delay between
 * metadata requests is deliberate.
 *
 * Geography: archive.org publishes no coordinates for these items and this
 * adapter will not guess any. Every item gets `accuracy: 'mission'` with no
 * latitude and no longitude, which is what the product shows as "Location not
 * recorded". Place names in a film's subject headings are kept as keywords for
 * later mapping, never turned into a point.
 *
 * Not registered in providers/index.ts (see docs/handoff/WP06-REPORT.md).
 */

const PAGE_SIZE = 5000;
const PAGE_DELAY_MS = 1000;
const METADATA_DELAY_MS = 250;
/** How many collections pages to walk before giving up (5,000 each = 250k items). */
const MAX_PAGES = 50;

export interface ArchiveSearchDoc {
  identifier?: string;
  title?: string | string[];
  description?: string | string[];
  subject?: string | string[];
  date?: string;
  creator?: string | string[];
  runtime?: string;
  licenseurl?: string;
  rights?: string;
  publicdate?: string;
  addeddate?: string;
}

export interface ArchiveFile {
  name?: string;
  format?: string;
  /** Bytes, as a string. */
  size?: string;
  /** Seconds, as a string with a fractional part. */
  length?: string;
  height?: string;
  width?: string;
}

export interface ArchiveMetadata {
  metadata?: ArchiveSearchDoc;
  files?: ArchiveFile[];
}

export interface ArchiveStream {
  url: string;
  mimeType: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  /** Bytes of the derivative file, as archive.org reports it. */
  bytes?: number;
  posterUrl?: string;
  captionsUrl?: string;
}

export interface ArchiveRawItem extends RawProviderItem {
  identifier: string;
  collection: ArchiveCollection;
  doc: ArchiveSearchDoc;
  meta: ArchiveMetadata;
  stream: ArchiveStream;
  decision: ArchiveRightsDecision;
  fetchedAt: string;
}

export interface ArchiveAdapterStats {
  /** Items the collection query returned. */
  fetched: number;
  rightsPassed: number;
  /** Counted by reason, for every item fetched, not just the ones hydrated. */
  rightsRejected: Record<string, number>;
  /** Metadata requests made (one per item that passed rights, up to `limit`). */
  hydrated: number;
  hydrateFailed: number;
  /** Hydrated items with no playable MP4 derivative. */
  noPlayableMp4: number;
}

interface ScrapeResponse {
  items?: ArchiveSearchDoc[];
  cursor?: string;
  total?: number;
}

/** MP4 derivatives only: archive.org transcodes to h.264 and to MPEG-4 part 2. */
const MP4_FORMATS = /^(h\.?264|mpeg4|512kb mpeg4|hires mpeg4|640kb mpeg4|256kb mpeg4)$/i;
/** Formats that would play, but not on the clients this product ships. */
const NOT_OURS = /^(mpeg2|ogg video|webm|matroska|quicktime|windows media|divx|mpeg1|mp3|flac|wav)$/i;

export function isMp4Derivative(format: string | undefined): boolean {
  return !!format && MP4_FORMATS.test(format.trim()) && !NOT_OURS.test(format.trim());
}

function num(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

function urlSegment(name: string): string {
  return name.split('/').map(encodeURIComponent).join('/');
}

export function archiveDownloadUrl(identifier: string, fileName: string): string {
  return `${ARCHIVE_DOWNLOAD_BASE}/${encodeURIComponent(identifier)}/${urlSegment(fileName)}`;
}

/** "0:16:05" (h:mm:ss) or "16:05" (m:ss) to seconds. */
export function parseRuntime(runtime: string | undefined): number | undefined {
  const m = (runtime || '').trim().match(/^(\d+):([0-5]\d):([0-5]\d)$|^([0-5]?\d):([0-5]\d)$/);
  if (!m) return undefined;
  if (m[1] !== undefined) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return Number(m[4]) * 60 + Number(m[5]);
}

/**
 * The derivative to stream.
 *
 * Preference: an MP4 derivative, the highest resolution at or under 1080p,
 * with h.264 beating the MPEG-4 part 2 transcodes at the same size. If every
 * derivative is above 1080p (a 4K-only deposit), the smallest of those is used
 * rather than dropping the item - it is still the cheapest honest file.
 *
 * The `length` field of the chosen file is the duration; when the file does not
 * carry one, the item's `runtime` field is used.
 */
export function resolveArchiveStream(
  meta: ArchiveMetadata | null,
  identifier: string,
): ArchiveStream | null {
  const files = (meta?.files || []).filter((f) => f.name && isMp4Derivative(f.format));
  if (!files.length) return null;

  const scored = files
    .map((f) => ({
      file: f,
      height: num(f.height) ?? 0,
      width: num(f.width) ?? 0,
      h264: /^h\.?264$/i.test((f.format || '').trim()) ? 1 : 0,
      bytes: num(f.size) ?? 0,
    }))
    .sort((a, b) => {
      const ac = a.height === 0 || a.height <= 1080 ? 0 : 1;
      const bc = b.height === 0 || b.height <= 1080 ? 0 : 1;
      if (ac !== bc) return ac - bc;
      if (ac === 1 && b.height !== a.height) return a.height - b.height;
      if (b.height !== a.height) return b.height - a.height;
      if (b.h264 !== a.h264) return b.h264 - a.h264;
      return b.bytes - a.bytes;
    });

  const chosen = scored[0];
  const name = chosen.file.name!;
  const filesByName = new Map((meta?.files || []).map((f) => [f.name || '', f]));

  return {
    url: archiveDownloadUrl(identifier, name),
    mimeType: 'video/mp4',
    width: chosen.width || undefined,
    height: chosen.height || undefined,
    durationSeconds: num(chosen.file.length) ?? parseRuntime(meta?.metadata?.runtime),
    bytes: chosen.bytes || undefined,
    posterUrl: resolvePoster(filesByName, identifier),
    captionsUrl: resolveCaptions(filesByName, identifier),
  };
}

/**
 * Artwork: the item's own poster frame, else the archive-wide thumbnail, else
 * a frame from the thumbnails directory. Never another item's image.
 */
export function resolvePoster(files: Map<string, ArchiveFile>, identifier: string): string | undefined {
  for (const candidate of [`${identifier}.png`, `${identifier}.jpg`, `${identifier}.gif`, '__ia_thumb.jpg']) {
    if (files.has(candidate)) return archiveDownloadUrl(identifier, candidate);
  }
  const frames = [...files.keys()]
    .filter((n) => /\.thumbs\/.*\.(jpe?g|png)$/i.test(n))
    .sort();
  if (!frames.length) return undefined;
  // A frame from the first third: frame 1 is usually a fade or a leader.
  const frame = frames[Math.floor(frames.length / 3)];
  return archiveDownloadUrl(identifier, frame);
}

function resolveCaptions(files: Map<string, ArchiveFile>, identifier: string): string | undefined {
  for (const candidate of [`${identifier}.asr.vtt`, `${identifier}.vtt`]) {
    if (files.has(candidate)) return archiveDownloadUrl(identifier, candidate);
  }
  return undefined;
}

/** "Changing City, The" -> "The Changing City". Archive titles are inverted. */
export function untidyTitle(raw: string): string {
  const m = raw.trim().match(/^(.+?),\s*(the|a|an)$/i);
  if (!m) return raw.trim();
  return `${m[2].charAt(0).toUpperCase()}${m[2].slice(1).toLowerCase()} ${m[1].trim()}`;
}

function joined(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value.join(' ');
  return value || '';
}

function yearOf(date: string | undefined): number | undefined {
  const m = (date || '').match(/\b(1[5-9]\d\d|20\d\d)\b/);
  return m ? Number(m[1]) : undefined;
}

export class InternetArchiveAdapter implements FrontierProviderAdapter {
  readonly provider = 'archives' as const;
  readonly organization = ARCHIVE_ORGANIZATION;
  readonly rightsUrl = ARCHIVE_TERMS_URL;

  readonly stats: ArchiveAdapterStats = {
    fetched: 0, rightsPassed: 0, rightsRejected: {}, hydrated: 0, hydrateFailed: 0, noPlayableMp4: 0,
  };

  constructor(readonly collection: ArchiveCollection) {}

  private resetStats(): void {
    this.stats.fetched = 0;
    this.stats.rightsPassed = 0;
    this.stats.rightsRejected = {};
    this.stats.hydrated = 0;
    this.stats.hydrateFailed = 0;
    this.stats.noPlayableMp4 = 0;
  }

  private countRejection(reason: string): void {
    this.stats.rightsRejected[reason] = (this.stats.rightsRejected[reason] ?? 0) + 1;
  }

  /** Collection size, from the search API. Logged and compared, never trusted alone. */
  async countItems(fetchImpl: typeof fetch = fetch): Promise<number | null> {
    const url = `${ARCHIVE_SEARCH_URL}?q=${encodeURIComponent(`collection:${this.collection} AND mediatype:movies`)}&rows=0&output=json`;
    const body = await getJson<{ response?: { numFound?: number } }>(url, { fetchImpl });
    return body?.response?.numFound ?? null;
  }

  /**
   * Every item in the collection, with the fields the rights gate needs.
   *
   * The scraping API's `total` is the number of items REMAINING, not the size
   * of the collection (page 2 of Prelinger answers total 5,573), so the walk
   * stops on the cursor and on a short page, and is checked against the count
   * the search API reported.
   */
  async enumerate(fetchImpl: typeof fetch = fetch, logger?: FetchOptions['logger']): Promise<ArchiveSearchDoc[]> {
    const docs: ArchiveSearchDoc[] = [];
    let cursor: string | undefined;
    let stalled = 0;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const params = [
        `q=${encodeURIComponent(`collection:${this.collection} AND mediatype:movies`)}`,
        'fields=identifier,title,description,subject,date,creator,runtime,licenseurl,rights,publicdate,addeddate',
        `count=${PAGE_SIZE}`,
      ];
      if (cursor) params.push(`cursor=${encodeURIComponent(cursor)}`);
      const body = await getJson<ScrapeResponse>(`${ARCHIVE_SCRAPE_URL}?${params.join('&')}`, { fetchImpl, logger, retries: 4 });
      if (!body?.items?.length) {
        // A page that keeps failing must not look like the end of the
        // collection: retry it, and if it still fails say so out loud.
        stalled += 1;
        if (stalled >= 2 || !cursor) break;
        logger?.warn(`Internet Archive: page ${page + 1} of ${this.collection} failed; retrying`);
        await new Promise((r) => setTimeout(r, fetchImpl === fetch ? 5000 : 0));
        page -= 1;
        continue;
      }
      stalled = 0;
      docs.push(...body.items);
      cursor = body.cursor;
      if (!cursor) break;
      if (fetchImpl !== fetch) continue;
      await new Promise((r) => setTimeout(r, PAGE_DELAY_MS));
    }
    return docs;
  }

  async fetchItems(opts: FetchOptions = {}): Promise<ArchiveRawItem[]> {
    const f = opts.fetchImpl ?? fetch;
    const log = opts.logger;
    const limit = opts.limit ?? Infinity;
    const fetchedAt = new Date().toISOString();
    this.resetStats();

    // The count is a log line and a cross-check; enumeration comes from the
    // scraping API, which is the only endpoint that pages the whole collection.
    const counted = await this.countItems(f);
    const docs = await this.enumerate(f, log);
    this.stats.fetched = docs.length;
    log?.info(`Internet Archive ${this.collection}: ${docs.length} items (search API count ${counted ?? 'unavailable'})`);
    if (counted !== null && docs.length !== counted) {
      log?.warn(`Internet Archive ${this.collection}: enumerated ${docs.length} but the search API counts ${counted}`);
    }

    const raws: ArchiveRawItem[] = [];
    let hydrationBudget = limit;
    for (const doc of docs) {
      const identifier = typeof doc.identifier === 'string' ? doc.identifier.trim() : '';
      if (!identifier) continue;
      const decision = classifyArchiveRights(doc);
      if (!decision.cleared) {
        this.countRejection(decision.reason);
        continue;
      }
      this.stats.rightsPassed += 1;
      if (hydrationBudget <= 0) continue;
      hydrationBudget -= 1;

      const meta = await getJson<ArchiveMetadata>(`${ARCHIVE_METADATA_URL}/${encodeURIComponent(identifier)}`, { fetchImpl: f, logger: log });
      if (!meta) {
        this.stats.hydrateFailed += 1;
        continue;
      }
      this.stats.hydrated += 1;
      const stream = resolveArchiveStream(meta, identifier);
      if (!stream) {
        this.stats.noPlayableMp4 += 1;
        continue;
      }
      raws.push({ identifier, collection: this.collection, doc, meta, stream, decision, fetchedAt });
      if (f !== fetch) continue;
      await new Promise((r) => setTimeout(r, METADATA_DELAY_MS));
    }

    log?.info(
      `Internet Archive ${this.collection}: ${this.stats.rightsPassed} rights-cleared, `
      + `${raws.length} hydrated (${this.stats.noPlayableMp4} without an MP4 derivative)`,
    );
    return raws;
  }

  normalize(raw: RawProviderItem): FrontierMediaItem | null {
    const item = raw as Partial<ArchiveRawItem>;
    const identifier = typeof item.identifier === 'string' ? item.identifier.trim() : '';
    const stream = item.stream;
    const doc = item.doc;
    if (!identifier || !stream || !doc) return null;

    // A reviewer can hand a raw object in with its own decision; otherwise read
    // the item's own fields. Either way the gate is the same function.
    const decision = item.decision ?? classifyArchiveRights(doc);
    if (!decision.cleared) return null;

    const rawTitle = typeof doc.title === 'string' ? doc.title : Array.isArray(doc.title) ? doc.title[0] : undefined;
    const title = cleanTitle(untidyTitle(rawTitle || ''));
    if (title.length < 3) return null;

    const description = stripHtml(joined(doc.description)) || undefined;
    const headings = archiveSubjectKeywords(doc.subject, 12);
    const year = yearOf(doc.date) ?? yearOf(doc.publicdate);

    const duration = stream.durationSeconds;
    // A recorded broadcast, not a window into a place; the product's own
    // eligibility ceiling, applied here so a 3-hour hearing never gets hydrated
    // into the catalog.
    if (!duration || duration < MIN_DURATION_SECONDS || duration > MAX_DURATION_SECONDS) return null;

    const rights = archiveRights(decision, item.collection ?? this.collection, item.fetchedAt ?? new Date().toISOString());
    if (!rightsAreClear(rights)) return null;

    const subjects = classifySubjects({ title, description, headings });
    // The History channel is history by construction: these are archival films.
    if (!subjects.includes('history')) subjects.unshift('history');
    const channels: FrontierChannel[] = ['archives'];
    if (subjects.some((s) => ['mammals', 'birds', 'reptiles_amphibians', 'fish', 'sea_life', 'insects', 'plants'].includes(s))) {
      channels.push('wild_earth');
    }

    const environment = archiveEnvironment(`${title} ${headings.join(' ')} ${description || ''}`);

    return {
      id: `archives:${identifier}`,
      provider: this.provider,
      providerAssetId: identifier,
      title,
      subtitle: year ? String(year) : ARCHIVE_COLLECTION_LABELS[item.collection ?? this.collection],
      description,
      stream: {
        url: stream.url,
        type: 'mp4',
        mimeType: stream.mimeType,
        width: stream.width,
        height: stream.height,
        durationSeconds: duration,
      },
      imagery: stream.posterUrl ? { posterUrl: stream.posterUrl, thumbnailUrl: stream.posterUrl } : {},
      temporal: year ? { publishedAt: `${year}-01-01T00:00:00.000Z` } : {},
      channel: 'archives',
      channels,
      tags: [
        ...new Set([
          ...headings,
          ...(year ? [`${Math.floor(year / 10) * 10}s`] : []),
          ARCHIVE_COLLECTION_LABELS[item.collection ?? this.collection],
        ]),
      ],
      subjects,
      environment,
      availability: 'on_demand',
      // No coordinates: archive.org publishes none for these items, so the item
      // is located by its mission, not by an invented point.
      location: { type: 'mission', accuracy: 'mission' },
      source: {
        organization: ARCHIVE_ORGANIZATION,
        assetUrl: `${ARCHIVE_DETAILS_BASE}/${identifier}`,
        metadataUrl: `${ARCHIVE_METADATA_URL}/${identifier}`,
      },
      rights,
      safety: archiveSafety(title, headings, description),
      captionsUrl: stream.captionsUrl,
      ranking: { contentQuality: 0, freshness: 0, baseWeight: 1 },
    };
  }

  validateRights(item: FrontierMediaItem): boolean {
    return rightsAreClear(item.rights);
  }
}

export const prelingerAdapter = new InternetArchiveAdapter('prelinger');
export const usgovfilmsAdapter = new InternetArchiveAdapter('usgovfilms');

/** Every adapter this provider offers, for a caller that wants both collections. */
export const archiveAdapters: ReadonlyArray<InternetArchiveAdapter> = [prelingerAdapter, usgovfilmsAdapter];
