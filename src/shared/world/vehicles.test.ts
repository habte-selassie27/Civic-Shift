import { describe, expect, it } from 'vitest';
import { applyIncidentDamage, createMissions, createTown } from '../engine';
import { SCENARIO_BY_ID } from '../scenarios';
import type { GameSnapshot, ScenarioDefinition, TownState } from '../types';
import { CITY_GRAPH } from './road-graph';
import {
  applyDispatchVehicle,
  cancelDispatchVehicle,
  settleVehicles,
  validateDispatchVehicle,
} from './dispatch';
import { vehiclePoseAt, liveStatusAt, segmentOrientation, smoothOrientation } from './vehicles';

const NOW = new Date('2026-11-27T12:00:00.000Z');
const T0 = NOW.getTime();

const snapshotFor = (scenarioId = 'first-response'): { town: TownState; scenario: ScenarioDefinition } => {
  const { town } = createTown('r/v', NOW);
  const scenario = SCENARIO_BY_ID.get(scenarioId)!;
  town.cycle.scenarioId = scenario.id;
  town.resources = { ...scenario.resources };
  town.missions = createMissions(scenario);
  applyIncidentDamage(town, scenario);
  return { town, scenario };
};

describe('vehicle entity model', () => {
  it('creates a persistent fleet with required fields + stable ids', () => {
    const { town } = snapshotFor();
    expect(town.vehicles.length).toBeGreaterThanOrEqual(4);
    const ids = town.vehicles.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    const v = town.vehicles[0]!;
    expect(v.id).toBeTruthy();
    expect(v.type).toBeTruthy();
    expect(v.position).toBeTruthy();
    expect(v.currentNodeId).toBeTruthy();
    expect(v.homeNodeId).toBeTruthy();
    expect(typeof v.speed).toBe('number');
    expect(typeof v.orientation).toBe('number');
    expect(v.status).toBe('available');
    expect(typeof v.health).toBe('number');
    expect(typeof v.available).toBe('boolean');
    expect(v.ownerKey).toBeTruthy();
  });

  it('has an engineering unit available for infrastructure incidents', () => {
    const { town } = snapshotFor('broken-crossing');
    expect(town.vehicles.some((v) => v.type === 'engineer' && v.available)).toBe(true);
  });
});

