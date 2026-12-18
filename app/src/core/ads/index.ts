import type { FrontierMediaItem } from '../types/media';
import { webLink } from '../history/saved';
import type { AdContext } from './adTag';

export * from './config';
export * from './policy';
export * from './adTag';

/** The contextual facts an ad request may carry about the clip that follows it. */
export function adContextFor(item: FrontierMediaItem): AdContext {
  return {
    environment: item.environment,
    subjects: item.subjects ?? [],
    provider: item.provider,
    descriptionUrl: webLink(item.id),
  };
}
