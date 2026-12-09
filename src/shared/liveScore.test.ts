import { describe, expect, it } from 'vitest';
import { applyIncidentDamage, createMissions, createTown, resolveCycle } from './engine';
import { LIVE_POINTS, liveFixesFor, liveHistoryFor, liveScoresFor, scoreWork } from './liveScore';
import { SCENARIO_BY_ID } from './scenarios';
import { newPlayer } from './scoring';
import type { GameSnapshot, IncidentDefinition, ScenarioDefinition, TownState } from './types';
import { applyDispatchVehicle, FULL_FIX_MS, settleVehicles } from './world/dispatch';
import { missionUnitType } from './types';

const NOW = new Date('2026-11-27T12:00:00.000Z');
const T0 = NOW.getTime();

const setup = (scenarioId = 'broken-crossing'): { town: TownState; scenario: ScenarioDefinition } => {
  const { town } = createTown('r/live', NOW);
  const scenario = SCENARIO_BY_ID.get(scenarioId)!;
  town.cycle.scenarioId = scenario.id;
  town.resources = { ...scenario.resources };
  town.missions = createMissions(scenario);
  applyIncidentDamage(town, scenario);
  return { town, scenario };
};

/** Send one available crew of the right type; returns when it will finish. */
const send = (
  town: TownState,
  scenario: ScenarioDefinition,
  incident: IncidentDefinition,
  ownerKey: string,
  units: number,
  operationId: string,
  nowMs = T0,
): number => {
  const mission = town.missions.find((m) => m.incidentId === incident.id)!;
  const type = missionUnitType(incident.category);
  const vehicle = town.vehicles.find((v) => v.type === type && v.available)!;
  const result = applyDispatchVehicle(town, scenario, {
    vehicleId: vehicle.id, missionId: mission.id, incidentId: incident.id,
    requiredType: type, action: 'repair', operationId, ownerKey, nowMs, units,
  });
  expect(result.ok).toBe(true);
  const sent = town.vehicles.find((v) => v.id === vehicle.id)!;
  return nowMs + sent.travelDurationMs + sent.workDurationMs;
};

const pointsOf = (town: TownState, key: string): number => liveScoresFor(town).get(key) ?? 0;

