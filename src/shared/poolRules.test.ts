import { describe, expect, it } from 'vitest';
import { applyOperation, createDailyTown, createMissions, createTown, cycleResourcesFor, outstandingNeedFor, poolStartFor } from './engine';
import { checkPoolSpend, maxFairAmount, reserveFor, shareFor, type PoolSpend } from './poolRules';
import { SCENARIO_BY_ID } from './scenarios';
import { missionUnitType } from './types';
import type { GameSnapshot, OperationInput, TrustedIdentity } from './types';
import { challengeIncidents } from './daily';

const START = { team: 12, kit: 8, generator: 4 };
const spend = (over: Partial<PoolSpend> = {}): PoolSpend => ({
  resource: 'team', amount: 1, available: 12, start: START, spentByPlayer: 0, outstanding: 3, priority: false, ...over,
});

describe('fair-use rules', () => {
  it('caps a dispatch at what the incident still needs', () => {
    expect(checkPoolSpend(spend({ outstanding: 0 }))).toBe('INCIDENT_FULLY_COMMITTED');
    expect(checkPoolSpend(spend({ amount: 3, outstanding: 2 }))).toBe('NEED_EXCEEDED');
    expect(checkPoolSpend(spend({ amount: 2, outstanding: 2 }))).toBeNull();
    // Kit repairs on scene are not dispatches: no need cap.
    expect(checkPoolSpend(spend({ outstanding: null }))).toBeNull();
  });

  it('gives each player a fair share: a third of the day, never less than 3', () => {
    expect(shareFor(START)).toEqual({ team: 4, kit: 3, generator: 3 });
    expect(checkPoolSpend(spend({ amount: 2, spentByPlayer: 2 }))).toBeNull();
    expect(checkPoolSpend(spend({ amount: 1, spentByPlayer: 4 }))).toBe('POOL_SHARE_USED');
  });

  it('holds the last quarter for High and Critical incidents', () => {
    expect(reserveFor(START)).toEqual({ team: 3, kit: 2, generator: 1 });
    expect(checkPoolSpend(spend({ available: 3, amount: 1 }))).toBe('RESERVE_PROTECTED');
    expect(checkPoolSpend(spend({ available: 3, amount: 1, priority: true }))).toBeNull();
    expect(checkPoolSpend(spend({ available: 4, amount: 1 }))).toBeNull();
  });

  it('reports the largest fair amount for the action bar', () => {
    const base = { resource: 'team' as const, available: 12, start: START, spentByPlayer: 0, outstanding: 2, priority: false };
    expect(maxFairAmount(base)).toBe(2);
    expect(maxFairAmount({ ...base, spentByPlayer: 3 })).toBe(1);
    expect(maxFairAmount({ ...base, outstanding: 0 })).toBe(0);
  });
});

describe('daily pool size', () => {
  it('covers exactly what the ten incidents need, so waste leaves something unfixed', () => {
    for (const day of ['2026-12-01', '2026-12-02', '2026-12-03']) {
      const { town } = createDailyTown('r/pool', new Date(`${day}T10:00:00.000Z`));
      const need = { team: 0, kit: 0, generator: 0 };
      for (const incident of challengeIncidents(town.challenge!)) need[incident.resource] += incident.demand;
      for (const key of ['team', 'kit', 'generator'] as const) {
        expect(town.resources[key]).toBeGreaterThanOrEqual(need[key]);
      }
      expect(town.resources).toEqual(poolStartFor(town));
    }
  });
});

describe('server enforcement', () => {
  const NOW = new Date('2026-11-27T12:00:00.000Z');
  const snapshotFor = (): GameSnapshot => {
    const { town } = createTown('r/fair', NOW);
    const scenario = SCENARIO_BY_ID.get('first-response')!;
    town.cycle.scenarioId = scenario.id;
    town.resources = cycleResourcesFor(scenario);
    town.missions = createMissions(scenario);
    return { town, players: {}, leaderboard: {} };
  };
  const send = (snapshot: GameSnapshot, who: TrustedIdentity, index: number, effort: number, key: string) => {
    const mission = snapshot.town.missions[index]!;
    const incident = SCENARIO_BY_ID.get('first-response')!.incidents.find((i) => i.id === mission.incidentId)!;
    const vehicle = snapshot.town.vehicles.find((v) => v.type === missionUnitType(incident.category) && v.available)!;
    const input: OperationInput = {
      cycleId: snapshot.town.cycle.id, missionId: mission.id, action: 'deploy', effort,
      doctrine: 'rescue', idempotencyKey: key, vehicleId: vehicle.id,
    };
    mission.stage = 'deploy';
    return applyOperation(snapshot, input, who, NOW);
  };
  const ALEX = { playerKey: 't2_alex', username: 'alex' };

  it('refuses units an incident does not need, and keeps the pool intact', () => {
    const snapshot = snapshotFor();
    for (const mission of snapshot.town.missions) mission.evolution = 1;
    const mission = snapshot.town.missions[0]!;
    const incident = SCENARIO_BY_ID.get('first-response')!.incidents.find((i) => i.id === mission.incidentId)!;
    const tooMany = send(snapshot, ALEX, 0, Math.min(3, incident.demand + 1), 'too-many');
    if (incident.demand < 3) expect(tooMany).toEqual({ ok: false, error: 'NEED_EXCEEDED' });
    const fits = send(snapshot, ALEX, 0, Math.min(3, incident.demand), 'fits');
    expect(fits.ok).toBe(true);
    if (!fits.ok) return;
    expect(outstandingNeedFor(fits.value.town, incident, fits.value.town.missions[0])).toBe(incident.demand - Math.min(3, incident.demand));
  });

  it('stops one player spending more than their fair share of a resource', () => {
    const snapshot = snapshotFor();
    for (const mission of snapshot.town.missions) mission.evolution = 1;
    snapshot.town.resources.team = 30;
    const scenario = SCENARIO_BY_ID.get('first-response')!;
    const teamMissions = snapshot.town.missions
      .map((mission, index) => ({ index, incident: scenario.incidents.find((i) => i.id === mission.incidentId)! }))
      .filter((item) => item.incident.resource === 'team' && item.incident.demand >= 2);
    expect(teamMissions.length).toBeGreaterThanOrEqual(2);
    const share = shareFor(poolStartFor(snapshot.town)).team;
    const first = send(snapshot, ALEX, teamMissions[0]!.index, 2, 'share-1');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = send(first.value, ALEX, teamMissions[1]!.index, share - 1, 'share-2');
    expect(second).toEqual({ ok: false, error: 'POOL_SHARE_USED' });
    // Another responder can still help.
    const other = send(first.value, { playerKey: 't2_sam', username: 'sam' }, teamMissions[1]!.index, 2, 'share-3');
    expect(other.ok).toBe(true);
  });
});
