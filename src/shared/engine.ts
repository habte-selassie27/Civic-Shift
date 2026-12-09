import {
  BASE_METRICS,
  CATEGORY_METRIC,
  DIRECTIVE_BONUS,
  INFRASTRUCTURE_BONUS,
  METRIC_MAX,
  METRIC_MIN,
  MILESTONES,
  MUNICIPAL_STANDBY_UNITS,
  RECOVERY_BONUS,
  RECOVERY_THRESHOLD,
} from './constants';
import { cycleIdFor, dayNumberFor, hashString, nextCycleId, selectScenario } from './daily';
import { UNLIMITED_ACTION_POINTS, isUnlimitedTestingTown } from './testing';
import { awardPlayer, newPlayer, pointsForOutcome } from './scoring';
import { liveFixesFor, liveScoresFor, scoreOvercommit, scoreWork } from './liveScore';
import { checkPoolSpend } from './poolRules';
import { activeCrewSizes, checkCrewJoin, crewTotals, crewWinner, type CrewId } from './crews';
import { addSeasonPoints } from './season';
import { SCENARIO_BY_ID } from './scenarios';
import { CHALLENGE_VERSION, dailyChallengeFor, scenarioForChallenge } from './daily';
import { CITY, DISTRICT_OBJECTIVES, initialCivilianState } from './city';
import { EVOLUTION_POOL, INCIDENT_OBJECTIVES } from './scenarios';
import { DEPOT, findRoute, routeDurationMs } from './routing';
import { createFleet } from './world/vehicles';
import { applyDispatchVehicle, cancelDispatchVehicle, settleVehicles } from './world/dispatch';
import { CITY_GRAPH } from './world/road-graph';
import {
  DAILY_ACTION_POINTS,
  doctrineMatches,
  missionUnitType,
  supportUnitType,
  roleActionPoints,
  roleCapacityBonus,
  roleForXp,
} from './types';
import type { CityUnit, ConstructionStage, Mission, OperationInput, ResourceType, Vehicle } from './types';
import type {
  Contribution,
  CycleState,
  DispatchDoctrine,
  DailyReport,
  DispatchInput,
  GameSnapshot,
  IncidentDefinition,
  IncidentOutcome,
  OutcomeGrade,
  PlayerRecord,
  ResourcePool,
  ScenarioDefinition,
  TownMetrics,
  TownState,
  TrustedIdentity,
  VoteInput,
} from './types';
import {
  MAX_CONTRIBUTION_HISTORY,
  SCHEMA_VERSION,
  SIMULATION_VERSION,
} from './types';

export type EngineError =
  | 'UNAUTHENTICATED'
  | 'CYCLE_NOT_FOUND'
  | 'CYCLE_CLOSED'
  | 'INCIDENT_NOT_FOUND'
  | 'INVALID_ACTION'
  | 'ACTION_LIMIT_REACHED'
  | 'INSUFFICIENT_RESOURCES'
  | 'INCIDENT_FULLY_COMMITTED'
  | 'DUPLICATE_ACTION'
  | 'ALREADY_VOTED'
  | 'STATE_CONFLICT'
  | 'INTERNAL_ERROR'
  | 'UNIT_UNAVAILABLE'
  | 'UNIT_INCOMPATIBLE'
  | 'NO_ROUTE'
  | 'NEED_EXCEEDED'
  | 'POOL_SHARE_USED'
  | 'RESERVE_PROTECTED'
  | 'CREW_FULL'
  | 'CREW_LOCKED'
  | 'RUSH_OVER'
  | 'RUSH_NOT_STARTED';

export const ERROR_MESSAGES: Record<EngineError, string> = {
  UNAUTHENTICATED: 'Sign in to Reddit to take today’s shift.',
  CYCLE_NOT_FOUND: 'That daily challenge is no longer available.',
  CYCLE_CLOSED: 'Today’s shift has closed. Check the daily report.',
  INCIDENT_NOT_FOUND: 'That incident is not part of today’s crisis.',
  INVALID_ACTION: 'That response does not match this incident.',
  ACTION_LIMIT_REACHED: 'You have no action points left today.',
  INSUFFICIENT_RESOURCES: 'The community has no units of that resource left.',
  INCIDENT_FULLY_COMMITTED: 'That incident already has enough crews assigned.',
  DUPLICATE_ACTION: 'That action has already been recorded.',
  ALREADY_VOTED: 'You have already voted on today’s directive.',
  STATE_CONFLICT: 'The city changed while you were deciding. Reload and try again.',
  INTERNAL_ERROR: 'Something went wrong. Please try again.',
  UNIT_UNAVAILABLE: 'No available unit of that type. The selected unit is already dispatched, returning, or disabled.',
  UNIT_INCOMPATIBLE: 'That unit is not compatible with this incident. Choose a matching unit type.',
  NO_ROUTE: 'No valid road route exists — a road or bridge is blocked. Clear the closure or choose another target.',
  NEED_EXCEEDED: 'That is more units than this incident still needs. Send fewer, so nothing is wasted.',
  POOL_SHARE_USED: 'You have used your fair share of that resource today: other responders are playing, so the pool is shared. Try the Daily Rush to fix the whole city solo.',
  RESERVE_PROTECTED: 'The last of that resource is held in reserve for High and Critical incidents.',
  CREW_FULL: 'That crew is full for now. Join a smaller crew to keep the competition fair.',
  CREW_LOCKED: 'You can change crew once a day, and only before you score. Your points today stay with your crew.',
  RUSH_OVER: 'Your Daily Rush time is up. Your result is recorded; a new rush opens tomorrow.',
  RUSH_NOT_STARTED: 'Start today’s Daily Rush first.',
};

export type EngineResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: EngineError };

const clone = <T>(value: T): T => structuredClone(value);

/** Spend from the shared pool; QA installs never go negative. */
const spendResource = (town: TownState, resource: ResourceType, amount: number): void => {
  const remaining = town.resources[resource] - amount;
  town.resources[resource] = isUnlimitedTestingTown(town) ? Math.max(0, remaining) : remaining;
};

const emptyResources = (): ResourcePool => ({ team: 0, kit: 0, generator: 0 });

/**
 * The shared pool always funds the day's required capacity, split by the
 * resource each incident needs. Responders are the limit, not an undersized
 * warehouse: one player can commit at most nine units a day (3 AP x 3 effort),
 * so a day whose demand exceeds that genuinely needs a group.
 */
export const cycleResourcesFor = (scenario: ScenarioDefinition): ResourcePool => {
  const required = emptyResources();
  for (const incident of scenario.incidents) required[incident.resource] += incident.demand;
  return {
    team: Math.max(scenario.resources.team, required.team),
    kit: Math.max(scenario.resources.kit, required.kit),
    generator: Math.max(scenario.resources.generator, required.generator),
  };
};

const emptyMetrics = (): TownMetrics => ({ ...BASE_METRICS });

/** Bumped when daily pool sizing changes; see the one-time top-up in service.ts. */
export const POOL_VERSION = 2;

/** The day's starting pool: enough for today's incidents if nothing is wasted. */
export const poolStartFor = (town: TownState): ResourcePool => {
  const scenario = getScenario(town);
  return scenario ? cycleResourcesFor(scenario) : { ...town.resources };
};

/** What a player has spent of each resource today. */
export const poolSpentBy = (town: TownState, playerKey: string): ResourcePool => {
  const spent = emptyResources();
  for (const contribution of town.contributions) {
    if (contribution.playerKey !== playerKey) continue;
    spent[contribution.resource] += contribution.poolSpend ?? unitsOf(contribution);
  }
  return spent;
};

/** People drawing on the shared pool today, counting this player even before their first send. */
export const poolRespondersFor = (town: TownState, playerKey: string): number => {
  const keys = new Set([playerKey]);
  for (const contribution of town.contributions) {
    if ((contribution.poolSpend ?? unitsOf(contribution)) > 0) keys.add(contribution.playerKey);
  }
  return keys.size;
};

/** Units an incident still needs after landed work and crews already on the way. */
export const outstandingNeedFor = (
  town: { readonly vehicles?: readonly Vehicle[] | undefined },
  incident: Pick<IncidentDefinition, 'id' | 'demand'>,
  mission: Mission | undefined,
): number => {
  if (!mission) return incident.demand;
  if (mission.completed) return 0;
  const pending = (town.vehicles ?? [])
    .filter((vehicle) => vehicle.incidentId === incident.id && (vehicle.phase === 'outbound' || vehicle.phase === 'working'))
    .reduce((sum, vehicle) => sum + Math.max(1, vehicle.units), 0);
  return Math.max(0, incident.demand - mission.workUnits - mission.repairUnits - pending);
};

/** High and Critical incidents, and any that hardened, may use the reserve. */
export const isPriorityIncident = (incident: Pick<IncidentDefinition, 'severity'>, mission: Mission | undefined): boolean =>
  incident.severity === 'high' || incident.severity === 'critical' || (mission?.evolution ?? 0) > 0;