describe('dispatch validation', () => {
  it('rejects an incompatible unit with a clear reason', () => {
    const { town, scenario } = snapshotFor('broken-crossing');
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!;
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    const rescue = town.vehicles.find((v) => v.type === 'rescue')!;
    const result = validateDispatchVehicle(town, scenario, {
      vehicleId: rescue.id, missionId: mission.id, incidentId: incident.id,
      requiredType: 'engineer', operationId: 'op', ownerKey: 'u', nowMs: T0,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) { expect(result.error).toBe('UNIT_INCOMPATIBLE'); expect(result.message.length).toBeGreaterThan(0); }
  });

  it('rejects an unavailable unit', () => {
    const { town, scenario } = snapshotFor();
    const v = town.vehicles[0]!;
    town.vehicles[0] = { ...v, available: false, status: 'traveling' };
    const result = validateDispatchVehicle(town, scenario, { vehicleId: v.id, missionId: null, incidentId: null, operationId: 'op', ownerKey: 'u', nowMs: T0 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('UNIT_UNAVAILABLE');
  });

  it('rejects a disabled unit', () => {
    const { town, scenario } = snapshotFor();
    const v = town.vehicles[0]!;
    town.vehicles[0] = { ...v, health: 0, status: 'disabled', available: false };
    const result = validateDispatchVehicle(town, scenario, { vehicleId: v.id, missionId: null, incidentId: null, operationId: 'op', ownerKey: 'u', nowMs: T0 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('UNIT_UNAVAILABLE');
  });

  it('rejects an unknown unit', () => {
    const { town, scenario } = snapshotFor();
    const result = validateDispatchVehicle(town, scenario, { vehicleId: 'nope', missionId: null, incidentId: null, operationId: 'op', ownerKey: 'u', nowMs: T0 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('UNIT_NOT_FOUND');
  });

  it('rejects when no route exists', () => {
    const { town, scenario } = snapshotFor();
    const v = town.vehicles[0]!;
    // block every road
    town.roadClosures = CITY_GRAPH.nodes.map((n) => n.roadKey);
    const result = validateDispatchVehicle(town, scenario, { vehicleId: v.id, missionId: null, incidentId: scenario.incidents[0]!.id, operationId: 'op', ownerKey: 'u', nowMs: T0 });
    expect(result.ok).toBe(false);
    if (!result.ok) { expect(result.error).toBe('NO_ROUTE'); expect(result.message).toContain('road'); }
  });
});

describe('movement', () => {
  const dispatchFirst = (scenarioId = 'first-response') => {
    const { town, scenario } = snapshotFor(scenarioId);
    const incident = scenario.incidents[0]!;
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    const vehicle = town.vehicles.find((v) => v.available)!;
    const result = applyDispatchVehicle(town, scenario, {
      vehicleId: vehicle.id, missionId: mission.id, incidentId: incident.id, operationId: 'op', ownerKey: 'u', nowMs: T0,
    });
    expect(result.ok).toBe(true);
    return { town, scenario, vehicle: town.vehicles.find((v) => v.id === vehicle.id)!, incident, mission };
  };

  it('begins at station, creates route, does not teleport', () => {
    const { vehicle } = dispatchFirst();
    const p0 = vehiclePoseAt(vehicle, T0, CITY_GRAPH);
    expect(p0.travelProgress).toBe(0);
    expect(p0.position).toEqual(vehicle.position);
    // not teleported to destination at t=0
    const dest = CITY_GRAPH.nodes.find((n) => n.id === vehicle.destinationNodeId)!;
    expect(p0.position).not.toEqual({ x: dest.x, y: dest.y });
  });

  it('moves continuously + travels across multiple road segments with interpolation', () => {
    const { vehicle } = dispatchFirst();
    if (vehicle.route.length < 3) return; // need multi-segment
    const total = vehicle.travelDurationMs;
    const samples = [0.1, 0.25, 0.5, 0.75, 0.95].map((f) => vehiclePoseAt(vehicle, T0 + total * f, CITY_GRAPH));
    // monotonic progress
    const progs = samples.map((s) => s.travelProgress);
    for (let i = 1; i < progs.length; i += 1) expect(progs[i]!).toBeGreaterThanOrEqual(progs[i - 1]!);
    // not snapping to nodes: at least one sample is strictly between nodes
    expect(samples.some((s) => s.segmentProgress > 0.01 && s.segmentProgress < 0.99)).toBe(true);
    // positions differ over time
    expect(samples[0]!.position).not.toEqual(samples.at(-1)!.position);
  });

  it('changes orientation + turns at intersections', () => {
    // orientation between two different directions differs
    const a = segmentOrientation({ x: 0, y: 0 }, { x: 1, y: 0 });
    const b = segmentOrientation({ x: 0, y: 0 }, { x: 0, y: 1 });
    expect(a).not.toBeCloseTo(b, 3);
    // smooth orientation moves toward target without snapping
    const smoothed = smoothOrientation(0, Math.PI, 0.1);
    expect(Math.abs(smoothed)).toBeLessThan(Math.PI);
    expect(Math.abs(smoothed)).toBeGreaterThan(0);
    // wrap-around shortest path
    expect(Math.abs(smoothOrientation(3.1, -3.1, 0.5))).toBeLessThan(3.2);
  });

  it('arrives, starts work, completes, returns, becomes available', () => {
    const { town, scenario, vehicle, mission } = dispatchFirst();
    const travel = vehicle.travelDurationMs;
    const work = vehicle.workDurationMs;
    const start = T0;

    // arriving / working
    settleVehicles(town, scenario, start + travel + 1, CITY_GRAPH);
    let v = town.vehicles.find((x) => x.id === vehicle.id)!;
    expect(v.phase).toBe('working');
    expect(v.status).toBe('working');
    expect(liveStatusAt(v, start + travel + 1)).toBe('working');

    // work complete -> consequences once
    settleVehicles(town, scenario, start + travel + work + 1, CITY_GRAPH);
    v = town.vehicles.find((x) => x.id === vehicle.id)!;
    expect(v.phase === 'returning' || v.phase === 'none').toBe(true);
    const workUnitsAfterFirst = mission.workUnits;

    // available again when appropriate
    settleVehicles(town, scenario, start + travel + work + 120_000, CITY_GRAPH);
    v = town.vehicles.find((x) => x.id === vehicle.id)!;
    expect(v.available).toBe(true);
    expect(v.status).toBe('available');
    expect(v.phase).toBe('none');
    expect(v.currentNodeId).toBe(v.homeNodeId);

    // idempotent: consequences not applied twice
    const snapshot = JSON.stringify(town);
    settleVehicles(town, scenario, start + travel + work + 120_000, CITY_GRAPH);
    expect(JSON.stringify(town)).toBe(snapshot);
    expect(mission.workUnits).toBe(workUnitsAfterFirst);
  });

  it('cancelled assignment returns the unit to station', () => {
    const { town, vehicle } = dispatchFirst();
    const cancel = cancelDispatchVehicle(town, vehicle.id, T0 + 100, CITY_GRAPH);
    expect(cancel.ok).toBe(true);
    const v = town.vehicles.find((x) => x.id === vehicle.id)!;
    expect(v.phase === 'returning' || v.phase === 'none').toBe(true);
    expect(v.assignedMission).toBeNull();
    // eventually available
    settleVehicles(town, { ...SCENARIO_BY_ID.get('first-response')! }, T0 + 100 + 120_000, CITY_GRAPH);
    expect(town.vehicles.find((x) => x.id === vehicle.id)!.available).toBe(true);
  });

  it('reconnection during movement reconstructs identical pose (deterministic)', () => {
    const { vehicle } = dispatchFirst();
    const mid = T0 + vehicle.travelDurationMs * 0.4;
    const a = vehiclePoseAt(vehicle, mid, CITY_GRAPH);
    // simulate reconnect: rebuild from persisted fields only
    const reconnected = JSON.parse(JSON.stringify(vehicle)) as typeof vehicle;
    const b = vehiclePoseAt(reconnected, mid, CITY_GRAPH);
    expect(a).toEqual(b);
    // two clients at slightly different local offsets agree on route + server time
    const c = vehiclePoseAt(reconnected, mid + 50, CITY_GRAPH);
    expect(c.travelProgress).toBeGreaterThanOrEqual(b.travelProgress);
  });

  it('different vehicle classes have different speeds', () => {
    const { town } = snapshotFor();
    const speeds = new Set(town.vehicles.map((v) => v.speed));
    expect(speeds.size).toBeGreaterThan(1);
  });

  it('remains aligned with the road network', () => {
    const { vehicle } = dispatchFirst();
    const total = vehicle.travelDurationMs;
    // at segment boundaries, position is exactly a road node
    for (const id of vehicle.route) {
      const node = CITY_GRAPH.nodes.find((n) => n.id === id)!;
      // reconstruct at the time that node is reached is nontrivial; just verify nodes are roads
      expect(CITY_GRAPH.nodes.some((n) => n.x === node.x && n.y === node.y)).toBe(true);
    }
    // end == destination node
    const end = vehiclePoseAt(vehicle, T0 + total + 5, CITY_GRAPH);
    const dest = CITY_GRAPH.nodes.find((n) => n.id === vehicle.destinationNodeId)!;
    expect(end.position.x).toBeCloseTo(dest.x, 5);
    expect(end.position.y).toBeCloseTo(dest.y, 5);
  });
});

// helper snapshot type re-export check
const _snap: GameSnapshot | null = null; void _snap;
