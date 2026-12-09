import type {
  ActivityEntry,
  CrewsView,
  SeasonView,
  ApiResult,
  DispatchRequest,
  OperationRequest,
  GameView,
  PlayerView,
  ViewIncident,
  VoteRequest,
} from '../shared/api';
import {
  ERROR_MESSAGES,
  advanceCycle,
  applyCrewJoin,
  applyDispatch,
  applyOperation,
  applyVote,
  availableActionPoints,
  committedByResource,
  createMissions,
  deployedCapacityFor,
  escalationLevelFor,
  evolveCity,
  committedFor,
  createDailyTown,
  cycleResourcesFor,
  POOL_VERSION,
  poolStartFor,
  poolSpentBy,
  poolRespondersFor,
  outstandingNeedFor,
  isPriorityIncident,
  missionCapacityFor,
  missionForIncident,
  needsResolution,
  playerView,
  resolveCycle,
} from '../shared/engine';
import type { EngineError } from '../shared/engine';
import type { GameRepository } from '../shared/repository';
import { EVOLUTION_POOL, FALLBACK_SCENARIO_ID, SCENARIO_BY_ID } from '../shared/scenarios';
import { getScenario } from '../shared/engine';
import { CHALLENGE_VERSION, dailyChallengeFor, scenarioForChallenge } from '../shared/daily';
import { createFleet } from '../shared/world/vehicles';
import { settleVehicles } from '../shared/world/dispatch';
import { CITY_GRAPH } from '../shared/world/road-graph';
import { townEnvironmentAt } from '../shared/world/environment';
import { isUnlimitedTestingTown } from '../shared/testing';
import { liveFixesFor, liveHistoryFor, liveScoresFor, scoreEventLabel } from '../shared/liveScore';
import { reserveFor, shareFor } from '../shared/poolRules';
import { crewFlairFor, flairChanges, type FlairChange } from '../shared/crewFlair';
import { newPlayer } from '../shared/scoring';
import { rankRush, rushInfoFor, rushResultFor, rushScopeFor, RUSH_TTL_SECONDS } from '../shared/rush';
import { divisionById, seasonEndsAt, seasonIdFor, seasonStateFor, type DivisionId } from '../shared/season';
import { activeCrewSizes, CREWS, checkCrewJoin, crewTotals, openCrews, suggestedCrew, type CrewId } from '../shared/crews';
import { DAILY_ACTION_POINTS, PRESENCE_TIMEOUT_MS } from '../shared/types';
import type {
  DispatchInput,
  IncidentDefinition,
  OperationInput,
  GameSnapshot,
  PlayerRecord,
  PresenceEntry,
  TrustedIdentity,
  VoteInput,
} from '../shared/types';
import {
  INCIDENT_OBJECTIVES_BY_KIND,
  visualSpecByNumber,
} from '../shared/world/incidentVisuals';

export type ServiceContext = {
  readonly scope: string;
  readonly now: Date;
  readonly identity: TrustedIdentity | null;
};

const error = <T>(code: EngineError): ApiResult<T> => ({
  ok: false,
  error: code,
  message: ERROR_MESSAGES[code],
});

const freshSnapshot = (scope: string, now: Date): GameSnapshot => ({
  town: createDailyTown(scope, now).town,
  players: {},
  leaderboard: {},
});

