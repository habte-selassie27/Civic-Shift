import { describe, expect, it } from 'vitest';
import { createMissions, createTown, cycleResourcesFor, resolveCycle } from './engine';
import { addSeasonPoints, rollSeason, seasonEndsAt, seasonIdFor, seasonOutcome, seasonStateFor } from './season';
import { SCENARIO_BY_ID } from './scenarios';
import { advanceStreak, newPlayer } from './scoring';
import type { GameSnapshot, PlayerRecord } from './types';

describe('seasons', () => {
  it('runs Monday to Sunday in UTC', () => {
    expect(seasonIdFor('2026-11-23')).toBe('2026-11-23'); // Monday
    expect(seasonIdFor('2026-11-29')).toBe('2026-11-23'); // Sunday
    expect(seasonIdFor('2026-11-30')).toBe('2026-11-30'); // next Monday
    expect(seasonEndsAt('2026-11-23')).toBe('2026-11-30T00:00:00.000Z');
  });

  it('promotes and demotes on fixed, published targets', () => {
    expect(seasonOutcome('bronze', 100)).toEqual({ outcome: 'promoted', next: 'silver' });
    expect(seasonOutcome('bronze', 0)).toEqual({ outcome: 'stayed', next: 'bronze' });
    expect(seasonOutcome('silver', 39)).toEqual({ outcome: 'demoted', next: 'bronze' });
    expect(seasonOutcome('gold', 300)).toEqual({ outcome: 'stayed', next: 'gold' });
    expect(seasonOutcome('commander', 9999)).toEqual({ outcome: 'stayed', next: 'commander' });
    expect(seasonOutcome('commander', 10)).toEqual({ outcome: 'demoted', next: 'gold' });
  });

  it('banks points per week and settles a finished season when the player returns', () => {
    let player = newPlayer('p', 'p');
    player = addSeasonPoints(player, '2026-11-24', 70);
    player = addSeasonPoints(player, '2026-11-26', 40);
    expect(player.seasonPoints).toBe(110);
    // Away until two weeks later: the finished week is settled once.
    expect(seasonStateFor(player, '2026-12-07')).toMatchObject({ division: 'silver', points: 0, pending: { outcome: 'promoted' } });
    player = addSeasonPoints(player, '2026-12-08', 15);
    expect(player.division).toBe('silver');
    expect(player.seasonId).toBe('2026-12-07');
    expect(player.seasonPoints).toBe(15);
    expect(player.seasonHistory?.[0]).toMatchObject({ seasonId: '2026-11-23', points: 110, outcome: 'promoted', next: 'silver' });
    expect(player.achievements).toContain('season-promoted');
    // Rolling again for the same season changes nothing.
    expect(rollSeason(player, '2026-12-07')).toBe(player);
  });

  it('saves a streak once per season when a single day is missed', () => {
    let player: PlayerRecord = { ...newPlayer('p', 'p'), streak: 4, lastCompletedCycle: '2026-11-24' };
    player = advanceStreak(player, '2026-11-26'); // missed the 25th: shield
    expect(player.streak).toBe(5);
    expect(player.shieldUsedSeason).toBe('2026-11-23');
    player = advanceStreak(player, '2026-11-28'); // missed again the same season: breaks
    expect(player.streak).toBe(1);
    player = advanceStreak({ ...player, streak: 3, lastCompletedCycle: '2026-11-29' }, '2026-12-01'); // new season: fresh shield
    expect(player.streak).toBe(4);
  });

  it("adds each day's final city score and Daily Rush score to the season", () => {
    const now = new Date('2026-11-27T12:00:00.000Z');
    const { town } = createTown('r/season', now);
    const scenario = SCENARIO_BY_ID.get('first-response')!;
    town.cycle.scenarioId = scenario.id;
    town.resources = cycleResourcesFor(scenario);
    town.missions = createMissions(scenario);
    town.scoreEvents.push({
      id: 'e', cycleId: town.cycle.id, playerKey: 'a', incidentId: 'i', incidentTitle: 'I', kind: 'work', points: 9, at: now.toISOString(),
    });
    town.rushResults = {
      a: { playerKey: 'a', username: 'a', cycleId: town.cycle.id, score: 20, fixed: 3, used: 4, timeMs: 1, finished: true, allFixed: false },
      r: { playerKey: 'r', username: 'racer', cycleId: town.cycle.id, score: 30, fixed: 5, used: 6, timeMs: 1, finished: true, allFixed: false },
    };
    const snapshot: GameSnapshot = { town, players: { a: newPlayer('a', 'a') }, leaderboard: {} };
    const resolved = resolveCycle(snapshot, now);
    if (!resolved.ok) throw new Error(resolved.error);
    const players = resolved.value.snapshot.players;
    expect(players['a']?.seasonPoints).toBe(29);
    // A rush-only player gets a record and season points too.
    expect(players['r']).toMatchObject({ username: 'racer', seasonPoints: 30, seasonId: seasonIdFor(town.cycle.id) });
  });
});
