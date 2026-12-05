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
 *   IN    machines, engineering, logistics, history
 *   OUT   combat, casualties, executions, graphic medical footage, detailed
 *         animal kills, racist or demeaning portrayals
 *   REVIEW fighting or harm itself, riot, disaster, prison, slavery, and
 *         anything the text below cannot decide. Battlefields, monuments
 *         and military machines are IN (owner decision, 2026-12-05).
 *
 * Two verdicts keep an item out of the published feed: 'block' and 'review'.
 * 'review' is not a soft pass - it is a queue, and nothing leaves the queue
 * without a person saying so. A missing description is therefore 'review', not
 * 'pass': silence is not evidence of safety.
 *
 * The split between the two lists is about recoverability, not about how bad
 * the subject is. 'block' is for words that no surrounding context can make
 * acceptable (an execution, a corpse, a racial slur). 'review' is for words
 * that are evidence of a sensitive subject the framing decides - war, prison,
 * disaster, killing, the history of slavery. 'casualty' and 'concentration
 * camp' sit in 'review' although the policy puts casualties out, because the
 * shipped catalog proves the words appear in legitimate interpretation: a
 * shipwreck report that says "no casualties", and an art film about a painter
 * incarcerated during the Second World War. Both still stay out of the feed
 * until a person clears them; hard-blocking them would make that impossible.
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
 *   'hunt'        'fossil hunt', 'hunt for water' - the kill itself is caught
 *                 by 'kill'/'carcass', not by the activity
 *   'disease', 'hurricane', 'flood', 'eruption', 'earthquake'
 *                 weather and geology science, not disaster footage by itself
 *   'lynch'       a surname in this catalog (Dr. Matthew Lynch, NASA); only
 *                 the unambiguous 'lynching'/'lynched' are listed
 *
 * Place names that contain a trigger word are masked before matching, so
 * 'Kill Devil Hills' (Wright Brothers National Memorial) and 'Battle Creek'
 * do not send an item to review on the strength of their name alone. The list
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
  'massacre', 'massacred', 'genocide', 'holocaust', 'atrocity', 'atrocities',
  'execution', 'executions', 'executed',
  'lynching', 'lynched',
  'torture', 'tortured',
  'decapitate', 'decapitated', 'behead', 'beheaded',
  'dismember', 'dismembered', 'mutilate', 'mutilated', 'mutilation',
  'gore', 'gory', 'bloodbath',
  'corpse', 'corpses', 'carcass', 'carcasses',
  'autopsy',
  'rape', 'raped', 'rapist',
  'nude', 'nudity', 'topless',
  'blackface', 'brownface', 'racial slur', 'hate speech',
  'death camp', 'gas chamber', 'ethnic cleansing',
]);

/**
 * Text that requires a person to look before the item can be published.
 *
 * Narrowed 2026-12-05 (owner decision): battlefield landscapes, monuments,
 * museums, uniforms, ships and other military machines are history and
 * engineering, and they stay in the feed. Words that only say a clip is about
 * a war or a battlefield ('war', 'battlefield', 'soldiers', 'confederate',
 * 'gettysburg', 'musket', 'navy') are therefore not review terms. What still
 * goes to a person is text that describes fighting or harm itself (combat,
 * gunfire, bombing, killing, the wounded, casualties), prisons and riots,
 * disasters, suicide, and the history of slavery and segregation, where the
 * framing decides whether the clip is history or a demeaning portrayal.
 */
export const FAMILY_REVIEW_TERMS: ReadonlyArray<string> = Object.freeze([
  'combat', 'firefight', 'gunfire', 'shootout',
  'bomb', 'bombing', 'bombed', 'bombardment', 'air raid',
  'invasion', 'ambush', 'bayonet charge',
  'prison', 'prisoner', 'prisoners', 'jail', 'inmate', 'inmates',
  'riot', 'riots', 'uprising', 'rebellion',
  'disaster', 'disasters',
  'casualty', 'casualties', 'concentration camp',
  'kill', 'killed', 'killing', 'kills',
  'wounded', 'wound', 'wounds',
  'death toll', 'death march',
  'slave', 'slaves', 'slavery', 'enslaved',
  'segregation', 'racist', 'racism',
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