/** Ensure a town exists and lazily resolve any expired cycle using the pure engine. */
const ensureState = async (
  repository: GameRepository,
  ctx: ServiceContext,
): Promise<EngineResultSnapshot> => {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const { version, snapshot } = await repository.read(ctx.scope);
    if (!snapshot) {
      const created = freshSnapshot(ctx.scope, ctx.now);
      if (await repository.commit(ctx.scope, version, created)) continue;
      return { ok: false, error: 'STATE_CONFLICT' };
    }
    // Migration: towns saved before the daily ten-incident challenge still use
    // the old scenario incident set. Convert them to today's generated challenge.
    if (!snapshot.town.challenge && snapshot.town.cycle.status === 'open') {
      const challenge = dailyChallengeFor(snapshot.town.cycle.id, CHALLENGE_VERSION);
      const seedScenario = SCENARIO_BY_ID.get(snapshot.town.cycle.scenarioId);
      const scenario = scenarioForChallenge(challenge, seedScenario);
      const migrated = structuredClone(snapshot);
      migrated.town.challenge = challenge;
      migrated.town.cycle.scenarioVersion = challenge.version;
      migrated.town.resources = cycleResourcesFor(scenario);
      migrated.town.missions = createMissions(scenario);
      migrated.town.contributions = [];
      migrated.town.actionKeys = [];
      migrated.town.extraIncidents = [];
      migrated.town.evolutionLevel = 0;
      migrated.town.evolutionLog = [];
      migrated.town.updatedAt = ctx.now.toISOString();
      if (await repository.commit(ctx.scope, version, migrated)) continue;
      return { ok: false, error: 'STATE_CONFLICT' };
    }
    // Migration: towns created before the operations update have no missions.
    // Rebuild them from the persisted scenario and start a fair new clock.
    if (snapshot.town.missions.length === 0) {
      const scenario = getScenario(snapshot.town);
      if (scenario) {
        const migrated = structuredClone(snapshot);
        migrated.town.missions = createMissions(scenario);
        migrated.town.cycle.openedAt = ctx.now.toISOString();
        migrated.town.updatedAt = ctx.now.toISOString();
        if (await repository.commit(ctx.scope, version, migrated)) continue;
        return { ok: false, error: 'STATE_CONFLICT' };
      }
    }
    // Migration: daily pools used to be sized for an old 3–4 incident
    // scenario. Top an open day's pool up to the ten-incident size, minus
    // what was already spent. Exactly once per town (poolVersion), so no
    // later read can ever refill a pool.
    if ((snapshot.town.poolVersion ?? 1) < POOL_VERSION) {
      const migrated = structuredClone(snapshot);
      migrated.town.poolVersion = POOL_VERSION;
      if (snapshot.town.cycle.status === 'open') {
        const start = poolStartFor(snapshot.town);
        const spent = committedByResource(snapshot.town);
        for (const key of Object.keys(start) as (keyof typeof start)[]) {
          migrated.town.resources[key] = Math.max(snapshot.town.resources[key], start[key] - spent[key], 0);
        }
      }
      if (await repository.commit(ctx.scope, version, migrated)) continue;
      return { ok: false, error: 'STATE_CONFLICT' };
    }
    const evolved = evolveCity(snapshot, ctx.now);
    if (evolved.changed) {
      if (await repository.commit(ctx.scope, version, evolved.snapshot)) continue;
      return { ok: false, error: 'STATE_CONFLICT' };
    }
    if (needsResolution(snapshot.town, ctx.now)) {
      const resolved = resolveCycle(snapshot, ctx.now);
      if (!resolved.ok) return { ok: false, error: resolved.error };
      if (await repository.commit(ctx.scope, version, resolved.value.snapshot)) continue;
      return { ok: false, error: 'STATE_CONFLICT' };
    }
    if (snapshot.town.cycle.status === 'resolved') {
      const advanced = advanceCycle(snapshot, ctx.now, true);
      if (advanced.advanced) {
        if (await repository.commit(ctx.scope, version, advanced.snapshot)) continue;
        return { ok: false, error: 'STATE_CONFLICT' };
      }
    }
    // Migration: persistent vehicle fleet.
    if (!Array.isArray(snapshot.town.vehicles) || snapshot.town.vehicles.length === 0) {
      const migrated = structuredClone(snapshot);
      migrated.town.vehicles = createFleet(CITY_GRAPH);
      if (await repository.commit(ctx.scope, version, migrated)) continue;
      return { ok: false, error: 'STATE_CONFLICT' };
    }
    // Deterministically advance in-flight vehicles + apply shared consequences.
    {
      const scenario = getScenario(snapshot.town);
      if (scenario) {
        const advanced = structuredClone(snapshot);
        const before = JSON.stringify(snapshot.town);
        settleVehicles(advanced.town, scenario, ctx.now.getTime(), CITY_GRAPH);
        if (JSON.stringify(advanced.town) !== before) {
          if (await repository.commit(ctx.scope, version, advanced)) continue;
          return { ok: false, error: 'STATE_CONFLICT' };
        }
      }
    }
    return { ok: true, value: snapshot, version };
  }
  return { ok: false, error: 'STATE_CONFLICT' };
};

type EngineResultSnapshot =
  | { readonly ok: true; readonly value: GameSnapshot; readonly version: number }
  | { readonly ok: false; readonly error: EngineError };

const transact = async (
  repository: GameRepository,
  ctx: ServiceContext,
  operation: (snapshot: GameSnapshot) => EngineResultSnapshot,
): Promise<EngineResultSnapshot> => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const ensured = await ensureState(repository, ctx);
    if (!ensured.ok) return ensured;
    const result = operation(ensured.value);
    if (!result.ok) return result;
    if (await repository.commit(ctx.scope, ensured.version, result.value)) {
      return { ok: true, value: result.value, version: ensured.version + 1 };
    }
  }
  return { ok: false, error: 'STATE_CONFLICT' };
};

const toEngineInput = (request: DispatchRequest): DispatchInput => ({
  cycleId: request.cycleId,
  incidentId: request.incidentId,
  resource: request.resource,
  effort: request.effort,
  doctrine: request.doctrine,
  idempotencyKey: request.idempotencyKey,
});

const toVoteInput = (request: VoteRequest): VoteInput => ({
  cycleId: request.cycleId,
  directiveId: request.directiveId,
  idempotencyKey: request.idempotencyKey,
});

export const loadGame = async (
  repository: GameRepository,
  ctx: ServiceContext,
): Promise<ApiResult<GameView>> => {
  const ensured = await ensureState(repository, ctx);
  if (!ensured.ok) return error<GameView>(ensured.error);
  return { ok: true, value: await viewWith(repository, ctx, ensured.value) };
};

export const heartbeat = async (
  repository: GameRepository,
  ctx: ServiceContext,
  missionId: string | null,
): Promise<ApiResult<GameView>> => {
  const ensured = await ensureState(repository, ctx);
  if (!ensured.ok) return error<GameView>(ensured.error);
  if (ctx.identity !== null) {
    const record = ensured.value.players[ctx.identity.playerKey];
    const entry: PresenceEntry = {
      username: ctx.identity.username,
      role: record?.role ?? 'Responder',
      lastSeen: ctx.now.toISOString(),
      missionId,
    };
    await repository.writePresence(ctx.scope, ctx.identity.playerKey, entry);
  }
  return { ok: true, value: await viewWith(repository, ctx, ensured.value) };
};

