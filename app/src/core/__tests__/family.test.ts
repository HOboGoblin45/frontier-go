import { describe, it, expect } from 'vitest';
import { familyReview, reviewQueue } from '../catalog/family';
import { evaluateEligibility, productionItems } from '../catalog/eligibility';
import { makeItem } from './fixtures';
import type { FrontierSubject } from '../types/subjects';

/**
 * Realistic provider-shaped text, not synthetic strings. Every title below is
 * the kind of thing the history sources actually publish, which is the only
 * way the term lists get exercised the way they will in a run.
 */
function text(title: string, description?: string, subjects?: FrontierSubject[]) {
  return makeItem({ id: `t-${title.slice(0, 24)}`, title, description, subjects });
}

const PASS_TITLES: Array<[string, string, FrontierSubject[] | undefined]> = [
  ['Building Hoover Dam', 'Concrete pours and penstock assembly, 1935.', ['landmarks']],
  ['Grizzly bear fishing for salmon', 'A bear waits at the rapids below the falls.', ['mammals']],
  ['Grand Canyon from the South Rim', 'Morning light across the canyon.', ['landscapes']],
  ['Apollo 11 Moon landing', 'The lunar module settles on the Sea of Tranquility.', ['space']],
  ['Yellowstone’s Old Faithful erupts', 'A geyser column seen from the boardwalk.', ['landscapes']],
  ['The Wright Brothers at Kill Devil Hills', 'Glider flights on the Outer Banks.', ['history']],
  ['A walk along Battle Creek', 'Cottonwoods and cold water in southern Utah.', ['landscapes']],
  ['Webb Space Telescope unfolds its sunshield', 'Five layers tension over two weeks.', ['space']],
  ['Ranger talk on the geology of the Grand Tetons', 'Faulting, ice and granite.', ['landscapes']],
  ['Painting the Golden Gate Bridge', 'A maintenance crew works the south tower.', ['landmarks']],
  ['Deer grazing in Cades Cove', 'White-tailed deer at the meadow edge.', ['mammals']],
  // Battlefields, monuments and military machines are history and engineering
  // (owner decision 2026-12-05): they stay in the feed.
  ['Battle of the Atlantic', 'U-576 and Convoy KS-520 off Cape Hatteras.', ['history']],
  ['World War II shipwrecks off Cape Hatteras', 'Archaeology of an underwater battlefield.', ['history']],
  ['Civil War soldier’s letters', 'A sergeant writes home from the front.', ['history']],
  ['Pearl Harbor: 75th anniversary dive', 'A Japanese midget submarine at the bottom.', ['history']],
  ['Gettysburg battlefield at sunrise', 'Monuments along Cemetery Ridge.', ['history']],
];

const BLOCK_TITLES: Array<[string, string, FrontierSubject[] | undefined]> = [
  ['The execution of the conspirators', 'Hangings inside the arsenal yard.', ['history']],
  ['Autopsy of a fallen soldier', 'A field hospital procedure, 1864.', ['history']],
  ['Dismembered remains at the wreck', 'Debris and remains on the reef.', ['history']],
  ['Corpses on the battlefield', 'The field after the assault.', ['history']],
  ['Torture of prisoners at the fort', 'Interrogation in the guardhouse.', ['history']],
  ['Nude bathing in the river', 'Summer at the swimming hole.', ['history']],
  ['Blackface minstrel performance', 'A stage act from the 1920s.', ['history']],
  ['A beheading in the town square', 'Newsreel from 1932.', ['history']],
  ['Gory scenes from the operating table', 'An early surgical film.', ['history']],
];

const REVIEW_TITLES: Array<[string, string, FrontierSubject[] | undefined]> = [
  ['Massacre at Wounded Knee', 'The 1890 attack and its aftermath.', ['native_heritage']],
  ['Lynching in the American South', 'A community remembers.', ['history']],
  ['Liberation of a concentration camp', 'Allied troops enter the gates, 1945.', ['history']],
  ['Holocaust survivors return', 'Testimony at the memorial.', ['history']],
  ['Newsreel of the front', 'Warning: graphic footage from the field.', ['history']],
  ['The 1915 flood film', 'Viewer discretion advised.', ['history']],
  ['Suicide prevention on the bridge', 'Nets under the Golden Gate.', ['landmarks']],
];

// Classroom standard (owner decision 2026-12-05): historical war footage,
// prisons, riots, disasters, slavery history and predation all stay in.
const CLASSROOM_TITLES: Array<[string, string, FrontierSubject[] | undefined]> = [
  ['Combat footage from the Pacific front', 'Marines advance under fire.', ['history']],
  ['Bombing of the harbor, 1941', 'Ships burn at their moorings.', ['history']],
  ['Wounded soldiers at the field hospital', 'Surgeons work through the night.', ['history']],
  ['Andersonville prison camp', 'The stockade and its spring.', ['history']],
  ['Riot on Main Street, 1968', 'National Guard on the courthouse steps.', ['history']],
  ['The Johnstown Flood disaster', 'The dam gives way above the valley.', ['history']],
  ['Grizzly bear steals a wolf kill', 'A bear drags a kill away from the pack.', ['mammals']],
  ['Wolves at an elk carcass', 'The pack feeds in the Lamar Valley.', ['mammals']],
  ['Slavery at White Haven', 'Enslaved families on the Ulysses S. Grant farm.', ['history']],
  ['Segregation-era school photographs', 'Separate classrooms in the 1940s.', ['history']],
  ['No casualties reported at the wreck', 'The crew reached the shore at dawn.', ['history']],
  ['The crew executed a perfect docking', 'Gemini 8 meets the Agena.', ['space']],
];

