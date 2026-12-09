import { DAILY_ACTION_POINTS } from './types';
import { describe, expect, it } from 'vitest';
import {
  applyOperation,
  committedFor,
  createMissions,
  deployedCapacityFor,
  createTown,
  escalationLevelFor,
  evolveCity,
  evolutionLevelFor,
  incidentEscalationFor,
  missionCapacityFor,
  missionForIncident,
  resolveCycle,
  validateOperation,
} from './engine';
import { DEPOT, findRoute } from './routing';
import { CITY } from './city';
import { EVOLUTION_POOL, SCENARIO_BY_ID } from './scenarios';
import type { GameSnapshot, OperationInput, TrustedIdentity } from './types';

const NOW = new Date('2026-11-27T12:00:00.000Z');
const LATER = new Date(NOW.getTime() + 120_000);
const IDENTITY: TrustedIdentity = { playerKey: 't2_ops', username: 'commander' };

const snapshotFor = (scenarioId = 'first-response'): GameSnapshot => {
  const { town } = createTown('r/ops', NOW);
  const scenario = SCENARIO_BY_ID.get(scenarioId)!;
  town.cycle.scenarioId = scenario.id;
  town.resources = { ...scenario.resources };
  town.missions = createMissions(scenario);
  return { town, players: {}, leaderboard: {} };
};

const operation = (
  snapshot: GameSnapshot,
  action: OperationInput['action'],
  key: string,
  at = NOW,
) =>
  applyOperation(
    snapshot,
    {
      cycleId: snapshot.town.cycle.id,
      missionId: snapshot.town.missions[0]!.id,
      action,
      effort: 2,
      doctrine: 'rescue',
      idempotencyKey: key,
    },
    IDENTITY,
    at,
  );

describe('road network pathfinding', () => {
  it('routes from the depot to a road tile beside the incident', () => {
    const scenario = SCENARIO_BY_ID.get('first-response')!;
    const route = findRoute(DEPOT, scenario.incidents[0]!.tile);
    expect(route[0]).toEqual(DEPOT);
    expect(route.length).toBeGreaterThan(1);
    expect(route.at(-1)).toEqual(scenario.incidents[0]!.tile);
  });
});