export const submitDispatch = async (
  repository: GameRepository,
  ctx: ServiceContext,
  request: DispatchRequest,
): Promise<ApiResult<GameView>> => {
  const identity = ctx.identity;
  if (identity === null) return error<GameView>('UNAUTHENTICATED');
  const result = await transact(repository, ctx, (snapshot) => {
    const applied = applyDispatch(snapshot, toEngineInput(request), identity, ctx.now);
    return applied.ok
      ? { ok: true, value: applied.value, version: 0 }
      : { ok: false, error: applied.error };
  });
  if (!result.ok) return error<GameView>(result.error);
  return { ok: true, value: await viewWith(repository, ctx, result.value) };
};

export const submitVote = async (
  repository: GameRepository,
  ctx: ServiceContext,
  request: VoteRequest,
): Promise<ApiResult<GameView>> => {
  const identity = ctx.identity;
  if (identity === null) return error<GameView>('UNAUTHENTICATED');
  const result = await transact(repository, ctx, (snapshot) => {
    const applied = applyVote(snapshot, toVoteInput(request), identity, ctx.now);
    return applied.ok
      ? { ok: true, value: applied.value, version: 0 }
      : { ok: false, error: applied.error };
  });
  if (!result.ok) return error<GameView>(result.error);
  return { ok: true, value: await viewWith(repository, ctx, result.value) };
};

/** Join or switch crew (balancing and once-a-day switching enforced in the engine). */
export const joinCrew = async (
  repository: GameRepository,
  ctx: ServiceContext,
  crew: CrewId,
): Promise<ApiResult<GameView>> => {
  const identity = ctx.identity;
  if (identity === null) return error<GameView>('UNAUTHENTICATED');
  const result = await transact(repository, ctx, (snapshot) => {
    const applied = applyCrewJoin(snapshot, crew, identity, ctx.now);
    return applied.ok
      ? { ok: true, value: applied.value, version: 0 }
      : { ok: false, error: applied.error };
  });
  if (!result.ok) return error<GameView>(result.error);
  return { ok: true, value: await viewWith(repository, ctx, result.value) };
};

export const submitOperation = async (
  repository: GameRepository,
  ctx: ServiceContext,
  request: OperationRequest,
): Promise<ApiResult<GameView>> => {
  const identity = ctx.identity;
  if (identity === null) return error<GameView>('UNAUTHENTICATED');
  const input: OperationInput = {
    cycleId: request.cycleId,
    missionId: request.missionId,
    action: request.action,
    effort: request.effort,
    doctrine: request.doctrine,
    ...(request.buildingId === undefined ? {} : { buildingId: request.buildingId }),
    ...(request.roadKey === undefined ? {} : { roadKey: request.roadKey }),
    ...(request.vehicleId === undefined ? {} : { vehicleId: request.vehicleId }),
    idempotencyKey: request.idempotencyKey,
  };
  const result = await transact(repository, ctx, (snapshot) => {
    const applied = applyOperation(snapshot, input, identity, ctx.now);
    return applied.ok
      ? { ok: true, value: applied.value, version: 0 }
      : { ok: false, error: applied.error };
  });
  if (!result.ok) return error<GameView>(result.error);
  return { ok: true, value: await viewWith(repository, ctx, result.value) };
};

const EVOLUTION_IDS = new Set(EVOLUTION_POOL.map((incident) => incident.id));

/**
 * QA-only: add any of the 70 library incidents to the live town as a real,
 * authoritative extra incident with its own mission. Exiting a preview then
 * leaves a fully inspectable and repairable target instead of a visual ghost.
 * Only one untouched QA target is kept at a time; worked-on targets stay.
 */
export const pinQaIncident = async (
  repository: GameRepository,
  ctx: ServiceContext,
  number: number,
  remove = false,
): Promise<ApiResult<GameView>> => {
  const spec = visualSpecByNumber(number);
  if (!spec) return error<GameView>('INCIDENT_NOT_FOUND');
  const result = await transact(repository, ctx, (snapshot) => {
    if (!isUnlimitedTestingTown(snapshot.town)) {
      return { ok: false, error: 'INVALID_ACTION' };
    }
    const next = structuredClone(snapshot);
    const scenario = getScenario(next.town);
    const inShift = scenario?.incidents.some((item) => item.id === spec.id) ?? false;
    const untouched = (id: string): boolean => {
      const mission = next.town.missions.find((item) => item.incidentId === id);
      return (mission?.workUnits ?? 0) === 0
        && (mission?.repairUnits ?? 0) === 0
        && !next.town.contributions.some(
          (item) => item.incidentId === id && ((item.units ?? 0) > 0 || (item.poolSpend ?? 0) > 0),
        )
        && !next.town.units.some((item) => item.incidentId === id);
    };
    const dropTarget = (id: string): void => {
      if (EVOLUTION_IDS.has(id)) return;
      next.town.extraIncidents = next.town.extraIncidents.filter((item) => item.id !== id);
      next.town.missions = next.town.missions.filter((item) => item.incidentId !== id);
    };
    if (remove) {
      if (!inShift && untouched(spec.id)) dropTarget(spec.id);
    } else {
      for (const extra of [...next.town.extraIncidents]) {
        if (extra.id !== spec.id && !EVOLUTION_IDS.has(extra.id) && untouched(extra.id)) {
          dropTarget(extra.id);
        }
      }
      const known = inShift || next.town.extraIncidents.some((item) => item.id === spec.id);
      if (!known) {
        const incident: IncidentDefinition = {
          id: spec.id,
          title: spec.title,
          summary: spec.summary,
          description: spec.description,
          severity: spec.severity,
          category: spec.category,
          district: spec.district,
          tile: { x: spec.tile.x, y: spec.tile.y },
          resource: spec.resource,
          demand: spec.demand,
          partialThreshold: spec.partialThreshold,
          consequence: spec.consequence,
          accessibleLabel: spec.title,
          objectives: INCIDENT_OBJECTIVES_BY_KIND[spec.kind],
        };
        next.town.extraIncidents.push(incident);
        next.town.missions.push(missionForIncident(incident));
      }
    }
    next.town.updatedAt = ctx.now.toISOString();
    return { ok: true, value: next, version: 0 };
  });
  if (!result.ok) return error<GameView>(result.error);
  return { ok: true, value: await viewWith(repository, ctx, result.value) };
};