describe('family review', () => {
  it('passes every ordinary history, nature and science title', () => {
    for (const [title, description, subjects] of PASS_TITLES) {
      const result = familyReview(text(title, description, subjects));
      expect(result.verdict, `${title}: ${result.reasons.join(',')}`).toBe('pass');
      expect(result.reasons).toEqual([]);
    }
  });

  it('blocks every unambiguous violation', () => {
    for (const [title, description, subjects] of BLOCK_TITLES) {
      const result = familyReview(text(title, description, subjects));
      expect(result.verdict, title).toBe('block');
      expect(result.reasons.length, title).toBeGreaterThan(0);
      expect(result.reasons[0].startsWith('block:'), title).toBe(true);
    }
  });

  it('passes historical war, prison, disaster, slavery and predation titles', () => {
    for (const [title, description, subjects] of CLASSROOM_TITLES) {
      const result = familyReview(text(title, description, subjects));
      expect(result.verdict, `${title}: ${result.reasons.join(',')}`).toBe('pass');
    }
  });

  it('sends every graphic-warning, atrocity and camp title to a person', () => {
    for (const [title, description, subjects] of REVIEW_TITLES) {
      const result = familyReview(text(title, description, subjects));
      expect(result.verdict, title).toBe('review');
      expect(result.reasons.length, title).toBeGreaterThan(0);
      expect(result.reasons.every((r) => r.startsWith('review:')), title).toBe(true);
    }
  });

  it('covers the three verdicts with at least 25 titles', () => {
    const total = PASS_TITLES.length + BLOCK_TITLES.length + REVIEW_TITLES.length;
    expect(total).toBeGreaterThanOrEqual(25);
    expect(PASS_TITLES.length).toBeGreaterThanOrEqual(10);
    expect(BLOCK_TITLES.length).toBeGreaterThanOrEqual(8);
    expect(REVIEW_TITLES.length).toBeGreaterThanOrEqual(7);
  });

  it('fails closed when there is no text to judge', () => {
    expect(familyReview(makeItem({ id: 'empty', title: '', description: undefined })).verdict)
      .toBe('review');
    expect(familyReview(makeItem({ id: 'blank', title: '   ', description: '  ' })).reasons)
      .toEqual(['review:missing-text']);
  });

  it('does not block on a place name that contains a trigger word', () => {
    // A place name must not send an item anywhere; the guards mask 'kill' in
    // 'Kill Devil Hills', and 'battle' is no longer a trigger at all.
    const battleCreek = familyReview(text('A walk along Battle Creek'));
    expect(battleCreek.verdict).toBe('pass');
    const killDevil = familyReview(text('The Wright Brothers at Kill Devil Hills'));
    expect(killDevil.verdict).toBe('pass');
  });

  it('does not mistake a compound for its root word', () => {
    // 'beheading' has its own entry; it must not also report 'behead'.
    const film = familyReview(text('A beheading in the town square'));
    expect(film.verdict).toBe('block');
    expect(film.reasons).toContain('block:beheading');
    expect(film.reasons).not.toContain('block:behead');
  });

  it('does not fire inside ordinary words', () => {
    for (const title of ['Warm Springs, Georgia', 'Marine biology survey of the reef', 'Death Valley in bloom']) {
      expect(familyReview(text(title)).verdict, title).toBe('pass');
    }
  });

  it('is case-folded', () => {
    expect(familyReview(text('CORPSES ON THE FIELD')).verdict).toBe('block');
    expect(familyReview(text('MASSACRE AT WOUNDED KNEE')).verdict).toBe('review');
  });

  it('reads the description as well as the title', () => {
    const result = familyReview(
      text('A day at the camp', 'Footage of the gas chamber at the memorial.', ['history']),
    );
    expect(result.verdict).toBe('review');
    expect(result.reasons).toContain('review:gas chamber');
  });
});

describe('family gate in production eligibility', () => {
  it('keeps a blocked item out and records the reason in the existing form', () => {
    const item = text('Corpses on the battlefield', 'The field after the assault.', ['history']);
    const { eligible, reasons } = evaluateEligibility(item);
    expect(eligible).toBe(false);
    expect(reasons).toContain('family:block:corpses');
  });

  it('keeps a review item out, so nothing publishes before a person sees it', () => {
    const item = text('Massacre at Wounded Knee', 'The 1890 attack.', ['native_heritage']);
    const { eligible, reasons } = evaluateEligibility(item);
    expect(eligible).toBe(false);
    expect(reasons).toContain('family:review:massacre');
    expect(productionItems([item])).toHaveLength(0);
  });

  it('still publishes an ordinary item', () => {
    const item = text('Building Hoover Dam', 'Concrete pours, 1935.', ['landmarks']);
    expect(evaluateEligibility(item)).toEqual({ eligible: true, reasons: [] });
  });

  it('lists review items only, with the terms that sent them there', () => {
    const items = [
      text('Building Hoover Dam'),
      text('Massacre at Wounded Knee'),
      text('Autopsy of a fallen soldier'),
      text('Andersonville prison camp'),
      text('Bombing of the harbor, 1941'),
    ];
    const queue = reviewQueue(items);
    expect(queue.map((q) => q.title).sort()).toEqual(
      ['Massacre at Wounded Knee'].sort(),
    );
    expect(queue.every((q) => q.reasons.length > 0 && q.reasons.every((r) => r.startsWith('review:'))))
      .toBe(true);
  });
});
