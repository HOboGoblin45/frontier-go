import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, afterEach } from 'vitest';
import {
  creatorsOf,
  geographicHeadings,
  naraAdapter,
  naraEnvironment,
  naraLocation,
  naraYear,
  pickDigitalObject,
  recordFacts,
  recordGroupName,
  NARA_QUERIES,
  type NaraRecord,
} from '../nara/adapter';
import {
  isFederalAgency,
  naraIsFootage,
  naraRights,
  naraSafety,
  recordMarksPublicDomain,
  type NaraRecordFacts,
} from '../nara/rights';
import { rightsAreClear } from '../../core/types/rights';
import { evaluateEligibility } from '../../core/catalog/eligibility';

const AT = '2026-12-05T00:00:00.000Z';
const FIXTURES = join(process.cwd(), 'src/providers/__tests__/fixtures/nara');

/** Records saved from live Catalog API responses on 2026-12-05. */
function fixture(naId: number): NaraRecord {
  const body = JSON.parse(readFileSync(join(FIXTURES, `${naId}.json`), 'utf8')) as { record: NaraRecord };
  return body.record;
}

function factsOf(naId: number): NaraRecordFacts {
  return recordFacts(fixture(naId));
}

describe('NARA rights, from the record fields', () => {
  it('clears an Unrestricted record with a federal creator', () => {
    const v = naraRights(factsOf(34590), AT);
    expect(v.reason).toBe('');
    expect(v.rights.classification).toBe('government_work');
    expect(rightsAreClear(v.rights)).toBe(true);
    expect(v.rights.basis).toMatch(/federal-creator/);
    expect(v.rights.sourceRightsUrl).toMatch(/archives\.gov/);
  });

  it('rejects a Specific Use Restriction even when the status reads Unrestricted', () => {
    // March of Time outtakes: Unrestricted + Copyright + a Time, Inc. creator.
    const v = naraRights(factsOf(125849585), AT);
    expect(v.rights.classification).toBe('unknown');
    expect(rightsAreClear(v.rights)).toBe(false);
    expect(v.reason).toBe('specific-use-restriction');
  });

  it('rejects every Restricted and Undetermined status, with its own reason', () => {
    const rec = (status: string): NaraRecordFacts => ({ useRestriction: { status }, creators: ['Department of the Interior. Bureau of Reclamation. (1902 - )'] });
    expect(naraRights(rec('Restricted - Fully'), AT).reason).toBe('use-restriction-restricted-fully');
    expect(naraRights(rec('Restricted - Partly'), AT).reason).toBe('use-restriction-restricted-partly');
    expect(naraRights(rec('Restricted - Possibly'), AT).reason).toBe('use-restriction-restricted-possibly');
    expect(naraRights(rec('Undetermined'), AT).reason).toBe('use-restriction-undetermined');
    expect(naraRights({}, AT).reason).toBe('no-use-restriction-status');
    for (const v of [naraRights(rec('Restricted - Possibly'), AT), naraRights(rec('Undetermined'), AT)]) {
      expect(rightsAreClear(v.rights)).toBe(false);
    }
  });

  it('rejects an access restriction and a record with no creator', () => {
    const federalCreator = ['Department of Defense. Department of the Army.'];
    expect(naraRights({ useRestriction: { status: 'Unrestricted' }, accessRestriction: { status: 'Restricted - Possibly' }, creators: federalCreator }, AT).reason)
      .toBe('access-restricted');
    expect(naraRights({ useRestriction: { status: 'Unrestricted' }, creators: [] }, AT).reason).toBe('no-creator');
  });

  it('rejects an Unrestricted status whose note keeps a copyright alive', () => {
    const v = naraRights({
      useRestriction: {
        status: 'Unrestricted',
        note: 'All rights were conveyed to the U.S. Government on Nov. 28, 1962. However, proprietary rights  or existing copyright in footage obtained from other sources by Ford Motor Company may exist.',
      },
      creators: ['Department of the Interior. Bureau of Reclamation.'],
    }, AT);
    expect(v.reason).toBe('use-restriction-note');
    expect(v.rights.classification).toBe('unknown');
  });

  it('rejects a creator that is not a federal agency', () => {
    expect(naraRights({ useRestriction: { status: 'Unrestricted' }, creators: ['Time, Inc.'] }, AT).reason).toBe('creator-not-federal-agency');
    expect(naraRights({ useRestriction: { status: 'Unrestricted' }, creators: ['Ford Motor Company'] }, AT).reason).toBe('creator-not-federal-agency');
  });

  it('reads a creator heading as federal only when it is', () => {
    expect(isFederalAgency('Department of Defense. Department of the Army. Office of the Deputy Chief of Staff.')).toBe(true);
    expect(isFederalAgency('Department of the Interior. Bureau of Reclamation. (1902 - )')).toBe(true);
    expect(isFederalAgency('Tennessee Valley Authority. (1933 - )')).toBe(true);
    expect(isFederalAgency('Office for Emergency Management. Office of War Information.')).toBe(true);
    expect(isFederalAgency('National Park Service')).toBe(true);
    expect(isFederalAgency('Time, Inc.')).toBe(false);
    expect(isFederalAgency('Ford Motor Company')).toBe(false);
    expect(isFederalAgency('CBS News')).toBe(false);
    expect(isFederalAgency('National Broadcasting Company')).toBe(false);
    expect(isFederalAgency('Harmon Foundation')).toBe(false);
    expect(isFederalAgency(undefined)).toBe(false);
  });

  it('accepts a public-domain mark only when the note is unequivocal', () => {
    expect(recordMarksPublicDomain('This film is in the public domain.')).toBe(true);
    expect(recordMarksPublicDomain('These records are in the public domain')).toBe(true);
    // The real Eisenhower composite note: hedged, so it never counts.
    expect(recordMarksPublicDomain('It is likely that certain portions of this composite film are in the public domain while other portions are copyrighted.')).toBe(false);
    expect(recordMarksPublicDomain('Some or all of this material may be in the public domain.')).toBe(false);
    expect(recordMarksPublicDomain(undefined)).toBe(false);
    const v = naraRights({ useRestriction: { status: 'Unrestricted', note: 'This film is in the public domain.' }, creators: ['Harmon Foundation'] }, AT);
    expect(v.rights.classification).toBe('public_domain');
    expect(v.reason).toBe('');
  });
});

