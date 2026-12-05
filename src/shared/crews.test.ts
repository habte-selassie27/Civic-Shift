import { describe, expect, it } from 'vitest';
import { applyCrewJoin, createMissions, createTown, cycleResourcesFor, resolveCycle } from './engine';
import { activeCrewSizes, checkCrewJoin, CREW_BALANCE_SLACK, crewTotals, crewWinner, openCrews, suggestedCrew, type CrewId } from './crews';
import { SCENARIO_BY_ID } from './scenarios';
import { newPlayer } from './scoring';
import type { GameSnapshot, PlayerRecord } from './types';

const NOW = new Date('2026-11-27T12:00:00.000Z');
const TODAY = '2026-11-27';

const member = (key: string, crew: CrewId | null, lastActionCycle: string | null = TODAY): PlayerRecord => ({
  ...newPlayer(key, key), crew, crewJoinedCycle: null, crewChangedCycle: null, lastActionCycle,
});

const snapshotWith = (players: PlayerRecord[]): GameSnapshot => {
  const { town } = createTown('r/crews', NOW);
  const scenario = SCENARIO_BY_ID.get('first-response')!;
  town.cycle.scenarioId = scenario.id;
  town.resources = cycleResourcesFor(scenario);
  town.missions = createMissions(scenario);
  return { town, players: Object.fromEntries(players.map((p) => [p.playerKey, p])), leaderboard: {} };
};

describe('crew balancing', () => {
  it('counts only members active in the last week', () => {
    const sizes = activeCrewSizes([
      member('a', 'fire'), member('b', 'fire', '2026-11-25'), member('c', 'fire', '2026-11-01'), member('d', null),
    ], TODAY);
    expect(sizes).toEqual({ fire: 2, grid: 0, water: 0, rescue: 0 });
  });

  it(`closes a crew while it leads the smallest by ${CREW_BALANCE_SLACK}`, () => {
    expect(openCrews({ fire: 3, grid: 0, water: 1, rescue: 1 }).fire).toBe(false);
    expect(openCrews({ fire: 2, grid: 0, water: 1, rescue: 1 }).fire).toBe(true);
    expect(suggestedCrew({ fire: 3, grid: 0, water: 1, rescue: 1 }, 'anyone')).toBe('grid');
  });

  it('lets a player switch once a day, and never after scoring', () => {
    const sizes = { fire: 1, grid: 1, water: 1, rescue: 1 };
    expect(checkCrewJoin({ crew: 'grid', current: null, changedToday: false, scoredToday: false, sizes })).toBeNull();
    expect(checkCrewJoin({ crew: 'grid', current: 'fire', changedToday: true, scoredToday: false, sizes })).toBe('CREW_LOCKED');
    expect(checkCrewJoin({ crew: 'grid', current: 'fire', changedToday: false, scoredToday: true, sizes })).toBe('CREW_LOCKED');
    // A first pick is never locked, even after scoring.
    expect(checkCrewJoin({ crew: 'grid', current: null, changedToday: false, scoredToday: true, sizes })).toBeNull();
  });

  it('totals crew points and gives ties to nobody', () => {
    const crewOf = (key: string): CrewId | null => ({ a: 'fire', b: 'fire', c: 'grid' } as Record<string, CrewId>)[key] ?? null;
    const totals = crewTotals(new Map([['a', 10], ['b', 5], ['c', 12], ['loner', 50]]), crewOf);
    expect(totals).toEqual({ fire: 15, grid: 12, water: 0, rescue: 0 });
    expect(crewWinner(totals)).toBe('fire');
    expect(crewWinner({ fire: 5, grid: 5, water: 0, rescue: 0 })).toBeNull();
    expect(crewWinner({ fire: 0, grid: 0, water: 0, rescue: 0 })).toBeNull();
  });
});

describe('crew joining on the server', () => {
  const ME = { playerKey: 'me', username: 'me' };

  it('refuses a full crew and accepts a balanced one', () => {
    const snapshot = snapshotWith([member('a', 'fire'), member('b', 'fire'), member('c', 'fire')]);
    expect(applyCrewJoin(snapshot, 'fire', ME, NOW)).toEqual({ ok: false, error: 'CREW_FULL' });
    const joined = applyCrewJoin(snapshot, 'grid', ME, NOW);
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    expect(joined.value.players['me']?.crew).toBe('grid');
  });

  it('locks a second change the same day, and any change after scoring', () => {
    const first = applyCrewJoin(snapshotWith([]), 'fire', ME, NOW);
    if (!first.ok) throw new Error(first.error);
    expect(applyCrewJoin(first.value, 'water', ME, NOW)).toEqual({ ok: false, error: 'CREW_LOCKED' });

    const yesterday = snapshotWith([{ ...member('me', 'fire'), crewChangedCycle: '2026-11-26' }]);
    yesterday.town.scoreEvents.push({
      id: 'x', cycleId: yesterday.town.cycle.id, playerKey: 'me', incidentId: 'i', incidentTitle: 'I',
      kind: 'work', points: 3, at: NOW.toISOString(),
    });
    expect(applyCrewJoin(yesterday, 'water', ME, NOW)).toEqual({ ok: false, error: 'CREW_LOCKED' });
  });

  it('records the winning crew when the day resolves', () => {
    const snapshot = snapshotWith([member('a', 'fire'), member('b', 'grid')]);
    const event = (playerKey: string, points: number) => ({
      id: `${playerKey}-${points}`, cycleId: snapshot.town.cycle.id, playerKey, incidentId: 'i', incidentTitle: 'I',
      kind: 'work' as const, points, at: NOW.toISOString(),
    });
    snapshot.town.scoreEvents.push(event('a', 9), event('b', 3));
    const resolved = resolveCycle(snapshot, NOW);
    if (!resolved.ok) throw new Error(resolved.error);
    const day = resolved.value.snapshot.town.crewHistory![0]!;
    expect(day.cycleId).toBe(snapshot.town.cycle.id);
    expect(day.winner).toBe('fire');
    expect(day.totals.fire).toBeGreaterThan(day.totals.grid);
    // Champions: winning-crew members who scored that day.
    expect(day.champions).toEqual(['a']);
  });
});
