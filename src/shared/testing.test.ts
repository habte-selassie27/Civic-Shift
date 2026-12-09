import { DAILY_ACTION_POINTS } from './types';
import { describe, expect, it } from 'vitest';
import { SCENARIO_BY_ID } from './scenarios';
import { applyDispatch, availableActionPoints, applyOperation, applyVote, createTown } from './engine';
import { newPlayer } from './scoring';
import { isUnlimitedTestingScope } from './testing';

const NOW = new Date('2026-11-27T12:00:00.000Z');
const QA = 'sub:civic_shift_dev';
const identity = { playerKey: 'qa-player', username: 'qa-tester' };

const scenarioFor = (scope: string) => {
  const fixture = createTown(scope, NOW);
  const scenario = SCENARIO_BY_ID.get(fixture.town.cycle.scenarioId);
  if (!scenario) throw new Error('fixture scenario missing');
  return { snapshot: { town: fixture.town, players: {}, leaderboard: {} }, scenario };
};

describe('QA unlimited-action mode', () => {
  it('is enabled only for trusted playtest scopes', () => {
    expect(isUnlimitedTestingScope(QA)).toBe(true);
    expect(isUnlimitedTestingScope('sub:realcity')).toBe(false);
    const { snapshot } = scenarioFor(QA);
    const player = newPlayer('p', 'p');
    expect(availableActionPoints(player, snapshot.town.cycle.id, snapshot.town)).toBe(99);
    const normal = scenarioFor('sub:realcity');
    expect(availableActionPoints(player, normal.snapshot.town.cycle.id, normal.snapshot.town)).toBe(DAILY_ACTION_POINTS);
  });

  it('allows repeated dispatches and votes in a QA installation', () => {
    const { snapshot, scenario } = scenarioFor(QA);
    const incident = scenario.incidents[0]!;
    const dispatch = (key: string) => applyDispatch(snapshot, {
      cycleId: snapshot.town.cycle.id,
      incidentId: incident.id,
      resource: incident.resource,
      effort: 1,
      doctrine: 'rescue',
      idempotencyKey: key,
    }, identity, NOW);
    const first = dispatch('qa-dispatch-1');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = applyDispatch(first.value, {
      cycleId: first.value.town.cycle.id,
      incidentId: incident.id,
      resource: incident.resource,
      effort: 1,
      doctrine: 'rescue',
      idempotencyKey: 'qa-dispatch-2',
    }, identity, NOW);
    expect(second.ok).toBe(true);

    const vote = (key: string, directiveId: string) => applyVote(snapshot, {
      cycleId: snapshot.town.cycle.id,
      directiveId,
      idempotencyKey: key,
    }, identity, NOW);
    const voteOne = vote('qa-vote-1', scenario.directives[0]!.id);
    expect(voteOne.ok).toBe(true);
    if (!voteOne.ok) return;
    const voteTwo = applyVote(voteOne.value, {
      cycleId: voteOne.value.town.cycle.id,
      directiveId: scenario.directives[1]!.id,
      idempotencyKey: 'qa-vote-2',
    }, identity, NOW);
    expect(voteTwo.ok).toBe(true);
    if (voteTwo.ok) {
      expect(voteTwo.value.town.cycle.votes[scenario.directives[0]!.id]).toBe(0);
      expect(voteTwo.value.town.cycle.votes[scenario.directives[1]!.id]).toBe(1);
    }
  });

  it('accepts stale incident and mission ids in QA mode', () => {
    const { snapshot } = scenarioFor(QA);
    const roleTool = applyOperation(snapshot, {
      cycleId: snapshot.town.cycle.id,
      missionId: 'stale-mission',
      action: 'role-tool',
      effort: 1,
      doctrine: 'rescue',
      idempotencyKey: 'qa-stale-role',
    }, identity, NOW);
    expect(roleTool.ok).toBe(true);

    const dispatch = applyDispatch(snapshot, {
      cycleId: snapshot.town.cycle.id,
      incidentId: 'stale-incident',
      resource: 'team',
      effort: 1,
      doctrine: 'rescue',
      idempotencyKey: 'qa-stale-dispatch',
    }, identity, NOW);
    expect(dispatch.ok).toBe(true);
  });

  it('still requires a crew on scene for work and repair in QA', () => {
    const { snapshot } = scenarioFor(QA);
    const mission = snapshot.town.missions[0]!;
    mission.stage = 'locate'; // deliberately wrong stage, no crew on scene
    const attempt = (action: 'work' | 'repair', key: string) => applyOperation(snapshot, {
      cycleId: snapshot.town.cycle.id,
      missionId: mission.id,
      action,
      effort: 1,
      doctrine: 'rescue',
      idempotencyKey: key,
    }, identity, NOW);
    for (const action of ['work', 'repair'] as const) {
      expect(attempt(action, `qa-${action}-no-crew`).ok).toBe(false);
    }
    // Rescue, fortify and restore without a vehicle used to add work remotely; now refused.
    for (const action of ['rescue', 'fortify', 'restore'] as const) {
      const result = applyOperation(snapshot, {
        cycleId: snapshot.town.cycle.id,
        missionId: mission.id,
        action,
        effort: 1,
        doctrine: 'rescue',
        idempotencyKey: `qa-${action}-no-vehicle`,
      }, identity, NOW);
      expect(result).toEqual({ ok: false, error: 'UNIT_UNAVAILABLE' });
    }

    // A fleet crew working on scene unlocks both; QA still skips stage order.
    const index = snapshot.town.vehicles.findIndex((v) => v.type === 'engineer');
    snapshot.town.vehicles[index] = {
      ...snapshot.town.vehicles[index]!,
      phase: 'working',
      status: 'working',
      available: false,
      assignedMission: mission.id,
      incidentId: mission.incidentId,
      workStartedAt: NOW.toISOString(),
      workDurationMs: 120_000,
    };
    for (const action of ['work', 'repair'] as const) {
      expect(attempt(action, `qa-${action}-crew`).ok).toBe(true);
    }
  });

  it('allows repeated operations without consuming action points', () => {
    const { snapshot } = scenarioFor(QA);
    const mission = snapshot.town.missions[0]!;
    const operation = (key: string) => applyOperation(snapshot, {
      cycleId: snapshot.town.cycle.id,
      missionId: mission.id,
      action: 'role-tool',
      effort: 1,
      doctrine: 'rescue',
      idempotencyKey: key,
    }, identity, NOW);
    const first = operation('qa-op-1');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.players['qa-player']?.actionPoints).toBe(99);
    const second = applyOperation(first.value, {
      cycleId: first.value.town.cycle.id,
      missionId: mission.id,
      action: 'role-tool',
      effort: 1,
      doctrine: 'rescue',
      idempotencyKey: 'qa-op-2',
    }, identity, NOW);
    expect(second.ok).toBe(true);
  });
});
