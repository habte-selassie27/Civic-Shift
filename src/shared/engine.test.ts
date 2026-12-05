import { describe, expect, it } from 'vitest';
import {
  advanceCycle,
  applyDispatch,
  applyVote,
  committedFor,
  createTown,
  needsResolution,
  resolveCycle,
  validateDispatch,
  validateVote,
} from './engine';
import { SCENARIO_BY_ID } from './scenarios';
import { computeStreak, pointsForOutcome } from './scoring';
import type { GameSnapshot, TrustedIdentity } from './types';

const NOW = new Date('2026-11-27T12:00:00.000Z');
const NEXT_DAY = new Date('2026-11-28T12:00:00.000Z');
const IDENTITY_A: TrustedIdentity = { playerKey: 't2_a', username: 'alpha' };
const IDENTITY_B: TrustedIdentity = { playerKey: 't2_b', username: 'beta' };

const freshSnapshot = (): GameSnapshot => {
  const { town } = createTown('r/civictest', NOW);
  return { town, players: {}, leaderboard: {} };
};

const withScenario = (scenarioId: string): GameSnapshot => {
  const snapshot = freshSnapshot();
  const scenario = SCENARIO_BY_ID.get(scenarioId);
  if (!scenario) throw new Error('missing fixture scenario');
  snapshot.town.cycle.scenarioId = scenario.id;
  snapshot.town.resources = { ...scenario.resources };
  return snapshot;
};

const dispatch = (
  snapshot: GameSnapshot,
  identity: TrustedIdentity,
  incidentId: string,
  resource: 'team' | 'kit' | 'generator',
  key: string,
) =>
  applyDispatch(
    snapshot,
    {
      cycleId: snapshot.town.cycle.id,
      incidentId,
      resource,
      effort: 1,
      doctrine: 'rescue',
      idempotencyKey: key,
    },
    identity,
    NOW,
  );

describe('dispatch validation and resource accounting', () => {
  it('accepts a valid dispatch and decrements only the chosen resource', () => {
    const base = freshSnapshot();
    const result = dispatch(base, IDENTITY_A, 'riverside-flood', 'team', 'action-a');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.town.resources.team).toBe(base.town.resources.team - 1);
    expect(result.value.town.resources.kit).toBe(base.town.resources.kit);
    expect(committedFor(result.value.town, 'riverside-flood')).toBe(1);
    expect(base.town.resources.team).toBe(5);
  });

  it('rejects untrusted identity even if a forged one is supplied by a client', () => {
    const result = validateDispatch(
      freshSnapshot(),
      {
        cycleId: '2026-11-27',
        incidentId: 'riverside-flood',
        resource: 'team',
        effort: 1,
        doctrine: 'rescue',
        idempotencyKey: 'forged',
      },
      null,
      NOW,
    );
    expect(result).toEqual({ ok: false, error: 'UNAUTHENTICATED' });
  });

  it('rejects the wrong resource type for an incident', () => {
    const result = validateDispatch(
      freshSnapshot(),
      {
        cycleId: '2026-11-27',
        incidentId: 'riverside-flood',
        resource: 'generator',
        effort: 1,
        doctrine: 'rescue',
        idempotencyKey: 'wrong-type',
      },
      IDENTITY_A,
      NOW,
    );
    expect(result).toEqual({ ok: false, error: 'INVALID_ACTION' });
  });

  it('allows multiple dispatches per player per day', () => {
    const first = dispatch(freshSnapshot(), IDENTITY_A, 'riverside-flood', 'team', 'a1');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = dispatch(first.value, IDENTITY_A, 'clinic-check', 'team', 'a2');
    expect(second.ok).toBe(true);
  });

  it('rejects duplicate idempotency keys', () => {
    const first = dispatch(freshSnapshot(), IDENTITY_A, 'riverside-flood', 'team', 'same-key');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const replay = dispatch(first.value, IDENTITY_B, 'clinic-check', 'team', 'same-key');
    expect(replay).toEqual({ ok: false, error: 'DUPLICATE_ACTION' });
  });

  it('rejects spending the last unit twice when resources are exhausted', () => {
    const base = freshSnapshot();
    base.town.resources.team = 1;
    // Urgent incidents, so the last unit is not held in the emergency reserve.
    for (const mission of base.town.missions) mission.evolution = 1;
    const first = dispatch(base, IDENTITY_A, 'riverside-flood', 'team', 'last-a');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = dispatch(first.value, IDENTITY_B, 'clinic-check', 'team', 'last-b');
    expect(second).toEqual({ ok: false, error: 'INSUFFICIENT_RESOURCES' });
  });

  it('never accepts a negative resource amount', () => {
    const base = freshSnapshot();
    base.town.resources.team = -1;
    expect(dispatch(base, IDENTITY_A, 'riverside-flood', 'team', 'neg')).toEqual({
      ok: false,
      error: 'INSUFFICIENT_RESOURCES',
    });
  });

  it('uses server time, not a client clock, to close a cycle', () => {
    const result = validateDispatch(
      freshSnapshot(),
      {
        cycleId: '2026-11-27',
        incidentId: 'riverside-flood',
        resource: 'team',
        effort: 1,
        doctrine: 'rescue',
        idempotencyKey: 'late',
      },
      IDENTITY_A,
      NEXT_DAY,
    );
    expect(result).toEqual({ ok: false, error: 'CYCLE_CLOSED' });
  });

  it('rejects an unknown incident without mutating state', () => {
    const base = freshSnapshot();
    const result = dispatch(base, IDENTITY_A, 'does-not-exist', 'team', 'bad-incident');
    expect(result).toEqual({ ok: false, error: 'INCIDENT_NOT_FOUND' });
    expect(base.town.contributions).toHaveLength(0);
  });
});

