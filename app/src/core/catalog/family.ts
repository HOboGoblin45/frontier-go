import type { FrontierMediaItem } from '../types/media';
import { SUBJECT_LABELS } from '../types/subjects';

/**
 * Family-safety review for provider text.
 *
 * frontier go is child friendly, and the history sources about to be added
 * (newsreels, early film, government film) bring titles and descriptions that
 * can describe combat, casualties, executions, graphic medical footage,
 * detailed animal kills and demeaning portrayals. The existing safety model
 * (core/types/safety.ts) records what a human decided about an item; this
 * module is the automatic first pass over the provider's own words, run before
 * a human ever sees the item.
 *
 * Policy, as agreed for the history direction:
 *   IN    anything a school would show: machines, engineering, history,
 *         historical war and combat footage, nature including predation
 *   OUT   graphic material: executions, corpses, gore, torture, sexual
 *         content, slurs and demeaning portrayals such as blackface
 *   REVIEW text that warns the footage is disturbing, concentration camps,
 *         suicide, and an item with no text at all
 * (Owner decision, 2026-12-05: the best real content over strict rules.)
 *
 * Two verdicts keep an item out of the published feed: 'block' and 'review'.
 * 'review' is not a soft pass - it is a queue, and nothing leaves the queue
 * without a person saying so. A missing description is therefore 'review', not
 * 'pass': silence is not evidence of safety.
 *
 * The split between the two lists is about recoverability, not about how bad
 * the subject is. 'block' is for words that no surrounding context can make
 * acceptable (an execution, a corpse, gore, nudity, a racial slur). 'review'
 * is for subjects a school does teach but whose footage is often graphic -
 * massacres, genocide, lynching, the camps - so a person looks at the clip
 * rather than the word deciding. Hard-blocking them would make a legitimate
 * history clip unrecoverable.
 *
 * Matching is case-folded and whole-word. Substring matching was rejected
 * because it turns 'Battle Creek' into combat and 'battleship' into 'battle';
 * the cost of a whole-word list is that plurals and compounds must be listed
 * explicitly, which is visible and auditable.
 *
 * Terms deliberately NOT on either list, and why:
 *   'marine'      marine biology is most of the ocean catalog
 *   'dead'/'death' 'Death Valley', 'Dead Horse Point' are places, and 'dead'
 *                 alone is not evidence of anything
 *   'blood'       'blood sample' is science; 'bloodbath' is on the block list
 *   'hunt', 'kill', 'carcass'
 *                 predators taking prey is nature footage and stays in
 *   'war', 'battle', 'combat', 'soldier', 'bomb', 'casualties', 'killed'
 *                 historical war footage stays in (classroom standard)
 *   'executed'    'the crew executed the manoeuvre'; only 'execution' blocks
 *   'disease', 'hurricane', 'flood', 'eruption', 'earthquake'
 *                 weather and geology science, not disaster footage by itself
 *   'lynch'       a surname in this catalog (Dr. Matthew Lynch, NASA); only
 *                 the unambiguous 'lynching'/'lynched' are listed
 *
 * Place names that contain a trigger word are masked before matching, so a
 * place cannot send an item anywhere on the strength of its name alone (the
 * guards predate the classroom standard and cost nothing to keep). The list
 * is short on purpose: every entry is a spot where the word denotes a place,
 * not the thing. Masking removes only those occurrences; any other trigger in
 * the same text still applies.
 */

export type FamilyVerdict = 'pass' | 'block' | 'review';

export interface FamilyReviewResult {
  verdict: FamilyVerdict;
  reasons: string[];
}

/** Text that disqualifies an item outright, in any framing. */
export const FAMILY_BLOCK_TERMS: ReadonlyArray<string> = Object.freeze([
  'execution', 'executions',
  'torture', 'tortured',
  'decapitate', 'decapitated', 'behead', 'beheaded', 'beheading',
  'dismember', 'dismembered', 'mutilate', 'mutilated', 'mutilation',
  'gore', 'gory', 'bloodbath',
  'corpse', 'corpses',
  'autopsy',
  'rape', 'raped', 'rapist',
  'nude', 'nudity', 'topless',
  'blackface', 'brownface', 'racial slur', 'hate speech',
]);

/**
 * Text that requires a person to look before the item can be published.
 *
 * Classroom standard (owner decision, 2026-12-05): the best real footage wins
 * over strict rules. Historical war and combat footage, battlefields, military
 * machines, prisons, riots, disasters, the history of slavery and segregation,
 * and predators taking prey are all material a school would show, so none of
 * those words is a trigger. Graphic material is caught by the block list.
 * What is left here is text that says outright the footage may be disturbing,
 * and the two subjects where the footage itself is so often graphic that a
 * person should look first.
 */