describe('mission operations', () => {
  it('creates one structured mission per incident with unique objective chains', () => {
    const scenario = SCENARIO_BY_ID.get('first-response')!;
    expect(snapshotFor().town.missions).toHaveLength(scenario.incidents.length);
    expect(snapshotFor().town.missions[0]!.stage).toBe('locate');
    const missions = createMissions(scenario);
    expect(missions[0]!.objectives.length).toBeGreaterThanOrEqual(4);
    const labels = missions.map((mission) => mission.objectives.map((objective) => objective.label).join('|'));
    expect(new Set(labels).size).toBe(missions.length);
    expect(missions[0]!.objectives[0]!.label).toBe('Locate drainage blockage');
  });

  it('requires inspection before deployment', () => {
    const base = snapshotFor();
    const bad = validateOperation(
      base,
      {
        cycleId: base.town.cycle.id,
        missionId: base.town.missions[0]!.id,
        action: 'deploy',
        effort: 1,
        doctrine: 'rescue',
        idempotencyKey: 'early-deploy',
      },
      IDENTITY,
      NOW,
    );
    expect(bad).toEqual({ ok: false, error: 'INVALID_ACTION' });
  });

  it('runs the full operation lifecycle with movement, repairs and action points', () => {
    let snapshot = snapshotFor();
    snapshot.players['t2_ops'] = {
      playerKey: 't2_ops',
      username: 'commander',
      score: 0,
      xp: 300,
      role: 'Emergency Commander',
      actionPoints: 4,
      lastActionCycle: null,
      roleToolCycle: null,
      flairAwarded: false,
      streak: 0,
      bestStreak: 0,
      completed: 0,
      lastCompletedCycle: null,
      history: [],
      achievements: [],
    };
    const inspect = operation(snapshot, 'inspect', 'inspect-1');
    expect(inspect.ok).toBe(true);
    if (!inspect.ok) return;
    snapshot = inspect.value;
    expect(snapshot.town.missions[0]!.stage).toBe('deploy');
    expect(snapshot.players['t2_ops']?.actionPoints).toBe(DAILY_ACTION_POINTS);

    const deploy = operation(snapshot, 'deploy', 'deploy-1');
    expect(deploy.ok).toBe(true);
    if (!deploy.ok) return;
    snapshot = deploy.value;
    expect(snapshot.town.missions[0]!.stage).toBe('stabilize');
    expect(snapshot.town.units).toHaveLength(1);
    expect(snapshot.town.units[0]!.status).toBe('en-route');
    expect(snapshot.town.resources.team).toBe(3);
    expect(snapshot.players['t2_ops']?.actionPoints).toBe(DAILY_ACTION_POINTS - 1);

    const earlyWork = operation(snapshot, 'work', 'work-early');
    expect(earlyWork).toEqual({ ok: false, error: 'INVALID_ACTION' });

    const work = operation(snapshot, 'work', 'work-1', LATER);
    expect(work.ok).toBe(true);
    if (!work.ok) return;
    snapshot = work.value;
    expect(snapshot.town.missions[0]!.workUnits).toBe(2);
    expect(snapshot.town.missions[0]!.stage).toBe('repair');
    expect(snapshot.town.missions[0]!.condition).toBe('worksite');

    const repaired = operation(snapshot, 'repair', 'repair-1', LATER);
    expect(repaired.ok).toBe(true);
    if (!repaired.ok) return;
    snapshot = repaired.value;
    expect(snapshot.town.missions[0]!.condition).toBe('restored');
    expect(snapshot.town.missions[0]!.completed).toBe(true);
    expect(snapshot.town.resources.kit).toBe(1);
    expect(snapshot.players['t2_ops']?.actionPoints).toBe(DAILY_ACTION_POINTS - 3);
    expect(snapshot.players['t2_ops']?.xp).toBeGreaterThanOrEqual(36);
  });

  it('enforces the daily action budget and idempotency', () => {
    let snapshot = snapshotFor();
    const times = [NOW, LATER, new Date(LATER.getTime() + 30_000)];
    for (const [index, action] of ['inspect', 'deploy', 'work'].entries()) {
      const result = operation(
        snapshot,
        action as OperationInput['action'],
        `step-${index}`,
        times[index]!,
      );
      expect(result.ok).toBe(true);
      if (result.ok) snapshot = result.value;
    }
    // Spend the rest of the day's budget; the next action is refused.
    snapshot.players['t2_ops']!.actionPoints = 0;
    const fourth = operation(snapshot, 'work', 'step-4', LATER);
    expect(fourth).toEqual({ ok: false, error: 'ACTION_LIMIT_REACHED' });
    const replay = operation(snapshotFor(), 'inspect', 'step-0');
    expect(replay.ok).toBe(true);
  });

  it('applies role-specific perks from server-owned XP', () => {
    let snapshot = snapshotFor();
    const base = snapshot.players['t2_ops'];
    snapshot.players['t2_ops'] = {
      playerKey: 't2_ops',
      username: 'commander',
      score: 0,
      xp: 300,
      role: 'Emergency Commander',
      actionPoints: 3,
      lastActionCycle: null,
      roleToolCycle: null,
      flairAwarded: false,
      streak: 0,
      bestStreak: 0,
      completed: 0,
      lastCompletedCycle: null,
      history: [],
      achievements: [],
    };
    expect(base).toBeUndefined();
    const inspect = operation(snapshot, 'inspect', 'role-inspect');
    if (!inspect.ok) throw new Error(inspect.error);
    expect(inspect.value.players['t2_ops']?.actionPoints).toBe(DAILY_ACTION_POINTS + 1 - 1);
    snapshot = inspect.value;
    const deploy = operation(snapshot, 'deploy', 'role-deploy');
    if (!deploy.ok) throw new Error(deploy.error);
    expect(deploy.value.town.units[0]?.units).toBe(2);
  });

  it('surveys and repairs real city buildings with kit costs', () => {
    const target = CITY.buildings.find((building) => building.kind === 'home');
    expect(target).toBeDefined();
    if (!target) return;
    let snapshot = snapshotFor();
    const survey = applyOperation(
      snapshot,
      {
        cycleId: snapshot.town.cycle.id,
        missionId: '',
        action: 'survey',
        effort: 1,
        doctrine: 'rescue',
        buildingId: target.id,
        idempotencyKey: 'survey-home',
      },
      IDENTITY,
      NOW,
    );
    expect(survey.ok).toBe(true);
    if (!survey.ok) return;
    snapshot = survey.value;
    expect(snapshot.town.buildingStates[target.id]?.surveyed).toBe(true);

    const repaired = applyOperation(
      snapshot,
      {
        cycleId: snapshot.town.cycle.id,
        missionId: '',
        action: 'repair-building',
        effort: 1,
        doctrine: 'fortify',
        buildingId: target.id,
        idempotencyKey: 'repair-home',
      },
      IDENTITY,
      NOW,
    );
    expect(repaired.ok).toBe(true);
    if (!repaired.ok) return;
    expect(repaired.value.town.buildingStates[target.id]?.health).toBeGreaterThan(target.health);
    expect(repaired.value.town.resources.kit).toBe(1);
  });

  it('evacuates residents and updates district civilian state', () => {
    const target = CITY.buildings.find((building) => building.kind === 'home');
    if (!target) return;
    const base = snapshotFor();
    const before = base.town.civilianState[target.district]!.atRisk;
    const result = applyOperation(
      base,
      {
        cycleId: base.town.cycle.id,
        missionId: '',
        action: 'evacuate',
        effort: 1,
        doctrine: 'rescue',
        buildingId: target.id,
        idempotencyKey: 'evacuate-1',
      },
      IDENTITY,
      NOW,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const after = result.value.town.civilianState[target.district]!;
    expect(after.atRisk).toBeLessThan(before);
    expect(after.evacuated).toBeGreaterThan(0);
  });

  it('closes, reopens and repairs roads with real resource costs', () => {
    let snapshot = snapshotFor();
    const roadKey = `${CITY.roads[10]!.x},${CITY.roads[10]!.y}`;
    const close = applyOperation(
      snapshot,
      {
        cycleId: snapshot.town.cycle.id,
        missionId: '',
        action: 'close-road',
        effort: 1,
        doctrine: 'fortify',
        roadKey,
        idempotencyKey: 'close-road-1',
      },
      IDENTITY,
      NOW,
    );
    expect(close.ok).toBe(true);
    if (!close.ok) return;
    snapshot = close.value;
    expect(snapshot.town.roadClosures).toContain(roadKey);
    expect(snapshot.town.roadStates[roadKey]?.blocked).toBe(true);

    const kitBefore = snapshot.town.resources.kit;
    const repair = applyOperation(
      snapshot,
      {
        cycleId: snapshot.town.cycle.id,
        missionId: '',
        action: 'repair-road',
        effort: 1,
        doctrine: 'fortify',
        roadKey,
        idempotencyKey: 'repair-road-1',
      },
      IDENTITY,
      NOW,
    );
    expect(repair.ok).toBe(true);
    if (!repair.ok) return;
    expect(repair.value.town.resources.kit).toBe(kitBefore - 1);
    expect(repair.value.town.roadClosures).not.toContain(roadKey);
  });

  it('advances construction through the full ladder', () => {
    const target = CITY.buildings.find((building) => building.kind === 'home');
    if (!target) return;
    let snapshot = snapshotFor('the-long-storm');
    snapshot.players['t2_ops'] = {
      playerKey: 't2_ops',
      username: 'commander',
      score: 0,
      xp: 300,
      role: 'Emergency Commander',
      actionPoints: 6,
      lastActionCycle: snapshot.town.cycle.id,
      roleToolCycle: null,
      flairAwarded: false,
      streak: 0,
      bestStreak: 0,
      completed: 0,
      lastCompletedCycle: null,
      history: [],
      achievements: [],
    };
    // Repairs spend kits, and one player's fair share is 3 a day: two
    // commanders share the six-step ladder.
    snapshot.town.resources.kit = 10;
    snapshot.players['t2_ops2'] = { ...snapshot.players['t2_ops']!, playerKey: 't2_ops2', username: 'deputy' };
    const DEPUTY = { playerKey: 't2_ops2', username: 'deputy' };
    const stages: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const result = applyOperation(
        snapshot,
        {
          cycleId: snapshot.town.cycle.id,
          missionId: '',
          action: i === 0 ? 'survey' : 'repair-building',
          effort: 1,
          doctrine: 'fortify',
          buildingId: target.id,
          idempotencyKey: `ladder-${i}`,
        },
        i < 4 ? IDENTITY : DEPUTY,
        NOW,
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      snapshot = result.value;
      stages.push(snapshot.town.buildingStates[target.id]?.constructionStage ?? 'none');
    }
    expect(stages[1]).toBe('preparation');
    expect(stages.at(-1)).toBe('completed');
    expect(snapshot.town.buildingStates[target.id]?.condition).toBe('restored');
  });

  it('grants one role-specific tool per day with real effects', () => {
    let snapshot = snapshotFor();
    snapshot.players['t2_ops'] = {
      playerKey: 't2_ops',
      username: 'logistics',
      score: 0,
      xp: 200,
      role: 'Logistics Coordinator',
      actionPoints: 3,
      lastActionCycle: null,
      roleToolCycle: null,
      flairAwarded: false,
      streak: 0,
      bestStreak: 0,
      completed: 0,
      lastCompletedCycle: null,
      history: [],
      achievements: [],
    };
    const before = { ...snapshot.town.resources };
    const tool = applyOperation(
      snapshot,
      {
        cycleId: snapshot.town.cycle.id,
        missionId: '',
        action: 'role-tool',
        effort: 1,
        doctrine: 'restore',
        idempotencyKey: 'role-tool-1',
      },
      IDENTITY,
      NOW,
    );
    expect(tool.ok).toBe(true);
    if (!tool.ok) return;
    snapshot = tool.value;
    expect(snapshot.town.resources.team).toBe(before.team + 1);
    expect(snapshot.town.resources.kit).toBe(before.kit + 1);
    expect(snapshot.players['t2_ops']?.roleToolCycle).toBe(snapshot.town.cycle.id);

    const again = applyOperation(
      snapshot,
      {
        cycleId: snapshot.town.cycle.id,
        missionId: '',
        action: 'role-tool',
        effort: 1,
        doctrine: 'restore',
        idempotencyKey: 'role-tool-2',
      },
      IDENTITY,
      NOW,
    );
    expect(again).toEqual({ ok: false, error: 'ACTION_LIMIT_REACHED' });
  });

  it('evolves incidents mid-cycle without adding incidents', () => {
    const base = snapshotFor();
    const later = new Date(NOW.getTime() + 11 * 60_000);
    expect(evolutionLevelFor(base.town.cycle, later)).toBe(1);
    const evolved = evolveCity(base, later);
    expect(evolved.changed).toBe(true);
    expect(evolved.snapshot.town.evolutionLevel).toBe(1);
    // A shift is exactly its ten incidents, however long it runs.
    expect(evolved.snapshot.town.extraIncidents).toHaveLength(0);
    expect(evolved.snapshot.town.missions).toHaveLength(base.town.missions.length);
    const end = evolveCity(evolved.snapshot, new Date(NOW.getTime() + 40 * 60_000)).snapshot;
    expect(end.town.extraIncidents).toHaveLength(0);
    expect(end.town.missions).toHaveLength(base.town.missions.length);
    expect(evolved.snapshot.town.missions.some((mission) => mission.evolution > 0)).toBe(true);
    expect(evolved.snapshot.town.evolutionLog.length).toBeGreaterThan(0);
    expect(evolveCity(evolved.snapshot, later).changed).toBe(false);
  });

  it('clears a secondary incident an older build added, if nobody worked on it', () => {
    const base = snapshotFor();
    const stray = EVOLUTION_POOL[0]!;
    base.town.extraIncidents.push(stray);
    base.town.missions.push(missionForIncident(stray));
    const cleaned = evolveCity(base, NOW);
    expect(cleaned.changed).toBe(true);
    expect(cleaned.snapshot.town.extraIncidents).toHaveLength(0);
    expect(cleaned.snapshot.town.missions.some((mission) => mission.incidentId === stray.id)).toBe(false);
  });

  it('hardens only incidents nobody has engaged', () => {
    const base = snapshotFor();
    const later = new Date(NOW.getTime() + 25 * 60_000);
    expect(escalationLevelFor(base.town, NOW)).toBe(0);
    expect(escalationLevelFor(base.town, later)).toBe(1);
    expect(escalationLevelFor(base.town, new Date(NOW.getTime() + 90 * 60_000))).toBe(3);

    let snapshot = base;
    const inspect = operation(snapshot, 'inspect', 'neglect-inspect');
    if (!inspect.ok) throw new Error(inspect.error);
    snapshot = inspect.value;
    const incidentId = snapshot.town.missions[0]!.incidentId;
    // Looking at an incident does not stop it hardening.
    expect(incidentEscalationFor(snapshot.town, incidentId, later)).toBe(1);

    const deploy = operation(snapshot, 'deploy', 'neglect-deploy');
    if (!deploy.ok) throw new Error(deploy.error);
    snapshot = deploy.value;
    // Committing units does, and only for that incident.
    expect(incidentEscalationFor(snapshot.town, incidentId, later)).toBe(0);
    expect(escalationLevelFor(snapshot.town, later)).toBe(1);
  });

  it('feeds mission capacity into deterministic resolution', () => {
    let snapshot = snapshotFor();
    const inspect = operation(snapshot, 'inspect', 'm-inspect');
    if (!inspect.ok) throw new Error(inspect.error);
    snapshot = inspect.value;
    const deploy = operation(snapshot, 'deploy', 'm-deploy');
    if (!deploy.ok) throw new Error(deploy.error);
    snapshot = deploy.value;
    const work = operation(snapshot, 'work', 'm-work', LATER);
    if (!work.ok) throw new Error(work.error);
    snapshot = work.value;

    expect(missionCapacityFor(snapshot.town, snapshot.town.missions[0]!.incidentId, LATER)).toBe(4);
    expect(committedFor(snapshot.town, snapshot.town.missions[0]!.incidentId)).toBe(0);
    const resolved = resolveCycle(snapshot, LATER);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const outcome = resolved.value.report.outcomes[0]!;
    expect(outcome.grade).toBe('full');
    expect(outcome.committed).toBeGreaterThanOrEqual(4);
  });

  it('counts crews still en route when the shift resolves', () => {
    let snapshot = snapshotFor();
    const inspect = operation(snapshot, 'inspect', 'enroute-inspect');
    if (!inspect.ok) throw new Error(inspect.error);
    snapshot = inspect.value;
    const deploy = operation(snapshot, 'deploy', 'enroute-deploy');
    if (!deploy.ok) throw new Error(deploy.error);
    snapshot = deploy.value;

    const incidentId = snapshot.town.missions[0]!.incidentId;
    // The crew is still travelling: nothing has landed yet.
    expect(missionCapacityFor(snapshot.town, incidentId, NOW)).toBe(0);
    const enRoute = deployedCapacityFor(snapshot.town, incidentId);
    expect(enRoute).toBeGreaterThan(0);

    const resolved = resolveCycle(snapshot, NOW);
    if (!resolved.ok) throw new Error(resolved.error);
    const outcome = resolved.value.report.outcomes.find((o) => o.incidentId === incidentId)!;
    expect(outcome.committed).toBeGreaterThanOrEqual(enRoute);
  });

  it('credits operation contributors with points, history and participation', () => {
    let snapshot = snapshotFor();
    const inspect = operation(snapshot, 'inspect', 'credit-inspect');
    if (!inspect.ok) throw new Error(inspect.error);
    snapshot = inspect.value;
    const deploy = operation(snapshot, 'deploy', 'credit-deploy');
    if (!deploy.ok) throw new Error(deploy.error);
    snapshot = deploy.value;
    const work = operation(snapshot, 'work', 'credit-work', LATER);
    if (!work.ok) throw new Error(work.error);
    snapshot = work.value;

    // Operation actions share the contribution ledger with legacy dispatches,
    // but must never add capacity on top of mission work units and arrived units.
    expect(snapshot.town.contributions).toHaveLength(3);
    expect(committedFor(snapshot.town, snapshot.town.missions[0]!.incidentId)).toBe(0);

    const resolved = resolveCycle(snapshot, LATER);
    if (!resolved.ok) throw new Error(resolved.error);

    const player = resolved.value.snapshot.players['t2_ops'];
    expect(resolved.value.report.participantCount).toBe(1);
    expect(player?.score).toBeGreaterThan(0);
    expect(player?.history).toHaveLength(1);
    expect(player?.streak).toBe(1);
    expect(resolved.value.snapshot.leaderboard['t2_ops']).toBeGreaterThan(0);
  });

  it('does not count an operation dispatch against the legacy one-per-day quota', () => {
    let snapshot = snapshotFor();
    const inspect = operation(snapshot, 'inspect', 'quota-inspect');
    if (!inspect.ok) throw new Error(inspect.error);
    snapshot = inspect.value;
    const deploy = operation(snapshot, 'deploy', 'quota-deploy');
    if (!deploy.ok) throw new Error(deploy.error);
    snapshot = deploy.value;

    expect(committedFor(snapshot.town, snapshot.town.missions[0]!.incidentId)).toBe(0);
    expect(snapshot.town.contributions.every((entry) => entry.source === 'operation')).toBe(true);
    expect(snapshot.town.resources.team).toBe(3);
  });

  it('does not grant the doctrine bonus for actions that spent no units', () => {
    const inspect = operation(snapshotFor(), 'inspect', 'doctrine-inspect');
    if (!inspect.ok) throw new Error(inspect.error);
    const resolved = resolveCycle(inspect.value, NOW);
    if (!resolved.ok) throw new Error(resolved.error);
    const flood = resolved.value.report.outcomes.find(
      (outcome) => outcome.incidentId === 'riverside-flood',
    )!;
    expect(flood.committed).toBe(0);
    expect(flood.effective).toBe(0);
    expect(flood.grade).toBe('unresolved');
  });

  it('charges the shared pool for support dispatches too, not just deploy', () => {
    let snapshot = snapshotFor();
    // An urgent incident may use the whole pool, reserve included.
    snapshot.town.missions[0]!.evolution = 1;
    const inspect = operation(snapshot, 'inspect', 'charge-inspect');
    if (!inspect.ok) throw new Error(inspect.error);
    snapshot = inspect.value;
    const deploy = operation(snapshot, 'deploy', 'charge-deploy');
    if (!deploy.ok) throw new Error(deploy.error);
    snapshot = deploy.value;
    expect(snapshot.town.resources.team).toBe(3);

    // Support operations send a real crew.
    const rescueUnit = snapshot.town.vehicles.find((v) => v.type === 'rescue' && v.available)!;
    const rescue = applyOperation(snapshot, {
      cycleId: snapshot.town.cycle.id,
      missionId: snapshot.town.missions[0]!.id,
      action: 'rescue',
      effort: 2,
      doctrine: 'rescue',
      idempotencyKey: 'charge-rescue',
      vehicleId: rescueUnit.id,
      // A second responder: one player's fair share of teams is 3 a day.
    }, { playerKey: 't2_ops_b', username: 'second' }, NOW);
    if (!rescue.ok) throw new Error(rescue.error);
    snapshot = rescue.value;
    expect(snapshot.town.resources.team).toBe(1);

    snapshot.players['t2_ops']!.actionPoints = 1;
    // Mission 0 is already covered by crews on the way (more would be waste);
    // an urgent mission that still needs crews shows the empty pool.
    const needy = snapshot.town.missions.find((m) => m.id !== snapshot.town.missions[0]!.id && m.incidentId !== snapshot.town.missions[0]!.incidentId && SCENARIO_BY_ID.get('first-response')!.incidents.find((i) => i.id === m.incidentId)?.resource === 'team')!;
    needy.evolution = 1;
    const blocked = validateOperation(
      snapshot,
      {
        cycleId: snapshot.town.cycle.id,
        missionId: needy.id,
        action: 'rescue',
        effort: 2,
        doctrine: 'rescue',
        idempotencyKey: 'charge-blocked',
        vehicleId: snapshot.town.vehicles.find((v) => v.type === 'rescue' && v.available)!.id,
      },
      IDENTITY,
      NOW,
    );
    expect(blocked).toEqual({ ok: false, error: 'INSUFFICIENT_RESOURCES' });
  });
});
