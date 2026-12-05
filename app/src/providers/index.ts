import type { FrontierProviderAdapter } from './types';
import { noaaAdapter } from './noaa/adapter';
import { nasaAdapter } from './nasa/adapter';
import { npsAdapter } from './nps/adapter';
import { locAdapter } from './loc/adapter';
import { prelingerAdapter } from './archive/adapter';

/**
 * The provider registry. Adding a source means adding an adapter here and
 * nothing else — no downstream system knows the list.
 */
export const ADAPTERS: FrontierProviderAdapter[] = [noaaAdapter, nasaAdapter, npsAdapter, locAdapter, prelingerAdapter];

// Internet Archive: Prelinger only. The live sample check (2026-12-05,
// archive-sample-check.yml) found 56 of 60 cleared Prelinger films eligible;
// U.S. Government Films cleared 2 of 60 (mostly over 25 minutes or low
// resolution), so usgovfilmsAdapter stays unregistered until it has a content
// filter. NARA waits on its API key.
export { noaaAdapter, nasaAdapter, npsAdapter, locAdapter, prelingerAdapter };
export * from './types';
