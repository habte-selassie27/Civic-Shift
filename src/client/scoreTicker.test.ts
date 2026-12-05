import { describe, expect, it } from 'vitest';
import type { ScoreFeedEntry } from '../shared/api';
import { freshScoreEntries, TICKER_MAX } from './scoreTicker';

const entry = (id: string, points = 5): ScoreFeedEntry =>
  ({ id, username: 'alex', text: `event ${id}`, kind: 'first-on-scene', points, at: '2026-12-05T12:00:00.000Z' });

describe('live points ticker', () => {
  it('does not replay points that happened before the player opened the game', () => {
    const first = freshScoreEntries(null, [entry('b'), entry('a')]);
    expect(first.fresh).toEqual([]);
    const next = freshScoreEntries(first.seen, [entry('c'), entry('b'), entry('a')]);
    expect(next.fresh.map((item) => item.id)).toEqual(['c']);
  });

  it('shows each event once, oldest first, and never more than a few at a time', () => {
    const start = freshScoreEntries(null, []);
    const burst = Array.from({ length: 6 }, (_, i) => entry(`e${i}`)).reverse();
    const shown = freshScoreEntries(start.seen, burst);
    expect(shown.fresh).toHaveLength(TICKER_MAX);
    expect(shown.fresh.map((item) => item.id)).toEqual(['e3', 'e4', 'e5']);
    expect(freshScoreEntries(shown.seen, burst).fresh).toEqual([]);
  });
});
