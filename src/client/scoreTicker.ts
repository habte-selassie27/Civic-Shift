/**
 * Live points ticker: which server-confirmed score events are new since the
 * last view. Pure, so the "never replay old points" rule is testable.
 */
import type { ScoreFeedEntry } from '../shared/api';

/** How long one points line stays over the map. */
export const TICKER_MS = 6000;
/** At most this many points lines at once, so the feed never gets spammy. */
export const TICKER_MAX = 3;

/**
 * Feed entries not seen before, oldest first. The first call (seen === null)
 * only learns what already happened: joining mid-shift does not replay it.
 */
export const freshScoreEntries = (
  seen: ReadonlySet<string> | null,
  feed: readonly ScoreFeedEntry[],
): { readonly fresh: ScoreFeedEntry[]; readonly seen: Set<string> } => {
  const next = new Set(seen ?? []);
  const fresh: ScoreFeedEntry[] = [];
  for (const entry of [...feed].reverse()) {
    if (next.has(entry.id)) continue;
    next.add(entry.id);
    if (seen !== null) fresh.push(entry);
  }
  return { fresh: fresh.slice(-TICKER_MAX), seen: next };
};