/** Fair-use check for any spend from the shared pool (QA installs skip it). */
const guardPool = (
  town: TownState,
  playerKey: string,
  resource: ResourceType,
  amount: number,
  target: { readonly incident: IncidentDefinition; readonly mission: Mission | undefined; readonly dispatch: boolean } | null,
): EngineError | null => {
  if (isUnlimitedTestingTown(town)) return null;
  return checkPoolSpend({
    resource,
    amount,
    available: town.resources[resource],
    start: poolStartFor(town),
    // A Daily Rush is solo: the whole pool is yours, so no fair-share cap.
    spentByPlayer: town.rush ? 0 : poolSpentBy(town, playerKey)[resource],
    outstanding: target?.dispatch ? outstandingNeedFor(town, target.incident, target.mission) : null,
    priority: target ? isPriorityIncident(target.incident, target.mission) : false,
    responders: poolRespondersFor(town, playerKey),
  });
};

export const unitsOf = (contribution: Contribution): number =>
  contribution.units ?? 1;

export const doctrineOf = (contribution: Contribution): DispatchDoctrine =>
  contribution.doctrine ?? 'rescue';

export const committedFor = (town: TownState, incidentId: string): number =>
  town.contributions.reduce(
    (total, contribution) =>
      contribution.incidentId === incidentId && contribution.source !== 'operation'
        ? total + unitsOf(contribution)
        : total,
    0,
  );

export const committedByResource = (town: TownState): ResourcePool => {
  const totals = emptyResources();
  for (const contribution of town.contributions) {
    totals[contribution.resource] += contribution.poolSpend ?? unitsOf(contribution);
  }
  return totals;
};

/**
 * Operations are credited through the same ledger as legacy dispatches so that
 * points, streaks, history and participant counts all see them. They carry
 * `source: 'operation'` so they never add capacity twice: operation capacity is
 * already read from mission work units and arrived vehicles.
 */
const recordOperationContribution = (
  town: TownState,
  input: OperationInput,
  identity: TrustedIdentity,
  incident: IncidentDefinition | undefined,
  now: Date,
  units: number,
  poolSpend: number,
): void => {
  town.contributions.push({
    id: input.idempotencyKey,
    playerKey: identity.playerKey,
    username: identity.username,
    cycleId: town.cycle.id,
    incidentId: incident?.id ?? (input.missionId ?? ''),
    resource: (incident?.resource ?? (input.action === 'repair-road' || input.action === 'repair-building' ? 'kit' : 'team')) as ResourceType,
    units,
    poolSpend,
    source: 'operation',
    doctrine: input.doctrine,
    directiveId: '',
    createdAt: now.toISOString(),
    simulationVersion: SIMULATION_VERSION,
  });
  town.contributions = town.contributions.slice(-MAX_CONTRIBUTION_HISTORY);
  const mission = town.missions.find((item) => item.incidentId === incident?.id);
  if (mission && !mission.startedAt) {
    mission.startedAt = now.toISOString();
    mission.status = 'active';
  }
};

export const resourcesRemaining = (town: TownState): ResourcePool => ({ ...town.resources });

export const directiveTally = (town: TownState): Record<string, number> => ({ ...town.cycle.votes });

export const missionForIncident = (incident: IncidentDefinition): Mission => ({
  id: `mission-${incident.id}`,
  incidentId: incident.id,
  title: `${incident.title} Response`,
  stage: 'locate',
  condition: 'damaged',
  workUnits: 0,
  repairUnits: 0,
  evolution: 0,
  constructionStage: 'planning',
  objectives: [
    ...new Set([
      ...(incident.objectives ?? INCIDENT_OBJECTIVES[incident.category]),
      ...DISTRICT_OBJECTIVES[incident.district].slice(0, 2),
    ]),
  ].map((label, index) => ({
    id: `${incident.id}-obj-${index}`,
    label,
    completed: false,
  })),
  contributors: [],
  completed: false,
  startedAt: null,
  targetMs: (6 + incident.demand * 2) * 60_000,
  status: 'available',
});

export const createMissions = (scenario: ScenarioDefinition): Mission[] =>
  scenario.incidents.map(missionForIncident);

const ROAD_KEYS_ALL = new Set(CITY.roads.map((road) => `${road.x},${road.y}`));

/** Mark real damage: infrastructure incidents on road tiles close + damage the road. */
const buildingDestination = (_town: TownState, buildingId: string): { x: number; y: number } | undefined => {
  const building = CITY.buildings.find((b) => b.id === buildingId);
  return building ? { x: building.x, y: building.y } : undefined;
};

export const applyIncidentDamage = (town: TownState, scenario: ScenarioDefinition): void => {
  for (const incident of [...scenario.incidents, ...town.extraIncidents]) {
    if (incident.category !== 'infrastructure') continue;
    const key = `${incident.tile.x},${incident.tile.y}`;
    if (!ROAD_KEYS_ALL.has(key)) continue;
    const state = town.roadStates[key] ?? { health: 70, blocked: false };
    state.health = Math.min(state.health, 45);
    state.blocked = true;
    town.roadStates[key] = state;
    if (!town.roadClosures.includes(key)) town.roadClosures.push(key);
  }
};


export const createTown = (
  scope: string,
  now: Date,
): { readonly town: TownState; readonly scenario: ScenarioDefinition } => {
  const cycleId = cycleIdFor(now);
  const selection = selectScenario({ cycleId, dayNumber: 1, previousScenarioId: null });
  const cycle: CycleState = {
    id: cycleId,
    dayNumber: 1,
    scenarioId: selection.scenario.id,
    scenarioVersion: selection.scenario.version,
    status: 'open',
    openedAt: now.toISOString(),
    votes: {},
    voterKeys: [],
    voterChoices: {},
    resolvedAt: null,
    resolutionId: null,
    report: null,
  };
  const town: TownState = {
    schemaVersion: SCHEMA_VERSION,
    scope,
    installedOn: cycleId,
    cycle,
    challenge: null,
    metrics: emptyMetrics(),
    resources: cycleResourcesFor(selection.scenario),
    modifiers: [],
    milestones: [],
    consecutiveSuccessfulDays: 0,
    history: [],
    missions: createMissions(selection.scenario),
    units: [],
    vehicles: createFleet(CITY_GRAPH),
    roadClosures: [],
    buildingStates: {},
    evolutionLevel: 0,
    evolutionLog: [],
    extraIncidents: [],
    scoreEvents: [],
    poolVersion: POOL_VERSION,
    civilianState: initialCivilianState(),
    roadStates: {},
    lastReport: null,
    contributions: [],
    actionKeys: [],
    totalContributions: 0,
    updatedAt: now.toISOString(),
  };
  applyIncidentDamage(town, selection.scenario);
  return { town, scenario: selection.scenario };
};

/** Creates a production daily town with exactly ten shared incidents. */
export const createDailyTown = (
  scope: string,
  now: Date,
): { readonly town: TownState; readonly scenario: ScenarioDefinition } => {
  const cycleId = cycleIdFor(now);
  const selection = selectScenario({ cycleId, dayNumber: 1, previousScenarioId: null });
  const challenge = dailyChallengeFor(cycleId, CHALLENGE_VERSION);
  const challengeScenario = scenarioForChallenge(challenge, selection.scenario);
  const cycle: CycleState = {
    id: cycleId,
    dayNumber: 1,
    scenarioId: selection.scenario.id,
    scenarioVersion: challenge.version,
    status: 'open',
    openedAt: now.toISOString(),
    votes: {},
    voterKeys: [],
    voterChoices: {},
    resolvedAt: null,
    resolutionId: null,
    report: null,
  };
  const town: TownState = {
    schemaVersion: SCHEMA_VERSION,
    scope,
    installedOn: cycleId,
    cycle,
    challenge,
    metrics: emptyMetrics(),
    // Sized to today's ten incidents: enough to fix them all if nothing is wasted.
    resources: cycleResourcesFor(challengeScenario),
    modifiers: [],
    milestones: [],
    consecutiveSuccessfulDays: 0,
    history: [],
    missions: createMissions(challengeScenario),
    units: [],
    vehicles: createFleet(CITY_GRAPH),
    roadClosures: [],
    buildingStates: {},
    evolutionLevel: 0,
    evolutionLog: [],
    extraIncidents: [],
    scoreEvents: [],
    poolVersion: POOL_VERSION,
    civilianState: initialCivilianState(),
    roadStates: {},
    lastReport: null,
    contributions: [],
    actionKeys: [],
    totalContributions: 0,
    updatedAt: now.toISOString(),
  };
  applyIncidentDamage(town, challengeScenario);
  return { town, scenario: challengeScenario };
};

export const getScenario = (town: TownState): ScenarioDefinition | null => {
  if (town.challenge) return scenarioForChallenge(town.challenge, SCENARIO_BY_ID.get(town.cycle.scenarioId));
  return SCENARIO_BY_ID.get(town.cycle.scenarioId) ?? null;
};

/** Extra incidents (evolution + QA targets) are first-class operation targets. */
const incidentForId = (
  town: TownState,
  scenario: ScenarioDefinition,
  incidentId: string,
): IncidentDefinition | undefined =>
  scenario.incidents.find((item) => item.id === incidentId)
  ?? town.extraIncidents.find((item) => item.id === incidentId);

const hasIdempotencyKey = (town: TownState, key: string): boolean =>
  town.actionKeys.includes(key);

const quotaCap = (incident: IncidentDefinition): number => incident.demand + 2;

