import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  InternetArchiveAdapter,
  archiveDownloadUrl,
  parseRuntime,
  resolveArchiveStream,
  untidyTitle,
} from '../archive/adapter';
import type { ArchiveMetadata, ArchiveSearchDoc } from '../archive/adapter';
import {
  ARCHIVE_RIGHTS_BASIS,
  archiveEnvironment,
  archiveRights,
  archiveSafety,
  archiveSubjectKeywords,
  classifyArchiveRights,
} from '../archive/rights';
import { rightsAreClear } from '../../core/types/rights';
import { evaluateEligibility } from '../../core/catalog/eligibility';

const AT = '2026-12-05T00:00:00.000Z';

/**
 * Fixtures are real archive.org responses captured 2026-12-05 and trimmed to
 * the fields this adapter reads. Nothing in them is invented.
 */
function fixture<T>(name: string): T {
  return JSON.parse(readFileSync(new URL(`./fixtures/archive/${name}.json`, import.meta.url), 'utf8')) as T;
}

const metadata = (id: string) => fixture<ArchiveMetadata>(`metadata-${id}`);
const scrape = fixture<{ items: ArchiveSearchDoc[]; cursor?: string | null }>('scrape-prelinger');
const doc = (id: string): ArchiveSearchDoc => {
  const found = scrape.items.find((d) => d.identifier === id);
  if (!found) throw new Error(`fixture has no ${id}`);
  return found;
};

describe('Internet Archive rights: licence URL first', () => {
  it('clears CC0, the Public Domain Mark and the retired public-domain deed', () => {
    const cc0 = classifyArchiveRights({ licenseurl: 'http://creativecommons.org/publicdomain/zero/1.0/' });
    expect(cc0.classification).toBe('cc0');
    expect(cc0.cleared).toBe(true);
    expect(ARCHIVE_RIGHTS_BASIS[cc0.reason]).toBe('archive:cc0-1.0');

    const mark = classifyArchiveRights({ licenseurl: 'http://creativecommons.org/publicdomain/mark/1.0/' });
    expect(mark.classification).toBe('public_domain');
    expect(ARCHIVE_RIGHTS_BASIS[mark.reason]).toBe('archive:public-domain-mark-1.0');

    for (const url of [
      'http://creativecommons.org/licenses/publicdomain/',
      'http://creativecommons.org/licenses/publicdomain',
      'http://creativecommons.org/licenses/publicdomain/prelinger/',
      'http://creativecommons.org/licenses/publicdomain/zero/1.0/',
    ]) {
      const d = classifyArchiveRights({ licenseurl: url });
      expect(d.classification, url).toBe('public_domain');
      expect(d.cleared, url).toBe(true);
      expect(ARCHIVE_RIGHTS_BASIS[d.reason], url).toBe('archive:cc-public-domain-certification-1.0-us');
    }
  });

  it('rejects every other Creative Commons licence, including the non-commercial ones', () => {
    for (const url of [
      'http://creativecommons.org/licenses/by/3.0/',
      'http://creativecommons.org/licenses/by-sa/3.0/',
      'http://creativecommons.org/licenses/by-nc/3.0/',
      'http://creativecommons.org/licenses/by-nc-sa/3.0/',
      'http://creativecommons.org/licenses/by-nc-nd/4.0/',
    ]) {
      const d = classifyArchiveRights({ licenseurl: url });
      expect(d.cleared, url).toBe(false);
      expect(d.reason, url).toBe('cc_license_not_public_domain');
      expect(d.classification).toBe('unknown');
    }
  });

  it('rejects a licence from anywhere else', () => {
    const d = classifyArchiveRights({ licenseurl: 'https://example.org/some-licence' });
    expect(d.cleared).toBe(false);
    expect(d.reason).toBe('other_license');
  });

  it('reads rights text only when it says public domain, and never a qualifier', () => {
    expect(classifyArchiveRights({ rights: 'Public domain.' }).cleared).toBe(true);
    // A real Prelinger record: a copyright line that ends with the statement.
    expect(classifyArchiveRights({ rights: '"Copyright 1921 F. S. Wythe Pictures Corporation." Public domain.' }).cleared).toBe(true);

    expect(classifyArchiveRights({ rights: 'No known copyright restrictions.' }).reason).toBe('rights_text_not_public_domain');
    expect(classifyArchiveRights({ rights: 'Copyright owned by Prelinger Archives.' }).reason).toBe('rights_text_not_public_domain');
    expect(classifyArchiveRights({ rights: 'no notice on film' }).reason).toBe('rights_text_not_public_domain');
    expect(classifyArchiveRights({ rights: 'Copyright status unknown, possibly public domain' }).cleared).toBe(false);
  });

  it('rejects an item with no rights record at all, however downloadable it is', () => {
    const d = classifyArchiveRights({});
    expect(d.cleared).toBe(false);
    expect(d.reason).toBe('no_rights_record');
    expect(ARCHIVE_RIGHTS_BASIS[d.reason]).toBe('archive:no-rights-record');
    expect(doc('0001_Beef_Rings_the_Bell_00_00_41_00').licenseurl).toBeUndefined();
  });

  it('lets the licence URL win over a rights line that contradicts it', () => {
    const d = classifyArchiveRights({
      licenseurl: 'http://creativecommons.org/publicdomain/zero/1.0/',
      rights: 'Copyright owned by Prelinger Archives.',
    });
    expect(d.cleared).toBe(true);
    expect(d.reason).toBe('cc0');
  });

  it('stores the licence URL it read, and fails the gate on a rejection', () => {
    const cleared = archiveRights(classifyArchiveRights({ licenseurl: 'http://creativecommons.org/licenses/publicdomain/' }), 'prelinger', AT);
    expect(cleared.classification).toBe('public_domain');
    expect(cleared.commercialUseAllowed).toBe(true);
    expect(cleared.sourceRightsUrl).toBe('http://creativecommons.org/licenses/publicdomain/');
    expect(cleared.sourceTermsUrl).toBe('https://archive.org/about/terms');
    expect(cleared.cachingAllowed).toBe(false);
    expect(cleared.attributionText).toMatch(/Prelinger/);
    expect(rightsAreClear(cleared)).toBe(true);

    const rejected = archiveRights(classifyArchiveRights({}), 'prelinger', AT);
    expect(rejected.commercialUseAllowed).toBe(false);
    expect(rightsAreClear(rejected)).toBe(false);
  });
});