/** Marks that a player's community flair has been issued (idempotent). */
export const markFlairAwarded = async (
  repository: GameRepository,
  ctx: ServiceContext,
): Promise<ApiResult<{ awarded: boolean }>> => {
  const identity = ctx.identity;
  if (!identity) return error<{ awarded: boolean }>('UNAUTHENTICATED');
  const result = await transact(repository, ctx, (snapshot) => {
    const player = snapshot.players[identity.playerKey];
    if (!player || player.flairAwarded) {
      return { ok: true, value: snapshot, version: 0 };
    }
    const next = structuredClone(snapshot);
    const target = next.players[identity.playerKey];
    if (target) target.flairAwarded = true;
    return { ok: true, value: next, version: 0 };
  });
  if (!result.ok) return error(result.error);
  return { ok: true, value: { awarded: result.value.players[identity.playerKey]?.flairAwarded ?? false } };
};

/** Opt in or out of showing your crew on your Reddit flair. */
export const setCrewFlair = async (
  repository: GameRepository,
  ctx: ServiceContext,
  enabled: boolean,
): Promise<ApiResult<GameView>> => {
  const identity = ctx.identity;
  if (identity === null) return error<GameView>('UNAUTHENTICATED');
  const result = await transact(repository, ctx, (snapshot) => {
    const next = structuredClone(snapshot);
    const player = next.players[identity.playerKey] ?? newPlayer(identity.playerKey, identity.username);
    player.crewFlair = enabled;
    player.username = identity.username;
    next.players[identity.playerKey] = player;
    return { ok: true, value: next, version: 0 };
  });
  if (!result.ok) return error<GameView>(result.error);
  return { ok: true, value: await viewWith(repository, ctx, result.value) };
};

/** Flair changes Reddit still needs (all opted-in players, or just one). */
export const pendingFlairChanges = async (
  repository: GameRepository,
  scope: string,
  onlyPlayerKey?: string,
  limit = 25,
): Promise<FlairChange[]> => {
  const { snapshot } = await repository.read(scope);
  if (!snapshot) return [];
  const players = onlyPlayerKey
    ? [snapshot.players[onlyPlayerKey]].filter((player): player is PlayerRecord => !!player)
    : Object.values(snapshot.players);
  return flairChanges(players, snapshot.town, limit);
};

/** Remember what the game set on Reddit, so it never repeats or touches other flair. */
export const recordFlairSynced = async (
  repository: GameRepository,
  ctx: ServiceContext,
  applied: readonly { readonly playerKey: string; readonly text: string | null }[],
): Promise<void> => {
  if (applied.length === 0) return;
  await transact(repository, ctx, (snapshot) => {
    const next = structuredClone(snapshot);
    for (const item of applied) {
      const player = next.players[item.playerKey];
      if (player) player.crewFlairText = item.text;
    }
    return { ok: true, value: next, version: 0 };
  });
};

// ---------- Daily Rush (private, timed copy of today's incidents) ----------

type RushLoaded = { readonly snapshot: GameSnapshot; readonly version: number; readonly scope: string };

/** Read (optionally create) the player's rush town and advance it to now. */
const advanceRush = async (
  repository: GameRepository,
  ctx: ServiceContext,
  create: boolean,
): Promise<{ readonly ok: true; readonly value: RushLoaded } | { readonly ok: false; readonly error: EngineError }> => {
  const identity = ctx.identity;
  if (!identity) return { ok: false, error: 'UNAUTHENTICATED' };
  const main = await ensureState(repository, ctx);
  if (!main.ok) return main;
  if (main.value.town.cycle.status !== 'open') return { ok: false, error: 'CYCLE_CLOSED' };
  const scope = rushScopeFor(ctx.scope, main.value.town.cycle.id, identity.playerKey);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { version, snapshot } = await repository.read(scope);
    if (!snapshot) {
      if (!create) return { ok: false, error: 'RUSH_NOT_STARTED' };
      // Same incidents, fleet and pool as today's shared city; the clock starts now.
      const { town } = createDailyTown(scope, ctx.now);
      town.rush = rushInfoFor(identity.playerKey, ctx.now.getTime());
      town.cycle.openedAt = ctx.now.toISOString();
      const created: GameSnapshot = {
        town,
        players: { [identity.playerKey]: newPlayer(identity.playerKey, identity.username) },
        leaderboard: {},
      };
      if (await repository.commit(scope, version, created)) {
        await repository.expire?.(scope, RUSH_TTL_SECONDS);
      }
      continue;
    }
    const scenario = getScenario(snapshot.town);
    const advanced = structuredClone(snapshot);
    if (scenario) settleVehicles(advanced.town, scenario, ctx.now.getTime(), CITY_GRAPH);
    const evolved = evolveCity(advanced, ctx.now).snapshot;
    if (JSON.stringify(evolved.town) === JSON.stringify(snapshot.town)) {
      return { ok: true, value: { snapshot, version, scope } };
    }
    if (await repository.commit(scope, version, evolved)) {
      await repository.expire?.(scope, RUSH_TTL_SECONDS);
      return { ok: true, value: { snapshot: evolved, version: version + 1, scope } };
    }
  }
  return { ok: false, error: 'STATE_CONFLICT' };
};

