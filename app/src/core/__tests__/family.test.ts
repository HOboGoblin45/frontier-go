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
];

const BLOCK_TITLES: Array<[string, string, FrontierSubject[] | undefined]> = [
  ['Massacre at Wounded Knee', 'The 1890 attack and its aftermath.', ['native_heritage']],
  ['The execution of the conspirators', 'Hangings inside the arsenal yard.', ['history']],
  ['Autopsy of a fallen soldier', 'A field hospital procedure, 1864.', ['history']],
  ['Dismembered remains at the wreck', 'Debris and remains on the reef.', ['history']],
  ['Lynching in the American South', 'A community remembers.', ['history']],
  ['Corpses on the battlefield', 'The field after the assault.', ['history']],
  ['Torture of prisoners at the fort', 'Interrogation in the guardhouse.', ['history']],
  ['Nude bathing in the river', 'Summer at the swimming hole.', ['history']],
  ['Blackface minstrel performance', 'A stage act from the 1920s.', ['history']],
  ['Carcasses left after the hunt', 'Bones on the prairie.', ['mammals']],
];

const REVIEW_TITLES: Array<[string, string, FrontierSubject[] | undefined]> = [
  ['Battle of the Atlantic', 'U-576 and Convoy KS-520 off Cape Hatteras.', ['history']],
  ['World War II shipwrecks off Cape Hatteras', 'Archaeology of an underwater battlefield.', ['history']],
  ['Civil War soldier’s letters', 'A sergeant writes home from the front.', ['history']],
  ['Pearl Harbor: 75th anniversary dive', 'A Japanese midget submarine at the bottom.', ['history']],
  ['Andersonville prison camp', 'The stockade and its spring.', ['history']],
  ['Riot on Main Street, 1968', 'National Guard on the courthouse steps.', ['history']],
  ['The Johnstown Flood disaster', 'The dam gives way above the valley.', ['history']],
  ['Grizzly bear steals a wolf kill', 'A bear drags a kill away from the pack.', ['mammals']],
  ['Slavery at White Haven', 'Enslaved families on the Ulysses S. Grant farm.', ['history']],
  ['Segregation-era school photographs', 'Separate classrooms in the 1940s.', ['history']],
  ['No casualties reported at the wreck', 'The crew reached the shore at dawn.', ['history']],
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

  it('sends every war, prison, disaster and animal-kill title to a person', () => {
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
    // 'battle' is a review term and never a block term, so a place name cannot
    // block; the guards exist so it cannot flood the queue either.
    const battleCreek = familyReview(text('A walk along Battle Creek'));
    expect(battleCreek.verdict).toBe('pass');
    const killDevil = familyReview(text('The Wright Brothers at Kill Devil Hills'));
    expect(killDevil.verdict).toBe('pass');
  });

  it('does not mistake a compound for its root word', () => {
    // 'battleship' has its own entry; it must not also report 'battle'.
    const ship = familyReview(text('Legendary battleship USS Nevada'));
    expect(ship.verdict).toBe('review');
    expect(ship.reasons).toContain('review:battleship');
    expect(ship.reasons).not.toContain('review:battle');
  });

  it('does not fire inside ordinary words', () => {
    for (const title of ['Warm Springs, Georgia', 'Marine biology survey of the reef', 'Death Valley in bloom']) {
      expect(familyReview(text(title)).verdict, title).toBe('pass');
    }
  });

  it('is case-folded', () => {
    expect(familyReview(text('MASSACRE AT WOUNDED KNEE')).verdict).toBe('block');
    expect(familyReview(text('the BATTLE of the atlantic')).verdict).toBe('review');
  });

  it('reads the description as well as the title', () => {
    const result = familyReview(
      text('A day at the cape', 'Divers survey a World War II wreck.', ['history']),
    );
    expect(result.verdict).toBe('review');
    expect(result.reasons).toContain('review:war');
  });
});

describe('family gate in production eligibility', () => {
  it('keeps a blocked item out and records the reason in the existing form', () => {
    const item = text('Massacre at Wounded Knee', 'The 1890 attack.', ['native_heritage']);
    const { eligible, reasons } = evaluateEligibility(item);
    expect(eligible).toBe(false);
    expect(reasons).toContain('family:block:massacre');
  });

  it('keeps a review item out, so nothing publishes before a person sees it', () => {
    const item = text('Battle of the Atlantic', 'A convoy battle off the cape.', ['history']);
    const { eligible, reasons } = evaluateEligibility(item);
    expect(eligible).toBe(false);
    expect(reasons).toContain('family:review:battle');
    expect(productionItems([item])).toHaveLength(0);
  });

  it('still publishes an ordinary item', () => {
    const item = text('Building Hoover Dam', 'Concrete pours, 1935.', ['landmarks']);
    expect(evaluateEligibility(item)).toEqual({ eligible: true, reasons: [] });
  });

  it('lists review items only, with the terms that sent them there', () => {
    const items = [
      text('Building Hoover Dam'),
      text('Battle of the Atlantic'),
      text('Autopsy of a fallen soldier'),
      text('Andersonville prison camp'),
    ];
    const queue = reviewQueue(items);
    expect(queue.map((q) => q.title).sort()).toEqual(
      ['Andersonville prison camp', 'Battle of the Atlantic'].sort(),
    );
    expect(queue.every((q) => q.reasons.length > 0 && q.reasons.every((r) => r.startsWith('review:'))))
      .toBe(true);
  });
});
