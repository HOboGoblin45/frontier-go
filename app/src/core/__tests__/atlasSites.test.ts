import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The planetary sites dataset (Moon and Mars).
 *
 * Every pin the Atlas draws away from Earth comes from this file, and every one
 * of them has to be traceable to a page that publishes the coordinate. The test
 * exists to make a fabricated or half-sourced entry fail here rather than on a
 * globe: it checks the schema, the ranges, the longitude convention, the
 * uniqueness of ids, and that each coordinateSource is an https URL that looks
 * like the kind of page it claims to be.
 *
 * Longitude convention, stated once: east-positive, -180..180. Sources that
 * publish the 0..360 east-longitude system (the USGS Gazetteer shapefile, the
 * GISS Mars lander table, the NSSDCA Viking page) are wrapped, and every such
 * entry records both the published `sourceLongitude` and the conversion it
 * underwent in `longitudeConversion`.
 */

interface AtlasSite {
  id: string;
  body: 'moon' | 'mars';
  name: string;
  kind: 'landing' | 'feature';
  featureType?: string;
  lat: number;
  lon: number;
  sourceLongitude: number;
  longitudeConversion: string;
  coordinateSource: string;
  coordinateDatum: string;
  mission?: string;
  date?: string;
  dateSource?: string;
  siteName?: string;
}

const raw: unknown = JSON.parse(
  readFileSync(resolve(__dirname, '../../../data/atlas/sites.json'), 'utf8'),
);

const sites = raw as AtlasSite[];

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isHttpsUrl = (v: unknown): v is string => {
  if (typeof v !== 'string' || !v.startsWith('https://')) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && u.hostname.includes('.');
  } catch {
    return false;
  }
};
const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