describe('Internet Archive derivative selection', () => {
  it('takes the h.264 MP4 and not the MPEG-2 or Ogg transcodes', () => {
    const stream = resolveArchiveStream(metadata('changing_city'), 'changing_city')!;
    expect(stream.url).toBe('https://archive.org/download/changing_city/changing_city.mp4');
    expect(stream.width).toBe(640);
    expect(stream.height).toBe(480);
    expect(stream.durationSeconds).toBeCloseTo(965.18, 1);
    expect(stream.bytes).toBe(100583635);
    expect(stream.posterUrl).toBe('https://archive.org/download/changing_city/changing_city.png');
    expect(stream.captionsUrl).toBe('https://archive.org/download/changing_city/changing_city.asr.vtt');
  });

  it('encodes spaces in file names and prefers the 1080p derivative', () => {
    const stream = resolveArchiveStream(metadata('4-2-food-conservation'), '4-2-food-conservation')!;
    expect(stream.url).toBe('https://archive.org/download/4-2-food-conservation/4-2%20Food%20Conservation.mp4');
    expect(stream.width).toBe(1920);
    expect(stream.height).toBe(1080);
    expect(stream.durationSeconds).toBeCloseTo(614.87, 1);
  });

  it('uses the archive-wide thumbnail when the item has no poster of its own', () => {
    const stream = resolveArchiveStream(metadata('200384_Hypnosis'), '200384_Hypnosis')!;
    expect(stream.url).toMatch(/200384_Hypnosis_master\.intros\.mp4$/);
    expect(stream.posterUrl).toBe('https://archive.org/download/200384_Hypnosis/__ia_thumb.jpg');
    expect(stream.captionsUrl).toBeUndefined();
  });

  it('falls back to a frame when there is no thumbnail either', () => {
    const noThumb: ArchiveMetadata = {
      files: [
        { name: 'x.mp4', format: 'h.264', size: '10', length: '600', height: '480', width: '640' },
        { name: 'x.thumbs/x_000001.jpg', format: 'Thumbnail' },
        { name: 'x.thumbs/x_000030.jpg', format: 'Thumbnail' },
        { name: 'x.thumbs/x_000060.jpg', format: 'Thumbnail' },
      ],
    };
    expect(resolveArchiveStream(noThumb, 'x')!.posterUrl).toBe('https://archive.org/download/x/x.thumbs/x_000030.jpg');
  });

  it('refuses an item with no MP4 derivative', () => {
    const onlyMpeg2: ArchiveMetadata = {
      files: [{ name: 'a.mpeg', format: 'MPEG2', size: '10', height: '480', width: '640' }],
    };
    expect(resolveArchiveStream(onlyMpeg2, 'a')).toBeNull();
    expect(resolveArchiveStream({ files: [] }, 'a')).toBeNull();
    expect(resolveArchiveStream(null, 'a')).toBeNull();
  });

  it('prefers h.264 over the low-bitrate transcode at the same size, and caps at 1080p', () => {
    const meta: ArchiveMetadata = {
      files: [
        { name: 'low_512kb.mp4', format: '512Kb MPEG4', size: '900', height: '480', width: '640' },
        { name: 'main.mp4', format: 'h.264', size: '500', height: '480', width: '640' },
        { name: 'uhd.mp4', format: 'h.264', size: '9000', height: '2160', width: '3840' },
        { name: 'hd.mp4', format: 'h.264', size: '3000', height: '1080', width: '1920' },
      ],
    };
    expect(resolveArchiveStream(meta, 'x')!.url).toBe('https://archive.org/download/x/hd.mp4');

    const only4k: ArchiveMetadata = {
      files: [
        { name: 'big.mp4', format: 'h.264', size: '9000', height: '2160' },
        { name: 'smaller.mp4', format: 'h.264', size: '5000', height: '1440' },
      ],
    };
    expect(resolveArchiveStream(only4k, 'x')!.url).toBe('https://archive.org/download/x/smaller.mp4');
  });

  it('builds download URLs and parses runtimes', () => {
    expect(archiveDownloadUrl('id', 'a b/c.mp4')).toBe('https://archive.org/download/id/a%20b/c.mp4');
    expect(parseRuntime('0:16:05')).toBe(965);
    expect(parseRuntime('10:00')).toBe(600);
    expect(parseRuntime('')).toBeUndefined();
    expect(parseRuntime('need meta')).toBeUndefined();
  });
});

