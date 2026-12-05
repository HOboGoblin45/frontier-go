import { describe, it, expect } from 'vitest';
import { compareProviderCounts } from '../catalog/sourceGuard';

/**
 * The source-drop guard.
 *
 * The guard exists because a provider returning nothing looked exactly like a
 * provider that had nothing new: no alert, no failing job, a smaller catalog
 * committed. These tests pin the threshold and the two easy false alarms, a
 * new provider and a first ever run.
 */

describe('compareProviderCounts', () => {
  it('reports nothing when the counts are unchanged', () => {
    expect(compareProviderCounts({ nps: 100, nasa: 40 }, { nps: 100, nasa: 40 })).toEqual([]);
  });

  it('passes a 19% drop', () => {
    expect(compareProviderCounts({ nps: 100 }, { nps: 81 })).toEqual([]);
  });

  it('fails a 21% drop', () => {
    const drops = compareProviderCounts({ nps: 100 }, { nps: 79 });
    expect(drops).toHaveLength(1);
    expect(drops[0].provider).toBe('nps');
    expect(drops[0].previous).toBe(100);
    expect(drops[0].current).toBe(79);
  });

  it('fails when a provider disappears', () => {
    const drops = compareProviderCounts({ nps: 100, loc: 401 }, { nps: 100 });
    expect(drops).toHaveLength(1);
    expect(drops[0]).toMatchObject({ provider: 'loc', previous: 401, current: 0, dropFraction: 1 });
  });

  it('passes when a provider is new', () => {
    expect(compareProviderCounts({ nps: 100 }, { nps: 100, loc: 401 })).toEqual([]);
  });

  it('passes when there is no previous catalog', () => {
    expect(compareProviderCounts(null, { nps: 100 })).toEqual([]);
    expect(compareProviderCounts(undefined, { nps: 100 })).toEqual([]);
  });

  it('treats exactly the threshold as a pass and only more as a drop', () => {
    expect(compareProviderCounts({ nps: 100 }, { nps: 80 })).toEqual([]);
    expect(compareProviderCounts({ nps: 100 }, { nps: 79 })).toHaveLength(1);
  });

  it('honours a custom threshold', () => {
    expect(compareProviderCounts({ nps: 100 }, { nps: 90 }, 0.05)).toHaveLength(1);
    expect(compareProviderCounts({ nps: 100 }, { nps: 90 }, 0.5)).toEqual([]);
  });

  it('ignores a provider that was already empty', () => {
    expect(compareProviderCounts({ loc: 0 }, { loc: 0 })).toEqual([]);
    expect(compareProviderCounts({ loc: 0 }, {})).toEqual([]);
  });

  it('reports every provider that dropped, sorted by name', () => {
    const drops = compareProviderCounts(
      { nps: 100, nasa: 50, loc: 10 },
      { nps: 10, nasa: 50, loc: 1 },
    );
    expect(drops.map((d) => d.provider)).toEqual(['loc', 'nps']);
  });
});