describe('community directive voting', () => {
  it('lets a player change their vote and moves the tally', () => {
    const first = applyVote(
      freshSnapshot(),
      { cycleId: '2026-11-27', directiveId: 'protect-people', idempotencyKey: 'vote-a' },
      IDENTITY_A,
      NOW,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.town.cycle.votes['protect-people']).toBe(1);
    const again = applyVote(
      first.value,
      { cycleId: '2026-11-27', directiveId: 'secure-future', idempotencyKey: 'vote-a2' },
      IDENTITY_A,
      NOW,
    );
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.value.town.cycle.votes['protect-people']).toBe(0);
    expect(again.value.town.cycle.votes['secure-future']).toBe(1);
    expect(again.value.town.cycle.voterChoices[IDENTITY_A.playerKey]).toBe('secure-future');
  });

  it('rejects an unknown directive', () => {
    const result = validateVote(
      freshSnapshot(),
      { cycleId: '2026-11-27', directiveId: 'vote-for-pizza', idempotencyKey: 'v' },
      IDENTITY_A,
      NOW,
    );
    expect(result).toEqual({ ok: false, error: 'INVALID_ACTION' });
  });
});

describe('deterministic consequence engine', () => {
  it('produces an identical report for identical inputs', () => {
    const a = resolveCycle(freshSnapshot(), NOW);
    const b = resolveCycle(freshSnapshot(), NOW);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(JSON.stringify(a.value.report)).toBe(JSON.stringify(b.value.report));
  });

  it('is idempotent: repeated resolution never applies effects twice', () => {
    const first = resolveCycle(freshSnapshot(), NOW);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = resolveCycle(first.value.snapshot, NOW);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.alreadyResolved).toBe(true);
    expect(second.value.snapshot.town.metrics).toEqual(first.value.snapshot.town.metrics);
    expect(JSON.stringify(second.value.report)).toBe(JSON.stringify(first.value.report));
  });

  it('grades full success when demand is met and awards points', () => {
    let snapshot = freshSnapshot();
    for (let i = 0; i < 3; i += 1) {
      const identity: TrustedIdentity = { playerKey: `t2_${i}`, username: `user${i}` };
      const result = dispatch(snapshot, identity, 'riverside-flood', 'team', `f${i}`);
      expect(result.ok).toBe(true);
      if (result.ok) snapshot = result.value;
    }
    const resolved = resolveCycle(snapshot, NOW);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const flood = resolved.value.report.outcomes.find((o) => o.incidentId === 'riverside-flood');
    expect(flood?.grade).toBe('full');
    // 3 committed units + 1 matching doctrine, with no municipal standby.
    expect(flood?.effective).toBe(4);
    expect(resolved.value.snapshot.players['t2_0']?.score).toBeGreaterThan(0);
  });

  it('scales resource consumption and points with committed effort', () => {
    let snapshot = freshSnapshot();
    const heavy = applyDispatch(
      snapshot,
      {
        cycleId: snapshot.town.cycle.id,
        incidentId: 'riverside-flood',
        resource: 'team',
        effort: 3,
        doctrine: 'rescue',
        idempotencyKey: 'heavy-effort',
      },
      IDENTITY_A,
      NOW,
    );
    expect(heavy.ok).toBe(true);
    if (!heavy.ok) return;
    snapshot = heavy.value;
    expect(snapshot.town.resources.team).toBe(2);
    expect(committedFor(snapshot.town, 'riverside-flood')).toBe(3);
    const resolved = resolveCycle(snapshot, NOW);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const flood = resolved.value.report.outcomes.find((o) => o.incidentId === 'riverside-flood');
    expect(flood?.committed).toBe(3);
    expect(resolved.value.snapshot.players['t2_a']?.score).toBeGreaterThan(17);
  });

  it('rejects effort outside the 1–3 range and unknown doctrines', () => {
    const base = freshSnapshot();
    const invalidEffort = validateDispatch(
      base,
      {
        cycleId: base.town.cycle.id,
        incidentId: 'riverside-flood',
        resource: 'team',
        effort: 9,
        doctrine: 'rescue',
        idempotencyKey: 'bad-effort',
      },
      IDENTITY_A,
      NOW,
    );
    expect(invalidEffort).toEqual({ ok: false, error: 'INVALID_ACTION' });
    const invalidDoctrine = validateDispatch(
      base,
      {
        cycleId: base.town.cycle.id,
        incidentId: 'riverside-flood',
        resource: 'team',
        effort: 1,
        doctrine: 'chaos' as 'rescue',
        idempotencyKey: 'bad-doctrine',
      },
      IDENTITY_A,
      NOW,
    );
    expect(invalidDoctrine).toEqual({ ok: false, error: 'INVALID_ACTION' });
  });

  it('applies a verified dependency chain from a repaired bridge', () => {
    let snapshot = withScenario('broken-crossing');
    for (let i = 0; i < 4; i += 1) {
      const identity: TrustedIdentity = { playerKey: `bridge_${i}`, username: `b${i}` };
      const result = dispatch(snapshot, identity, 'east-bridge', 'kit', `bridge-${i}`);
      expect(result.ok).toBe(true);
      if (result.ok) snapshot = result.value;
    }
    const resolved = resolveCycle(snapshot, NOW);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value.report.outcomes.find((o) => o.incidentId === 'east-bridge')?.grade).toBe('full');
    expect(
      resolved.value.report.chains.some((chain) => chain.includes('opened a route for Market Street Supplies')),
    ).toBe(true);
  });

  it('applies the winning directive bonus deterministically', () => {
    let snapshot = withScenario('water-warning');
    const vote = applyVote(
      snapshot,
      { cycleId: snapshot.town.cycle.id, directiveId: 'protect-people', idempotencyKey: 'vote-a' },
      IDENTITY_A,
      NOW,
    );
    expect(vote.ok).toBe(true);
    if (vote.ok) snapshot = vote.value;
    const resolved = resolveCycle(snapshot, NOW);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.value.report.directiveLabel).toBe('Protect People');
    expect(resolved.value.report.chains.some((c) => c.includes('Protect People added +2'))).toBe(true);
  });

  it('carries forward consequences and opens a playable next cycle', () => {
    const snapshot = withScenario('wind-and-wires');
    const resolved = resolveCycle(snapshot, NOW);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const advanced = advanceCycle(resolved.value.snapshot, NEXT_DAY);
    expect(advanced.advanced).toBe(true);
    const next = advanced.snapshot.town;
    expect(next.cycle.status).toBe('open');
    expect(next.cycle.id).toBe('2026-11-28');
    expect(next.lastReport?.scenarioTitle).toBe('Wind and Wires');
    expect(next.modifiers).toContain('unstable-grid');
    expect(next.resources.team).toBeGreaterThan(0);
    expect(needsResolution(next, NEXT_DAY)).toBe(false);
    expect(needsResolution(next, new Date('2026-11-29T00:00:00Z'))).toBe(true);
  });

  it('keeps every city metric inside documented bounds after a bad day', () => {
    const snapshot = freshSnapshot();
    snapshot.town.metrics = { wellbeing: 2, infrastructure: 1, power: 1, water: 1, supply: 1 };
    const resolved = resolveCycle(snapshot, NOW);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    for (const value of Object.values(resolved.value.snapshot.town.metrics)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
    }
  });
});

describe('scoring and streaks', () => {
  it('never awards points for unresolved incidents', () => {
    expect(pointsForOutcome('unresolved', 'critical', true)).toBe(0);
  });

  it('rewards full success, severity and directive matching', () => {
    expect(pointsForOutcome('full', 'critical', true)).toBeGreaterThan(
      pointsForOutcome('full', 'low', false),
    );
    expect(pointsForOutcome('partial', 'high', true)).toBeGreaterThan(
      pointsForOutcome('partial', 'high', false),
    );
  });

  it('builds streaks only across consecutive UTC days and resists resets', () => {
    expect(computeStreak(null, '2026-11-27')).toEqual({ streak: 1, completed: 1 });
    expect(computeStreak('2026-11-26', '2026-11-27', 4)).toEqual({ streak: 5, completed: 1 });
    expect(computeStreak('2026-11-27', '2026-11-27', 4)).toEqual({ streak: 4, completed: 0 });
    expect(computeStreak('2026-11-20', '2026-11-27', 4)).toEqual({ streak: 1, completed: 1 });
  });
});