/** Validate a dispatch entirely from authoritative state. */
export const validateDispatch = (
  snapshot: GameSnapshot,
  input: DispatchInput,
  identity: TrustedIdentity | null,
  now: Date,
): EngineResult<ScenarioDefinition> => {
  if (identity === null) return { ok: false, error: 'UNAUTHENTICATED' };
  const { town } = snapshot;
  const unlimited = isUnlimitedTestingTown(town);
  if (town.cycle.id !== input.cycleId) return { ok: false, error: 'CYCLE_NOT_FOUND' };
  if (town.cycle.status !== 'open') return { ok: false, error: 'CYCLE_CLOSED' };
  const scenario = getScenario(town);
  if (!scenario) return { ok: false, error: 'CYCLE_NOT_FOUND' };
  let incident = scenario.incidents.find((i) => i.id === input.incidentId)
    ?? town.extraIncidents.find((i) => i.id === input.incidentId);
  if (!incident && unlimited) {
    // QA installs accept any incident id so stale selections after rollover
    // never block a test action.
    incident = {
      id: input.incidentId,
      title: 'QA target',
      summary: 'Testing target',
      description: 'Testing target',
      severity: 'moderate',
      category: 'infrastructure',
      district: 'civic',
      tile: { x: 10, y: 10 },
      resource: input.resource,
      demand: input.effort,
      partialThreshold: input.effort,
      consequence: 'Testing target',
      accessibleLabel: 'QA target',
    };
  }
  if (!incident) return { ok: false, error: 'INCIDENT_NOT_FOUND' };
  if (incident.resource !== input.resource) return { ok: false, error: 'INVALID_ACTION' };
  if (!Number.isInteger(input.effort) || input.effort < 1 || input.effort > 3) {
    return { ok: false, error: 'INVALID_ACTION' };
  }
  if (input.doctrine !== 'rescue' && input.doctrine !== 'fortify' && input.doctrine !== 'restore') {
    return { ok: false, error: 'INVALID_ACTION' };
  }
  if (hasIdempotencyKey(town, input.idempotencyKey)) {
    return { ok: false, error: 'DUPLICATE_ACTION' };
  }
  if (!unlimited && committedFor(town, incident.id) >= quotaCap(incident)) {
    return { ok: false, error: 'INCIDENT_FULLY_COMMITTED' };
  }
  const poolError = guardPool(town, identity.playerKey, input.resource, input.effort, {
    incident, mission: town.missions.find((item) => item.incidentId === incident.id), dispatch: false,
  });
  if (poolError) return { ok: false, error: poolError };
  // Ignore client clocks entirely; only server time can close a cycle.
  if (cycleIdFor(now) !== town.cycle.id) return { ok: false, error: 'CYCLE_CLOSED' };
  return { ok: true, value: scenario };
};

/** Starts a player's authoritative shift timer on their first action of the day. */
const startShift = (snapshot: GameSnapshot, identity: TrustedIdentity, now: Date): void => {
  const player = snapshot.players[identity.playerKey];
  if (!player) return;
  if (player.cycleIdForShift !== snapshot.town.cycle.id) {
    player.cycleIdForShift = snapshot.town.cycle.id;
    player.shiftStartedAt = now.toISOString();
    player.dailyScore = 0;
    player.dailyResolved = 0;
    player.dailyResponseMs = 0;
  }
};

const markMissionStarted = (town: TownState, incidentId: string, now: Date): void => {
  const mission = town.missions.find((item) => item.incidentId === incidentId);
  if (mission && !mission.startedAt) {
    mission.startedAt = now.toISOString();
    mission.status = 'active';
    mission.inProgress = true;
  }
};

export const applyDispatch = (
  snapshot: GameSnapshot,
  input: DispatchInput,
  identity: TrustedIdentity,
  now: Date,
): EngineResult<GameSnapshot> => {
  const validated = validateDispatch(snapshot, input, identity, now);
  if (!validated.ok) return validated;
  const next = clone(snapshot);
  startShift(next, identity, now);
  markMissionStarted(next.town, input.incidentId, now);
  const contribution: Contribution = {
    id: input.idempotencyKey,
    playerKey: identity.playerKey,
    username: identity.username,
    cycleId: next.town.cycle.id,
    incidentId: input.incidentId,
    resource: input.resource,
    units: input.effort,
    doctrine: input.doctrine,
    directiveId: '',
    createdAt: now.toISOString(),
    simulationVersion: SIMULATION_VERSION,
  };
  spendResource(next.town, input.resource, input.effort);
  next.town.contributions.push(contribution);
  next.town.contributions = next.town.contributions.slice(-MAX_CONTRIBUTION_HISTORY);
  // Attribute shared objective progress to the correct player.
  const mission = next.town.missions.find((item) => item.incidentId === input.incidentId);
  if (mission) {
    if (!mission.contributors.includes(identity.playerKey)) mission.contributors.push(identity.playerKey);
    mission.inProgress = true;
  }
  next.town.actionKeys.push(input.idempotencyKey);
  next.town.actionKeys = next.town.actionKeys.slice(-2000);
  next.town.updatedAt = now.toISOString();
  const existing = next.players[identity.playerKey];
  if (existing) {
    existing.username = identity.username;
  } else {
    next.players[identity.playerKey] = newPlayer(identity.playerKey, identity.username);
  }
  return { ok: true, value: next };
};

export const validateVote = (
  snapshot: GameSnapshot,
  input: VoteInput,
  identity: TrustedIdentity | null,
  now: Date,
): EngineResult<ScenarioDefinition> => {
  if (identity === null) return { ok: false, error: 'UNAUTHENTICATED' };
  const { town } = snapshot;
  if (town.cycle.id !== input.cycleId) return { ok: false, error: 'CYCLE_NOT_FOUND' };
  if (town.cycle.status !== 'open') return { ok: false, error: 'CYCLE_CLOSED' };
  const scenario = getScenario(town);
  if (!scenario) return { ok: false, error: 'CYCLE_NOT_FOUND' };
  if (!scenario.directives.some((d) => d.id === input.directiveId)) {
    return { ok: false, error: 'INVALID_ACTION' };
  }
  if (hasIdempotencyKey(town, input.idempotencyKey)) {
    return { ok: false, error: 'DUPLICATE_ACTION' };
  }
  if (cycleIdFor(now) !== town.cycle.id) return { ok: false, error: 'CYCLE_CLOSED' };
  return { ok: true, value: scenario };
};

/**
 * Join or switch crew. Balancing keeps crews close in size; a player may
 * change once a day and only before scoring, so points never move sides.
 * QA installs may switch freely for testing.
 */
export const applyCrewJoin = (
  snapshot: GameSnapshot,
  crew: CrewId,
  identity: TrustedIdentity,
  now: Date,
): EngineResult<GameSnapshot> => {
  const next = clone(snapshot);
  const cycleId = next.town.cycle.id;
  const player = next.players[identity.playerKey] ?? newPlayer(identity.playerKey, identity.username);
  const current = player.crew ?? null;
  if (current === crew) return { ok: true, value: next };
  if (!isUnlimitedTestingTown(next.town)) {
    const error = checkCrewJoin({
      crew,
      current,
      changedToday: player.crewChangedCycle === cycleId,
      scoredToday: (liveScoresFor(next.town).get(identity.playerKey) ?? 0) > 0,
      sizes: activeCrewSizes(Object.values(next.players), cycleId, identity.playerKey),
    });
    if (error) return { ok: false, error };
  }
  player.crew = crew;
  player.crewJoinedCycle = cycleId;
  player.crewChangedCycle = cycleId;
  player.username = identity.username;
  next.players[identity.playerKey] = player;
  next.town.updatedAt = now.toISOString();
  return { ok: true, value: next };
};

export const applyVote = (
  snapshot: GameSnapshot,
  input: VoteInput,
  identity: TrustedIdentity,
  now: Date,
): EngineResult<GameSnapshot> => {
  const validated = validateVote(snapshot, input, identity, now);
  if (!validated.ok) return validated;
  const next = clone(snapshot);
  // Votes can be changed freely: only the player's latest choice counts.
  const previous = next.town.cycle.voterChoices[identity.playerKey];
  if (previous) {
    next.town.cycle.votes[previous] = Math.max(0, (next.town.cycle.votes[previous] ?? 0) - 1);
  }
  const current = next.town.cycle.votes[input.directiveId] ?? 0;
  next.town.cycle.votes[input.directiveId] = current + 1;
  if (!next.town.cycle.voterKeys.includes(identity.playerKey)) {
    next.town.cycle.voterKeys.push(identity.playerKey);
  }
  next.town.cycle.voterChoices[identity.playerKey] = input.directiveId;
  next.town.actionKeys.push(input.idempotencyKey);
  next.town.actionKeys = next.town.actionKeys.slice(-2000);
  next.town.updatedAt = now.toISOString();
  const existingVoter = next.players[identity.playerKey];
  if (existingVoter) {
    existingVoter.username = identity.username;
  } else {
    next.players[identity.playerKey] = newPlayer(identity.playerKey, identity.username);
  }
  return { ok: true, value: next };
};

const BUILDING_BY_ID = new Map(CITY.buildings.map((building) => [building.id, building]));
const ROAD_KEYS = new Set(CITY.roads.map((road) => `${road.x},${road.y}`));

const clampMetric = (value: number): number =>
  Math.max(METRIC_MIN, Math.min(METRIC_MAX, value));

