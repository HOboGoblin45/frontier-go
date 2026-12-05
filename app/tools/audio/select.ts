/**
 * Pure helpers for the audio probe: which items to check, and how to count the
 * answers. Kept separate from the CLI in probe.ts so both can be tested
 * without spawning ffprobe.
 */
import type { FrontierMediaItem, MediaProvider } from '../../src/core/types/media';

export type SelectOrder = 'round-robin' | 'catalog';

export interface SelectOptions {
  limit: number;
  /** Restrict to these providers. Omitted means every provider in the catalog. */
  providers?: MediaProvider[];
  /**
   * `round-robin` (the default) walks the providers in turn, so a small sample
   * covers the whole catalog rather than the first provider's block, which is
   * what catalog order otherwise gives (the first fifty items are all NASA).
   * `catalog` takes a plain head slice.
   */
  order?: SelectOrder;
  offset?: number;
}

/** Items chosen for probing, in the order they will be probed. */
export function selectItems(items: FrontierMediaItem[], options: SelectOptions): FrontierMediaItem[] {
  const allowed = options.providers && options.providers.length > 0 ? new Set(options.providers) : undefined;
  const pool = items.filter((item) => !allowed || allowed.has(item.provider));

  let ordered: FrontierMediaItem[];
  if (options.order === 'catalog') {
    ordered = pool;
  } else {
    const buckets = new Map<string, FrontierMediaItem[]>();
    for (const item of pool) {
      const bucket = buckets.get(item.provider);
      if (bucket) bucket.push(item);
      else buckets.set(item.provider, [item]);
    }
    const queues = [...buckets.values()];
    ordered = [];
    let added = true;
    while (added) {
      added = false;
      for (const queue of queues) {
        const next = queue.shift();
        if (next) {
          ordered.push(next);
          added = true;
        }
      }
    }
  }

  const start = Math.max(0, options.offset ?? 0);
  return ordered.slice(start, start + Math.max(0, options.limit));
}

/** One item's answer, as written under `results[id]` in probe-results.json. */
export interface AudioProbeEntry {
  /**
   * `null` means the probe failed and presence is unknown. It is deliberately
   * not `false`: a timeout is not evidence of a silent clip.
   */
  present: boolean | null;
  /** ISO 8601 timestamp of the probe. */
  checkedAt: string;
  method: 'ffprobe';
  codec?: string;
  channels?: number;
  channelLayout?: string;
  sampleRate?: number;
  bitRate?: number;
  /** Why the probe failed. Present exactly when `present` is null. */
  error?: string;
}

export interface ProviderAudioCounts {
  probed: number;
  present: number;
  absent: number;
  error: number;
}

export interface AudioProbeSummary extends ProviderAudioCounts {
  byProvider: Record<string, ProviderAudioCounts>;
}

function emptyCounts(): ProviderAudioCounts {
  return { probed: 0, present: 0, absent: 0, error: 0 };
}

function add(entry: AudioProbeEntry, counts: ProviderAudioCounts): void {
  counts.probed += 1;
  if (entry.present === true) counts.present += 1;
  else if (entry.present === false) counts.absent += 1;
  else counts.error += 1;
}

/** Count present / absent / error overall and per provider. */
export function summariseProbe(
  items: FrontierMediaItem[],
  results: Record<string, AudioProbeEntry | undefined>,
): AudioProbeSummary {
  const total = emptyCounts();
  const byProvider: Record<string, ProviderAudioCounts> = {};

  for (const item of items) {
    const entry = results[item.id];
    if (!entry) continue;
    const counts = byProvider[item.provider] ?? (byProvider[item.provider] = emptyCounts());
    add(entry, counts);
    add(entry, total);
  }

  return { ...total, byProvider };
}