describe('NARA editorial, safety and place fields', () => {
  it('reads year, creators and geographic headings off the record', () => {
    expect(naraYear(fixture(39085))).toBe(1945);
    expect(naraYear(fixture(37540))).toBe(1938);
    expect(naraYear(fixture(34590))).toBeUndefined();
    expect(geographicHeadings(fixture(34590))).toEqual(['West Virginia']);
    expect(creatorsOf(fixture(34590))[0]).toMatch(/^Department of Defense/);
    expect(recordGroupName('Records of the Tennessee Valley Authority')).toBe('Tennessee Valley Authority');
    expect(recordGroupName(undefined)).toBeUndefined();
  });

  it('picks the MP4 and never an audio or image object', () => {
    expect(pickDigitalObject(fixture(34590).digitalObjects)?.objectUrl).toMatch(/\.mp4$/);
    // A White House staff recording: audiovisual metadata, mp3 payload.
    expect(pickDigitalObject(fixture(276560103).digitalObjects)).toBeUndefined();
  });

  it('drops ceremonies, remarks and outtakes that are not footage', () => {
    expect(naraIsFootage('BUFFALO VALLEY DAM DISASTER')).toBe(true);
    expect(naraIsFootage('Remarks of Sue Mathis during a briefing')).toBe(false);
    expect(naraIsFootage('Newsreel Outtakes related to the Tennessee Valley Authority')).toBe(false);
    expect(naraIsFootage('Press conference with the Secretary')).toBe(false);
  });

  it('flags slurs, executions and named people honestly', () => {
    expect(naraSafety('Execution of a spy', []).disturbingContent).toBe(true);
    expect(naraSafety('A pickaninny dance', []).disturbingContent).toBe(true);
    expect(naraSafety('Panama Canal Zone', ['Dams']).disturbingContent).toBe(false);
    expect(naraSafety('Remarks at a ceremony', []).identifiablePersons).toBe(true);
  });

  it('keeps combat and war reporting out of a family feed', () => {
    expect(naraSafety('Gun camera views over Tokyo', []).sensitiveMilitaryContent).toBe(true);
    expect(naraSafety('The War, No. 6', []).sensitiveMilitaryContent).toBe(true);
    expect(naraSafety('Bombing run over the marshalling yard', []).sensitiveMilitaryContent).toBe(true);
    expect(naraSafety('Hoover Dam construction', ['Dams']).sensitiveMilitaryContent).toBe(false);
    // A place the record files it under can be the only signal.
    expect(naraSafety('Civic Action', [], ['Vietnam']).sensitiveMilitaryContent).toBe(true);
  });

  it('drops a presidential tape and a funeral, and does not read "satellite" as a launch', () => {
    expect(naraIsFootage('Video Recording of President William Jefferson Clinton at the Summer of Service Forum')).toBe(false);
    expect(naraIsFootage('Funeral service for the Secretary')).toBe(false);
    expect(naraEnvironment('Selected newsreel scenes on Russian satellite countries, Europe')).not.toBe('launch_site');
  });

  it('decides the kind of place from the words', () => {
    expect(naraEnvironment('Hoover Dam construction')).toBe('freshwater');
    expect(naraEnvironment('Ship launching at the shipyard')).toBe('coast');
    expect(naraEnvironment('Logging in the national forest')).toBe('forest');
    expect(naraEnvironment('Rocket launch at Cape Canaveral')).toBe('launch_site');
    expect(naraEnvironment('Panama Canal Zone')).toBe('freshwater');
  });

  it('names a place the record publishes but never invents a point for it', () => {
    const loc = naraLocation(fixture(457363895), null, 'historic_site');
    expect(loc.accuracy).toBe('mission');
    expect(loc.latitude).toBeUndefined();
    expect(loc.longitude).toBeUndefined();
    expect(loc.displayName).toMatch(/Virginia/);
    expect(loc.coordinateSource).toMatch(/no coordinates/);
  });
});