describe('article-inverted titles', () => {
  it('moves a trailing article to the front', () => {
    expect(untidyTitle('Changing City, The')).toBe('The Changing City');
    expect(untidyTitle('Unique Contribution, The (Part I)')).toBe('Unique Contribution, The (Part I)');
    expect(untidyTitle('A Trip Down Market Street')).toBe('A Trip Down Market Street');
  });
});

describe('Internet Archive normalisation', () => {
  const adapter = new InternetArchiveAdapter('prelinger');
  const raw = (id: string, meta = metadata(id), searchDoc = doc(id)) => ({
    identifier: id,
    collection: 'prelinger' as const,
    doc: searchDoc,
    meta,
    stream: resolveArchiveStream(meta, id) ?? undefined,
    decision: classifyArchiveRights(searchDoc),
    fetchedAt: AT,
  });

  it('produces an eligible MP4 item with no coordinates and a mission location', () => {
    const item = adapter.normalize(raw('changing_city'))!;
    expect(item.id).toBe('archives:changing_city');
    expect(item.title).toBe('The Changing City');
    expect(item.stream.type).toBe('mp4');
    expect(item.stream.url).toMatch(/changing_city\.mp4$/);
    expect(item.subtitle).toBe('2003');
    expect(item.channel).toBe('archives');
    expect(item.channels).toContain('archives');
    expect(item.subjects).toContain('history');
    expect(item.tags).not.toContain('need meta');
    expect(item.location).toEqual({ type: 'mission', accuracy: 'mission' });
    expect(item.location?.latitude).toBeUndefined();
    expect(item.location?.longitude).toBeUndefined();
    expect(item.location?.coordinateSource).toBeUndefined();
    expect(item.captionsUrl).toMatch(/\.asr\.vtt$/);
    expect(item.rights.sourceRightsUrl).toBe('http://creativecommons.org/licenses/publicdomain/');
    expect(evaluateEligibility(item).eligible).toBe(true);
  });

  it('keeps the item keywords as tags for later subject mapping', () => {
    const item = adapter.normalize(raw('ATripDownMarketStreet_HD'))!;
    expect(item.tags.join(' ')).toMatch(/san francisco/i);
    expect(item.tags).toContain('earthquakes');
    expect(item.tags).toContain('1900s');
    expect(item.tags).toContain('Prelinger Archives');
  });

  it('clears an item whose licence is only in the rights text', () => {
    const item = adapter.normalize(raw('200384_Hypnosis'))!;
    expect(item.rights.classification).toBe('public_domain');
    expect(item.rights.basis).toBe('archive:rights-text-public-domain');
    expect(rightsAreClear(item.rights)).toBe(true);
  });

  it('rejects an item with a non-public-domain licence, an unrecorded one, no stream, and no duration', () => {
    expect(adapter.normalize(raw('AllIsWellH264'))).toBeNull();
    expect(adapter.normalize(raw('0001_Beef_Rings_the_Bell_00_00_41_00'))).toBeNull();
    expect(adapter.normalize({ ...raw('changing_city'), stream: undefined })).toBeNull();

    const noLength: ArchiveMetadata = {
      metadata: { identifier: 'x', title: 'A film', licenseurl: 'http://creativecommons.org/licenses/by/3.0/' },
      files: [{ name: 'x.mp4', format: 'h.264', size: '10', height: '480', width: '640' }],
    };
    expect(adapter.normalize(raw('changing_city', noLength, { identifier: 'x', title: 'A film', licenseurl: 'http://creativecommons.org/publicdomain/zero/1.0/' } as ArchiveSearchDoc))).toBeNull();
  });

  it('drops a film longer than the product allows (a 28-minute government film)', () => {
    // gov.archives.arc.36876 is 1,729s of 320x240 in its only MP4 derivative.
    const item = adapter.normalize({
      identifier: 'gov.archives.arc.36876',
      collection: 'usgovfilms',
      doc: { identifier: 'gov.archives.arc.36876', title: 'TUNNEL DESTRUCTION', licenseurl: 'http://creativecommons.org/publicdomain/zero/1.0/' },
      meta: metadata('gov.archives.arc.36876'),
      stream: resolveArchiveStream(metadata('gov.archives.arc.36876'), 'gov.archives.arc.36876'),
      decision: classifyArchiveRights({ licenseurl: 'http://creativecommons.org/publicdomain/zero/1.0/' }),
      fetchedAt: AT,
    });
    expect(item).toBeNull();
  });
});

