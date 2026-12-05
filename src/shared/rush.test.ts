import { describe, expect, it } from 'vitest';
import { createDailyTown } from './engine';
import { compareRush, formatRushTime, rankRush, rushInfoFor, rushResultFor, RUSH_DURATION_MS } from './rush';
import type { RushResult, ScoreEvent } from './types';

const START = Date.parse('2026-11-27T12:00:00.000Z');

const rushTown = () => {
  const { town } = createDailyTown('r/x|rush|2026-11-27|me', new Date(START));
  town.rush = rushInfoFor('me', START);
  return town;
};
const event = (kind: ScoreEvent['kind'], points: number, atMs: number, id: string): ScoreEvent => ({
  id, cycleId: '2026-11-27', playerKey: 'me', incidentId: id, incidentTitle: id, kind, points, at: new Date(atMs).toISOString(),
});

describe('rush results', () => {
  it('counts only points and fixes that landed inside the time window', () => {
    const town = rushTown();
    town.scoreEvents.push(
      event('fixed', 5, START + 60_000, 'a'),
      event('work', 9, START + RUSH_DURATION_MS - 1, 'b'),
      event('fixed', 5, START + RUSH_DURATION_MS + 1, 'late'),
    );
    const result = rushResultFor(town, 'me', START + RUSH_DURATION_MS + 10_000)!;
    expect(result.score).toBe(14);
    expect(result.fixed).toBe(1);
    expect(result.finished).toBe(true);
    expect(result.allFixed).toBe(false);
    expect(result.timeMs).toBe(RUSH_DURATION_MS);
  });

  it('times a full clear to the last fix, not to when the player looked', () => {
    const town = rushTown();
    town.missions.forEach((mission, index) => town.scoreEvents.push(event('fixed', 5, START + (index + 1) * 60_000, mission.incidentId)));
    const result = rushResultFor(town, 'me', START + 25 * 60_000)!;
    expect(result.allFixed).toBe(true);
    expect(result.finished).toBe(true);
    expect(result.timeMs).toBe(town.missions.length * 60_000);
    expect(formatRushTime(result.timeMs)).toBe(`${town.missions.length}m 00s`);
  });

  it('ranks by score, then fixes, then faster clear, then fewer units', () => {
    const r = (username: string, over: Partial<RushResult>): RushResult => ({
      playerKey: username, username, cycleId: '2026-11-27', score: 50, fixed: 10, used: 10, timeMs: 1000,
      finished: true, allFixed: true, ...over,
    });
    const order = [
      r('slow', { timeMs: 2000 }),
      r('rich', { score: 60 }),
      r('fast', {}),
      r('frugal', { used: 8, timeMs: 1000 }),
      r('partial', { fixed: 9, allFixed: false }),
    ].sort(compareRush).map((item) => item.username);
    expect(order).toEqual(['rich', 'frugal', 'fast', 'slow', 'partial']);
    expect(rankRush({ a: r('a', { cycleId: '2026-11-26' }), b: r('b', {}) }, '2026-11-27').map((x) => x.username)).toEqual(['b']);
  });
});
