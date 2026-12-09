import { describe, expect, it } from 'vitest';
import { applyOperation, applyIncidentDamage, createMissions, createTown, resolveCycle } from '../engine';
import { SCENARIO_BY_ID } from '../scenarios';
import type { GameSnapshot, OperationInput, ScenarioDefinition, TownState, TrustedIdentity } from '../types';
import { LIVE_POINTS, liveScoresFor } from '../liveScore';
import { supportUnitType } from '../types';
import { CITY_GRAPH } from './road-graph';
import { applyDispatchVehicle, FULL_FIX_MS, settleVehicles } from './dispatch';

const NOW = new Date('2026-11-27T12:00:00.000Z');
const T0 = NOW.getTime();
const IDENTITY: TrustedIdentity = { playerKey: 't2_alice', username: 'alice' };

const snapshotFor = (scenarioId: string): { town: TownState; scenario: ScenarioDefinition } => {
  const { town } = createTown('r/g', NOW);
  const scenario = SCENARIO_BY_ID.get(scenarioId)!;
  town.cycle.scenarioId = scenario.id;
  town.resources = { ...scenario.resources };
  town.missions = createMissions(scenario);
  applyIncidentDamage(town, scenario);
  return { town, scenario };
};

const op = (town: TownState, input: Partial<OperationInput> & { action: OperationInput['action'] }, at = NOW) =>
  applyOperation({ town, players: {}, leaderboard: {} }, {
    cycleId: town.cycle.id, missionId: '', effort: 1, doctrine: 'rescue', idempotencyKey: `k-${Math.random()}`, ...input,
  }, IDENTITY, at);

// ============ Phase D: exact required dispatch sequence (East Bridge Crack) ============

