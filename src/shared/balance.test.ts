import { describe, expect, it } from 'vitest';
import {
  applyOperation,
  createMissions,
  createTown,
  cycleResourcesFor,
  resolveCycle,
} from './engine';
import { SCENARIO_BY_ID } from './scenarios';
import { doctrineMatches, missionUnitType } from './types';
import type {
  GameSnapshot,
  OperationInput,
  ScenarioDefinition,
  TrustedIdentity,
} from './types';

const NOW = new Date('2026-11-27T12:00:00.000Z');

const snapshotFor = (scenario: ScenarioDefinition): GameSnapshot => {
  const { town } = createTown('r/balance', NOW);
  town.cycle.scenarioId = scenario.id;
  town.resources = cycleResourcesFor(scenario);
  town.missions = createMissions(scenario);
  return { town, players: {}, leaderboard: {} };
};

type Strategy = 'focus-first' | 'spread' | 'matching-only';

/**
 * Simulates the real daily budget: each participant has 3 action points and
 * spends them on the mission loop (inspect → deploy or support a vehicle).
 * The old model gave every player one free effort-1 dispatch on top of free
 * municipal standby, which is exactly the imbalance these tests now guard.
 */
const simulate = (
  scenario: ScenarioDefinition,
  players: number,
  strategy: Strategy,
): GameSnapshot => {
  let snapshot = snapshotFor(scenario);
  let clock = NOW;
  for (let i = 0; i < players; i += 1) {
    const identity: TrustedIdentity = { playerKey: `t2_p${i}`, username: `p${i}` };
    const open = snapshot.town.missions.filter((mission) => !mission.completed);
    if (open.length === 0) break;
    // A player works one incident through its chain rather than spending every
    // action point inspecting a different mission.
    const target =
      strategy === 'matching-only'
        ? open.find((candidate) => {
            const related = scenario.incidents.find((item) => item.id === candidate.incidentId);
            return related?.resource === 'team';
          }) ?? open[0]!
        : strategy === 'focus-first'
          ? open[0]!
          : open[i % open.length]!;
    for (let ap = 0; ap < 3; ap += 1) {
      const mission =
        snapshot.town.missions.find((candidate) => candidate.id === target.id) ?? target;
      if (mission.completed) break;
      const incident = scenario.incidents.find((item) => item.id === mission.incidentId);
      if (!incident) break;
      const required = missionUnitType(incident.category);
      const vehicle = snapshot.town.vehicles.find(
        (v) => v.available && v.status === 'available' && v.health > 0 && v.type === required,
      );
      let action: OperationInput['action'];
      if (mission.stage === 'locate') action = 'inspect';
      else if (mission.stage === 'deploy' && vehicle) action = 'deploy';
      else if (vehicle) action = 'rescue';
      else if (mission.stage === 'stabilize') action = 'work';
      else break;
      const effort =
        action === 'inspect' ? 1 : Math.min(3, snapshot.town.resources[incident.resource]);
      if (effort < 1) break;
      const result = applyOperation(
        snapshot,
        {
          cycleId: snapshot.town.cycle.id,
          missionId: mission.id,
          action,
          effort,
          doctrine: doctrineMatches('rescue', incident.category) ? 'rescue' : 'restore',
          ...(vehicle && (action === 'deploy' || action === 'rescue')
            ? { vehicleId: vehicle.id }
            : {}),
          idempotencyKey: `balance-${scenario.id}-${strategy}-${i}-${ap}`,
        },
        identity,
        clock,
      );
      if (!result.ok) break;
      snapshot = result.value;
      clock = new Date(clock.getTime() + 60_000);
    }
  }
  const resolved = resolveCycle(snapshot, clock);
  if (!resolved.ok) throw new Error(resolved.error);
  return resolved.value.snapshot;
};