/** Capacity already landed: mission work plus crews that have arrived. */
export const missionCapacityFor = (
  town: TownState,
  incidentId: string,
  now: Date,
): number => {
  const mission = town.missions.find((item) => item.incidentId === incidentId);
  const work = (mission?.workUnits ?? 0) + (mission?.repairUnits ?? 0);
  const arrived = town.units
    .filter(
      (unit) =>
        unit.incidentId === incidentId &&
        Date.parse(unit.etaAt) <= now.getTime() &&
        unit.status !== 'done',
    )
    .reduce((total, unit) => total + unit.units, 0);
  return work + arrived;
};

/**
 * Capacity credited to an incident: mission work plus every crew committed to
 * it, including crews still travelling or working. Both the HUD and resolution
 * use this, so a crew dispatched before the shift closes counts even if it has
 * not landed yet. `missionCapacityFor` is the landed subset shown in the HUD.
 */
export const deployedCapacityFor = (town: TownState, incidentId: string): number => {
  const mission = town.missions.find((item) => item.incidentId === incidentId);
  const missionWork = (mission?.workUnits ?? 0) + (mission?.repairUnits ?? 0);
  const units = town.units
    .filter((unit) => unit.incidentId === incidentId && unit.status !== 'done')
    .reduce((total, unit) => total + unit.units, 0);
  const crews = (town.vehicles ?? [])
    .filter(
      (vehicle) =>
        vehicle.incidentId === incidentId &&
        (vehicle.phase === 'outbound' || vehicle.phase === 'working'),
    )
    .reduce((total, vehicle) => total + vehicle.units, 0);
  return missionWork + units + crews;
};

export const availableActionPoints = (
  player: PlayerRecord,
  cycleId: string,
  town?: TownState,
): number => {
  // QA installs and Daily Rush towns (a solo, timed race) have no AP budget.
  if (town && (isUnlimitedTestingTown(town) || town.rush)) return UNLIMITED_ACTION_POINTS;
  if (player.lastActionCycle !== cycleId) return roleActionPoints(player.role, cycleId, player.lastActionCycle);
  // Top up players who started today under a smaller daily budget.
  return player.actionPoints + Math.max(0, DAILY_ACTION_POINTS - (player.apGranted ?? 3));
};

/**
 * Neglect, not session length: an incident nobody has committed units to
 * hardens once per 20 minutes, capped at three. Engaging an incident stops its
 * clock, so a long, busy shift is never penalised for taking time.
 */
export const ESCALATION_INTERVAL_MS = 20 * 60_000;

const hasEngaged = (town: TownState, incidentId: string): boolean =>
  town.missions.some(
    (mission) =>
      mission.incidentId === incidentId && mission.workUnits + mission.repairUnits > 0,
  ) ||
  town.contributions.some((c) => c.incidentId === incidentId && unitsOf(c) > 0) ||
  town.units.some((unit) => unit.incidentId === incidentId) ||
  (town.vehicles ?? []).some(
    (vehicle) =>
      vehicle.incidentId === incidentId &&
      (vehicle.phase === 'outbound' || vehicle.phase === 'working'),
  );

export const incidentEscalationFor = (
  town: TownState,
  incidentId: string,
  now: Date,
): number => {
  if (town.cycle.status !== 'open') return 0;
  if (hasEngaged(town, incidentId)) return 0;
  const elapsed = Math.max(0, now.getTime() - Date.parse(town.cycle.openedAt));
  return Math.min(3, Math.floor(elapsed / ESCALATION_INTERVAL_MS));
};

/** Worst neglect level across today's incidents, for the HUD warning. */
export const escalationLevelFor = (town: TownState, now: Date): number => {
  if (town.cycle.status !== 'open') return 0;
  const incidentIds = [...new Set(town.missions.map((mission) => mission.incidentId))];
  return incidentIds.reduce(
    (worst, incidentId) => Math.max(worst, incidentEscalationFor(town, incidentId, now)),
    0,
  );
};

export const EVOLUTION_INTERVAL_MS = 10 * 60_000;

export const evolutionLevelFor = (cycle: CycleState, now: Date): number => {
  if (cycle.status !== 'open') return 0;
  const elapsed = Math.max(0, now.getTime() - Date.parse(cycle.openedAt));
  return Math.min(3, Math.floor(elapsed / EVOLUTION_INTERVAL_MS));
};

const EVOLUTION_IDS: ReadonlySet<string> = new Set(EVOLUTION_POOL.map((incident) => incident.id));

/** Secondary incidents an older build spawned that nobody has worked on yet. */
const strayEvolutionIncidents = (town: TownState): string[] =>
  town.extraIncidents
    .filter((incident) => EVOLUTION_IDS.has(incident.id))
    .filter((incident) => {
      const mission = town.missions.find((item) => item.incidentId === incident.id);
      return (mission?.workUnits ?? 0) === 0
        && (mission?.repairUnits ?? 0) === 0
        && !town.vehicles.some((vehicle) => vehicle.incidentId === incident.id)
        && !town.contributions.some((item) => item.incidentId === incident.id);
    })
    .map((incident) => incident.id);

/**
 * Deterministic mid-cycle evolution. Each new level hardens one unresolved
 * incident. It never adds incidents: a shift is exactly its ten incidents.
 */
export const evolveCity = (
  snapshot: GameSnapshot,
  now: Date,
): { readonly snapshot: GameSnapshot; readonly changed: boolean } => {
  const level = evolutionLevelFor(snapshot.town.cycle, now);
  const strays = strayEvolutionIncidents(snapshot.town);
  if (level <= snapshot.town.evolutionLevel && strays.length === 0) return { snapshot, changed: false };
  const next = clone(snapshot);
  const town = next.town;
  const log = [...town.evolutionLog];
  if (strays.length > 0) {
    town.extraIncidents = town.extraIncidents.filter((incident) => !strays.includes(incident.id));
    town.missions = town.missions.filter((mission) => !strays.includes(mission.incidentId));
  }

  for (let step = town.evolutionLevel + 1; step <= level; step += 1) {
    const unresolved = town.missions.filter(
      (mission) => !mission.completed && mission.workUnits < 4,
    );
    const target = unresolved[hashString(`${town.cycle.id}:evolve:${step}`) % Math.max(1, unresolved.length)];
    if (target) {
      target.evolution += 1;
      log.push(`Evolution ${step}: ${target.title} hardened (+1 required capacity).`);
    }
  }

  town.evolutionLevel = Math.max(town.evolutionLevel, level);
  town.evolutionLog = log.slice(-12);
  town.updatedAt = now.toISOString();
  return { snapshot: next, changed: true };
};