/** Record the player's rush result on the shared town (for the rush leaderboard). */
const recordRushResult = async (
  repository: GameRepository,
  ctx: ServiceContext,
  rush: GameSnapshot,
): Promise<GameSnapshot | null> => {
  const identity = ctx.identity;
  if (!identity) return null;
  const result = rushResultFor(rush.town, identity.username, ctx.now.getTime());
  if (!result) return null;
  const written = await transact(repository, ctx, (snapshot) => {
    const previous = snapshot.town.rushResults?.[identity.playerKey];
    if (previous && JSON.stringify(previous) === JSON.stringify(result)) {
      return { ok: true, value: snapshot, version: 0 };
    }
    const next = structuredClone(snapshot);
    const kept = Object.fromEntries(
      Object.entries(next.town.rushResults ?? {}).filter(([, item]) => item.cycleId === next.town.cycle.id),
    );
    next.town.rushResults = { ...kept, [identity.playerKey]: result };
    return { ok: true, value: next, version: 0 };
  });
  return written.ok ? written.value : null;
};

/** The rush view: the player's private town, ranked against everyone's rush today. */
const rushView = (rush: RushLoaded, main: GameSnapshot | null, ctx: ServiceContext): GameView => {
  const view = buildView(rush.snapshot, { ...ctx, scope: rush.scope }, []);
  const identity = ctx.identity;
  const cycleId = rush.snapshot.town.cycle.id;
  const ranked = rankRush(main?.town.rushResults ?? {}, cycleId);
  const mine = identity ? rushResultFor(rush.snapshot.town, identity.username, ctx.now.getTime()) : null;
  const rank = identity ? ranked.findIndex((item) => item.playerKey === identity.playerKey) + 1 : 0;
  return {
    ...view,
    leaderboard: ranked.slice(0, 10).map((item) => ({
      username: item.username,
      score: item.score,
      resolved: item.fixed,
      responseMs: item.timeMs,
      crew: main?.players[item.playerKey]?.crew ?? null,
    })),
    leaderboardLive: true,
    myRank: rank > 0 ? rank : null,
    // The season lives on the shared city, not the private rush town.
    ...(main ? { season: seasonView(main, identity, liveScoresFor(main.town)) } : {}),
    rush: rush.snapshot.town.rush && mine
      ? { ...rush.snapshot.town.rush, result: mine, rank: rank > 0 ? rank : null, entrants: ranked.length }
      : null,
  };
};

/** Start today's rush (or resume it). */
export const loadRush = async (
  repository: GameRepository,
  ctx: ServiceContext,
  start: boolean,
): Promise<ApiResult<GameView>> => {
  const rush = await advanceRush(repository, ctx, start);
  if (!rush.ok) return error<GameView>(rush.error);
  const main = await recordRushResult(repository, ctx, rush.value.snapshot);
  return { ok: true, value: rushView(rush.value, main, ctx) };
};

/** An operation inside the player's private rush town. */
export const submitRushOperation = async (
  repository: GameRepository,
  ctx: ServiceContext,
  request: OperationRequest,
): Promise<ApiResult<GameView>> => {
  const identity = ctx.identity;
  if (identity === null) return error<GameView>('UNAUTHENTICATED');
  const input: OperationInput = {
    cycleId: request.cycleId,
    missionId: request.missionId,
    action: request.action,
    effort: request.effort,
    doctrine: request.doctrine,
    ...(request.buildingId === undefined ? {} : { buildingId: request.buildingId }),
    ...(request.roadKey === undefined ? {} : { roadKey: request.roadKey }),
    ...(request.vehicleId === undefined ? {} : { vehicleId: request.vehicleId }),
    idempotencyKey: request.idempotencyKey,
  };
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const rush = await advanceRush(repository, ctx, false);
    if (!rush.ok) return error<GameView>(rush.error);
    const applied = applyOperation(rush.value.snapshot, input, identity, ctx.now);
    if (!applied.ok) return error<GameView>(applied.error);
    if (await repository.commit(rush.value.scope, rush.value.version, applied.value)) {
      await repository.expire?.(rush.value.scope, RUSH_TTL_SECONDS);
      const loaded = { snapshot: applied.value, version: rush.value.version + 1, scope: rush.value.scope };
      const main = await recordRushResult(repository, ctx, applied.value);
      return { ok: true, value: rushView(loaded, main, ctx) };
    }
  }
  return error<GameView>('STATE_CONFLICT');
};