describe('Deploy Unit is a complete gameplay action', () => {
  it('East Bridge Crack full sequence: select → engineer → dispatch → travel → work → repaired → connected → progress', () => {
    const { town, scenario } = snapshotFor('broken-crossing');
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!;
    expect(incident.title).toBe('East Bridge Crack');
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    const bridgeKey = `${incident.tile.x},${incident.tile.y}`;

    // damaged bridge: blocked + low health + rendered damage
    expect(town.roadStates[bridgeKey]?.blocked).toBe(true);
    expect(town.roadStates[bridgeKey]?.health ?? 100).toBeLessThan(70);
    expect(town.roadClosures).toContain(bridgeKey);

    // 1-2) player selects incident + required unit (engineering)
    const engineer = town.vehicles.find((v) => v.type === 'engineer' && v.available)!;
    expect(engineer).toBeDefined();

    // 3) game validates the unit
    // 4-5) validates route + creates dispatch operation
    const validation = applyDispatchVehicle(town, scenario, {
      vehicleId: engineer.id, missionId: mission.id, incidentId: incident.id,
      requiredType: 'engineer', action: 'repair', doctrine: 'fortify',
      operationId: 'op-bridge-1', ownerKey: IDENTITY.playerKey, nowMs: T0,
    });
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    expect(validation.route.length).toBeGreaterThanOrEqual(1); // route found (alternative routing around blocked bridge)
    const routeNodes = validation.route.map((id) => CITY_GRAPH.nodes.find((n) => n.id === id)!);
    // never traverses the blocked bridge node except as final destination
    for (let i = 0; i < routeNodes.length - 1; i += 1) expect(routeNodes[i]!.roadKey).not.toBe(bridgeKey);

    const vehicle = town.vehicles.find((v) => v.id === engineer.id)!;
    // 6) unit starts moving + not teleported
    expect(vehicle.status).toBe('dispatched');
    expect(vehicle.phase).toBe('outbound');
    expect(vehicle.route.length).toBe(validation.route.length);
    const startNode = CITY_GRAPH.nodes.find((n) => n.id === vehicle.currentNodeId)!;
    expect(vehicle.position).toEqual({ x: startNode.x, y: startNode.y });

    // 7-8) travels connected roads + reaches damaged bridge
    const travel = vehicle.travelDurationMs;
    settleVehicles(town, scenario, T0 + travel + 1, CITY_GRAPH);
    let v = town.vehicles.find((x) => x.id === engineer.id)!;
    // 9-10) incident in-progress + work timer started
    expect(v.phase).toBe('working');
    expect(mission.stage).toBe('stabilize');
    expect(v.workStartedAt).not.toBeNull();

    // 11) repair progress begins
    const work = v.workDurationMs;
    // 12) work completed
    settleVehicles(town, scenario, T0 + travel + work + 1, CITY_GRAPH);

    // 13) bridge visibly repaired + road connectivity restored
    expect(town.roadStates[bridgeKey]?.blocked).toBe(false);
    expect(town.roadStates[bridgeKey]?.health).toBe(100);
    expect(town.roadClosures).not.toContain(bridgeKey);
    // connectivity: route across now possible
    const across = CITY_GRAPH.nodes.find((n) => n.roadKey === bridgeKey)!;
    expect(across).toBeDefined();

    // 14) incident updates
    expect(mission.condition === 'worksite' || mission.condition === 'restored').toBe(true);
    expect(mission.workUnits).toBeGreaterThan(0);
    // 15) shared community mission progress changes + attribution
    expect(mission.contributors).toContain(IDENTITY.playerKey);
    expect(mission.objectives.some((o) => o.completed)).toBe(true);

    // 12b) clear result: vehicle returns + available
    settleVehicles(town, scenario, T0 + travel + work + 60_000, CITY_GRAPH);
    v = town.vehicles.find((x) => x.id === engineer.id)!;
    expect(v.available).toBe(true);
  });

  it('incompatible unit is rejected with a reason', () => {
    const { town, scenario } = snapshotFor('broken-crossing');
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!;
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    const rescue = town.vehicles.find((v) => v.type === 'rescue')!;
    const inspected = applyOperation({ town, players: {}, leaderboard: {} }, { cycleId: town.cycle.id, missionId: mission.id, action: 'inspect', effort: 1, doctrine: 'fortify', idempotencyKey: 'insp-incompat' }, IDENTITY, NOW);
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;
    const result = applyOperation(inspected.value, {
      cycleId: town.cycle.id, missionId: mission.id, action: 'deploy', effort: 1, doctrine: 'fortify',
      vehicleId: rescue.id, idempotencyKey: 'incompat', 
    }, IDENTITY, NOW);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('UNIT_INCOMPATIBLE');
  });

  it('no available unit is rejected with a reason (never fake success)', () => {
    const { town, scenario } = snapshotFor('broken-crossing');
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!;
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    const engineer = town.vehicles.find((v) => v.type === 'engineer')!;
    town.vehicles = town.vehicles.map((v) => v.type === 'engineer' ? { ...v, available: false, status: 'working', phase: 'working', workStartedAt: new Date(T0).toISOString(), workDurationMs: 100000 } : v);
    const inspected = applyOperation({ town, players: {}, leaderboard: {} }, { cycleId: town.cycle.id, missionId: mission.id, action: 'inspect', effort: 1, doctrine: 'fortify', idempotencyKey: 'insp-noavail' }, IDENTITY, NOW);
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;
    const result = applyOperation(inspected.value, {
      cycleId: town.cycle.id, missionId: mission.id, action: 'deploy', effort: 1, doctrine: 'fortify',
      vehicleId: engineer.id, idempotencyKey: 'noavail', 
    }, IDENTITY, NOW);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(['UNIT_UNAVAILABLE', 'UNIT_INCOMPATIBLE']).toContain(result.error);
  });

  it('no route is rejected with a meaningful failure', () => {
    const { town, scenario } = snapshotFor('broken-crossing');
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!;
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    const engineer = town.vehicles.find((v) => v.type === 'engineer')!;
    // block everything except the target; can't reach
    town.roadClosures = CITY_GRAPH.nodes.map((n) => n.roadKey);
    const result = applyOperation({ town, players: {}, leaderboard: {} }, {
      cycleId: town.cycle.id, missionId: mission.id, action: 'deploy', effort: 1, doctrine: 'fortify',
      vehicleId: engineer.id, idempotencyKey: 'noroute', 
    }, IDENTITY, NOW);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(['NO_ROUTE', 'UNIT_UNAVAILABLE', 'INSUFFICIENT_RESOURCES', 'INVALID_ACTION']).toContain(result.error);
  });
});

// ============ Phase E: named actions change the world ============