describe('naraAdapter.normalize', () => {
  it('produces a cleared, placed history item from a real Unrestricted record', () => {
    const item = naraAdapter.normalize({ record: fixture(34590), fetchedAt: AT })!;
    expect(item.id).toBe('nara:34590');
    expect(item.provider).toBe('archives');
    expect(item.stream.type).toBe('mp4');
    expect(item.stream.url).toMatch(/^https:\/\/catalog\.archives\.gov\/medialz\/.+\.mp4$/);
    expect(item.channel).toBe('archives');
    expect(item.rights.classification).toBe('government_work');
    expect(rightsAreClear(item.rights)).toBe(true);
    expect(item.location?.displayName).toBe('West Virginia');
    expect(item.source.assetUrl).toBe('https://catalog.archives.gov/id/34590');
    // The catalog publishes no runtime, so none is invented.
    expect(item.stream.durationSeconds).toBeUndefined();
    expect(evaluateEligibility(item).reasons).toContain('quality:no-duration');
  });

  it('keeps the item but rejects the rights when the record is Undetermined', () => {
    const item = naraAdapter.normalize({ record: fixture(37540), fetchedAt: AT })!;
    expect(item.id).toBe('nara:37540');
    expect(item.rights.classification).toBe('unknown');
    expect(rightsAreClear(item.rights)).toBe(false);
    expect(evaluateEligibility(item).reasons).toContain('rights:unknown');
  });

  it('drops an audio object and a non-video record', () => {
    expect(naraAdapter.normalize({ record: fixture(276560103), fetchedAt: AT })).toBeNull();
    const textual: NaraRecord = { ...fixture(34590), generalRecordsTypes: ['Textual Records'], audiovisual: undefined };
    expect(naraAdapter.normalize({ record: textual, fetchedAt: AT })).toBeNull();
  });

  it('drops a record whose title is a briefing or a set of outtakes', () => {
    const remarks = { ...fixture(34590), title: 'Remarks at a briefing' };
    expect(naraAdapter.normalize({ record: remarks, fetchedAt: AT })).toBeNull();
  });

  it('resolves a published place name to a reference point, labelled as one', async () => {
    const fake = (async () => new Response(JSON.stringify({
      body: { hits: { hits: [{ _source: { record: fixture(34590) } }] } },
    }), { headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
    const raws = await naraAdapter.fetchItems({ fetchImpl: fake, limit: 1 });
    expect(raws).toHaveLength(1);
    // The real gazetteer in app/data/places resolves West Virginia to its
    // Natural Earth label point, and says that is what it is.
    expect(raws[0].place?.accuracy).toBe('region');
    expect(raws[0].place?.displayName).toBe('West Virginia');
    expect(raws[0].place?.coordinateSource).toMatch(/Natural Earth/);
  });
});

describe('naraAdapter.fetchItems', () => {
  const realKey = process.env.NARA_API_KEY;
  afterEach(() => {
    if (realKey === undefined) delete process.env.NARA_API_KEY;
    else process.env.NARA_API_KEY = realKey;
  });

  it('sends the API key, pages, dedupes and stops on a non-JSON answer', async () => {
    process.env.NARA_API_KEY = 'test-key';
    const seen: Array<{ url: string; key: string | undefined }> = [];
    const fake = (async (url: string, init?: RequestInit) => {
      const key = (init?.headers as Record<string, string> | undefined)?.['x-api-key'];
      seen.push({ url, key });
      const u = new URL(url);
      const q = u.searchParams.get('q');
      const page = Number(u.searchParams.get('page'));
      if (page > 1) return new Response('<html>shell</html>', { status: 200, headers: { 'content-type': 'text/html' } });
      const rec = { ...fixture(34590), naId: q === 'canal' ? 34591 : 34590 };
      return new Response(JSON.stringify({ body: { hits: { hits: [{ _source: { record: rec } }] } } }), { headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;

    const raws = await naraAdapter.fetchItems({ fetchImpl: fake, limit: 3 });
    expect(seen[0].key).toBe('test-key');
    expect(seen[0].url).toContain('objectType=MP4');
    expect(seen[0].url).toContain(`q=${encodeURIComponent(NARA_QUERIES[0])}`);
    expect(raws.length).toBeGreaterThan(0);
    expect(new Set(raws.map((r) => r.record.naId)).size).toBe(raws.length);
    // limit is a hard ceiling.
    expect(raws.length).toBeLessThanOrEqual(3);
  });

  it('reports a refused key instead of pretending the archive is empty', async () => {
    const warnings: string[] = [];
    const fake = (async () => new Response('{"message":"Forbidden"}', { status: 403, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
    const raws = await naraAdapter.fetchItems({ fetchImpl: fake, limit: 1, logger: { info: () => {}, warn: (m) => warnings.push(m) } });
    expect(raws).toEqual([]);
    expect(warnings.join(' ')).toMatch(/403/);
  });
});