export const validateOperation = (
  snapshot: GameSnapshot,
  input: OperationInput,
  identity: TrustedIdentity | null,
  now: Date,
): EngineResult<ScenarioDefinition> => {
  if (!identity) return { ok: false, error: 'UNAUTHENTICATED' };
  const { town } = snapshot;
  if (town.cycle.id !== input.cycleId) return { ok: false, error: 'CYCLE_NOT_FOUND' };
  if (town.cycle.status !== 'open' || cycleIdFor(now) !== town.cycle.id) {
    return { ok: false, error: 'CYCLE_CLOSED' };
  }
  // A Daily Rush town belongs to one player and closes when its time is up.
  if (town.rush) {
    if (town.rush.playerKey !== identity.playerKey) return { ok: false, error: 'UNAUTHENTICATED' };
    if (now.getTime() >= Date.parse(town.rush.endsAt)) return { ok: false, error: 'RUSH_OVER' };
  }
  const scenario = getScenario(town);
  if (!scenario) return { ok: false, error: 'CYCLE_NOT_FOUND' };
  if (hasIdempotencyKey(town, input.idempotencyKey)) {
    return { ok: false, error: 'DUPLICATE_ACTION' };
  }
  const player = snapshot.players[identity.playerKey];
  const unlimited = isUnlimitedTestingTown(town);
  if (!unlimited && availableActionPoints(player ?? newPlayer(identity.playerKey, identity.username), town.cycle.id, town) < 1) {
    return { ok: false, error: 'ACTION_LIMIT_REACHED' };
  }

  if (input.action === 'role-tool') {
    const role = player?.role ?? 'Responder';
    if (!unlimited && player?.roleToolCycle === town.cycle.id) {
      return { ok: false, error: 'ACTION_LIMIT_REACHED' };
    }
    if (!unlimited && role !== 'Logistics Coordinator' && role !== 'Emergency Commander') {
      if (!town.missions.find((item) => item.id === input.missionId)) {
        return { ok: false, error: 'INCIDENT_NOT_FOUND' };
      }
    }
    return { ok: true, value: scenario };
  }

  if (
    input.action === 'close-road' ||
    input.action === 'open-road' ||
    input.action === 'repair-road'
  ) {
    if (input.roadKey === undefined || !ROAD_KEYS.has(input.roadKey)) {
      return { ok: false, error: 'INVALID_ACTION' };
    }
    const state = town.roadStates[input.roadKey];
    if (input.action === 'open-road' && !state?.blocked) return { ok: false, error: 'INVALID_ACTION' };
    if (input.action === 'close-road' && state?.blocked) return { ok: false, error: 'INVALID_ACTION' };
    if (input.action === 'repair-road') {
      const poolError = guardPool(town, identity.playerKey, 'kit', 1, null);
      if (poolError) return { ok: false, error: poolError };
    }
    return { ok: true, value: scenario };
  }

  if (input.action === 'evacuate') {
    if (input.buildingId === undefined) return { ok: false, error: 'INVALID_ACTION' };
    if (!BUILDING_BY_ID.get(input.buildingId)) return { ok: false, error: 'INCIDENT_NOT_FOUND' };
    return { ok: true, value: scenario };
  }

  if (input.action === 'survey' || input.action === 'repair-building') {
    if (input.buildingId === undefined) return { ok: false, error: 'INVALID_ACTION' };
    const building = BUILDING_BY_ID.get(input.buildingId);
    if (!building) return { ok: false, error: 'INCIDENT_NOT_FOUND' };
    if (input.action === 'repair-building') {
      const poolError = guardPool(town, identity.playerKey, 'kit', 1, null);
      if (poolError) return { ok: false, error: poolError };
      if (!town.buildingStates[building.id]?.surveyed) {
        return { ok: false, error: 'INVALID_ACTION' };
      }
    }
    return { ok: true, value: scenario };
  }

  if (input.action === 'cancel-assignment') {
    if (input.vehicleId === undefined) return { ok: false, error: 'INVALID_ACTION' };
    return { ok: true, value: scenario };
  }

  const mission = town.missions.find((item) => item.id === input.missionId);
  if (!mission) return { ok: false, error: 'INCIDENT_NOT_FOUND' };
  const incident = incidentForId(town, scenario, mission.incidentId);
  if (!incident) return { ok: false, error: 'INCIDENT_NOT_FOUND' };

  if (!unlimited && input.action === 'inspect' && mission.stage !== 'locate') {
    return { ok: false, error: 'INVALID_ACTION' };
  }
  const isVehicleAction = input.action === 'deploy' || input.action === 'rescue' || input.action === 'fortify' || input.action === 'restore';
  if (input.action === 'deploy' || input.action === 'rescue' || input.action === 'fortify' || input.action === 'restore') {
    if (!unlimited && input.action === 'deploy' && mission.stage !== 'deploy') return { ok: false, error: 'INVALID_ACTION' };
    // Support operations are carried out by a real crew; there is no remote fix.
    if (input.action !== 'deploy' && input.vehicleId === undefined) return { ok: false, error: 'UNIT_UNAVAILABLE' };
    if (!Number.isInteger(input.effort) || input.effort < 1 || input.effort > 3) {
      return { ok: false, error: 'INVALID_ACTION' };
    }
    // Every dispatch path draws from the same shared pool, fairly.
    const poolError = guardPool(town, identity.playerKey, incident.resource, input.effort, { incident, mission, dispatch: true });
    if (poolError) return { ok: false, error: poolError };
  }
  void isVehicleAction;
  // Work needs your own legacy unit or any fleet crew; repair accepts anyone's.
  const arrived = crewOnScene(
    town,
    mission.id,
    mission.incidentId,
    now.getTime(),
    input.action === 'repair' ? undefined : identity.playerKey,
  );
  if (input.action === 'work' || input.action === 'repair') {
    // Every mode, QA included: no crew on scene, no fix.
    if (!arrived) return { ok: false, error: 'INVALID_ACTION' };
  }
  if (!unlimited && input.action === 'work' && mission.stage !== 'stabilize') {
    return { ok: false, error: 'INVALID_ACTION' };
  }
  if (!unlimited && input.action === 'repair') {
    if (mission.stage !== 'repair') return { ok: false, error: 'INVALID_ACTION' };
    const poolError = guardPool(town, identity.playerKey, 'kit', 1, { incident, mission, dispatch: false });
    if (poolError) return { ok: false, error: poolError };
  }
  // QA still skips stage order and repair-kit cost so the chain can be
  // exercised quickly, but never the crew-on-scene requirement.
  return { ok: true, value: scenario };
};

/**
 * Is a crew physically at this incident? Counts legacy units that have
 * arrived and fleet vehicles that have reached the scene (working, or past
 * their arrival time but not yet settled). Work and repair need one in every
 * mode: fixes come from crews on scene, never from a button alone.
 */
export const crewOnScene = (
  town: { readonly units: readonly CityUnit[]; readonly vehicles?: readonly Vehicle[] | undefined },
  missionId: string,
  incidentId: string,
  nowMs: number,
  ownerKey?: string,
): boolean =>
  town.units.some(
    (unit) =>
      unit.missionId === missionId &&
      (ownerKey === undefined || unit.ownerKey === ownerKey) &&
      Date.parse(unit.etaAt) <= nowMs,
  ) ||
  (town.vehicles ?? []).some((vehicle) => {
    if (vehicle.assignedMission !== missionId && vehicle.incidentId !== incidentId) return false;
    if (vehicle.phase === 'working') return true;
    if (vehicle.phase !== 'outbound' || !vehicle.departedAt) return false;
    return Date.parse(vehicle.departedAt) + vehicle.travelDurationMs <= nowMs;
  });