describe('live scoring', () => {
  it('pays the first crew on scene only once it actually arrives', () => {
    const { town, scenario } = setup();
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!;
    send(town, scenario, incident, 't2_alice', 1, 'op-a');
    // Clicking dispatch is worth nothing.
    expect(pointsOf(town, 't2_alice')).toBe(0);
    const travel = town.vehicles.find((v) => v.incidentId === incident.id)!.travelDurationMs;
    settleVehicles(town, scenario, T0 + travel + 1);
    expect(pointsOf(town, 't2_alice')).toBe(LIVE_POINTS.firstOnScene);
    // A second crew arriving later is not first.
    send(town, scenario, incident, 't2_bob', 1, 'op-b', T0 + travel + 2);
    settleVehicles(town, scenario, T0 + 3 * travel + 10);
    expect(liveScoresFor(town).get('t2_bob') ?? 0).toBe(0);
  });

  it('pays work that counts, the fix, and nothing for crews sent after it is fixed', () => {
    const { town, scenario } = setup();
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!; // demand 4, moderate
    const aliceDone = send(town, scenario, incident, 't2_alice', 3, 'op-a');
    const bobDone = send(town, scenario, incident, 't2_bob', 3, 'op-b');
    const end = Math.max(aliceDone, bobDone) + 1;
    settleVehicles(town, scenario, end);
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    expect(mission.completed).toBe(true);
    const total = pointsOf(town, 't2_alice') + pointsOf(town, 't2_bob');
    // 4 units of demand pay 4 × work; the 2 overflow units pay nothing.
    expect(total).toBe(LIVE_POINTS.firstOnScene + 4 * LIVE_POINTS.perWorkUnit + LIVE_POINTS.fixed);
    expect([...liveFixesFor(town).values()].reduce((a, b) => a + b, 0)).toBe(1);

    // A crew sent to a fixed incident earns nothing.
    const lateDone = send(town, scenario, incident, 't2_carol', 1, 'op-c', end);
    settleVehicles(town, scenario, lateDone + 1);
    expect(liveScoresFor(town).get('t2_carol') ?? 0).toBe(0);
  });

  it('lists today\'s accepted work in the live history before the day is finalized', () => {
    const { town, scenario } = setup();
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!;
    const done = send(town, scenario, incident, 't2_alice', 3, 'op-a');
    settleVehicles(town, scenario, done + 1);
    const history = liveHistoryFor(town, 't2_alice', () => 'fallback');
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      cycleId: town.cycle.id,
      incidentId: incident.id,
      incidentTitle: incident.title,
      points: pointsOf(town, 't2_alice'),
    });
    expect(history[0]!.points).toBeGreaterThan(0);
    // Another player's work is not in Alice's history.
    expect(liveHistoryFor(town, 't2_bob')).toEqual([]);
    // Once the shift closes, the finalized record takes over.
    town.cycle.status = 'resolved';
    expect(liveHistoryFor(town, 't2_alice')).toEqual([]);
  });

  it('never pays the same moment twice', () => {
    const { town, scenario } = setup();
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!;
    const done = send(town, scenario, incident, 't2_alice', 3, 'op-a');
    settleVehicles(town, scenario, done + 1);
    const once = town.scoreEvents.length;
    settleVehicles(town, scenario, done + 1);
    settleVehicles(town, scenario, done + 60_000);
    expect(town.scoreEvents.length).toBe(once);
    expect(new Set(town.scoreEvents.map((e) => e.id)).size).toBe(once);
    // Replaying the same work report directly is ignored too.
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    scoreWork(town, 't2_alice', incident, mission, 0, false, 'op-a', done);
    expect(town.scoreEvents.length).toBe(once);
  });

  it('adds the early-fix bonus for a High incident fixed before it hardens', () => {
    const scenario = [...SCENARIO_BY_ID.values()].find((s) => s.incidents.some((i) => i.severity === 'high' && i.demand <= 3))!;
    const { town } = setup(scenario.id);
    const incident = scenario.incidents.find((i) => i.severity === 'high' && i.demand <= 3)!;
    const done = send(town, scenario, incident, 't2_alice', 3, 'op-a');
    settleVehicles(town, scenario, done + 1);
    expect(town.scoreEvents.map((e) => e.kind)).toContain('before-escalation');

    // Hardened incidents do not get it.
    const again = setup(scenario.id);
    again.town.missions.find((m) => m.incidentId === incident.id)!.evolution = 1;
    const later = send(again.town, scenario, incident, 't2_alice', 3, 'op-a');
    settleVehicles(again.town, scenario, later + 1);
    expect(again.town.scoreEvents.map((e) => e.kind)).not.toContain('before-escalation');
  });

  it('adds live points to the final daily score and starts tomorrow from zero', () => {
    const { town, scenario } = setup();
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!;
    const done = send(town, scenario, incident, 't2_alice', 3, 'op-a');
    settleVehicles(town, scenario, done + FULL_FIX_MS);
    const live = pointsOf(town, 't2_alice');
    expect(live).toBeGreaterThan(0);
    const snapshot: GameSnapshot = {
      town,
      players: { t2_alice: newPlayer('t2_alice', 'alice'), t2_old: newPlayer('t2_old', 'old') },
      leaderboard: { t2_old: 99 },
    };
    const resolved = resolveCycle(snapshot, new Date(done + FULL_FIX_MS));
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const next = resolved.value.snapshot;
    expect(next.leaderboard['t2_alice']).toBeGreaterThanOrEqual(live);
    // Yesterday's score does not linger for someone who did not play.
    expect(next.leaderboard['t2_old']).toBeUndefined();
    expect(next.town.scoreEvents).toEqual([]);
  });
});