describe('atlas sites dataset', () => {
  it('is a non-empty array with both bodies represented', () => {
    expect(Array.isArray(raw)).toBe(true);
    expect(sites.length).toBeGreaterThan(60);
    expect(sites.filter((s) => s.body === 'moon').length).toBeGreaterThan(30);
    expect(sites.filter((s) => s.body === 'mars').length).toBeGreaterThan(30);
  });

  it('carries every required field with the right type', () => {
    for (const s of sites) {
      expect(typeof s.id, s.id).toBe('string');
      expect(s.id.length, s.id).toBeGreaterThan(0);
      expect(['moon', 'mars'], s.id).toContain(s.body);
      expect(typeof s.name, s.id).toBe('string');
      expect(s.name.trim().length, s.id).toBeGreaterThan(0);
      expect(['landing', 'feature'], s.id).toContain(s.kind);
      expect(isFiniteNumber(s.lat), s.id).toBe(true);
      expect(isFiniteNumber(s.lon), s.id).toBe(true);
      expect(isFiniteNumber(s.sourceLongitude), s.id).toBe(true);
      expect(typeof s.longitudeConversion, s.id).toBe('string');
      expect(s.longitudeConversion.length, s.id).toBeGreaterThan(0);
      expect(isHttpsUrl(s.coordinateSource), s.id).toBe(true);
      expect(typeof s.coordinateDatum, s.id).toBe('string');
      expect(s.coordinateDatum.trim().length, s.id).toBeGreaterThan(0);
    }
  });

  it('keeps ids unique and namespaced by body', () => {
    const ids = sites.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of sites) {
      expect(s.id, s.id).toMatch(/^(moon|mars)-[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(s.id.startsWith(s.body + '-'), s.id).toBe(true);
    }
  });

  it('keeps every coordinate inside the globe', () => {
    for (const s of sites) {
      expect(s.lat, s.id).toBeGreaterThanOrEqual(-90);
      expect(s.lat, s.id).toBeLessThanOrEqual(90);
      expect(s.lon, s.id).toBeGreaterThanOrEqual(-180);
      expect(s.lon, s.id).toBeLessThanOrEqual(180);
    }
  });

  it('converts every published longitude consistently and says so', () => {
    for (const s of sites) {
      expect(s.sourceLongitude, s.id).toBeGreaterThanOrEqual(-180);
      expect(s.sourceLongitude, s.id).toBeLessThanOrEqual(360);
      const expected = round5(s.sourceLongitude > 180 ? s.sourceLongitude - 360 : s.sourceLongitude);
      expect(round5(s.lon), s.id).toBe(expected);
      if (s.sourceLongitude > 180) {
        expect(s.longitudeConversion, s.id).toMatch(/wrapped/);
      } else {
        expect(s.longitudeConversion, s.id).toMatch(/^none/);
      }
    }
  });

  it('points every coordinate at a page that publishes a coordinate', () => {
    for (const s of sites) {
      const url = s.coordinateSource;
      const isGazetteer = /^https:\/\/planetarynames\.wr\.usgs\.gov\/Feature\/\d+$/.test(url);
      const isNasaPage = /^https:\/\/[a-z0-9.-]+\.nasa\.gov\//.test(url);
      expect(isGazetteer || isNasaPage, s.id + ' -> ' + url).toBe(true);
      if (s.dateSource !== undefined) {
        expect(isHttpsUrl(s.dateSource), s.id).toBe(true);
      }
    }
  });

  it('gives every landing site a mission and an ISO date', () => {
    const landings = sites.filter((s) => s.kind === 'landing');
    expect(landings.length).toBeGreaterThanOrEqual(15);
    for (const s of landings) {
      expect(typeof s.mission, s.id).toBe('string');
      expect((s.mission ?? '').trim().length, s.id).toBeGreaterThan(0);
      expect(s.date, s.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const parsed = Date.parse(s.date + 'T00:00:00Z');
      expect(Number.isNaN(parsed), s.id).toBe(false);
    }
  });

  it('carries a feature type for every named feature', () => {
    for (const s of sites.filter((x) => x.kind === 'feature')) {
      expect(typeof s.featureType, s.id).toBe('string');
      expect((s.featureType ?? '').length, s.id).toBeGreaterThan(0);
    }
  });

  it('includes every Apollo landing and the Mars landers that reached the surface', () => {
    const missions = sites.filter((s) => s.kind === 'landing').map((s) => s.mission);
    for (const apollo of ['Apollo 11', 'Apollo 12', 'Apollo 14', 'Apollo 15', 'Apollo 16', 'Apollo 17']) {
      expect(missions).toContain(apollo);
    }
    for (const mars of ['Viking 1 Lander', 'Viking 2 Lander', 'Mars Pathfinder', 'Spirit (MER-A)',
      'Opportunity (MER-B)', 'Phoenix', 'Curiosity (Mars Science Laboratory)', 'InSight',
      'Perseverance (Mars 2020)']) {
      expect(missions).toContain(mars);
    }
  });

  it('has the published coordinates for the sites we can cross-check', () => {
    const byId = new Map(sites.map((s) => [s.id, s]));
    const apollo11 = byId.get('moon-apollo-11');
    expect(apollo11?.lat).toBeCloseTo(0.67408, 5);
    expect(apollo11?.lon).toBeCloseTo(23.47297, 5);

    const apollo17 = byId.get('moon-apollo-17');
    expect(apollo17?.lat).toBeCloseTo(20.1908, 4);
    expect(apollo17?.lon).toBeCloseTo(30.77168, 4);

    // Viking 1 is published as 22.27 N, 312.05 E in the 0..360 system.
    const viking1 = byId.get('mars-viking-1');
    expect(viking1?.lat).toBeCloseTo(22.27, 2);
    expect(viking1?.lon).toBeCloseTo(-47.95, 2);
    expect(viking1?.sourceLongitude).toBeCloseTo(312.05, 2);

    // Olympus Mons sits at about 18.65 N, 133.8 W.
    const olympus = byId.get('mars-olympus-mons');
    expect(olympus?.lat).toBeCloseTo(18.65, 1);
    expect(olympus?.lon).toBeCloseTo(-133.8, 1);

    // Jezero, the Perseverance landing site, is about 18.4 N, 77.7 E.
    const jezero = byId.get('mars-jezero');
    expect(jezero?.lat).toBeCloseTo(18.4, 1);
    expect(jezero?.lon).toBeCloseTo(77.7, 1);
  });

  it('has no duplicate place: one pin per name per body', () => {
    const keys = sites.map((s) => s.body + '::' + s.name.toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
  });
});
