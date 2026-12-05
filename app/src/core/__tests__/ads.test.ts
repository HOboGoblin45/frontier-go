import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ADS_DISABLED, buildAdTagUrl, decideAdBreak, loadAdsConfig, parseAdsConfig, recordBreak, recordWatched,
  type AdBreakContext, type AdLedger, type AdOutcome, type AdsConfig,
} from '../ads';

/**
 * The fixture is shared with the Swift package that the Apple TV app will use
 * (native/FrontierAds). Both suites read the same file, so the iPhone and the
 * TV cannot disagree about when a break happens or what it asks Google for.
 */
const FIXTURE = JSON.parse(readFileSync(
  resolve(__dirname, '../../../../native/FrontierAds/Fixtures/ad-cases.json'), 'utf8',
)) as {
  configs: Record<string, AdsConfig>;
  parse: Array<{ name: string; raw: unknown; enabled: boolean; intervalSeconds?: number; maxAdSeconds?: number; limitedAds?: boolean }>;
  policy: Array<{ name: string; config: string; ledger: AdLedger; ctx: Partial<AdBreakContext>; due: boolean; reason?: string }>;
  record: Array<{ name: string; config: string; ledger: AdLedger; outcome: AdOutcome; now: number; expect: AdLedger }>;
  tags: Array<{ name: string; config: string; muted: boolean; ctx: Record<string, unknown>; url: string }>;
};

const config = (name: string): AdsConfig => (name === 'off' ? ADS_DISABLED : FIXTURE.configs[name]);
const ctx = (c: Partial<AdBreakContext>): AdBreakContext => ({
  nowSeconds: 10000, sdkAvailable: true, suspended: false, pipActive: false, airPlayActive: false, foreground: true, ...c,
});

describe('ads config', () => {
  it('is off unless the published file says otherwise', () => {
    expect(ADS_DISABLED.enabled).toBe(false);
  });

  for (const c of FIXTURE.parse) {
    it(`parse: ${c.name}`, () => {
      const parsed = parseAdsConfig(c.raw);
      expect(parsed.enabled).toBe(c.enabled);
      if (c.intervalSeconds !== undefined) expect(parsed.intervalSeconds).toBe(c.intervalSeconds);
      if (c.maxAdSeconds !== undefined) expect(parsed.maxAdSeconds).toBe(c.maxAdSeconds);
      if (c.limitedAds !== undefined) expect(parsed.limitedAds).toBe(c.limitedAds);
    });
  }

  it('the shared configs parse to themselves', () => {
    for (const c of Object.values(FIXTURE.configs)) expect(parseAdsConfig(c)).toEqual(c);
  });

  it('a network failure, a 404 or bad JSON all mean no ads', async () => {
    const failing = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    const notFound = (async () => new Response('nope', { status: 404 })) as unknown as typeof fetch;
    const garbage = (async () => new Response('{not json', { status: 200 })) as unknown as typeof fetch;
    const good = (async () => new Response(JSON.stringify(FIXTURE.configs.on), { status: 200 })) as unknown as typeof fetch;
    expect((await loadAdsConfig('x', failing)).enabled).toBe(false);
    expect((await loadAdsConfig('x', notFound)).enabled).toBe(false);
    expect((await loadAdsConfig('x', garbage)).enabled).toBe(false);
    expect((await loadAdsConfig('x', good)).enabled).toBe(true);
  });

  it('the committed file the website publishes keeps ads off', () => {
    const shipped = JSON.parse(readFileSync(resolve(__dirname, '../../../data/ads/ads-config.json'), 'utf8'));
    expect(parseAdsConfig(shipped).enabled).toBe(false);
  });
});

describe('ad break policy', () => {
  for (const c of FIXTURE.policy) {
    it(c.name, () => {
      const d = decideAdBreak(config(c.config), c.ledger, ctx(c.ctx));
      expect(d.due).toBe(c.due);
      if (!d.due) expect(d.reason).toBe(c.reason);
    });
  }

  for (const c of FIXTURE.record) {
    it(`record: ${c.name}`, () => {
      expect(recordBreak(config(c.config), c.ledger, c.outcome, c.now)).toEqual(c.expect);
    });
  }

  it('ignores nonsense watch times', () => {
    const l: AdLedger = { watchedSinceBreak: 10, breakTimes: [] };
    expect(recordWatched(l, Number.NaN)).toBe(l);
    expect(recordWatched(l, -5)).toBe(l);
    expect(recordWatched(l, 20).watchedSinceBreak).toBe(30);
  });

  it('ten minutes of footage in short clips adds up to one break', () => {
    const cfg = config('on');
    let ledger: AdLedger = { watchedSinceBreak: 0, breakTimes: [] };
    let breaks = 0;
    let now = 0;
    for (let clip = 0; clip < 40; clip += 1) {
      ledger = recordWatched(ledger, 45);
      now += 45;
      if (decideAdBreak(cfg, ledger, ctx({ nowSeconds: now })).due) {
        breaks += 1;
        ledger = recordBreak(cfg, ledger, 'played', now);
      }
    }
    // 40 x 45 s = 30 min of footage, one break per 10 min.
    expect(breaks).toBe(2);
  });
});

describe('ad tag', () => {
  for (const c of FIXTURE.tags) {
    it(c.name, () => {
      expect(buildAdTagUrl(config(c.config), c.ctx, c.muted)).toBe(c.url);
    });
  }

  it('always opens with an age treatment (child unless teen is published) and never sends an identifier', () => {
    for (const name of Object.keys(FIXTURE.configs)) {
      const cfg = config(name);
      const url = buildAdTagUrl(cfg, {}, false);
      const query = url.split('?')[1];
      const tfat = cfg.ageTreatment === 'teen' ? 'tfat=2' : 'tfat=1';
      expect(query.startsWith(`${tfat}&`)).toBe(true);
      expect(url.indexOf(tfat)).toBeLessThan(500);
      expect(query.split('&').filter((p) => p.startsWith('tfat='))).toEqual([tfat]);
      for (const banned of ['ppid', 'rdid', 'idtype', 'is_lat', 'tfat=0']) {
        expect(query.split('&').some((p) => p.startsWith(banned))).toBe(false);
      }
    }
  });
});
