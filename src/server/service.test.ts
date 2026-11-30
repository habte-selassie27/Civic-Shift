import { describe, expect, it } from 'vitest';
import {
  heartbeat,
  loadGame,
  resolveDailyCycle,
  submitDispatch,
  submitVote,
  type ServiceContext,
} from './service';
import { MemoryRepository } from './memory-repository';
import type { GameSnapshot, TrustedIdentity } from '../shared/types';
import { challengeIncidents, dailyChallengeFor } from '../shared/daily';

const DAY_ONE = new Date('2026-11-27T12:00:00.000Z');
const DAY_TWO = new Date('2026-11-28T12:00:00.000Z');
const SCOPE = 'r/civictest';
const ALPHA: TrustedIdentity = { playerKey: 'key-alpha', username: 'alpha' };
const BETA: TrustedIdentity = { playerKey: 'key-beta', username: 'beta' };

const CHALLENGE = dailyChallengeFor('2026-11-27');
const CHALLENGE_INCIDENTS = challengeIncidents(CHALLENGE);
const PRIMARY = CHALLENGE_INCIDENTS.find((incident) => incident.resource === 'team')!;
const SECONDARY = CHALLENGE_INCIDENTS.find(
  (incident) => incident.id !== PRIMARY.id && incident.resource === 'team',
) ?? CHALLENGE_INCIDENTS[1]!;

const ctx = (now: Date, identity: TrustedIdentity | null): ServiceContext => ({
  scope: SCOPE,
  now,
  identity,
});

const changeState = async (
  repo: MemoryRepository,
  mutate: (snapshot: GameSnapshot) => void,
): Promise<void> => {
  const { version, snapshot } = await repo.read(SCOPE);
  if (!snapshot) throw new Error('expected existing state');
  mutate(snapshot);
  expect(await repo.commit(SCOPE, version, snapshot)).toBe(true);
};

const dispatchRequest = (incidentId: string, resource: 'team' | 'kit' | 'generator', key: string) => ({
  cycleId: '2026-11-27',
  incidentId,
  resource,
  effort: 1,
  doctrine: 'rescue' as const,
  idempotencyKey: key,
});

