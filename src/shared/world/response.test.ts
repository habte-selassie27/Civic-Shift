import { describe, expect, it } from 'vitest';
import { applyIncidentDamage, createMissions, createTown } from '../engine';
import { SCENARIO_BY_ID } from '../scenarios';
import type { ScenarioDefinition, TownState } from '../types';
import { applyDispatchVehicle, FULL_FIX_MS, settleVehicles } from './dispatch';
import { demoResponseFor, responseSceneFor, responseStatusText, responseTemplateFor } from './response';
import { INCIDENT_VISUAL_SPECS } from './incidentVisuals';

const NOW = new Date('2026-11-27T12:00:00.000Z');
const T0 = NOW.getTime();

const snapshotFor = (scenarioId: string): { town: TownState; scenario: ScenarioDefinition } => {
  const { town } = createTown('r/g', NOW);
  const scenario = SCENARIO_BY_ID.get(scenarioId)!;
  town.cycle.scenarioId = scenario.id;
  town.resources = { ...scenario.resources };
  town.missions = createMissions(scenario);
  applyIncidentDamage(town, scenario);
  return { town, scenario };
};

describe('two-minute response pacing', () => {
  it('two crews splitting an incident fix it about two minutes after they arrive', () => {
    const { town, scenario } = snapshotFor('broken-crossing');
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!;
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    const engineers = town.vehicles.filter((v) => v.type === 'engineer' && v.available).slice(0, 2);
    const shares = [Math.ceil(incident.demand / 2), Math.floor(incident.demand / 2)];
    engineers.forEach((vehicle, index) => {
      const result = applyDispatchVehicle(town, scenario, {
        vehicleId: vehicle.id, missionId: mission.id, incidentId: incident.id,
        requiredType: 'engineer', action: 'repair', operationId: `op-${index}`,
        ownerKey: 't2_alice', nowMs: T0, units: shares[index],
      });
      expect(result.ok).toBe(true);
    });
    const dispatched = town.vehicles.filter((v) => v.incidentId === incident.id);
    expect(dispatched.map((v) => v.units)).toEqual(shares);
    // Every crew works the full two-minute window on scene.
    expect(dispatched.every((v) => v.workDurationMs === FULL_FIX_MS)).toBe(true);
    const lastArrival = Math.max(...dispatched.map((v) => v.travelDurationMs));

    // Halfway through the work the scene shows roughly half the incident fixed.
    const halfway = T0 + lastArrival + FULL_FIX_MS / 2;
    settleVehicles(town, scenario, halfway);
    const mid = responseSceneFor(incident, mission, town.vehicles, halfway);
    expect(mid.fix).toBeGreaterThan(0.3);
    expect(mid.fix).toBeLessThan(0.7);
    expect(mid.hazard).toBeCloseTo(1 - mid.fix);
    expect(mid.crews.every((crew) => crew.state === 'working')).toBe(true);
    expect(mid.remainingMs).not.toBeNull();
    expect(mid.remainingMs!).toBeLessThanOrEqual(FULL_FIX_MS / 2 + lastArrival);

    // Not fixed early: the server keeps the mission open until the work lands.
    expect(mission.completed).toBe(false);

    const end = T0 + lastArrival + FULL_FIX_MS + 1;
    settleVehicles(town, scenario, end);
    expect(mission.completed).toBe(true);
    const done = responseSceneFor(incident, mission, town.vehicles, end);
    expect(done.phase).toBe('resolved');
    expect(done.fix).toBe(1);
  });

  it('never double-counts work that has already landed on the server', () => {
    const { town, scenario } = snapshotFor('broken-crossing');
    const incident = scenario.incidents.find((i) => i.id === 'east-bridge')!;
    const mission = town.missions.find((m) => m.incidentId === incident.id)!;
    const engineer = town.vehicles.find((v) => v.type === 'engineer' && v.available)!;
    applyDispatchVehicle(town, scenario, {
      vehicleId: engineer.id, missionId: mission.id, incidentId: incident.id,
      requiredType: 'engineer', action: 'repair', operationId: 'op-solo',
      ownerKey: 't2_alice', nowMs: T0, units: 1,
    });
    const v = town.vehicles.find((x) => x.id === engineer.id)!;
    const justBefore = T0 + v.travelDurationMs + v.workDurationMs - 1;
    const after = T0 + v.travelDurationMs + v.workDurationMs + 1;
    const before = responseSceneFor(incident, mission, town.vehicles, justBefore);
    settleVehicles(town, scenario, after);
    const landed = responseSceneFor(incident, mission, town.vehicles, after);
    expect(landed.fix).toBeCloseTo(1 / incident.demand, 2);
    expect(landed.fix).toBeGreaterThanOrEqual(before.fix - 0.001);
    // A lone crew covering part of the demand asks for more units.
    expect(responseStatusText(landed)).toMatch(/send \d more unit/);
  });
});

describe('preview response', () => {
  const incident = { id: 'riverside-flood', tile: { x: 1, y: 3 }, category: 'flood' as const, demand: 3 };

  it('drives two crews in, fixes the incident over two minutes, then holds', () => {
    const start = T0;
    const first = demoResponseFor(incident, start, start + 100);
    expect(first.scene.phase).toBe('enroute');
    expect(first.vehicles).toHaveLength(2);
    expect(first.scene.template).toBe('flood');

    let previous = 0;
    let resolvedAt: number | null = null;
    for (let t = 0; t < first.cycleMs; t += 1000) {
      const { scene } = demoResponseFor(incident, start, start + t);
      if (resolvedAt === null) {
        expect(scene.fix).toBeGreaterThanOrEqual(previous - 1e-9);
        previous = scene.fix;
        if (scene.phase === 'resolved') resolvedAt = t;
      }
    }
    expect(resolvedAt).not.toBeNull();
    expect(resolvedAt!).toBeGreaterThanOrEqual(FULL_FIX_MS);
    expect(resolvedAt!).toBeLessThan(FULL_FIX_MS + 20_000);

    // Loops back to the start.
    expect(demoResponseFor(incident, start, start + first.cycleMs + 100).scene.phase).toBe('enroute');
  });
});

describe('response templates', () => {
  it('gives every one of the 70 incidents its own scene, never the generic fallback', () => {
    expect(INCIDENT_VISUAL_SPECS).toHaveLength(70);
    for (const spec of INCIDENT_VISUAL_SPECS) {
      expect(responseTemplateFor(spec.category, spec.kind), spec.kind).not.toBe('generic');
    }
  });

  it('routes incidents to the scene that matches the work', () => {
    expect(responseTemplateFor('fire', 'warehouse-fire')).toBe('fire');
    expect(responseTemplateFor('infrastructure', 'bridge-deck-crack')).toBe('structural');
    expect(responseTemplateFor('infrastructure', 'intersection-crash')).toBe('traffic');
    expect(responseTemplateFor('medical', 'heatstroke-cluster')).toBe('medical');
    expect(responseTemplateFor('power', 'downed-power-lines')).toBe('power');
    expect(responseTemplateFor('water', 'water-main-break')).toBe('water');
    expect(responseTemplateFor('water', 'reservoir-overflow')).toBe('flood');
    expect(responseTemplateFor('supply', 'grocery-stockout')).toBe('supply');
    expect(responseTemplateFor('shelter', 'night-cold-exposure')).toBe('supply');
  });
});