describe('Internet Archive fetchItems', () => {
  it('counts every item, hydrates only rights-cleared ones, and never fetches rejected metadata', async () => {
    const adapter = new InternetArchiveAdapter('prelinger');
    const calls: string[] = [];
    const fake = (async (url: string) => {
      calls.push(url);
      if (url.includes('advancedsearch')) {
        return new Response(JSON.stringify({ response: { numFound: scrape.items.length } }));
      }
      if (url.includes('services/search/v1/scrape')) {
        return new Response(JSON.stringify({ items: scrape.items, cursor: null, total: scrape.items.length }));
      }
      const id = decodeURIComponent(url.slice(url.lastIndexOf('/') + 1));
      if (id === 'changing_city') return new Response(JSON.stringify(metadata('changing_city')));
      return new Response('gone', { status: 404 });
    }) as unknown as typeof fetch;

    const raws = await adapter.fetchItems({ fetchImpl: fake, limit: 5 });
    const hydrateCalls = calls.filter((c) => c.includes('/metadata/')).map((c) => decodeURIComponent(c.split('/').pop()!));

    expect(calls[0]).toContain('advancedsearch');
    expect(raws).toHaveLength(1);
    expect(raws[0].identifier).toBe('changing_city');
    // Hydrated only the cleared items, never AllIsWellH264 or the rights-less ones.
    expect(hydrateCalls).not.toContain('AllIsWellH264');
    expect(hydrateCalls).not.toContain('0001_Beef_Rings_the_Bell_00_00_41_00');
    expect(adapter.stats.fetched).toBe(scrape.items.length);
    expect(adapter.stats.rightsRejected).toEqual({
      no_rights_record: 1,
      cc_license_not_public_domain: 1,
    });
    expect(adapter.stats.rightsPassed).toBe(6);
  });

  it('walks a second cursor page instead of stopping at the first', async () => {
    const adapter = new InternetArchiveAdapter('usgovfilms');
    let page = 0;
    const fake = (async (url: string) => {
      if (url.includes('advancedsearch')) return new Response(JSON.stringify({ response: { numFound: 2 } }));
      if (url.includes('scrape')) {
        page += 1;
        return new Response(JSON.stringify(page === 1
          ? { items: [{ identifier: 'a', licenseurl: 'http://creativecommons.org/publicdomain/zero/1.0/' }], cursor: 'next' }
          : { items: [{ identifier: 'b', licenseurl: 'http://creativecommons.org/publicdomain/zero/1.0/' }], cursor: null }));
      }
      const id = url.slice(url.lastIndexOf('/') + 1);
      return new Response(JSON.stringify({
        metadata: { identifier: id, title: `Film ${id}` },
        files: [{ name: `${id}.mp4`, format: 'h.264', size: '10', length: '600', height: '480', width: '640' }],
      }));
    }) as unknown as typeof fetch;
    const raws = await adapter.fetchItems({ fetchImpl: fake, limit: 2 });
    expect(page).toBe(2);
    expect(raws.map((r) => r.identifier)).toEqual(['a', 'b']);
    expect(raws.every((r) => r.stream.height === 480)).toBe(true);
  });
});