describe('service integration', () => {
  it('initializes a fresh town and exposes today’s crisis immediately', async () => {
    const repo = new MemoryRepository();
    const result = await loadGame(repo, ctx(DAY_ONE, null));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.status).toBe('open');
    expect(result.value.scenario.title).toBe('First Response');
    expect(result.value.incidents.length).toBeGreaterThan(0);
    expect(result.value.player.signedIn).toBe(false);
    expect(result.value.community.participants).toBe(0);
  });

  it('lets logged-out players observe but not mutate', async () => {
    const repo = new MemoryRepository();
    const result = await submitDispatch(
      repo,
      ctx(DAY_ONE, null),
      dispatchRequest(PRIMARY.id, 'team', 'guest-dispatch'),
    );
    expect(result).toMatchObject({ ok: false, error: 'UNAUTHENTICATED' });
  });

  it('records an accepted dispatch from authoritative state only', async () => {
    const repo = new MemoryRepository();
    const result = await submitDispatch(
      repo,
      ctx(DAY_ONE, ALPHA),
      dispatchRequest(PRIMARY.id, 'team', 'dispatch-alpha'),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.myDispatch).toEqual({ incidentId: PRIMARY.id, resource: 'team' });
    expect(result.value.community.participants).toBe(1);
    expect(result.value.resources.team).toBe(4);
    expect(result.value.player.username).toBe('alpha');
  });

  it('rejects replayed idempotency keys without a second contribution', async () => {
    const repo = new MemoryRepository();
    const first = await submitDispatch(
      repo,
      ctx(DAY_ONE, ALPHA),
      dispatchRequest(PRIMARY.id, 'team', 'replay-key'),
    );
    expect(first.ok).toBe(true);
    const replay = await submitDispatch(
      repo,
      ctx(DAY_ONE, BETA),
      dispatchRequest(SECONDARY.id, 'team', 'replay-key'),
    );
    expect(replay).toMatchObject({ ok: false, error: 'DUPLICATE_ACTION' });
    const view = await loadGame(repo, ctx(DAY_ONE, null));
    expect(view.ok && view.value.community.dispatches).toBe(1);
  });

  it('allows one dispatch and one directive vote per player per day', async () => {
    const repo = new MemoryRepository();
    const vote = await submitVote(repo, ctx(DAY_ONE, ALPHA), {
      cycleId: '2026-11-27',
      directiveId: 'protect-people',
      idempotencyKey: 'vote-alpha',
    });
    expect(vote.ok).toBe(true);
    if (!vote.ok) return;
    expect(vote.value.directives.myVote).toBe('protect-people');
    expect(vote.value.directives.votes['protect-people']).toBe(1);
    const second = await submitVote(repo, ctx(DAY_ONE, ALPHA), {
      cycleId: '2026-11-27',
      directiveId: 'secure-future',
      idempotencyKey: 'vote-alpha-2',
    });
    expect(second).toMatchObject({ ok: false, error: 'ALREADY_VOTED' });
    const dispatch = await submitDispatch(
      repo,
      ctx(DAY_ONE, ALPHA),
      dispatchRequest(PRIMARY.id, 'team', 'dispatch-alpha'),
    );
    expect(dispatch.ok).toBe(true);
  });

  it('protects the final shared resource under concurrent submissions', async () => {
    const repo = new MemoryRepository();
    await loadGame(repo, ctx(DAY_ONE, null));
    await changeState(repo, (snapshot) => {
      snapshot.town.resources.team = 1;
    });
    const [first, second] = await Promise.all([
      submitDispatch(
        repo,
        ctx(DAY_ONE, ALPHA),
        dispatchRequest(PRIMARY.id, 'team', 'race-alpha'),
      ),
      submitDispatch(
        repo,
        ctx(DAY_ONE, BETA),
        dispatchRequest(SECONDARY.id, 'team', 'race-beta'),
      ),
    ]);
    const successes = [first, second].filter((r) => r.ok).length;
    const failures = [first, second].filter((r) => !r.ok);
    expect(successes).toBe(1);
    expect(failures[0]).toMatchObject({ ok: false, error: 'INSUFFICIENT_RESOURCES' });
    const view = await loadGame(repo, ctx(DAY_ONE, null));
    expect(view.ok && view.value.community.dispatches).toBe(1);
  });

  it('prevents the same player from dispatching twice from separate tabs', async () => {
    const repo = new MemoryRepository();
    const [first, second] = await Promise.all([
      submitDispatch(
        repo,
        ctx(DAY_ONE, ALPHA),
        dispatchRequest(PRIMARY.id, 'team', 'tab-one'),
      ),
      submitDispatch(
        repo,
        ctx(DAY_ONE, ALPHA),
        dispatchRequest(SECONDARY.id, 'team', 'tab-two'),
      ),
    ]);
    expect([first.ok, second.ok].filter(Boolean)).toHaveLength(1);
  });

  it('resolves expired cycles exactly once on read and in the cron handler', async () => {
    const repo = new MemoryRepository();
    await loadGame(repo, ctx(DAY_ONE, ALPHA));
    await changeState(repo, (snapshot) => {
      snapshot.town.cycle.id = '2026-11-26';
    });
    const first = await loadGame(repo, ctx(DAY_TWO, ALPHA));
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.report?.cycleId).toBe('2026-11-26');
    expect(first.value.cycleId).toBe('2026-11-28');
    const metricsAfterFirst = { ...first.value.metrics };

    const cron = await resolveDailyCycle(repo, ctx(DAY_TWO, null));
    expect(cron.ok).toBe(true);
    if (!cron.ok) return;
    expect(cron.value.cycleId).toBe('2026-11-28');
    const second = await loadGame(repo, ctx(DAY_TWO, ALPHA));
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.metrics).toEqual(metricsAfterFirst);
    expect(second.value.history).toHaveLength(1);
  });

  it('resolves consecutive daily cycles without blocking on the previous report', async () => {
    const repo = new MemoryRepository();
    const dayThree = new Date('2026-11-29T12:00:00.000Z');
    await loadGame(repo, ctx(DAY_ONE, null));
    await changeState(repo, (snapshot) => {
      snapshot.town.cycle.id = '2026-11-26';
    });
    const first = await loadGame(repo, ctx(DAY_TWO, null));
    expect(first.ok && first.value.report?.cycleId).toBe('2026-11-26');

    const second = await loadGame(repo, ctx(dayThree, null));
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.report?.cycleId).toBe('2026-11-28');
    expect(second.value.history).toHaveLength(2);
    expect(second.value.status).toBe('open');
  });

  it('publishes real leaderboard scores after resolution', async () => {
    const repo = new MemoryRepository();
    await submitDispatch(
      repo,
      ctx(DAY_ONE, ALPHA),
      dispatchRequest(PRIMARY.id, 'team', 'score-alpha'),
    );
    await changeState(repo, (snapshot) => {
      snapshot.town.cycle.id = '2026-11-26';
    });
    await loadGame(repo, ctx(DAY_TWO, null));
    const view = await loadGame(repo, ctx(DAY_TWO, null));
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(view.value.leaderboard.length).toBeGreaterThan(0);
    expect(view.value.leaderboard[0]?.username).toBe('alpha');
    expect(view.value.leaderboard[0]?.score).toBeGreaterThanOrEqual(0);
  });

  it('rejects invalid cycle identifiers without mutating shared state', async () => {
    const repo = new MemoryRepository();
    const result = await submitDispatch(repo, ctx(DAY_ONE, ALPHA), {
      ...dispatchRequest(PRIMARY.id, 'team', 'bad-cycle'),
      cycleId: 'not-a-date',
    });
    expect(result.ok).toBe(false);
    const view = await loadGame(repo, ctx(DAY_ONE, null));
    expect(view.ok && view.value.community.dispatches).toBe(0);
  });

  it('migrates legacy towns that have no mission data', async () => {
    const repo = new MemoryRepository();
    const initial = await loadGame(repo, ctx(DAY_ONE, null));
    expect(initial.ok).toBe(true);
    if (!initial.ok) return;
    expect(initial.value.missions.length).toBeGreaterThan(0);

    const { version, snapshot } = await repo.read(SCOPE);
    if (!snapshot) throw new Error('missing state');
    snapshot.town.missions = [];
    expect(await repo.commit(SCOPE, version, snapshot)).toBe(true);

    const migrated = await loadGame(repo, ctx(DAY_ONE, null));
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.value.missions.length).toBeGreaterThan(0);
    expect(migrated.value.escalationLevel).toBe(0);
  });

  it('tracks live player presence with heartbeat expiry', async () => {
    const repo = new MemoryRepository();
    const first = await heartbeat(repo, ctx(DAY_ONE, ALPHA), 'mission-riverside-flood');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.presence).toHaveLength(1);
    expect(first.value.presence[0]?.username).toBe('alpha');
    expect(first.value.viewerKey).toBe(ALPHA.playerKey);

    const second = await heartbeat(repo, ctx(DAY_ONE, BETA), null);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.presence).toHaveLength(2);

    const staleAt = new Date(DAY_ONE.getTime() + 200_000);
    const stale = await loadGame(repo, ctx(staleAt, null));
    expect(stale.ok).toBe(true);
    if (!stale.ok) return;
    expect(stale.value.presence).toHaveLength(0);
  });

  it('keeps two players on the same authoritative city', async () => {
    const repo = new MemoryRepository();
    const a = await loadGame(repo, ctx(DAY_ONE, ALPHA));
    const b = await loadGame(repo, ctx(DAY_ONE, BETA));
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.value.cycleId).toBe(b.value.cycleId);
    expect(a.value.scenario.id).toBe(b.value.scenario.id);
    expect(a.value.community.dispatches).toBe(0);

    await submitDispatch(
      repo,
      ctx(DAY_ONE, ALPHA),
      dispatchRequest(PRIMARY.id, 'team', 'shared-a'),
    );
    const bAfter = await loadGame(repo, ctx(DAY_ONE, BETA));
    expect(bAfter.ok).toBe(true);
    if (!bAfter.ok) return;
    expect(bAfter.value.community.participants).toBe(1);
    expect(bAfter.value.myDispatch).toBeNull();
  });

  it('creates an isolated town per installation scope', async () => {
    const repo = new MemoryRepository();
    await loadGame(repo, ctx(DAY_ONE, null));
    const other = await loadGame(repo, { ...ctx(DAY_ONE, null), scope: 'r/another' });
    expect(other.ok).toBe(true);
    const { version } = await repo.read(SCOPE);
    expect(version).toBe(1);
  });
});