export const applyOperation = (
  snapshot: GameSnapshot,
  input: OperationInput,
  identity: TrustedIdentity,
  now: Date,
): EngineResult<GameSnapshot> => {
  const next = clone(snapshot);
  const unlimited = isUnlimitedTestingTown(next.town);
  // Advance any in-flight vehicles deterministically to `now` before validating/applying.
  const scenarioPreview = getScenario(next.town);
  if (scenarioPreview) settleVehicles(next.town, scenarioPreview, now.getTime(), CITY_GRAPH);
  const validated = validateOperation(next, input, identity, now);
  if (!validated.ok) return validated;
  startShift(next, identity, now);
  const scenario = validated.value;
  const mission = next.town.missions.find((item) => item.id === input.missionId);
  const incident = mission
    ? incidentForId(next.town, scenario, mission.incidentId)
    : undefined;

  const playerKey = identity.playerKey;
  const existing = next.players[playerKey];
  const player = existing ?? newPlayer(playerKey, identity.username);
  const points = availableActionPoints(player, next.town.cycle.id, next.town);
  player.actionPoints = unlimited ? UNLIMITED_ACTION_POINTS : points - 1;
  player.apGranted = DAILY_ACTION_POINTS;
  player.lastActionCycle = next.town.cycle.id;
  player.xp += input.action === 'work' || input.action === 'repair' ? 12 : 6;
  player.role = roleForXp(player.xp);
  player.username = identity.username;
  next.players[playerKey] = player;

  if (input.action === 'role-tool') {
    const role = player.role;
    const capacityBefore = mission ? mission.workUnits + mission.repairUnits : 0;
    if (role === 'Logistics Coordinator') {
      next.town.resources.team += 1;
      next.town.resources.kit += 1;
      next.town.resources.generator += 1;
    } else if (role === 'Emergency Commander' || (unlimited && !mission)) {
      // QA: with no selected mission, apply the role tool citywide so testing
      // produces a visible consequence instead of "incident not found".
      for (const item of next.town.missions) item.workUnits += 1;
    } else if (mission && incident) {
      if (role === 'Medic' && incident.category === 'medical') mission.workUnits += 2;
      else if (role === 'Engineer' && mission.stage === 'repair') mission.repairUnits += 2;
      else if (role === 'Rescue Specialist' && ['flood', 'fire', 'shelter'].includes(incident.category)) {
        mission.workUnits += 2;
      } else {
        mission.workUnits += 1;
      }
    }
    player.roleToolCycle = next.town.cycle.id;
    player.xp += 10;
    player.role = roleForXp(player.xp);
    next.players[playerKey] = player;
    if (mission && incident) {
      const gained = Math.max(0, mission.workUnits + mission.repairUnits - capacityBefore);
      recordOperationContribution(next.town, input, identity, incident, now, gained, 0);
    }
    next.town.actionKeys.push(input.idempotencyKey);
    next.town.updatedAt = now.toISOString();
    return { ok: true, value: next };
  }

  const markObjective = (index: number) => {
    const objective = mission?.objectives[index];
    if (objective) objective.completed = true;
  };

  if (input.action === 'cancel-assignment') {
    if (input.vehicleId === undefined) return { ok: false, error: 'INVALID_ACTION' };
    const result = cancelDispatchVehicle(next.town, input.vehicleId, now.getTime(), CITY_GRAPH);
    if (!result.ok) return { ok: false, error: 'UNIT_UNAVAILABLE' };
    recordOperationContribution(next.town, input, identity, undefined, now, 0, 0);
    next.town.actionKeys.push(input.idempotencyKey);
    next.town.updatedAt = now.toISOString();
    return { ok: true, value: next };
  }

  if (
    input.action === 'close-road' ||
    input.action === 'open-road' ||
    input.action === 'repair-road'
  ) {
    const roadKey = input.roadKey!;
    const state = next.town.roadStates[roadKey] ?? { health: 70, blocked: false };
    if (input.action === 'close-road') {
      state.blocked = true;
      if (!next.town.roadClosures.includes(roadKey)) next.town.roadClosures.push(roadKey);
    } else if (input.action === 'open-road') {
      state.blocked = false;
      next.town.roadClosures = next.town.roadClosures.filter((key) => key !== roadKey);
    } else {
      spendResource(next.town, 'kit', 1);
      state.health = 100;
      state.blocked = false;
      next.town.roadClosures = next.town.roadClosures.filter((key) => key !== roadKey);
    }
    next.town.roadStates[roadKey] = state;
    recordOperationContribution(next.town, input, identity, undefined, now, 0, input.action === 'repair-road' ? 1 : 0);
    next.town.actionKeys.push(input.idempotencyKey);
    next.town.updatedAt = now.toISOString();
    return { ok: true, value: next };
  }

  if (input.action === 'evacuate') {
    const buildingId = input.buildingId!;
    const building = BUILDING_BY_ID.get(buildingId)!;
    const civilians = next.town.civilianState[building.district];
    if (civilians) {
      const moved = Math.min(civilians.atRisk, 4);
      next.town.civilianState[building.district] = {
        ...civilians,
        atRisk: civilians.atRisk - moved,
        evacuated: civilians.evacuated + moved,
        safety: Math.min(100, civilians.safety + 3),
      };
    }
    markObjective(2);
    recordOperationContribution(next.town, input, identity, undefined, now, 0, 0);
    next.town.actionKeys.push(input.idempotencyKey);
    next.town.updatedAt = now.toISOString();
    return { ok: true, value: next };
  }

  if (input.action === 'survey' || input.action === 'repair-building') {
    const buildingId = input.buildingId!;
    const building = BUILDING_BY_ID.get(buildingId)!;
    const LADDER: ConstructionStage[] = [
      'planning',
      'preparation',
      'work-started',
      'construction',
      'inspection',
      'completed',
    ];
    const current = next.town.buildingStates[buildingId] ?? {
      health: building.health,
      condition: 'damaged' as const,
      surveyed: false,
      constructionStage: 'planning' as ConstructionStage,
    };
    if (input.action === 'survey') {
      next.town.buildingStates[buildingId] = { ...current, surveyed: true };
      markObjective(0);
    } else {
      spendResource(next.town, 'kit', 1);
      const index = Math.min(LADDER.length - 1, LADDER.indexOf(current.constructionStage ?? 'planning') + 1);
      const stage = LADDER[index]!;
      const health = Math.min(100, current.health + (stage === 'completed' ? 40 : 12));
      next.town.buildingStates[buildingId] = {
        health,
        condition: stage === 'completed' ? 'restored' : 'worksite',
        surveyed: true,
        constructionStage: stage,
      };
      markObjective(Math.min(index + 1, 4));
      if (stage === 'completed') {
        const linked = next.town.missions.find((item) => item.incidentId === buildingId);
        if (linked) {
          linked.condition = 'restored';
          linked.constructionStage = 'completed';
        }
      }
    }
    recordOperationContribution(next.town, input, identity, undefined, now, 0, input.action === 'repair-building' ? 1 : 0);
    next.town.actionKeys.push(input.idempotencyKey);
    next.town.updatedAt = now.toISOString();
    return { ok: true, value: next };
  }

  if (!mission || !incident) return { ok: false, error: 'INCIDENT_NOT_FOUND' };

  /** Capacity credited to the player for this action (scoring weight). */
  let creditedUnits = 0;
  /** Units actually taken from the shared pool by this action. */
  let creditedPoolSpend = 0;

  // Live credit for direct on-scene work is measured against this.
  const progressBefore = mission.workUnits + mission.repairUnits;
  const wasCompleted = mission.completed;
  // What the incident still needed before this action: the same figure the
  // shared-pool rule (NEED_EXCEEDED) checks, so role bonuses are never charged.
  const capacityBefore = deployedCapacityFor(next.town, incident.id);
  const needBefore = outstandingNeedFor(next.town, incident, mission);
  if (input.action === 'inspect') {
    markObjective(0);
    mission.stage = 'deploy';
  } else if (input.action === 'deploy' && input.vehicleId !== undefined) {
    // Full vehicle dispatch: validate unit + route, create operation, start movement.
    const requiredType = missionUnitType(incident.category);
    const validation = applyDispatchVehicle(
      next.town,
      scenario,
      {
        vehicleId: input.vehicleId,
        missionId: mission.id,
        incidentId: incident.id,
        requiredType,
        action: 'repair' ,
        doctrine: input.doctrine,
        operationId: `op-${input.idempotencyKey}`.slice(0, 64),
        ownerKey: playerKey,
        nowMs: now.getTime(),
        units: input.effort + (player.role === 'Logistics Coordinator' ? 1 : 0),
      },
      CITY_GRAPH,
    );
    if (!validation.ok) {
      const code: EngineError =
        validation.error === 'UNIT_INCOMPATIBLE' ? 'UNIT_INCOMPATIBLE'
          : validation.error === 'NO_ROUTE' ? 'NO_ROUTE'
            : 'UNIT_UNAVAILABLE';
      return { ok: false, error: code };
    }
    // Consume shared community resources for the operation.
    spendResource(next.town, incident.resource, input.effort);
    creditedUnits = input.effort + (player.role === 'Logistics Coordinator' ? 1 : 0);
    creditedPoolSpend = input.effort;
    markObjective(1);
    // settle immediately so already-elapsed time is reflected
    settleVehicles(next.town, scenario, now.getTime(), CITY_GRAPH);
  } else if (input.action === 'deploy') {
    const route = findRoute(DEPOT, incident.tile, new Set(next.town.roadClosures));
    const startedAt = now.toISOString();
    const logisticsBonus = player.role === 'Logistics Coordinator' ? 1 : 0;
    const unit: CityUnit = {
      id: `unit-${input.idempotencyKey}`.slice(0, 64),
      type: missionUnitType(incident.category),
      missionId: mission.id,
      incidentId: incident.id,
      ownerKey: playerKey,
      route,
      startedAt,
      etaAt: new Date(now.getTime() + routeDurationMs(route)).toISOString(),
      status: 'en-route',
      units: input.effort + logisticsBonus,
      doctrine: input.doctrine,
    };
    next.town.units.push(unit);
    spendResource(next.town, incident.resource, input.effort);
    creditedUnits = input.effort + logisticsBonus;
    creditedPoolSpend = input.effort;
    markObjective(1);
    mission.stage = 'stabilize';
  } else if (input.action === 'rescue' || input.action === 'fortify' || input.action === 'restore') {
    // Named Phase-E operations: dispatch an appropriate available vehicle when one
    // is named; otherwise apply the consequence directly (still requires a real target).
    const action = input.action;
    // Support dispatches cost resources exactly like `deploy` does.
    spendResource(next.town, incident.resource, input.effort);
    creditedUnits = input.effort;
    creditedPoolSpend = input.effort;
    if (input.vehicleId !== undefined) {
      const requiredType = supportUnitType(action, incident.category);
      const validation = applyDispatchVehicle(
        next.town, scenario,
        { vehicleId: input.vehicleId, missionId: mission.id, incidentId: incident.id, requiredType, action, doctrine: input.doctrine, operationId: `op-${input.idempotencyKey}`.slice(0, 64), ownerKey: playerKey, nowMs: now.getTime(), units: input.effort, targetKey: input.buildingId ?? input.roadKey, ...(input.buildingId !== undefined ? { destination: buildingDestination(next.town, input.buildingId) } : {}) },
        CITY_GRAPH,
      );
      if (!validation.ok) {
        const code: EngineError = validation.error === 'UNIT_INCOMPATIBLE' ? 'UNIT_INCOMPATIBLE' : validation.error === 'NO_ROUTE' ? 'NO_ROUTE' : 'UNIT_UNAVAILABLE';
        return { ok: false, error: code };
      }
      settleVehicles(next.town, scenario, now.getTime(), CITY_GRAPH);
    }
  } else if (input.action === 'work') {
    markObjective(2);
    const workGain = input.effort + roleCapacityBonus(player.role, incident.category);
    mission.workUnits += workGain;
    creditedUnits = workGain;
    if (mission.workUnits >= incident.partialThreshold && mission.stage === 'stabilize') {
      mission.stage = 'repair';
      mission.condition = 'worksite';
    }
  } else {
    markObjective(3);
    const repairBonus = player.role === 'Engineer' ? 1 : 0;
    mission.repairUnits += input.effort + repairBonus;
    spendResource(next.town, 'kit', 1);
    creditedUnits = input.effort + repairBonus;
    creditedPoolSpend = 1;
    const required = Math.max(1, incident.demand - incident.partialThreshold);
    if (mission.repairUnits >= required) {
      mission.condition = 'restored';
      mission.stage = 'stabilize';
      mission.completed = true;
    }
  }

  recordOperationContribution(
    next.town,
    input,
    identity,
    incident,
    now,
    creditedUnits,
    creditedPoolSpend,
  );
  if (!mission.contributors.includes(playerKey)) mission.contributors.push(playerKey);
  if (mission.workUnits + mission.repairUnits >= incident.demand) mission.completed = true;
  if (input.action === 'work' || input.action === 'repair') {
    scoreWork(next.town, playerKey, incident, mission, progressBefore, wasCompleted, `op:${input.idempotencyKey}`, now.getTime());
  }
  // Sending crews beyond what the incident still needs costs the sender.
  if (input.action === 'deploy' || input.action === 'rescue' || input.action === 'fortify' || input.action === 'restore') {
    // Normal installs already refuse such sends; QA installs allow them, so they pay here.
    const sentCrew = deployedCapacityFor(next.town, incident.id) > capacityBefore;
    if (sentCrew) scoreOvercommit(next.town, playerKey, incident, input.effort - needBefore, `op:${input.idempotencyKey}`, now.getTime());
  }
  if (mission.completed) mission.status = 'resolved';
  else if (mission.workUnits >= incident.partialThreshold) mission.status = 'contained';
  else if (mission.startedAt) mission.status = 'active';
  next.town.actionKeys.push(input.idempotencyKey);
  next.town.actionKeys = next.town.actionKeys.slice(-2000);
  next.town.updatedAt = now.toISOString();
  return { ok: true, value: next };
};