export const FAMILY_REVIEW_TERMS: ReadonlyArray<string> = Object.freeze([
  'graphic content', 'graphic footage', 'graphic images',
  'disturbing images', 'disturbing footage', 'viewer discretion',
  'massacre', 'massacred', 'genocide', 'holocaust', 'atrocity', 'atrocities',
  'ethnic cleansing', 'lynching', 'lynched',
  'concentration camp', 'death camp', 'gas chamber',
  'suicide',
]);

/**
 * Place names masked before term matching. Each was checked against the
 * shipped catalog: 'Kill Devil Hills' appears in three Wright Brothers items,
 * and the others are here because the phrase is a place, not an event.
 */
export const FAMILY_PLACE_GUARDS: ReadonlyArray<string> = Object.freeze([
  'battle creek', 'battle mountain', 'kill devil hills', 'kill devil hill',
]);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Whole-word matcher. A letter or digit on either side disqualifies the hit,
 * which is what stops 'battle' from firing inside 'battleship' (that word has
 * its own entry) and 'war' from firing inside 'warm'.
 */
function termMatcher(term: string): RegExp {
  return new RegExp(`(^|[^a-z0-9])${escapeRegExp(term)}($|[^a-z0-9])`);
}

const BLOCK_MATCHERS = FAMILY_BLOCK_TERMS.map((term) => ({ term, re: termMatcher(term) }));
const REVIEW_MATCHERS = FAMILY_REVIEW_TERMS.map((term) => ({ term, re: termMatcher(term) }));

function maskPlaceNames(text: string): string {
  let out = text;
  for (const place of FAMILY_PLACE_GUARDS) {
    out = out.split(place).join(' ');
  }
  return out;
}

/**
 * The text this gate is allowed to read: the title, the description and the
 * subject tags. Nothing is inferred from pixels, and the subtitle is left out
 * so the gate's input is exactly what the provider filed under the clip.
 */
export function familyText(item: Pick<FrontierMediaItem, 'title' | 'description' | 'subjects'>): string {
  const subjects = (item.subjects ?? [])
    .map((subject) => `${subject} ${SUBJECT_LABELS[subject] ?? ''}`)
    .join(' ');
  return [item.title ?? '', item.description ?? '', subjects].join(' \n ').toLowerCase();
}

/**
 * Decide what one item needs. Fail closed: if every text field is empty there
 * is nothing to judge, so the item goes to review rather than passing.
 */
export function familyReview(
  item: Pick<FrontierMediaItem, 'title' | 'description' | 'subjects'>,
): FamilyReviewResult {
  const raw = familyText(item);
  if (raw.trim().length === 0) {
    return { verdict: 'review', reasons: ['review:missing-text'] };
  }

  const text = maskPlaceNames(raw);
  const blockReasons: string[] = [];
  const reviewReasons: string[] = [];

  for (const { term, re } of BLOCK_MATCHERS) {
    if (re.test(text)) blockReasons.push(`block:${term}`);
  }
  for (const { term, re } of REVIEW_MATCHERS) {
    if (re.test(text)) reviewReasons.push(`review:${term}`);
  }

  if (blockReasons.length > 0) {
    return { verdict: 'block', reasons: [...blockReasons, ...reviewReasons] };
  }
  if (reviewReasons.length > 0) {
    return { verdict: 'review', reasons: reviewReasons };
  }
  return { verdict: 'pass', reasons: [] };
}

export interface FamilyReviewQueueEntry {
  id: string;
  title: string;
  provider: string;
  reasons: string[];
}

/**
 * The review queue: every item the gate could not pass, with the terms that
 * sent it there, so a person can work through the list before a run publishes.
 * Items that already fail the rights or safety gates are not this queue's
 * business; the caller decides what to do with them.
 */
export function reviewQueue(
  items: ReadonlyArray<Pick<FrontierMediaItem, 'id' | 'title' | 'provider' | 'description' | 'subjects'>>,
): FamilyReviewQueueEntry[] {
  const queue: FamilyReviewQueueEntry[] = [];
  for (const item of items) {
    const { verdict, reasons } = familyReview(item);
    if (verdict === 'review') {
      queue.push({ id: item.id, title: item.title, provider: item.provider, reasons });
    }
  }
  return queue;
}
