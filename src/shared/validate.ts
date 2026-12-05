import { isDivisionId } from './season';
import { isCrewId } from './crews';
import { RESOURCE_TYPES } from './constants';
import { CITY } from './city';
import { tileKey } from './iso';
import { SCHEMA_VERSION } from './types';
import { createFleet } from './world/vehicles';
import { CITY_GRAPH } from './world/road-graph';
import type {
  DispatchInput,
  GameSnapshot,
  OperationInput,
  PlayerRecord,
  ResourceType,
  ScenarioDefinition,
  TownState,
  VoteInput,
} from './types';

type ParseResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 256;

const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(value);

const isInt = (value: unknown): value is number => Number.isInteger(value);

const validTiles = new Set(CITY.tiles.map((tile) => tileKey(tile.x, tile.y)));

/** Validates data-driven scenarios before they can become playable content. */
export const validateScenario = (scenario: ScenarioDefinition): string[] => {
  const errors: string[] = [];
  if (!isId(scenario.id)) errors.push('invalid scenario id');
  if (!Number.isInteger(scenario.version) || scenario.version < 1) errors.push('invalid scenario version');
  if (!isNonEmptyString(scenario.title)) errors.push('missing title');
  if (!isNonEmptyString(scenario.briefing)) errors.push('missing briefing');
  if (!Number.isFinite(scenario.seed)) errors.push('invalid seed');
  if (scenario.incidents.length < 1 || scenario.incidents.length > 6) errors.push('incident count out of range');
  if (scenario.directives.length !== 3) errors.push('expected three directives');

  for (const resource of RESOURCE_TYPES) {
    const amount = scenario.resources[resource];
    if (!isInt(amount) || amount < 0) errors.push(`invalid resource amount for ${resource}`);
  }

  const ids = new Set<string>();
  for (const incident of scenario.incidents) {
    if (!isId(incident.id)) errors.push(`invalid incident id: ${String(incident.id)}`);
    if (ids.has(incident.id)) errors.push(`duplicate incident id: ${incident.id}`);
    ids.add(incident.id);
    if (!validTiles.has(tileKey(incident.tile.x, incident.tile.y))) {
      errors.push(`invalid map tile for ${incident.id}`);
    }
    if (!RESOURCE_TYPES.includes(incident.resource)) {
      errors.push(`invalid resource type for ${incident.id}`);
    }
    if (!isInt(incident.demand) || incident.demand < 1) errors.push(`invalid demand for ${incident.id}`);
    if (
      !isInt(incident.partialThreshold) ||
      incident.partialThreshold < 1 ||
      incident.partialThreshold > incident.demand
    ) {
      errors.push(`invalid partial threshold for ${incident.id}`);
    }
    if (!isNonEmptyString(incident.title) || !isNonEmptyString(incident.summary)) {
      errors.push(`missing copy for ${incident.id}`);
    }
  }

  for (const incident of scenario.incidents) {
    if (incident.requires !== undefined && !ids.has(incident.requires)) {
      errors.push(`unknown prerequisite ${incident.requires} for ${incident.id}`);
    }
  }

  // Cycle detection keeps resolution deterministic and acyclic.
  const byId = new Map(scenario.incidents.map((i) => [i.id, i]));
  for (const incident of scenario.incidents) {
    const seen = new Set<string>([incident.id]);
    let cursor = incident.requires;
    while (cursor !== undefined) {
      if (seen.has(cursor)) {
        errors.push(`circular dependency involving ${incident.id}`);
        break;
      }
      seen.add(cursor);
      cursor = byId.get(cursor)?.requires;
    }
  }
  return errors;
};

export const isResourceType = (value: unknown): value is ResourceType =>
  typeof value === 'string' && (RESOURCE_TYPES as readonly string[]).includes(value);

export const parseDispatchInput = (body: unknown): ParseResult<DispatchInput> => {
  if (!isRecord(body)) return { ok: false, error: 'INVALID_PAYLOAD' };
  const { cycleId, incidentId, resource, effort, doctrine, idempotencyKey } = body;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(cycleId))) return { ok: false, error: 'INVALID_CYCLE' };
  if (!isId(incidentId)) return { ok: false, error: 'INVALID_INCIDENT' };
  if (!isResourceType(resource)) return { ok: false, error: 'INVALID_ACTION' };
  if (!isInt(effort) || (effort as number) < 1 || (effort as number) > 3) {
    return { ok: false, error: 'INVALID_ACTION' };
  }
  if (doctrine !== 'rescue' && doctrine !== 'fortify' && doctrine !== 'restore') {
    return { ok: false, error: 'INVALID_ACTION' };
  }
  if (!isId(idempotencyKey)) return { ok: false, error: 'INVALID_IDEMPOTENCY_KEY' };
  return {
    ok: true,
    value: {
      cycleId: String(cycleId),
      incidentId,
      resource,
      effort: effort as number,
      doctrine,
      idempotencyKey,
    },
  };
};

