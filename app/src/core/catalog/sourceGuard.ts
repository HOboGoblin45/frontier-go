/**
 * Source-drop guard.
 *
 * A source that used to publish clips and now publishes nothing is the failure
 * mode that let the Library of Congress fall to zero without a word. This is a
 * pure comparison of the per-provider counts in two catalog stats blocks, kept
 * separate from the runner so it can be tested without touching disk or the
 * network. The runner refuses to publish a catalog that quietly lost a source.
 */

export interface ProviderDrop {
  provider: string;
  /** Count in the previous published catalog. */
  previous: number;
  /** Count in the catalog about to be published. */
  current: number;
  /** Fraction of the previous count that is gone, 0 to 1. */
  dropFraction: number;
}

/**
 * Compare per-provider counts and return every provider that lost more than
 * `threshold` of its previous count, or vanished entirely.
 *
 * A provider that is new, or whose count held or grew, is not a drop. A
 * provider that was already empty is not a drop either: there is nothing to
 * lose. `previous` absent (the first ever run) compares nothing, so it passes.
 */
export function compareProviderCounts(
  previous: Readonly<Record<string, number>> | null | undefined,
  next: Readonly<Record<string, number>> | null | undefined,
  threshold = 0.2,
): ProviderDrop[] {
  if (!previous) return [];
  const after = next ?? {};
  const drops: ProviderDrop[] = [];
  for (const [provider, before] of Object.entries(previous)) {
    if (before <= 0) continue;
    const current = after[provider] ?? 0;
    if (current === 0) {
      drops.push({ provider, previous: before, current: 0, dropFraction: 1 });
      continue;
    }
    // "More than" is strict: exactly 20% off passes, 21% does not.
    if ((before - current) / before > threshold) {
      drops.push({ provider, previous: before, current, dropFraction: (before - current) / before });
    }
  }
  return drops.sort((a, b) => a.provider.localeCompare(b.provider));
}