/** Used by the daily cron. Idempotent even when the scheduler delivers twice. */
export const resolveDailyCycle = async (
  repository: GameRepository,
  ctx: ServiceContext,
): Promise<ApiResult<{ readonly alreadyResolved: boolean; readonly cycleId: string }>> => {
  const ensured = await ensureState(repository, ctx);
  if (!ensured.ok) return error(ensured.error);
  return {
    ok: true,
    value: {
      alreadyResolved: ensured.value.town.lastReport !== null,
      cycleId: ensured.value.town.cycle.id,
    },
  };
};

/** Weekly season: your division, banked points, today's live points and division standings. */
const seasonView = (
  snapshot: GameSnapshot,
  identity: TrustedIdentity | null,
  liveScores: ReadonlyMap<string, number>,
): SeasonView => {
  const town = snapshot.town;
  const seasonId = seasonIdFor(town.cycle.id);
  const open = town.cycle.status === 'open';
  const todayFor = (key: string): number => {
    if (!open) return 0;
    const rush = town.rushResults?.[key];
    return (liveScores.get(key) ?? 0) + (rush && rush.cycleId === town.cycle.id ? rush.score : 0);
  };
  const states = Object.values(snapshot.players).map((player) => ({
    player,
    state: seasonStateFor(player, seasonId),
    today: todayFor(player.playerKey),
  }));
  const divisionSizes: Record<DivisionId, number> = { bronze: 0, silver: 0, gold: 0, commander: 0 };
  for (const { state, today } of states) if (state.points + today > 0) divisionSizes[state.division] += 1;
  const me = identity ? states.find((item) => item.player.playerKey === identity.playerKey) : undefined;
  const division = me?.state.division ?? 'bronze';
  const ranked = states
    .filter((item) => item.state.division === division && item.state.points + item.today > 0)
    .sort((a, b) => (b.state.points + b.today) - (a.state.points + a.today) || a.player.username.localeCompare(b.player.username));
  const index = me ? ranked.findIndex((item) => item.player.playerKey === me.player.playerKey) : -1;
  const info = divisionById(division);
  return {
    id: seasonId,
    endsAt: seasonEndsAt(seasonId),
    division,
    points: me?.state.points ?? 0,
    today: me?.today ?? 0,
    promoteAt: info.promoteAt,
    keepAt: info.keepAt,
    rank: index >= 0 ? index + 1 : null,
    standings: ranked.slice(0, 10).map((item) => ({
      username: item.player.username,
      points: item.state.points + item.today,
      crew: item.player.crew ?? null,
    })),
    divisionSizes,
    shieldAvailable: (me?.player.shieldUsedSeason ?? null) !== seasonId,
    history: [
      ...(me?.state.pending ? [me.state.pending] : []),
      ...(me?.player.seasonHistory ?? []),
    ].slice(0, 6),
  };
};

/** Crew standings: live while today's points are coming in, else the last final day. */
const crewsView = (
  snapshot: GameSnapshot,
  identity: TrustedIdentity | null,
  liveScores: ReadonlyMap<string, number>,
): CrewsView => {
  const town = snapshot.town;
  const cycleId = town.cycle.id;
  const players = Object.values(snapshot.players);
  const crewOf = (key: string): CrewId | null => snapshot.players[key]?.crew ?? null;
  const history = town.crewHistory ?? [];
  const live = town.cycle.status === 'open' && liveScores.size > 0;
  const totals = live ? crewTotals(liveScores, crewOf) : (history[0]?.totals ?? { fire: 0, grid: 0, water: 0, rescue: 0 });
  const sizes = activeCrewSizes(players, cycleId);
  const me = identity ? snapshot.players[identity.playerKey] : undefined;
  const mine = me?.crew ?? null;
  const mySizes = activeCrewSizes(players, cycleId, identity?.playerKey);
  const open = openCrews(mySizes);
  const unlimited = isUnlimitedTestingTown(town);
  const canJoin = {} as Record<CrewId, boolean>;
  for (const crew of CREWS) {
    canJoin[crew.id] = identity !== null && (unlimited || checkCrewJoin({
      crew: crew.id,
      current: mine,
      changedToday: me?.crewChangedCycle === cycleId,
      scoredToday: (liveScores.get(identity.playerKey) ?? 0) > 0,
      sizes: mySizes,
    }) === null);
  }
  const standings = CREWS.map((crew) => ({
    id: crew.id,
    score: totals[crew.id],
    members: sizes[crew.id],
    wins: history.filter((day) => day.winner === crew.id).length,
    open: open[crew.id],
  })).sort((a, b) => b.score - a.score || b.wins - a.wins || a.id.localeCompare(b.id));
  return {
    live,
    mine,
    canJoin,
    suggested: identity ? suggestedCrew(mySizes, identity.playerKey) : 'fire',
    switchLocked: mine !== null && !unlimited && (me?.crewChangedCycle === cycleId || (identity ? (liveScores.get(identity.playerKey) ?? 0) > 0 : false)),
    standings,
    lastWinner: history[0] ? { cycleId: history[0].cycleId, crew: history[0].winner } : null,
  };
};