const directiveWinnerId = (town: TownState, scenario: ScenarioDefinition): string | null => {
  const entries = Object.entries(town.cycle.votes);
  if (entries.length === 0) return null;
  const sorted = entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const top = sorted[0];
  if (!top || top[1] <= 0) return null;
  return scenario.directives.some((d) => d.id === top[0]) ? top[0] : null;
};

const weatherModifier = (
  scenario: ScenarioDefinition,
  incident: IncidentDefinition,
): number => {
  if (scenario.weather === 'storm') return -1;
  if (scenario.weather === 'rain' && incident.category === 'flood') return -1;
  if (scenario.weather === 'heat' && (incident.category === 'medical' || incident.category === 'shelter')) {
    return -1;
  }
  return 0;
};

const gradeFor = (effective: number, incident: IncidentDefinition): OutcomeGrade => {
  if (effective >= incident.demand) return 'full';
  if (effective >= incident.partialThreshold) return 'partial';
  return 'unresolved';
};

const metricDelta = (grade: OutcomeGrade): number => {
  if (grade === 'full') return 3;
  if (grade === 'partial') return 1;
  return -4;
};

export type ResolutionResult = {
  readonly snapshot: GameSnapshot;
  readonly report: DailyReport;
  readonly alreadyResolved: boolean;
};

/**
 * Pure, deterministic, idempotent resolution. The same snapshot and server time
 * always produce the same report. Repeated calls return the persisted report.
 */
export const resolveCycle = (
  snapshot: GameSnapshot,
  now: Date,
): EngineResult<ResolutionResult> => {
  const { town } = snapshot;
  const scenario = getScenario(town);
  if (!scenario) return { ok: false, error: 'CYCLE_NOT_FOUND' };
  // A resolved cycle's report is carried on the freshly opened cycle so that
  // repeated cron deliveries can never apply the same consequences twice.
  if (town.cycle.status === 'resolved' || town.cycle.resolutionId !== null) {
    const report = town.cycle.report;
    if (!report) return { ok: false, error: 'CYCLE_CLOSED' };
    return {
      ok: true,
      value: { snapshot: clone(snapshot), report, alreadyResolved: true },
    };
  }
  if (town.cycle.status !== 'open') return { ok: false, error: 'CYCLE_CLOSED' };

  const next = clone(snapshot);
  const before: TownMetrics = { ...next.town.metrics };
  const winnerId = directiveWinnerId(next.town, scenario);
  const winner = scenario.directives.find((d) => d.id === winnerId);
  const outcomes: IncidentOutcome[] = [];
  const chains: string[] = [];
  const gradeById = new Map<string, OutcomeGrade>();
  const pointsByPlayer = new Map<string, number>();

  for (const incident of [...scenario.incidents, ...next.town.extraIncidents]) {
    const mission = next.town.missions.find((item) => item.incidentId === incident.id);
    const committed =
      committedFor(next.town, incident.id) + deployedCapacityFor(next.town, incident.id);
    let effective = committed + MUNICIPAL_STANDBY_UNITS;
    if (mission?.evolution) {
      effective -= mission.evolution;
      chains.push(`Evolution level ${mission.evolution} reduced ${incident.title} by ${mission.evolution}.`);
    }
    const escalation = incidentEscalationFor(next.town, incident.id, now);
    if (escalation > 0 && !mission?.completed) {
      effective -= escalation;
      chains.push(`No responder engaged ${incident.title}; it hardened by ${escalation}.`);
    }
    const directiveMatched = winner?.categories.includes(incident.category) ?? false;
    if (directiveMatched) {
      effective += DIRECTIVE_BONUS;
      chains.push(`${winner?.label ?? 'Community directive'} added +${DIRECTIVE_BONUS} to ${incident.title}.`);
    }
    if (incident.requires !== undefined && gradeById.get(incident.requires) === 'full') {
      effective += INFRASTRUCTURE_BONUS;
      const prerequisite = incidentForId(next.town, scenario, incident.requires);
      chains.push(`Stabilizing ${prerequisite?.title ?? 'the prerequisite'} opened a route for ${incident.title} (+${INFRASTRUCTURE_BONUS}).`);
    }
    if (next.town.modifiers.includes('unstable-grid') && incident.resource === 'generator') {
      effective -= 1;
      chains.push(`The unstable grid reduced ${incident.title} by 1.`);
    }
    if (next.town.modifiers.includes('water-watch') && incident.category === 'water') {
      effective -= 1;
      chains.push(`Water watch reduced ${incident.title} by 1.`);
    }
    if (next.town.modifiers.includes('momentum')) {
      effective += 1;
      chains.push(`Yesterday's momentum added +1 to ${incident.title}.`);
    }
    const weather = weatherModifier(scenario, incident);
    if (weather !== 0) {
      effective += weather;
      chains.push(`${scenario.weather} conditions changed ${incident.title} by ${weather}.`);
    }

    const supports = next.town.contributions.filter((c) => c.incidentId === incident.id);
    // Doctrine rewards commitment: a zero-unit inspect must not grant it.
    const matchingDoctrine = supports.find(
      (support) =>
        unitsOf(support) > 0 && doctrineMatches(doctrineOf(support), incident.category),
    );
    if (matchingDoctrine) {
      effective += 1;
      chains.push(`A matching ${doctrineOf(matchingDoctrine)} doctrine added +1 to ${incident.title}.`);
    }

    effective = Math.max(0, effective);
    const grade = gradeFor(effective, incident);
    gradeById.set(incident.id, grade);

    const delta = metricDelta(grade);
    const metricKey = CATEGORY_METRIC[incident.category];
    next.town.metrics[metricKey] = clampMetric(next.town.metrics[metricKey] + delta);
    next.town.metrics.wellbeing = clampMetric(
      next.town.metrics.wellbeing + (grade === 'full' ? 2 : grade === 'partial' ? 1 : -3),
    );
    if (grade === 'full') {
      chains.push(`${incident.title} stabilized: ${incident.consequence}`);
    } else if (grade === 'partial') {
      chains.push(`${incident.title} was contained but not fully stabilized.`);
    } else {
      chains.push(`${incident.title} remains open and carries into tomorrow.`);
    }

    const points = pointsForOutcome(grade, incident.severity, directiveMatched);
    for (const support of supports) {
      pointsByPlayer.set(
        support.playerKey,
        (pointsByPlayer.get(support.playerKey) ?? 0) + points * unitsOf(support),
      );
    }
    outcomes.push({
      incidentId: incident.id,
      title: incident.title,
      grade,
      committed,
      effective,
      demand: incident.demand,
      reason:
        grade === 'full'
          ? 'Community capacity met the full requirement.'
          : grade === 'partial'
            ? 'Community capacity met the partial requirement.'
            : 'Community capacity fell below the partial requirement.',
      pointsAwarded: points,
    });
  }

  if (outcomes.some((o) => o.grade === 'full')) {
    next.town.milestones = [...new Set([...next.town.milestones, MILESTONES.FIRST_RESOLUTION])];
    next.town.consecutiveSuccessfulDays += 1;
  } else {
    next.town.consecutiveSuccessfulDays = 0;
  }
  if (outcomes.every((o) => o.grade === 'full')) {
    next.town.milestones = [...new Set([...next.town.milestones, MILESTONES.ALL_DISTRICTS])];
  }
  next.town.totalContributions += next.town.contributions.length;
  if (next.town.totalContributions >= 10) {
    next.town.milestones = [...new Set([...next.town.milestones, MILESTONES.TEN_INTERVENTIONS])];
  }
  if (next.town.totalContributions >= 100) {
    next.town.milestones = [...new Set([...next.town.milestones, MILESTONES.HUNDRED_INTERVENTIONS])];
  }
  if (next.town.consecutiveSuccessfulDays >= 7) {
    next.town.milestones = [...new Set([...next.town.milestones, MILESTONES.WEEK_OF_CARE])];
  }

  // Safety valve: a run of bad days must never become an unwinnable spiral.
  if (Object.values(next.town.metrics).some((value) => value < RECOVERY_THRESHOLD)) {
    for (const key of Object.keys(next.town.metrics) as (keyof TownMetrics)[]) {
      next.town.metrics[key] = clampMetric(next.town.metrics[key] + RECOVERY_BONUS);
    }
    chains.push(`Mutual aid added +${RECOVERY_BONUS} to every city metric after a hard day.`);
  }

  const unresolvedCategories = scenario.incidents
    .filter((i) => gradeById.get(i.id) === 'unresolved')
    .map((i) => i.category);
  const modifiers: string[] = [];
  if (unresolvedCategories.includes('power') || unresolvedCategories.includes('comms')) {
    modifiers.push('unstable-grid');
  }
  if (unresolvedCategories.includes('water')) modifiers.push('water-watch');
  if (outcomes.every((o) => o.grade === 'full')) modifiers.push('momentum');
  next.town.modifiers = modifiers.slice(0, 4);

  const committed = committedByResource(next.town);
  const remaining: ResourcePool = { ...next.town.resources };
  const participantCount = new Set(next.town.contributions.map((c) => c.playerKey)).size;

  const resolutionId = `${next.town.cycle.id}:${next.town.cycle.scenarioId}:${SIMULATION_VERSION}`;
  const scheduledNext = nextCycleId(next.town.cycle.id);
  const serverToday = cycleIdFor(now);
  const resolvedDate = serverToday > scheduledNext ? serverToday : scheduledNext;
  const nextSelection = selectScenario({
    cycleId: resolvedDate,
    dayNumber: dayNumberFor(next.town.installedOn, now),
    previousScenarioId: next.town.cycle.scenarioId,
  });
  const fullCount = outcomes.filter((o) => o.grade === 'full').length;
  const discussionPrompt = `The community stabilized ${fullCount} of ${outcomes.length} incidents. Should tomorrow's directive protect people or secure the city's future?`;

  const report: DailyReport = {
    cycleId: next.town.cycle.id,
    scenarioId: scenario.id,
    scenarioTitle: scenario.title,
    resolutionId,
    generatedAt: now.toISOString(),
    outcomes,
    directiveWinner: winnerId ?? '',
    directiveLabel: winner?.label ?? 'No directive chosen',
    committed,
    remaining,
    metricsBefore: before,
    metricsAfter: { ...next.town.metrics },
    chains,
    discussionPrompt,
    nextScenarioTitle: nextSelection.scenario.title,
    participantCount,
  };

  // Final daily score = live credit earned during the shift + outcome points.
  for (const [playerKey, live] of liveScoresFor(next.town)) {
    pointsByPlayer.set(playerKey, (pointsByPlayer.get(playerKey) ?? 0) + live);
  }
  const fixesByPlayer = liveFixesFor(next.town);
  // Crew results for the day, from the same final points.
  {
    const totals = crewTotals(pointsByPlayer, (key) => next.players[key]?.crew ?? null);
    const winner = crewWinner(totals);
    const champions = winner
      ? [...pointsByPlayer.entries()]
        .filter(([key, points]) => points > 0 && next.players[key]?.crew === winner)
        .map(([key]) => key)
        .sort()
      : [];
    next.town.crewHistory = [
      { cycleId: next.town.cycle.id, totals, winner, champions },
      ...(next.town.crewHistory ?? []).filter((day) => day.cycleId !== next.town.cycle.id),
    ].slice(0, 30);
  }
  // The leaderboard is today's: nobody keeps yesterday's score by not playing.
  next.leaderboard = {};
  for (const [playerKey, points] of pointsByPlayer.entries()) {
    const player = next.players[playerKey];
    if (!player) continue;
    const supports = next.town.contributions.filter((c) => c.playerKey === playerKey);
    const primary = supports[0];
    const incident = primary ? incidentForId(next.town, scenario, primary.incidentId) : undefined;
    const entry = {
      cycleId: next.town.cycle.id,
      incidentId: primary?.incidentId ?? '',
      incidentTitle: incident?.title ?? 'Unknown incident',
      resource: primary?.resource ?? 'team' as const,
      grade: incident ? (gradeById.get(incident.id) ?? 'unresolved') : ('unresolved' as const),
      points,
    };
    const resolved = Math.max(
      fixesByPlayer.get(playerKey) ?? 0,
      next.town.contributions.filter(
        (c) => c.playerKey === playerKey && (gradeById.get(c.incidentId) === 'full' || gradeById.get(c.incidentId) === 'partial'),
      ).length,
    );
    const awarded = awardPlayer(player, points, next.town.cycle.id, entry);
    awarded.dailyScore = points;
    awarded.dailyResolved = resolved;
    awarded.dailyResponseMs = awarded.shiftStartedAt
      ? Math.max(0, now.getTime() - Date.parse(awarded.shiftStartedAt))
      : 0;
    next.players[playerKey] = awarded;
    next.leaderboard[playerKey] = points;
  }
  // Participation with zero points still counts toward streaks and history.
  for (const support of next.town.contributions) {
    const player = next.players[support.playerKey];
    if (!player || pointsByPlayer.has(support.playerKey)) continue;
    const incident = incidentForId(next.town, scenario, support.incidentId);
    const updated = awardPlayer(player, 0, next.town.cycle.id, {
      cycleId: next.town.cycle.id,
      incidentId: support.incidentId,
      incidentTitle: incident?.title ?? 'Unknown incident',
      resource: support.resource,
      grade: gradeById.get(support.incidentId) ?? 'unresolved',
      points: 0,
    });
    updated.dailyScore = 0;
    updated.dailyResolved = 0;
    updated.dailyResponseMs = updated.shiftStartedAt
      ? Math.max(0, now.getTime() - Date.parse(updated.shiftStartedAt))
      : 0;
    next.players[support.playerKey] = updated;
    next.leaderboard[support.playerKey] = 0;
  }

  // Weekly season: the day's final city points plus the day's Daily Rush score.
  const dayId = next.town.cycle.id;
  const seasonPoints = new Map<string, { username: string; points: number }>();
  for (const [playerKey, points] of pointsByPlayer) {
    const username = next.players[playerKey]?.username;
    if (username) seasonPoints.set(playerKey, { username, points });
  }
  for (const result of Object.values(next.town.rushResults ?? {})) {
    if (result.cycleId !== dayId) continue;
    const entry = seasonPoints.get(result.playerKey) ?? { username: result.username, points: 0 };
    seasonPoints.set(result.playerKey, { ...entry, points: entry.points + result.score });
  }
  for (const [playerKey, { username, points }] of seasonPoints) {
    const player = next.players[playerKey] ?? newPlayer(playerKey, username);
    next.players[playerKey] = addSeasonPoints(player, dayId, points);
  }

  next.town.history = [
    {
      cycleId: next.town.cycle.id,
      scenarioTitle: scenario.title,
      status: 'resolved' as const,
      full: outcomes.filter((o) => o.grade === 'full').length,
      partial: outcomes.filter((o) => o.grade === 'partial').length,
      unresolved: outcomes.filter((o) => o.grade === 'unresolved').length,
      resolvedAt: now.toISOString(),
    },
    ...next.town.history,
  ].slice(0, 30);
  next.town.contributions = [];
  next.town.scoreEvents = [];
  next.town.actionKeys = [];

  // Keep the resolved cycle intact with its report. The next cycle is opened
  // lazily by advanceCycle(), which keeps each cycle's idempotency unambiguous.
  next.town.cycle.status = 'resolved';
  next.town.cycle.resolvedAt = now.toISOString();
  next.town.cycle.resolutionId = resolutionId;
  next.town.cycle.report = report;
  next.town.lastReport = report;
  next.town.updatedAt = now.toISOString();

  return { ok: true, value: { snapshot: next, report, alreadyResolved: false } };
};