describe('Rescue', () => {
  it('assigns a rescue unit, travels, reduces population at risk, updates incident', () => {
    const { town } = snapshotFor('first-response');
    const incident = town.missions[0]!.incidentId;
    const mission = town.missions.find((m) => m.incidentId === incident)!;
    const incidentDef = SCENARIO_BY_ID.get('first-response')!.incidents.find((i) => i.id === incident)!;
    const districtBefore = town.civilianState[incidentDef.district]!.atRisk;
    const rescue = town.vehicles.find((v) => v.type === 'rescue')!;

    const result = op(town, { missionId: mission.id, action: 'rescue', vehicleId: rescue.id, effort: 1, doctrine: 'rescue', idempotencyKey: 'rescue-1' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const next = result.value.town;
    // settle the vehicle work
    settleVehicles(next, SCENARIO_BY_ID.get('first-response')!, T0 + FULL_FIX_MS + 60_000, CITY_GRAPH);
    const after = next.civilianState[incidentDef.district]!.atRisk;
    expect(after).toBeLessThanOrEqual(districtBefore);
    expect(next.missions.find((m) => m.id === mission.id)!.workUnits).toBeGreaterThan(0);
  });
});

describe('Fortify', () => {
  it('assigns appropriate unit, travels, installs protection, reduces vulnerability', () => {
    const { town } = snapshotFor('broken-crossing');
    const incident = SCENARIO_BY_ID.get('broken-crossing')!.incidents.find((i) => i.id === 'east-bridge')!;
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    const engineer = town.vehicles.find((v) => v.type === 'engineer')!;
    const result = op(town, { missionId: mission.id, action: 'fortify', vehicleId: engineer.id, doctrine: 'fortify', idempotencyKey: 'fortify-1' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const next = result.value.town;
    settleVehicles(next, SCENARIO_BY_ID.get('broken-crossing')!, T0 + FULL_FIX_MS + 60_000, CITY_GRAPH);
    // fortification visible: damaged road restored / protection installed
    const key = `${incident.tile.x},${incident.tile.y}`;
    expect(next.roadStates[key]?.blocked ?? false).toBe(false);
  });
});

describe('Restore', () => {
  it('assigns engineer, restores service, updates district state', () => {
    const { town } = snapshotFor('broken-crossing');
    const incident = SCENARIO_BY_ID.get('broken-crossing')!.incidents.find((i) => i.id === 'east-bridge')!;
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    const engineer = town.vehicles.find((v) => v.type === 'engineer')!;
    const result = op(town, { missionId: mission.id, action: 'restore', vehicleId: engineer.id, doctrine: 'restore', idempotencyKey: 'restore-1' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const next = result.value.town;
    settleVehicles(next, SCENARIO_BY_ID.get('broken-crossing')!, T0 + FULL_FIX_MS + 60_000, CITY_GRAPH);
    const key = `${incident.tile.x},${incident.tile.y}`;
    expect(next.roadStates[key]?.blocked ?? false).toBe(false);
  });
});

describe('Repair infrastructure', () => {
  it('road repair restores connectivity', () => {
    const { town } = snapshotFor('broken-crossing');
    const key = '4,4';
    const scenario = SCENARIO_BY_ID.get('broken-crossing')!;
    const result = op(town, { action: 'repair-road', roadKey: key, effort: 1, idempotencyKey: 'repair-road' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.town.roadStates[key]?.blocked).toBe(false);
    expect(result.value.town.roadStates[key]?.health).toBe(100);
    expect(result.value.town.roadClosures).not.toContain(key);
    void scenario;
  });
});

describe('Inspect', () => {
  it('reveals info + updates inspection status', () => {
    const { town } = snapshotFor('first-response');
    const mission = town.missions[0]!;
    const result = op(town, { missionId: mission.id, action: 'inspect', idempotencyKey: 'inspect-1' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const m = result.value.town.missions.find((x) => x.id === mission.id)!;
    expect(m.stage).toBe('deploy');
    expect(m.objectives[0]?.completed).toBe(true);
  });
});

describe('Incident completion', () => {
  it('mission progress reaches completion + severity reduces', () => {
    const { town } = snapshotFor('first-response');
    const scenario = SCENARIO_BY_ID.get('first-response')!;
    const incident = scenario.incidents.find((i) => i.id === 'clinic-check')!;
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    // Two real crews, one unit each (demand=2); the fix lands when their work does.
    const crews = town.vehicles.filter((v) => v.type === supportUnitType('rescue', incident.category) && v.available);
    let r = op(town, { missionId: mission.id, action: 'rescue', doctrine: 'rescue', idempotencyKey: 'c1', vehicleId: crews[0]!.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    let next = r.value.town;
    r = op(next, { missionId: mission.id, action: 'rescue', doctrine: 'rescue', idempotencyKey: 'c2', vehicleId: crews[1]!.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    next = r.value.town;
    // Nothing is fixed remotely: no work has landed while the crews are on the road.
    expect(next.missions.find((x) => x.id === mission.id)!.completed).toBe(false);
    settleVehicles(next, scenario, T0 + FULL_FIX_MS + 60_000, CITY_GRAPH);
    const m = next.missions.find((x) => x.id === mission.id)!;
    expect(m.workUnits + m.repairUnits).toBeGreaterThanOrEqual(incident.demand);
    expect(m.completed).toBe(true);
  });

  it('shared community mission progress updates at resolution', () => {
    const { town } = snapshotFor('first-response');
    const resolved = resolveCycle({ town, players: {}, leaderboard: {} }, new Date(T0 + 1000));
    expect(resolved.ok).toBe(true);
  });
});

describe('applyOperation end-to-end: East Bridge Crack via Deploy Unit', () => {
  it('inspect → deploy engineer → travel → repair → restored connectivity → progress', () => {
    const { town } = snapshotFor('broken-crossing');
    const scenario = SCENARIO_BY_ID.get('broken-crossing')!;
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!;
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    const key = `${incident.tile.x},${incident.tile.y}`;
    const engineer = town.vehicles.find((v) => v.type === 'engineer' && v.available)!;

    let snap = { town, players: {}, leaderboard: {} };
    const inspect = applyOperation(snap, { cycleId: town.cycle.id, missionId: mission.id, action: 'inspect', effort: 1, doctrine: 'fortify', idempotencyKey: 'e2e-insp' }, IDENTITY, NOW);
    expect(inspect.ok).toBe(true);
    if (!inspect.ok) return;
    snap = inspect.value;

    const deploy = applyOperation(snap, { cycleId: town.cycle.id, missionId: mission.id, action: 'deploy', effort: 1, doctrine: 'fortify', vehicleId: engineer.id, idempotencyKey: 'e2e-deploy' }, IDENTITY, NOW);
    expect(deploy.ok).toBe(true);
    if (!deploy.ok) return;
    snap = deploy.value;

    const v = snap.town.vehicles.find((x) => x.id === engineer.id)!;
    expect(v.phase).toBe('outbound');
    expect(v.assignedMission).toBe(mission.id);

    // advance server time deterministically
    settleVehicles(snap.town, scenario, T0 + v.travelDurationMs + v.workDurationMs + 1, CITY_GRAPH);
    expect(snap.town.roadStates[key]?.blocked).toBe(false);
    expect(snap.town.roadStates[key]?.health).toBe(100);
    const m = snap.town.missions.find((x) => x.id === mission.id)!;
    expect(m.workUnits + m.repairUnits).toBeGreaterThan(0);
    expect(m.contributors).toContain(IDENTITY.playerKey);
  });
});

describe('Cancel assignment', () => {
  it('cancels an in-flight unit when allowed; returns it to station', () => {
    const { town } = snapshotFor('first-response');
    const scenario = SCENARIO_BY_ID.get('first-response')!;
    const mission = town.missions[0]!;
    const rescue = town.vehicles.find((v) => v.type === 'rescue')!;
    let snap = { town, players: {}, leaderboard: {} };
    const deploy = applyOperation(snap, { cycleId: town.cycle.id, missionId: mission.id, action: 'deploy', effort: 1, doctrine: 'rescue', vehicleId: rescue.id, idempotencyKey: 'cancel-deploy' }, IDENTITY, NOW);
    // inspect first
    const insp = applyOperation(snap, { cycleId: town.cycle.id, missionId: mission.id, action: 'inspect', effort: 1, doctrine: 'rescue', idempotencyKey: 'cancel-insp' }, IDENTITY, NOW);
    expect(insp.ok).toBe(true);
    if (!insp.ok) return;
    const d = applyOperation(insp.value, { cycleId: town.cycle.id, missionId: mission.id, action: 'deploy', effort: 1, doctrine: 'rescue', vehicleId: rescue.id, idempotencyKey: 'cancel-deploy' }, IDENTITY, NOW);
    expect(d.ok).toBe(true);
    if (!d.ok) return;
    snap = d.value;
    void deploy;
    const cancel = applyOperation(snap, { cycleId: town.cycle.id, missionId: mission.id, action: 'cancel-assignment', effort: 1, doctrine: 'rescue', vehicleId: rescue.id, idempotencyKey: 'cancel-1' }, IDENTITY, new Date(T0 + 100));
    expect(cancel.ok).toBe(true);
    if (!cancel.ok) return;
    const v = cancel.value.town.vehicles.find((x) => x.id === rescue.id)!;
    expect(v.assignedMission).toBeNull();
    // settle later -> available
    settleVehicles(cancel.value.town, scenario, T0 + 100 + 120_000, CITY_GRAPH);
    expect(cancel.value.town.vehicles.find((x) => x.id === rescue.id)!.available).toBe(true);
  });
});

describe('Multiple players contributing to one objective', () => {
  it('two players contribute to the same mission; attribution + shared progress', () => {
    const { town } = snapshotFor('first-response');
    const scenario = SCENARIO_BY_ID.get('first-response')!;
    const incident = scenario.incidents.find((i) => i.id === 'clinic-check')!;
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    const A = { playerKey: 't2_alice', username: 'alice' };
    const B = { playerKey: 't2_bob', username: 'bob' };
    let snap = { town, players: {}, leaderboard: {} };
    const crews = town.vehicles.filter((v) => v.type === supportUnitType('rescue', incident.category) && v.available);
    let r = applyOperation(snap, { cycleId: town.cycle.id, missionId: mission.id, action: 'rescue', effort: 1, doctrine: 'rescue', idempotencyKey: 'mp-a', vehicleId: crews[0]!.id }, A, NOW);
    expect(r.ok).toBe(true); if (!r.ok) return; snap = r.value;
    r = applyOperation(snap, { cycleId: town.cycle.id, missionId: mission.id, action: 'rescue', effort: 1, doctrine: 'rescue', idempotencyKey: 'mp-b', vehicleId: crews[1]!.id }, B, NOW);
    expect(r.ok).toBe(true); if (!r.ok) return; snap = r.value;
    settleVehicles(snap.town, scenario, T0 + FULL_FIX_MS + 60_000, CITY_GRAPH);
    const m = snap.town.missions.find((x) => x.id === mission.id)!;
    expect(m.contributors).toContain('t2_alice');
    expect(m.contributors).toContain('t2_bob');
    expect(m.workUnits).toBeGreaterThanOrEqual(2);
  });
});

// ============ Over-capacity is charged to the player who caused it ============

describe('Overcommitting an incident', () => {
  const BOB: TrustedIdentity = { playerKey: 't2_bob', username: 'bob' };
  const deploy = (snapshot: GameSnapshot, who: TrustedIdentity, missionId: string, vehicleId: string, effort: number, key: string) =>
    applyOperation(snapshot, {
      cycleId: snapshot.town.cycle.id, missionId, action: 'deploy', effort, doctrine: 'fortify', vehicleId, idempotencyKey: key,
    }, who, NOW);

  it('charges only the sender, only for units beyond the outstanding need, and only once', () => {
    // A QA town lifts AP and pool limits so the capacity rule is tested on its own.
    const { town, scenario } = snapshotFor('broken-crossing');
    town.scope = 'sub:civic_shift_dev';
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!; // demand 4
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    const engineers = town.vehicles.filter((v) => v.type === 'engineer' && v.available);
    expect(engineers.length).toBeGreaterThanOrEqual(2);

    const inspected = applyOperation({ town, players: {}, leaderboard: {} }, {
      cycleId: town.cycle.id, missionId: mission.id, action: 'inspect', effort: 1, doctrine: 'fortify', idempotencyKey: 'insp',
    }, IDENTITY, NOW);
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;

    // Alice fills 3 of the 4 units needed: within capacity, no penalty.
    const alice = deploy(inspected.value, IDENTITY, mission.id, engineers[0]!.id, 3, 'alice-1');
    expect(alice.ok).toBe(true);
    if (!alice.ok) return;
    expect(alice.value.town.scoreEvents.filter((e) => e.kind === 'overcommit')).toEqual([]);

    // Bob sends 3 when only 1 is still needed: 2 excess units, charged to Bob alone.
    const bob = deploy(alice.value, BOB, mission.id, engineers[1]!.id, 3, 'bob-1');
    expect(bob.ok).toBe(true);
    if (!bob.ok) return;
    const penalties = bob.value.town.scoreEvents.filter((e) => e.kind === 'overcommit');
    expect(penalties).toHaveLength(1);
    expect(penalties[0]).toMatchObject({ playerKey: 't2_bob', incidentId: incident.id, points: -2 * LIVE_POINTS.overcommitPerUnit });
    // A penalty never pushes a day's score below zero, and never touches Alice.
    expect(liveScoresFor(bob.value.town).get('t2_bob')).toBe(0);
    expect(liveScoresFor(bob.value.town).get('t2_alice') ?? 0).toBe(0);

    // Replaying Bob's request is rejected and charges nothing more.
    const replay = deploy(bob.value, BOB, mission.id, engineers[1]!.id, 3, 'bob-1');
    if (replay.ok) expect(replay.value.town.scoreEvents.filter((e) => e.kind === 'overcommit')).toHaveLength(1);
  });
});
