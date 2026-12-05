import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LibraryOfCongressAdapter, type LocPage } from '../loc/adapter';
import { locRights } from '../loc/rights';
import { rightsAreClear } from '../../core/types/rights';
import type { Gazetteer } from '../places';

/**
 * Regression fixture: a real page of
 * https://www.loc.gov/collections/national-screening-room/?fo=json&c=100&sp=1
 * fetched 2026-12-05, trimmed to three records and the pagination block.
 *
 * Why it exists: between 2026-10-26 and 2026-11-30 the LoC part of the catalog
 * went from 403 items to 1 to 0 while the response shape was unchanged. The
 * adapter was turning a Cloudflare rate-limit challenge (HTTP 429 with
 * `Cf-Mitigated: challenge`) into "the collection has ended" and publishing
 * what little it had. These tests pin both halves: the real page still parses,
 * and a challenge is an error rather than an empty archive.
 */
const FIXTURES = new URL('./fixtures/loc/', import.meta.url);
const page1 = JSON.parse(readFileSync(new URL('page1.json', FIXTURES), 'utf8')) as LocPage;
const challengeHtml = readFileSync(new URL('cloudflare-challenge.html', FIXTURES), 'utf8');

const GAZETTEER: Gazetteer = {
  source: 'test gazetteer',
  cities: [['Saint Paul', 'Minnesota', 'United States of America', 44.9537, -93.09, 311527]],
  admin1: [['Minnesota', 'United States of America', 46.2811, -94.3053]],
  countries: [['Japan', 36.2048, 138.2529, 'JP']],
};

const noSleep = async () => {};
const adapter = () => new LibraryOfCongressAdapter(async () => GAZETTEER, { sleep: noSleep });

const emptyPage: LocPage = { results: [], pagination: { next: null } };
const challenge = () => new Response(challengeHtml, {
  status: 429,
  headers: { 'cf-mitigated': 'challenge', 'content-type': 'text/html; charset=UTF-8' },
});

/** Answers page 1 with the fixture, then an empty last page. */
function pageFetch(overrides: Record<number, () => Response> = {}, log?: number[]) {
  return (async (input: string) => {
    const sp = Number(new URL(input).searchParams.get('sp'));
    log?.push(sp);
    if (overrides[sp]) return overrides[sp]();
    return new Response(JSON.stringify(sp === 1 ? page1 : emptyPage), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
}

describe('LoC adapter against a real collection page', () => {
  it('reads every record on the page and asks for the next one only while pagination says so', async () => {
    const asked: number[] = [];
    const raws = await adapter().fetchItems({ fetchImpl: pageFetch({}, asked), limit: 1000 });
    expect(raws).toHaveLength(3);
    expect(asked).toEqual([1, 2]);
  });

  it('normalizes the placed 1917 newsreel as an eligible public-domain clip', async () => {
    const a = adapter();
    const raws = await a.fetchItems({ fetchImpl: pageFetch(), limit: 1000 });
    const stPaul = raws.find((r) => r.result.number_lccn?.[0] === 'mp76000001')!;
    expect(stPaul.place?.displayName).toBe('Saint Paul, Minnesota');

    const item = a.normalize(stPaul)!;
    expect(item.id).toBe('loc:mp76000001');
    expect(item.stream.type).toBe('hls');
    expect(item.stream.url).toMatch(/^https:\/\/tile\.loc\.gov\//);
    expect(item.stream.fallbackUrl).toMatch(/\.mp4$/);
    expect(item.rights.classification).toBe('public_domain');
    expect(rightsAreClear(item.rights)).toBe(true);
    expect(item.subjects).toContain('history');
  });

  it('still refuses the undated-or-foreign and the unplaced records', async () => {
    const a = adapter();
    const raws = await a.fetchItems({ fetchImpl: pageFetch(), limit: 1000 });

    // 1939 USDA: a federal production, so rights clear, but the catalog gives
    // it no place and every clip in this product has to sit somewhere.
    const usda = raws.find((r) => r.result.number_lccn?.[0] === '2021604034')!;
    expect(usda.place).toBeNull();
    expect(a.normalize(usda)).toBeNull();
    expect(locRights({
      date: usda.result.item?.date,
      contributors: usda.result.item?.contributors,
      createdPublished: usda.result.item?.created_published,
      notes: usda.result.item?.notes,
      accessAdvisory: usda.result.item?.access_advisory,
    }, '2026-12-05T00:00:00.000Z').classification).toBe('government_work');

    // 1945 Castle Films: a U.S. publication, but the term has not expired.
    const nagasaki = raws.find((r) => r.result.number_lccn?.[0] === '2015600171')!;
    expect(nagasaki.place?.displayName).toBe('Japan');
    const item = a.normalize(nagasaki)!;
    expect(item.rights.classification).toBe('unknown');
    expect(rightsAreClear(item.rights)).toBe(false);
  });
});

describe('LoC adapter under a rate-limit challenge', () => {
  it('treats a 429 Cloudflare challenge as transient and reads the page once it clears', async () => {
    let calls = 0;
    const fake = (async (input: string) => {
      const sp = Number(new URL(input).searchParams.get('sp'));
      calls += 1;
      if (sp === 1 && calls <= 2) return challenge();
      return new Response(JSON.stringify(sp === 1 ? page1 : emptyPage), { status: 200 });
    }) as unknown as typeof fetch;

    const raws = await adapter().fetchItems({ fetchImpl: fake, limit: 1000 });
    expect(raws).toHaveLength(3);
    expect(calls).toBe(4);
  });

  it('throws instead of publishing a truncated collection when the challenge never clears', async () => {
    const fake = (async () => challenge()) as unknown as typeof fetch;
    await expect(adapter().fetchItems({ fetchImpl: fake }))
      .rejects.toThrow(/Cloudflare challenge|rate limited|giving up on page 1/);
  });

  it('throws when the collection comes back empty rather than reporting zero items', async () => {
    const fake = (async () => new Response(JSON.stringify(emptyPage), { status: 200 })) as unknown as typeof fetch;
    await expect(adapter().fetchItems({ fetchImpl: fake }))
      .rejects.toThrow(/answered with no records/);
  });

  it('honours Retry-After and backs off further on each attempt', async () => {
    const waits: number[] = [];
    let calls = 0;
    const fake = (async () => {
      calls += 1;
      if (calls === 1) return new Response('slow down', { status: 503, headers: { 'retry-after': '3' } });
      if (calls === 2) return new Response('down', { status: 500 });
      return new Response(JSON.stringify(page1), { status: 200 });
    }) as unknown as typeof fetch;

    const a = new LibraryOfCongressAdapter(async () => GAZETTEER, {
      sleep: async (ms) => { waits.push(ms); },
      backoffMs: [1000, 2000, 4000],
    });
    const raws = await a.fetchItems({ fetchImpl: fake, limit: 3 });
    expect(raws).toHaveLength(3);
    expect(waits).toEqual([3000, 2000]);
  });

  it('rejects a 200 that is not a results page, rather than reading it as the end', async () => {
    const fake = (async () => new Response('<html>maintenance</html>', { status: 200, headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch;
    await expect(adapter().fetchItems({ fetchImpl: fake }))
      .rejects.toThrow(/giving up on page 1/);
  });
});
