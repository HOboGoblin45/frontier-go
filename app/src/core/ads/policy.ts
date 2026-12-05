import type { AdsConfig } from './config';

/**
 * When an ad break may happen.
 *
 * The rules, all of which must hold:
 * - ads are enabled and the build carries the ad SDK;
 * - the channel owns the transport (never inside Dive Replay);
 * - nothing is playing somewhere the ad cannot follow: no Picture in Picture,
 *   no AirPlay (the ad would play on the phone while the TV sat paused);
 * - the app is in the foreground;
 * - at least `intervalSeconds` of footage has been watched since the last
 *   break (the first break comes after the first interval, never at launch);
 * - fewer than `maxBreaksPerHour` breaks in the last rolling hour.
 *
 * Breaks only happen at a transition between clips, never inside one; the
 * caller asks at each transition.
 *
 * The ledger lives in memory for one session and is never stored or sent:
 * frequency control without any identifier.
 *
 * Mirrored in Swift (native/FrontierAds/Sources/FrontierAdsCore). Both read
 * native/FrontierAds/Fixtures/ad-cases.json, so they cannot drift apart.
 */

export interface AdLedger {
  /** Seconds of footage watched since the last break (or since launch). */
  watchedSinceBreak: number;
  /** Start times, in seconds, of breaks that played in the last hour. */
  breakTimes: number[];
}

export const EMPTY_LEDGER: AdLedger = Object.freeze({ watchedSinceBreak: 0, breakTimes: [] as number[] }) as AdLedger;

export interface AdBreakContext {
  nowSeconds: number;
  sdkAvailable: boolean;
  suspended: boolean;
  pipActive: boolean;
  airPlayActive: boolean;
  foreground: boolean;
}

export type AdBlocker =
  | 'disabled' | 'no-sdk' | 'suspended' | 'pip' | 'airplay' | 'background' | 'too-soon' | 'hourly-cap';

export type AdDecision = { due: true } | { due: false; reason: AdBlocker };

export type AdOutcome = 'played' | 'no-fill' | 'error';

const HOUR = 3600;

export function recordWatched(ledger: AdLedger, seconds: number): AdLedger {
  if (!Number.isFinite(seconds) || seconds <= 0) return ledger;
  return { ...ledger, watchedSinceBreak: ledger.watchedSinceBreak + seconds };
}

export function decideAdBreak(config: AdsConfig, ledger: AdLedger, ctx: AdBreakContext): AdDecision {
  if (!config.enabled) return { due: false, reason: 'disabled' };
  if (!ctx.sdkAvailable) return { due: false, reason: 'no-sdk' };
  if (ctx.suspended) return { due: false, reason: 'suspended' };
  if (ctx.pipActive) return { due: false, reason: 'pip' };
  if (ctx.airPlayActive) return { due: false, reason: 'airplay' };
  if (!ctx.foreground) return { due: false, reason: 'background' };
  if (ledger.watchedSinceBreak < config.intervalSeconds) return { due: false, reason: 'too-soon' };
  const recent = ledger.breakTimes.filter((t) => ctx.nowSeconds - t < HOUR);
  if (recent.length >= config.maxBreaksPerHour) return { due: false, reason: 'hourly-cap' };
  return { due: true };
}

/**
 * Update the ledger after a break was attempted. A played break resets the
 * count. A break with no ad (no fill, timeout, error) does not count as a
 * break, and the next attempt waits `noFillRetrySeconds` of footage rather
 * than retrying at every transition.
 */
export function recordBreak(config: AdsConfig, ledger: AdLedger, outcome: AdOutcome, nowSeconds: number): AdLedger {
  const breakTimes = ledger.breakTimes.filter((t) => nowSeconds - t < HOUR);
  if (outcome === 'played') return { watchedSinceBreak: 0, breakTimes: [...breakTimes, nowSeconds] };
  return {
    watchedSinceBreak: Math.max(0, config.intervalSeconds - config.noFillRetrySeconds),
    breakTimes,
  };
}