export const playerSummary = (
  snapshot: GameSnapshot,
  identity: TrustedIdentity | null,
): PlayerView => {
  const record: PlayerRecord | null = playerView(snapshot, identity);
  // While the shift is open, today's score is the live, server-confirmed one.
  const open = snapshot.town.cycle.status === 'open';
  const key = identity?.playerKey ?? '';
  return {
    username: identity?.username ?? 'Guest',
    signedIn: identity !== null,
    score: record?.score ?? 0,
    crewFlair: record?.crewFlair ?? false,
    crewFlairPreview: record ? (crewFlairFor({ ...record, crewFlair: true }, snapshot.town)?.text ?? null) : null,
    dailyScore: open ? (liveScoresFor(snapshot.town).get(key) ?? 0) : (record?.dailyScore ?? 0),
    dailyResolved: open ? (liveFixesFor(snapshot.town).get(key) ?? 0) : (record?.dailyResolved ?? 0),
    dailyResponseMs: record?.dailyResponseMs ?? 0,
    shiftStartedAt: record?.shiftStartedAt ?? null,
    xp: record?.xp ?? 0,
    level: Math.max(1, Math.floor((record?.xp ?? 0) / 60) + 1),
    role: record?.role ?? 'Responder',
    actionPoints: record
      ? availableActionPoints(record, snapshot.town.cycle.id, snapshot.town)
      : DAILY_ACTION_POINTS,
    roleToolCycle: record?.roleToolCycle ?? null,
    flairAwarded: record?.flairAwarded ?? false,
    streak: record?.streak ?? 0,
    bestStreak: record?.bestStreak ?? 0,
    completed: record?.completed ?? 0,
    achievements: record?.achievements ?? [],
    // Today's accepted actions first (live), then the finalized days.
    history: [
      ...liveHistoryFor(snapshot.town, key, (id) => incidentTitleFor(snapshot.town, id)),
      ...(record?.history ?? []).filter((entry) => !open || entry.cycleId !== snapshot.town.cycle.id),
    ],
  };
};

const incidentTitleFor = (town: GameSnapshot['town'], incidentId: string): string => {
  const scenario = getScenario(town) ?? SCENARIO_BY_ID.get(town.cycle.scenarioId);
  return scenario?.incidents.find((i) => i.id === incidentId)?.title
    ?? town.extraIncidents.find((i) => i.id === incidentId)?.title
    ?? incidentId;
};

const viewWith = async (
  repository: GameRepository,
  ctx: ServiceContext,
  snapshot: GameSnapshot,
): Promise<GameView> => {
  const raw = await repository.readPresence(ctx.scope);
  const presence = Object.values(raw)
    .filter((entry) => ctx.now.getTime() - Date.parse(entry.lastSeen) <= PRESENCE_TIMEOUT_MS)
    .sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
  return buildView(snapshot, ctx, presence);
};

