import type {
  ActivityEntry,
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
  missionCapacityFor,
  needsResolution,
  playerView,
  resolveCycle,
} from '../shared/engine';
import type { EngineError } from '../shared/engine';
import type { GameRepository } from '../shared/repository';
import { FALLBACK_SCENARIO_ID, SCENARIO_BY_ID } from '../shared/scenarios';
import { getScenario } from '../shared/engine';
import { CHALLENGE_VERSION, dailyChallengeFor, scenarioForChallenge } from '../shared/daily';
import { createFleet } from '../shared/world/vehicles';
import { settleVehicles } from '../shared/world/dispatch';
import { CITY_GRAPH } from '../shared/world/road-graph';
import { townEnvironmentAt } from '../shared/world/environment';
import { isUnlimitedTestingTown } from '../shared/testing';
import { PRESENCE_TIMEOUT_MS } from '../shared/types';
import type {
  DispatchInput,
  OperationInput,
  GameSnapshot,
  PlayerRecord,
  PresenceEntry,
  TrustedIdentity,
  VoteInput,
} from '../shared/types';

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
      migrated.town.resources = { ...scenario.resources };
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

export const playerSummary = (
  snapshot: GameSnapshot,
  identity: TrustedIdentity | null,
): PlayerView => {
  const record: PlayerRecord | null = playerView(snapshot, identity);
  return {
    username: identity?.username ?? 'Guest',
    signedIn: identity !== null,
    score: record?.score ?? 0,
    dailyScore: record?.dailyScore ?? 0,
    dailyResolved: record?.dailyResolved ?? 0,
    dailyResponseMs: record?.dailyResponseMs ?? 0,
    shiftStartedAt: record?.shiftStartedAt ?? null,
    xp: record?.xp ?? 0,
    level: Math.max(1, Math.floor((record?.xp ?? 0) / 60) + 1),
    role: record?.role ?? 'Responder',
    actionPoints: record
      ? availableActionPoints(record, snapshot.town.cycle.id, snapshot.town)
      : 3,
    roleToolCycle: record?.roleToolCycle ?? null,
    flairAwarded: record?.flairAwarded ?? false,
    streak: record?.streak ?? 0,
    bestStreak: record?.bestStreak ?? 0,
    completed: record?.completed ?? 0,
    achievements: record?.achievements ?? [],
    history: record?.history ?? [],
  };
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
  })).map((incident) => ({
    ...incident,
    severity: town.missions.find((m) => m.incidentId === incident.id)?.runtimeSeverity ?? incident.severity,
  }));

  const ranked = Object.entries(snapshot.leaderboard)
    .map(([key, score]) => ({
      key,
      username: snapshot.players[key]?.username ?? 'redditor',
      score,
      resolved: snapshot.players[key]?.dailyResolved ?? 0,
      responseMs: snapshot.players[key]?.dailyResponseMs ?? 0,
    }))
    .sort((a, b) => b.score - a.score
      || b.resolved - a.resolved
      || a.responseMs - b.responseMs
      || a.username.localeCompare(b.username));
  const myRank = identity ? ranked.findIndex((entry) => entry.key === identity.playerKey) + 1 : 0;
  const leaderboard = ranked.slice(0, 10).map((entry) => ({
    username: entry.username,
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
    history: [...town.history],
    leaderboard,
    community: {
      participants: new Set(town.contributions.map((c) => c.playerKey)).size,
      dispatches: town.contributions.length,
      committed: committedByResource(town),
      activity,
    },
    resolutionAt,
    unlimitedActions: isUnlimitedTestingTown(town),
    environment: townEnvironmentAt(town, now.getTime()),
    simulationVersion: town.lastReport?.resolutionId ?? 'live',
  };
};

export { error as serviceError };