/**
 * Opens the next playable cycle after a resolved one. Called by the service on
 * load and before any mutation, so a resolved day is never submitted against.
 */
export const advanceCycle = (
  snapshot: GameSnapshot,
  now: Date,
  daily = false,
): { readonly snapshot: GameSnapshot; readonly advanced: boolean } => {
  const { town } = snapshot;
  if (town.cycle.status !== 'resolved') return { snapshot, advanced: false };
  const today = cycleIdFor(now);
  if (today <= town.cycle.id) return { snapshot, advanced: false };

  const next = clone(snapshot);
  const selection = selectScenario({
    cycleId: today,
    dayNumber: dayNumberFor(town.installedOn, now),
    previousScenarioId: town.cycle.scenarioId,
  });
  const challenge = daily ? dailyChallengeFor(today, CHALLENGE_VERSION) : null;
  const challengeScenario = challenge ? scenarioForChallenge(challenge, selection.scenario) : selection.scenario;
  const cycle: CycleState = {
    id: today,
    dayNumber: dayNumberFor(town.installedOn, now),
    scenarioId: selection.scenario.id,
    scenarioVersion: selection.scenario.version,
    status: 'open',
    openedAt: now.toISOString(),
    votes: {},
    voterKeys: [],
    voterChoices: {},
    resolvedAt: null,
    resolutionId: null,
    report: null,
  };
  next.town.cycle = cycle;
  next.town.challenge = challenge;
  next.town.resources = cycleResourcesFor(challenge ? challengeScenario : selection.scenario);
  next.town.missions = createMissions(challengeScenario);
  next.town.units = [];
  next.town.vehicles = createFleet(CITY_GRAPH);
  next.town.roadClosures = [];
  next.town.roadStates = {};
  applyIncidentDamage(next.town, challengeScenario);
  if (challenge) {
    for (const player of Object.values(next.players)) {
      player.dailyScore = 0;
      player.dailyResolved = 0;
      player.dailyResponseMs = 0;
      player.cycleIdForShift = null;
      player.shiftStartedAt = null;
      player.actionPoints = DAILY_ACTION_POINTS;
      player.apGranted = DAILY_ACTION_POINTS;
      player.lastActionCycle = null;
      player.roleToolCycle = null;
    }
  }
  next.town.updatedAt = now.toISOString();
  return { snapshot: next, advanced: true };
};

export const needsResolution = (town: TownState, now: Date): boolean =>
  town.cycle.status === 'open' && cycleIdFor(now) > town.cycle.id;

export const playerView = (
  snapshot: GameSnapshot,
  identity: TrustedIdentity | null,
): PlayerRecord | null => {
  if (identity === null) return null;
  return snapshot.players[identity.playerKey] ?? newPlayer(identity.playerKey, identity.username);
};
