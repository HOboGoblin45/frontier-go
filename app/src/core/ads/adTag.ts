import type { AdsConfig } from './config';

/**
 * The Google Ad Manager VAST request for one break.
 *
 * Every parameter is from Google's "All VAST ad tag parameters" reference
 * (support.google.com/admanager/answer/10678356), read 2026-12-05:
 *
 * - tfat=1   child age treatment (the default). Personalised ads and
 *            remarketing off, third-party ad vendors and measurement pixels
 *            off, IDFA not transmitted (answer/3671211).
 *   tfat=2   teen age treatment (config.ageTreatment = 'teen'). Personalised
 *            ads and remarketing off, Google's teen ad-serving protections.
 *            Always one or the other, always first (Google asks for it in the
 *            first 500 characters); tfat=0 cannot be produced.
 * - npa=1    non-personalised ads.
 * - rdp=1    restricted data processing.
 * - ltd=1    limited ads: IMA treats the request as identifier-less and
 *            stores nothing. On by default (config.limitedAds).
 * - min_ad_duration / max_ad_duration, in milliseconds: the 15-second rule.
 * - plcmt=1  in-stream; vpa=auto; vpmute reflects the player.
 * - description_url: the clip's public page. Google says not to URL-encode
 *            it for mobile apps, so it is only sent when it needs no encoding.
 * - cust_params: what the clip is of (environment, subjects, source). This is
 *            the whole of the "contextual" in contextual advertising: facts
 *            about the footage, nothing about the viewer.
 *
 * Deliberately absent: ppid, rdid, idtype, is_lat (identifiers), and
 * anything about the viewer, their history or their device.
 *
 * Mirrored in Swift (FrontierAdsCore.AdTag); the shared fixture keeps the two
 * byte-identical.
 */

export const AD_SERVER = 'https://pubads.g.doubleclick.net/gampad/ads';

export interface AdContext {
  /** The footage the break sits in front of. */
  environment?: string;
  subjects?: readonly string[];
  provider?: string;
  /** Public page for the clip on this app's website. */
  descriptionUrl?: string;
}

const KEY_VALUE = /[^a-z0-9_-]/g;
const SAFE_URL = /^https:\/\/[A-Za-z0-9._~\-/]+$/;

function token(v: string): string {
  return v.toLowerCase().replace(KEY_VALUE, '').slice(0, 40);
}

/** Percent-encode everything outside the RFC 3986 unreserved set. */
export function encodeUnreserved(v: string): string {
  return encodeURIComponent(v).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function contextualParams(ctx: AdContext): string {
  const pairs: string[] = [];
  const env = ctx.environment ? token(ctx.environment) : '';
  if (env) pairs.push(`env=${env}`);
  const subjects = (ctx.subjects ?? []).map(token).filter(Boolean).slice(0, 3);
  if (subjects.length) pairs.push(`subj=${subjects.join(',')}`);
  const src = ctx.provider ? token(ctx.provider) : '';
  if (src) pairs.push(`src=${src}`);
  return pairs.join('&');
}

export function buildAdTagUrl(config: AdsConfig, ctx: AdContext, muted: boolean): string {
  const params: Array<[string, string]> = [
    ['tfat', config.ageTreatment === 'teen' ? '2' : '1'],
    ['npa', '1'],
    ['rdp', '1'],
  ];
  if (config.limitedAds) params.push(['ltd', '1']);
  params.push(
    ['iu', `/${config.networkCode}/${config.adUnit}`],
    ['sz', '640x480'],
    ['gdfp_req', '1'],
    ['output', 'vast'],
    ['env', 'vp'],
    ['impl', 's'],
    ['unviewed_position_start', '1'],
    ['plcmt', '1'],
    ['vpa', 'auto'],
    ['vpmute', muted ? '1' : '0'],
    ['min_ad_duration', '1000'],
    ['max_ad_duration', String(config.maxAdSeconds * 1000)],
  );
  const query = params.map(([k, v]) => `${k}=${v}`);
  if (ctx.descriptionUrl && SAFE_URL.test(ctx.descriptionUrl)) query.push(`description_url=${ctx.descriptionUrl}`);
  const cust = contextualParams(ctx);
  if (cust) query.push(`cust_params=${encodeUnreserved(cust)}`);
  return `${AD_SERVER}?${query.join('&')}`;
}
