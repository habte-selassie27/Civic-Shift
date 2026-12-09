import { missionUnitType } from '../shared/types';
import { describe, expect, it } from 'vitest';
import {
  heartbeat,
  joinCrew,
  loadRush,
  submitRushOperation,
  pendingFlairChanges,
  recordFlairSynced,
  setCrewFlair,
  loadGame,
  pinQaIncident,
  resolveDailyCycle,
  submitDispatch,
  submitOperation,
  submitVote,
  type ServiceContext,
} from './service';
import { INCIDENT_VISUAL_SPECS } from '../shared/world/incidentVisuals';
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
    // The pool is sized to today's incidents; one unit was spent.
    expect(result.value.resources.team).toBe(result.value.pool!.start.team - 1);
    expect(result.value.pool!.spentByMe.team).toBe(1);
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

  it('allows repeat dispatches and vote changes per player per day', async () => {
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
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.directives.myVote).toBe('secure-future');
    expect(second.value.directives.votes['protect-people']).toBe(0);
    expect(second.value.directives.votes['secure-future']).toBe(1);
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
      // Both targets are urgent, so the last unit is not held in reserve.
      for (const mission of snapshot.town.missions) mission.evolution = 1;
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
    expect(second.value.history.filter((day) => day.status === 'resolved')).toHaveLength(1);
    // The open shift is listed live on top of the finalized days.
    expect(second.value.history[0]?.cycleId).toBe('2026-11-28');
    expect(second.value.history[0]?.status).toBe('open');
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
    expect(second.value.history.filter((day) => day.status === 'resolved')).toHaveLength(2);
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

  it('ranks the open shift live from server-confirmed points', async () => {
    const repo = new MemoryRepository();
    await submitDispatch(repo, ctx(DAY_ONE, ALPHA), dispatchRequest(PRIMARY.id, 'team', 'live-alpha'));
    await changeState(repo, (snapshot) => {
      snapshot.town.scoreEvents.push({
        id: `${snapshot.town.cycle.id}:${PRIMARY.id}:first`,
        cycleId: snapshot.town.cycle.id,
        playerKey: ALPHA.playerKey,
        incidentId: PRIMARY.id,
        incidentTitle: PRIMARY.title,
        kind: 'first-on-scene',
        points: 5,
        at: DAY_ONE.toISOString(),
      });
    });
    const view = await loadGame(repo, ctx(DAY_ONE, ALPHA));
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(view.value.leaderboardLive).toBe(true);
    expect(view.value.leaderboard[0]).toMatchObject({ username: 'alpha', score: 5 });
    expect(view.value.player.dailyScore).toBe(5);
    expect(view.value.myRank).toBe(1);
    expect(view.value.community.scoreFeed?.[0]).toMatchObject({ username: 'alpha', points: 5, text: `First crew at ${PRIMARY.title}` });
  });

  it('tops an undersized daily pool up exactly once, never refilling it later', async () => {
    const repo = new MemoryRepository();
    await submitDispatch(repo, ctx(DAY_ONE, ALPHA), dispatchRequest(PRIMARY.id, 'team', 'pool-alpha'));
    // A town saved before pools were sized to the ten incidents.
    await changeState(repo, (snapshot) => {
      snapshot.town.poolVersion = 1;
      snapshot.town.resources = { team: 4, kit: 2, generator: 1 };
    });
    const topped = await loadGame(repo, ctx(DAY_ONE, ALPHA));
    expect(topped.ok).toBe(true);
    if (!topped.ok) return;
    const start = topped.value.pool!.start;
    // Full size minus the one team already spent.
    expect(topped.value.resources.team).toBe(start.team - 1);
    expect(topped.value.resources.kit).toBe(start.kit);
    // Spending later is never refilled by another read.
    await changeState(repo, (snapshot) => { snapshot.town.resources.kit = 0; });
    const later = await loadGame(repo, ctx(DAY_ONE, ALPHA));
    expect(later.ok && later.value.resources.kit).toBe(0);
  });

  it('lets players join crews and shows live crew standings', async () => {
    const repo = new MemoryRepository();
    const joined = await joinCrew(repo, ctx(DAY_ONE, ALPHA), 'water');
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    expect(joined.value.crews?.mine).toBe('water');
    // Changing again the same day is refused with a clear reason.
    const again = await joinCrew(repo, ctx(DAY_ONE, ALPHA), 'fire');
    expect(again).toMatchObject({ ok: false, error: 'CREW_LOCKED' });
    await joinCrew(repo, ctx(DAY_ONE, BETA), 'grid');
    await changeState(repo, (snapshot) => {
      snapshot.town.scoreEvents.push({
        id: 'live-water', cycleId: snapshot.town.cycle.id, playerKey: ALPHA.playerKey, incidentId: PRIMARY.id,
        incidentTitle: PRIMARY.title, kind: 'fixed', points: 5, at: DAY_ONE.toISOString(),
      });
    });
    const view = await loadGame(repo, ctx(DAY_ONE, BETA));
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(view.value.crews?.live).toBe(true);
    expect(view.value.crews?.standings[0]).toMatchObject({ id: 'water', score: 5, members: 1 });
    expect(view.value.crews?.mine).toBe('grid');
    expect(view.value.leaderboard[0]?.crew).toBe('water');
    expect(view.value.community.scoreFeed?.[0]?.crew).toBe('water');
  });

  it('syncs crew flair only for players who opted in, and remembers what it set', async () => {
    const repo = new MemoryRepository();
    await joinCrew(repo, ctx(DAY_ONE, ALPHA), 'fire');
    expect(await pendingFlairChanges(repo, SCOPE)).toEqual([]);
    const on = await setCrewFlair(repo, ctx(DAY_ONE, ALPHA), true);
    expect(on.ok && on.value.player.crewFlair).toBe(true);
    expect(on.ok && on.value.player.crewFlairPreview).toBe('🔥 Fire Crew');
    const pending = await pendingFlairChanges(repo, SCOPE);
    expect(pending).toEqual([{ playerKey: ALPHA.playerKey, username: 'alpha', flair: expect.objectContaining({ text: '🔥 Fire Crew' }) }]);
    await recordFlairSynced(repo, ctx(DAY_ONE, null), [{ playerKey: ALPHA.playerKey, text: '🔥 Fire Crew' }]);
    expect(await pendingFlairChanges(repo, SCOPE)).toEqual([]);
    // Opting out asks to remove only the flair the game set.
    await setCrewFlair(repo, ctx(DAY_ONE, ALPHA), false);
    expect(await pendingFlairChanges(repo, SCOPE)).toEqual([{ playerKey: ALPHA.playerKey, username: 'alpha', flair: null }]);
  });

  it('gives every player a private, identical Daily Rush and ranks the results', async () => {
    const repo = new MemoryRepository();
    expect(await loadRush(repo, ctx(DAY_ONE, ALPHA), false)).toMatchObject({ ok: false, error: 'RUSH_NOT_STARTED' });
    const city = await loadGame(repo, ctx(DAY_ONE, ALPHA));
    const alpha = await loadRush(repo, ctx(DAY_ONE, ALPHA), true);
    const beta = await loadRush(repo, ctx(new Date(DAY_ONE.getTime() + 3_600_000), BETA), true);
    expect(city.ok && alpha.ok && beta.ok).toBe(true);
    if (!city.ok || !alpha.ok || !beta.ok) return;
    // Same incidents and the same starting pool as the shared city, for everyone.
    const ids = (view: typeof city.value) => view.incidents.map((incident) => incident.id).sort();
    expect(ids(alpha.value)).toEqual(ids(city.value));
    expect(ids(beta.value)).toEqual(ids(city.value));
    expect(alpha.value.resources).toEqual(beta.value.resources);
    expect(alpha.value.rush?.playerKey).toBe(ALPHA.playerKey);

    // A rush action changes only that player's rush town.
    const mission = alpha.value.missions[0]!;
    const inspected = await submitRushOperation(repo, ctx(DAY_ONE, ALPHA), {
      cycleId: alpha.value.cycleId, missionId: mission.id, action: 'inspect', effort: 1, doctrine: 'rescue', idempotencyKey: 'rush-inspect',
    });
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;
    expect(inspected.value.missions.find((m) => m.id === mission.id)?.stage).toBe('deploy');
    const cityAfter = await loadGame(repo, ctx(DAY_ONE, ALPHA));
    expect(cityAfter.ok && cityAfter.value.missions.find((m) => m.id === mission.id)?.stage).toBe('locate');
    const betaAfter = await loadRush(repo, ctx(DAY_ONE, BETA), false);
    expect(betaAfter.ok && betaAfter.value.missions.find((m) => m.id === mission.id)?.stage).toBe('locate');

    // Both entrants are on the rush board; the city view summarises it.
    expect(cityAfter.ok && cityAfter.value.rushSummary?.entrants).toBe(2);

    // After 30 minutes the rush is closed to new actions.
    const late = await submitRushOperation(repo, ctx(new Date(DAY_ONE.getTime() + 31 * 60_000), ALPHA), {
      cycleId: alpha.value.cycleId, missionId: alpha.value.missions[1]!.id, action: 'inspect', effort: 1, doctrine: 'rescue', idempotencyKey: 'rush-late',
    });
    expect(late).toMatchObject({ ok: false, error: 'RUSH_OVER' });
    const final = await loadRush(repo, ctx(new Date(DAY_ONE.getTime() + 31 * 60_000), ALPHA), false);
    expect(final.ok && final.value.rush?.result.finished).toBe(true);
  });

  it('lets a rush player use the whole pool (no fair-share cap when solo)', async () => {
    const repo = new MemoryRepository();
    const started = await loadRush(repo, ctx(DAY_ONE, ALPHA), true);
    if (!started.ok) throw new Error(started.message);
    let view = started.value;
    let spent = 0;
    // Send crews to every incident that needs 2+ units, until well past a city share.
    for (const incident of view.incidents.filter((item) => item.demand >= 2)) {
      const mission = view.missions.find((m) => m.incidentId === incident.id)!;
      const vehicle = view.vehicles?.find((v) => v.available && v.type === missionUnitType(incident.category));
      if (!vehicle || view.resources[incident.resource] < 2) continue;
      for (const [action, key] of [['inspect', 'i'], ['deploy', 'd']] as const) {
        const result = await submitRushOperation(repo, ctx(DAY_ONE, ALPHA), {
          cycleId: view.cycleId, missionId: mission.id, action, effort: action === 'deploy' ? 2 : 1, doctrine: 'rescue',
          idempotencyKey: `solo-${key}-${incident.id}`, ...(action === 'deploy' ? { vehicleId: vehicle.id } : {}),
        });
        if (!result.ok) {
          // Only the need cap or reserve may refuse; never the fair-share cap.
          expect(result.error).not.toBe('POOL_SHARE_USED');
          break;
        }
        view = result.value;
        if (action === 'deploy') spent += 2;
      }
      if (spent >= 8) break;
    }
    expect(spent).toBeGreaterThan(3);
  });

  it('shows the weekly season with banked points and today\'s live points', async () => {
    const repo = new MemoryRepository();
    await submitDispatch(repo, ctx(DAY_ONE, ALPHA), dispatchRequest(PRIMARY.id, 'team', 'season-alpha'));
    await changeState(repo, (snapshot) => {
      const alpha = snapshot.players[ALPHA.playerKey]!;
      alpha.division = 'silver';
      alpha.seasonId = '2026-11-23';
      alpha.seasonPoints = 60;
      snapshot.town.scoreEvents.push({
        id: 'season-live', cycleId: snapshot.town.cycle.id, playerKey: ALPHA.playerKey, incidentId: PRIMARY.id,
        incidentTitle: PRIMARY.title, kind: 'fixed', points: 5, at: DAY_ONE.toISOString(),
      });
    });
    const view = await loadGame(repo, ctx(DAY_ONE, ALPHA));
    expect(view.ok).toBe(true);
    if (!view.ok) return;
    expect(view.value.season).toMatchObject({
      id: '2026-11-23', division: 'silver', points: 60, today: 5, promoteAt: 250, keepAt: 40, rank: 1, shieldAvailable: true,
    });
    expect(view.value.season?.standings[0]).toMatchObject({ username: 'alpha', points: 65 });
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

  it('pins a QA incident as a real repairable target, not a visual ghost', async () => {
    const repo = new MemoryRepository();
    const qa = (identity: TrustedIdentity | null): ServiceContext => ({
      scope: 'install:local', now: DAY_ONE, identity,
    });
    const loaded = await loadGame(repo, qa(ALPHA));
    expect(loaded.ok).toBe(true);
    const spec = INCIDENT_VISUAL_SPECS.find((item) => !CHALLENGE.incidentIds.includes(item.id));
    expect(spec).toBeDefined();
    const number = spec!.number;

    const pinned = await pinQaIncident(repo, qa(ALPHA), number);
    expect(pinned.ok).toBe(true);
    if (!pinned.ok) return;
    expect(pinned.value.incidents.some((item) => item.id === spec!.id)).toBe(true);
    const mission = pinned.value.missions.find((item) => item.incidentId === spec!.id);
    expect(mission).toBeDefined();

    // The pinned target accepts the same operations as any daily incident.
    const inspected = await submitOperation(repo, qa(ALPHA), {
      cycleId: pinned.value.cycleId,
      missionId: mission!.id,
      action: 'inspect',
      effort: 1,
      doctrine: 'rescue',
      idempotencyKey: 'qa-pin-inspect',
    });
    expect(inspected.ok).toBe(true);

    // Only one untouched QA target is kept; a new pin replaces the old one.
    const other = INCIDENT_VISUAL_SPECS.find(
      (item) => item.id !== spec!.id && !CHALLENGE.incidentIds.includes(item.id),
    )!;
    const replaced = await pinQaIncident(repo, qa(ALPHA), other.number);
    expect(replaced.ok).toBe(true);
    if (!replaced.ok) return;
    expect(replaced.value.incidents.some((item) => item.id === other.id)).toBe(true);
    expect(replaced.value.incidents.some((item) => item.id === spec!.id)).toBe(false);

    const removed = await pinQaIncident(repo, qa(ALPHA), other.number, true);
    expect(removed.ok).toBe(true);
    if (removed.ok) {
      expect(removed.value.incidents.some((item) => item.id === other.id)).toBe(false);
      expect(removed.value.missions.some((item) => item.incidentId === other.id)).toBe(false);
    }
  });

  it('refuses to pin QA incidents on production installs', async () => {
    const repo = new MemoryRepository();
    await loadGame(repo, ctx(DAY_ONE, ALPHA));
    const result = await pinQaIncident(repo, ctx(DAY_ONE, ALPHA), 1);
    expect(result).toMatchObject({ ok: false, error: 'INVALID_ACTION' });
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