export const parseOperationInput = (body: unknown): ParseResult<OperationInput> => {
  if (!isRecord(body)) return { ok: false, error: 'INVALID_PAYLOAD' };
  const { cycleId, missionId, action, effort, doctrine, buildingId, roadKey, vehicleId, idempotencyKey } = body;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(cycleId))) return { ok: false, error: 'INVALID_CYCLE' };
  if (!isId(missionId) && missionId !== '') return { ok: false, error: 'INVALID_INCIDENT' };
  if (
    action !== 'inspect' &&
    action !== 'deploy' &&
    action !== 'rescue' &&
    action !== 'fortify' &&
    action !== 'restore' &&
    action !== 'work' &&
    action !== 'repair' &&
    action !== 'survey' &&
    action !== 'repair-building' &&
    action !== 'evacuate' &&
    action !== 'close-road' &&
    action !== 'open-road' &&
    action !== 'repair-road' &&
    action !== 'role-tool' &&
    action !== 'cancel-assignment'
  ) {
    return { ok: false, error: 'INVALID_ACTION' };
  }
  if (!isInt(effort) || (effort as number) < 1 || (effort as number) > 3) {
    return { ok: false, error: 'INVALID_ACTION' };
  }
  if (doctrine !== 'rescue' && doctrine !== 'fortify' && doctrine !== 'restore') {
    return { ok: false, error: 'INVALID_ACTION' };
  }
  if (!isId(idempotencyKey)) return { ok: false, error: 'INVALID_IDEMPOTENCY_KEY' };
  return {
    ok: true,
    value: {
      cycleId: String(cycleId),
      missionId,
      action,
      effort: effort as number,
      doctrine,
      ...(isId(buildingId) ? { buildingId } : {}),
      ...(typeof roadKey === 'string' && /^\d{1,2},\d{1,2}$/.test(roadKey) ? { roadKey } : {}),
      ...(isId(vehicleId) ? { vehicleId } : {}),
      idempotencyKey,
    },
  };
};

export const parseVoteInput = (body: unknown): ParseResult<VoteInput> => {
  if (!isRecord(body)) return { ok: false, error: 'INVALID_PAYLOAD' };
  const { cycleId, directiveId, idempotencyKey } = body;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(cycleId))) return { ok: false, error: 'INVALID_CYCLE' };
  if (!isId(directiveId)) return { ok: false, error: 'INVALID_DIRECTIVE' };
  if (!isId(idempotencyKey)) return { ok: false, error: 'INVALID_IDEMPOTENCY_KEY' };
  return {
    ok: true,
    value: { cycleId: String(cycleId), directiveId, idempotencyKey },
  };
};

export const safeParseJson = (raw: string | undefined | null): unknown => {
  if (raw === undefined || raw === null || raw.length === 0) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
};

const isMetrics = (value: unknown): value is TownState['metrics'] => {
  if (!isRecord(value)) return false;
  return ['wellbeing', 'infrastructure', 'power', 'water', 'supply'].every(
    (key) => isInt(value[key]) && (value[key] as number) >= 0 && (value[key] as number) <= 100,
  );
};

/** Runtime validation for persisted town state; returns null on malformed data. */
export const parseTownState = (raw: unknown): TownState | null => {
  if (!isRecord(raw)) return null;
  if (raw['schemaVersion'] !== SCHEMA_VERSION) return null;
  if (typeof raw['scope'] !== 'string' || typeof raw['installedOn'] !== 'string') return null;
  if (!isMetrics(raw['metrics'])) return null;
  if (
    !isRecord(raw['cycle']) ||
    typeof raw['cycle']['id'] !== 'string' ||
    !isRecord(raw['cycle']['votes']) ||
    !Array.isArray(raw['cycle']['voterKeys']) ||
    !isRecord(raw['cycle']['voterChoices'])
  ) return null;
  if (!isRecord(raw['resources'])) return null;
  for (const resource of RESOURCE_TYPES) {
    const amount = raw['resources'][resource];
    if (!isInt(amount) || (amount as number) < 0) return null;
  }
  if (
    !Array.isArray(raw['contributions']) ||
    !Array.isArray(raw['history']) ||
    !Array.isArray(raw['actionKeys']) ||
    !('lastReport' in raw)
  ) return null;
  if (!Array.isArray(raw['modifiers']) || !Array.isArray(raw['milestones'])) return null;
  if (!isInt(raw['totalContributions']) || (raw['totalContributions'] as number) < 0) return null;
  if (!isInt(raw['consecutiveSuccessfulDays'])) return null;
  if (typeof raw['updatedAt'] !== 'string') return null;
  // Legacy snapshots predate missions/units; normalize rather than discard state.
  const normalized = raw as Record<string, unknown>;
  if (!Array.isArray(normalized['missions'])) normalized['missions'] = [];
  for (const rawMission of normalized['missions'] as Record<string, unknown>[]) {
    if (rawMission['condition'] === undefined) rawMission['condition'] = 'damaged';
    if (rawMission['repairUnits'] === undefined) rawMission['repairUnits'] = 0;
    if (rawMission['stage'] === 'stabilize' && Number(rawMission['workUnits'] ?? 0) >= 2) {
      rawMission['stage'] = 'repair';
      rawMission['condition'] = 'worksite';
    }
  }
  if (!Array.isArray(normalized['units'])) normalized['units'] = [];
  if (!Array.isArray(normalized['vehicles']) || normalized['vehicles'].length === 0) {
    normalized['vehicles'] = createFleet(CITY_GRAPH);
  }
  if (!Array.isArray(normalized['roadClosures'])) normalized['roadClosures'] = [];
  if (typeof normalized['buildingStates'] !== 'object' || normalized['buildingStates'] === null) {
    normalized['buildingStates'] = {};
  }
  if (typeof normalized['civilianState'] !== 'object' || normalized['civilianState'] === null) {
    normalized['civilianState'] = {};
  }
  if (typeof normalized['roadStates'] !== 'object' || normalized['roadStates'] === null) {
    normalized['roadStates'] = {};
  }
  if (!isInt(normalized['evolutionLevel'])) normalized['evolutionLevel'] = 0;
  if (!Array.isArray(normalized['evolutionLog'])) normalized['evolutionLog'] = [];
  if (!Array.isArray(normalized['extraIncidents'])) normalized['extraIncidents'] = [];
  if (!Array.isArray(normalized['scoreEvents'])) normalized['scoreEvents'] = [];
  if (!Array.isArray(normalized['crewHistory'])) normalized['crewHistory'] = [];
  if (!('challenge' in normalized)) normalized['challenge'] = null;
  for (const rawMission of normalized['missions'] as Record<string, unknown>[]) {
    if (rawMission['constructionStage'] === undefined) rawMission['constructionStage'] = 'planning';
    if (!isInt(rawMission['evolution'])) rawMission['evolution'] = 0;
    if (!Array.isArray(rawMission['objectives'])) rawMission['objectives'] = [];
  }
  return normalized as unknown as TownState;
};