const scoreSnapshot = (snapshot: GameSnapshot): number => {
  const report = snapshot.town.lastReport;
  if (!report) return 0;
  return report.outcomes.reduce(
    (total, outcome) =>
      total +
      (outcome.grade === 'full' ? 2 : outcome.grade === 'partial' ? 1 : 0),
    0,
  );
};

describe('gameplay balance', () => {
  it('gives a single player a meaningful partial outcome on the onboarding day', () => {
    const scenario = SCENARIO_BY_ID.get('first-response')!;
    const snapshot = simulate(scenario, 1, 'focus-first');
    const report = snapshot.town.lastReport!;
    expect(report.outcomes.some((o) => o.grade !== 'unresolved')).toBe(true);
  });

  it.each([1, 3, 10, 25, 100])(
    'stays solvable and never overspends with %s participants',
    (players) => {
      const scenario = SCENARIO_BY_ID.get('the-long-storm')!;
      const snapshot = simulate(scenario, players, 'spread');
      for (const value of Object.values(snapshot.town.resources)) {
        expect(value).toBeGreaterThanOrEqual(0);
      }
      const report = snapshot.town.lastReport!;
      expect(report.outcomes.length).toBe(scenario.incidents.length);
      expect(scoreSnapshot(snapshot)).toBeGreaterThanOrEqual(1);
    },
  );

  it('allows full success at the target participation range', () => {
    const scenario = SCENARIO_BY_ID.get('first-response')!;
    const snapshot = simulate(scenario, 10, 'spread');
    expect(snapshot.town.lastReport!.outcomes.some((o) => o.grade === 'full')).toBe(true);
  });

  it('makes strategy choice change outcomes rather than being cosmetic', () => {
    const scenarios = [...SCENARIO_BY_ID.values()];
    const differing = scenarios.filter(
      (scenario) =>
        scoreSnapshot(simulate(scenario, 6, 'focus-first')) !==
        scoreSnapshot(simulate(scenario, 6, 'spread')),
    ).length;
    const fullSweeps = scenarios.filter((scenario) =>
      simulate(scenario, 4, 'spread').town.lastReport!.outcomes.every(
        (outcome) => outcome.grade === 'full',
      ),
    ).length;
    expect(differing).toBeGreaterThan(0);
    expect(fullSweeps).toBeLessThan(scenarios.length);
  });

  it('sizes the shared pool to the day’s required capacity', () => {
    for (const scenario of SCENARIO_BY_ID.values()) {
      const pool = cycleResourcesFor(scenario);
      const required = { team: 0, kit: 0, generator: 0 };
      for (const incident of scenario.incidents) required[incident.resource] += incident.demand;
      expect(pool.team).toBeGreaterThanOrEqual(required.team);
      expect(pool.kit).toBeGreaterThanOrEqual(required.kit);
      expect(pool.generator).toBeGreaterThanOrEqual(required.generator);
    }
    const storm = cycleResourcesFor(SCENARIO_BY_ID.get('the-long-storm')!);
    // More than one responder can spend in a day (3 AP x 3 effort).
    expect(storm.team + storm.kit + storm.generator).toBeGreaterThan(9);
  });

  it('rewards more responders on a day larger than one player can fund', () => {
    const scenario = SCENARIO_BY_ID.get('the-long-storm')!;
    const solo = scoreSnapshot(simulate(scenario, 1, 'focus-first'));
    const group = scoreSnapshot(simulate(scenario, 4, 'spread'));
    expect(group).toBeGreaterThan(solo);
  });

  it('never lets one dispatch resolve or ruin the whole town', () => {
    const scenario = SCENARIO_BY_ID.get('the-long-storm')!;
    const single = simulate(scenario, 1, 'focus-first');
    const report = single.town.lastReport!;
    expect(report.outcomes.filter((o) => o.grade === 'full').length).toBeLessThan(
      scenario.incidents.length,
    );
    for (const value of Object.values(single.town.metrics)) {
      expect(value).toBeGreaterThanOrEqual(0);
    }
  });
});
