/**
 * Ad configuration.
 *
 * Ads are off unless two independent switches are both on:
 *
 *   1. The build carries Google's IMA SDK (FRONTIER_ADS=1 at `pod install`).
 *      Without it the native player answers every ad break with
 *      `unavailable`, and the SDK is not in the binary at all, so its privacy
 *      manifest does not reach the App Store privacy report.
 *   2. This configuration, read from the website, says `enabled: true` and
 *      names a real Ad Manager network and ad unit.
 *
 * The second switch is a kill switch that needs no app update: publish
 * `enabled: false` and the next launch shows no ads.
 *
 * Parsing fails closed. Anything missing, out of range or of the wrong type
 * turns ads off rather than being repaired, the same rule the rights gate
 * follows. Age treatment can be `child` (tfat=1, the default) or `teen`
 * (tfat=2), never "none": the ad tag always opens with one of them, and the
 * native player refuses a request that does not. Which one to publish is a
 * legal call (docs/legal/COPPA-COUNSEL-BRIEF.md); the app is rated 13+ but
 * its footage plainly draws children.
 */

export type AgeTreatment = 'child' | 'teen';

export interface AdsConfig {
  enabled: boolean;
  /** Ad Manager network code: digits only. */
  networkCode: string;
  /** Ad unit path below the network, e.g. "frontier_go/between_clips". */
  adUnit: string;
  /** Seconds of footage watched between ad breaks. Floor 300. */
  intervalSeconds: number;
  /** Longest ad accepted, seconds. Sent as max_ad_duration. Ceiling 30. */
  maxAdSeconds: number;
  /** Hard cap in any rolling hour, whatever the interval says. */
  maxBreaksPerHour: number;
  /** After a break with no ad, wait this long before trying again. */
  noFillRetrySeconds: number;
  /** Give up on a break that has not started within this many seconds. */
  loadTimeoutSeconds: number;
  /** Send ltd=1: IMA treats the request as identifier-less and stores nothing. */
  limitedAds: boolean;
  /** Google age treatment for every request: child (tfat=1) or teen (tfat=2). */
  ageTreatment: AgeTreatment;
}

export const ADS_DISABLED: AdsConfig = Object.freeze({
  enabled: false,
  networkCode: '',
  adUnit: '',
  intervalSeconds: 600,
  maxAdSeconds: 15,
  maxBreaksPerHour: 4,
  noFillRetrySeconds: 180,
  loadTimeoutSeconds: 8,
  limitedAds: true,
  ageTreatment: 'child',
});

const NETWORK = /^\d{3,20}$/;
const AD_UNIT = /^[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)*$/;

function int(v: unknown, min: number, max: number): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

/** Strict parse. Returns ADS_DISABLED for anything it cannot fully trust. */
export function parseAdsConfig(raw: unknown): AdsConfig {
  if (!raw || typeof raw !== 'object') return ADS_DISABLED;
  const r = raw as Record<string, unknown>;
  if (r.enabled !== true) return ADS_DISABLED;
  if (typeof r.networkCode !== 'string' || !NETWORK.test(r.networkCode)) return ADS_DISABLED;
  if (typeof r.adUnit !== 'string' || !AD_UNIT.test(r.adUnit) || r.adUnit.length > 200) return ADS_DISABLED;
  const intervalSeconds = int(r.intervalSeconds ?? ADS_DISABLED.intervalSeconds, 300, 3600);
  const maxAdSeconds = int(r.maxAdSeconds ?? ADS_DISABLED.maxAdSeconds, 5, 30);
  const maxBreaksPerHour = int(r.maxBreaksPerHour ?? ADS_DISABLED.maxBreaksPerHour, 1, 12);
  const noFillRetrySeconds = int(r.noFillRetrySeconds ?? ADS_DISABLED.noFillRetrySeconds, 60, 3600);
  const loadTimeoutSeconds = int(r.loadTimeoutSeconds ?? ADS_DISABLED.loadTimeoutSeconds, 2, 20);
  const limitedAds = r.limitedAds ?? ADS_DISABLED.limitedAds;
  const ageTreatment = r.ageTreatment ?? ADS_DISABLED.ageTreatment;
  if (ageTreatment !== 'child' && ageTreatment !== 'teen') return ADS_DISABLED;
  if (intervalSeconds === null || maxAdSeconds === null || maxBreaksPerHour === null
    || noFillRetrySeconds === null || loadTimeoutSeconds === null || typeof limitedAds !== 'boolean') {
    return ADS_DISABLED;
  }
  return {
    enabled: true,
    networkCode: r.networkCode,
    adUnit: r.adUnit,
    intervalSeconds,
    maxAdSeconds,
    maxBreaksPerHour,
    noFillRetrySeconds,
    loadTimeoutSeconds,
    limitedAds,
    ageTreatment,
  };
}

/**
 * Fetch the published configuration. Same request for every user, carries
 * nothing about them; any failure means no ads this session.
 */
export async function loadAdsConfig(url: string, fetchImpl: typeof fetch = fetch, timeoutMs = 5000): Promise<AdsConfig> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(url, { signal: controller?.signal, cache: 'no-cache' });
    if (!res.ok) return ADS_DISABLED;
    return parseAdsConfig(await res.json());
  } catch {
    return ADS_DISABLED;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