export const parsePlayerRecord = (raw: unknown): PlayerRecord | null => {
  if (!isRecord(raw)) return null;
  if (typeof raw['playerKey'] !== 'string' || typeof raw['username'] !== 'string') return null;
  if (!isInt(raw['score']) || !isInt(raw['streak']) || !isInt(raw['bestStreak'])) return null;
  if (!isInt(raw['completed'])) return null;
  if (!Array.isArray(raw['history']) || !Array.isArray(raw['achievements'])) return null;
  const normalized = raw as Record<string, unknown>;
  if (!isInt(normalized['actionPoints'])) normalized['actionPoints'] = 3;
  if (normalized['lastActionCycle'] === undefined) normalized['lastActionCycle'] = null;
  if (normalized['roleToolCycle'] === undefined) normalized['roleToolCycle'] = null;
  if (typeof normalized['flairAwarded'] !== 'boolean') normalized['flairAwarded'] = false;
  if (!isInt(normalized['xp'])) normalized['xp'] = 0;
  if (!isInt(normalized['dailyScore'])) normalized['dailyScore'] = 0;
  if (!isInt(normalized['dailyResolved'])) normalized['dailyResolved'] = 0;
  if (!isInt(normalized['dailyResponseMs'])) normalized['dailyResponseMs'] = 0;
  if (!('cycleIdForShift' in normalized)) normalized['cycleIdForShift'] = null;
  if (!('shiftStartedAt' in normalized)) normalized['shiftStartedAt'] = null;
  if (typeof normalized['role'] !== 'string') normalized['role'] = 'Responder';
  if (!isCrewId(normalized['crew'])) normalized['crew'] = null;
  if (typeof normalized['crewJoinedCycle'] !== 'string') normalized['crewJoinedCycle'] = null;
  if (typeof normalized['crewChangedCycle'] !== 'string') normalized['crewChangedCycle'] = null;
  if (typeof normalized['crewFlair'] !== 'boolean') normalized['crewFlair'] = false;
  if (typeof normalized['crewFlairText'] !== 'string') normalized['crewFlairText'] = null;
  if (!isDivisionId(normalized['division'])) normalized['division'] = 'bronze';
  if (typeof normalized['seasonId'] !== 'string') normalized['seasonId'] = null;
  if (!isInt(normalized['seasonPoints'])) normalized['seasonPoints'] = 0;
  if (!Array.isArray(normalized['seasonHistory'])) normalized['seasonHistory'] = [];
  if (typeof normalized['shieldUsedSeason'] !== 'string') normalized['shieldUsedSeason'] = null;
  return normalized as unknown as PlayerRecord;
};

export const parseSnapshot = (raw: unknown): GameSnapshot | null => {
  if (!isRecord(raw)) return null;
  const town = parseTownState(raw['town']);
  if (!town || !isRecord(raw['players']) || !isRecord(raw['leaderboard'])) return null;
  const players: Record<string, PlayerRecord> = {};
  for (const [key, value] of Object.entries(raw['players'])) {
    const player = parsePlayerRecord(value);
    if (!player) return null;
    players[key] = player;
  }
  const leaderboard: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw['leaderboard'])) {
    if (!isInt(value) || (value as number) < 0) return null;
    leaderboard[key] = value as number;
  }
  return { town, players, leaderboard };
};