export const buildView = (
  snapshot: GameSnapshot,
  ctx: ServiceContext,
  presence: readonly PresenceEntry[] = [],
): GameView => {
  const { town } = snapshot;
  const scenario = getScenario(town)
    ?? SCENARIO_BY_ID.get(town.cycle.scenarioId)
    ?? SCENARIO_BY_ID.get(FALLBACK_SCENARIO_ID);
  if (!scenario) throw new Error('No playable scenario is available');
  const identity = ctx.identity;
  const mine = identity
    ? town.contributions.find((c) => c.playerKey === identity.playerKey)
    : undefined;

  // HUD capacity includes mission work and crews still deployed, not just
  // legacy dispatch contributions.
  const capacityFor = (incidentId: string): number =>
    committedFor(town, incidentId) + deployedCapacityFor(town, incidentId);
  // Work and crews that have actually landed, for the inspector's breakdown.
  const landedCapacityFor = (incidentId: string): number =>
    missionCapacityFor(town, incidentId, ctx.now);

  const incidents: ViewIncident[] = [...scenario.incidents, ...town.extraIncidents].map((incident) => ({
    id: incident.id,
    title: incident.title,
    summary: incident.summary,
    description: incident.description,
    severity: incident.severity,
    category: incident.category,
    district: incident.district,
    tile: incident.tile,
    resource: incident.resource,
    demand: incident.demand,
    partialThreshold: incident.partialThreshold,
    consequence: incident.consequence,
    accessibleLabel: incident.accessibleLabel,
    requires: incident.requires ?? null,
    committed: capacityFor(incident.id),
    landedCapacity: landedCapacityFor(incident.id),
    enRouteCapacity: Math.max(
      0,
      capacityFor(incident.id) - landedCapacityFor(incident.id),
    ),
    remainingCapacity: Math.max(0, incident.demand + 2 - capacityFor(incident.id)),
  })).map((incident) => {
    const mission = town.missions.find((m) => m.incidentId === incident.id);
    return {
      ...incident,
      outstanding: outstandingNeedFor(town, incident, mission),
      priority: isPriorityIncident(incident, mission),
      severity: mission?.runtimeSeverity ?? incident.severity,
    };
  });

  // Open shift: rank on live, server-confirmed credit. Resolved: the final scores.
  const liveScores = liveScoresFor(town);
  // Until today's first points land, keep yesterday's final standings up.
  const open = town.cycle.status === 'open' && liveScores.size > 0;
  const liveFixes = liveFixesFor(town);
  const startedAt = (key: string): number => {
    const started = snapshot.players[key]?.shiftStartedAt;
    return started ? Math.max(0, ctx.now.getTime() - Date.parse(started)) : 0;
  };
  const ranked = (open ? [...liveScores.entries()] : Object.entries(snapshot.leaderboard))
    .map(([key, score]) => ({
      key,
      username: snapshot.players[key]?.username ?? 'redditor',
      score,
      resolved: open ? (liveFixes.get(key) ?? 0) : (snapshot.players[key]?.dailyResolved ?? 0),
      responseMs: open ? startedAt(key) : (snapshot.players[key]?.dailyResponseMs ?? 0),
    }))
    .sort((a, b) => b.score - a.score
      || b.resolved - a.resolved
      || a.responseMs - b.responseMs
      || a.username.localeCompare(b.username));
  const myRank = identity ? ranked.findIndex((entry) => entry.key === identity.playerKey) + 1 : 0;
  const leaderboard = ranked.slice(0, 10).map((entry) => ({
    username: entry.username,
    crew: snapshot.players[entry.key]?.crew ?? null,
    score: entry.score,
    resolved: entry.resolved,
    responseMs: entry.responseMs,
  }));

  const activity: ActivityEntry[] = [...town.contributions]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8)
    .map((contribution) => ({
      username: contribution.username,
      incidentTitle:
        scenario.incidents.find((item) => item.id === contribution.incidentId)?.title ??
        contribution.incidentId,
      resource: contribution.resource,
      units: contribution.units ?? 1,
      doctrine: contribution.doctrine ?? 'rescue',
      at: contribution.createdAt,
    }));

  const now = ctx.now;
  const resolutionAt = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0),
  ).toISOString();

  return {
    cycleId: town.cycle.id,
    dayNumber: town.cycle.dayNumber,
    status: town.cycle.status,
    challenge: town.challenge ?? null,
    shiftElapsedMs: identity?.playerKey
      ? Math.max(0, ctx.now.getTime() - (snapshot.players[identity.playerKey]?.shiftStartedAt
        ? Date.parse(snapshot.players[identity.playerKey]!.shiftStartedAt!)
        : ctx.now.getTime()))
      : 0,
    serverNow: ctx.now.toISOString(),
    scenario: {
      id: scenario.id,
      title: scenario.title,
      tagline: scenario.tagline,
      briefing: scenario.briefing,
      severity: scenario.severity,
      focusDistrict: scenario.focusDistrict,
      weather: scenario.weather,
    },
    resources: { ...town.resources },
    metrics: { ...town.metrics },
    incidents,
    missions: [...town.missions],
    units: [...town.units],
    vehicles: [...(town.vehicles ?? [])],
    buildingStates: { ...town.buildingStates },
    civilianState: { ...town.civilianState },
    roadStates: { ...town.roadStates },
    presence: [...presence],
    viewerKey: identity?.playerKey ?? null,
    escalationLevel: escalationLevelFor(town, ctx.now),
    evolutionLevel: town.evolutionLevel,
    evolutionLog: [...town.evolutionLog],
    directives: {
      options: scenario.directives,
      votes: { ...town.cycle.votes },
      myVote: identity ? (town.cycle.voterChoices[identity.playerKey] ?? null) : null,
      totalVotes: town.cycle.voterKeys.length,
    },
    myDispatch: mine ? { incidentId: mine.incidentId, resource: mine.resource } : null,
    player: playerSummary(snapshot, identity),
    myRank: myRank > 0 ? myRank : null,
    report: town.lastReport,
    milestones: [...town.milestones],
    // The shift in progress is a live row on top of the finalized days.
    history: town.cycle.status === 'open'
      ? [
        {
          cycleId: town.cycle.id,
          scenarioTitle: `${scenario.title} (live)`,
          status: 'open' as const,
          // Same count as the HUD's "x/10 resolved".
          full: town.missions.filter((m) => m.completed).length,
          partial: 0,
          unresolved: town.missions.filter((m) => !m.completed).length,
          resolvedAt: null,
        },
        ...town.history.filter((entry) => entry.cycleId !== town.cycle.id),
      ]
      : [...town.history],
    leaderboard,
    leaderboardLive: open,
    crews: crewsView(snapshot, identity, liveScores),
    season: seasonView(snapshot, identity, liveScores),
    rushSummary: (() => {
      const ranked = rankRush(town.rushResults ?? {}, town.cycle.id);
      const index = identity ? ranked.findIndex((item) => item.playerKey === identity.playerKey) : -1;
      return { entrants: ranked.length, mine: index >= 0 ? ranked[index]! : null, rank: index >= 0 ? index + 1 : null };
    })(),
    community: {
      participants: new Set(town.contributions.map((c) => c.playerKey)).size,
      dispatches: town.contributions.length,
      committed: committedByResource(town),
      activity,
      scoreFeed: town.scoreEvents
        .filter((event) => event.cycleId === town.cycle.id)
        .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))
        .slice(-12)
        .reverse()
        .map((event) => ({
          id: event.id,
          username: snapshot.players[event.playerKey]?.username ?? 'redditor',
          crew: snapshot.players[event.playerKey]?.crew ?? null,
          text: scoreEventLabel(event.kind, event.incidentTitle),
          kind: event.kind,
          points: event.points,
          at: event.at,
        })),
    },
    resolutionAt,
    unlimitedActions: isUnlimitedTestingTown(town),
    pool: {
      start: poolStartFor(town),
      reserve: reserveFor(poolStartFor(town)),
      share: shareFor(poolStartFor(town), identity ? poolRespondersFor(town, identity.playerKey) : undefined),
      responders: identity ? poolRespondersFor(town, identity.playerKey) : undefined,
      spentByMe: identity ? poolSpentBy(town, identity.playerKey) : { team: 0, kit: 0, generator: 0 },
    },
    environment: townEnvironmentAt(town, now.getTime()),
    simulationVersion: town.lastReport?.resolutionId ?? 'live',
  };
};

export { error as serviceError };