describe('Internet Archive safety and environment', () => {
  it('flags caricature, slurs and graphic records for the family feed', () => {
    expect(archiveSafety('Watermelon contest', ['African Americans--Caricatures and cartoons']).disturbingContent).toBe(true);
    expect(archiveSafety('A pickaninny dance', []).disturbingContent).toBe(true);
    expect(archiveSafety('Execution of Czolgosz', ['Executions and executioners']).graphicContent).toBe(true);
    expect(archiveSafety('Personal Hygiene', ['Sex education']).explicitContent).toBe(true);
    expect(archiveSafety('Atomic Bomb Test', ['Nuclear weapons']).sensitiveMilitaryContent).toBe(true);
    expect(archiveSafety('Longines Chronoscope with Selwyn Lloyd', ['Interview']).identifiablePersons).toBe(true);
    expect(archiveSafety('Irrigation for the Northern Plains', ['Agriculture: Irrigation']).disturbingContent).toBe(false);
  });

  it('reads the kind of place from the film\'s own words', () => {
    expect(archiveEnvironment('Alaska\'s Silver Millions')).toBe('polar');
    expect(archiveEnvironment('American Harvest')).toBe('grassland');
    expect(archiveEnvironment('Yacht race in the harbour')).toBe('coast');
    expect(archiveEnvironment('The Changing City')).toBe('historic_site');
  });

  it('splits keyword lists and drops uploader placeholders', () => {
    expect(archiveSubjectKeywords('Hunting; Animals: Dogs; need meta')).toEqual(['Hunting', 'Animals: Dogs']);
    expect(archiveSubjectKeywords(['Fish', 'Agriculture: Food industry: Canning'])).toHaveLength(2);
    expect(archiveSubjectKeywords(undefined)).toEqual([]);
  });
});
