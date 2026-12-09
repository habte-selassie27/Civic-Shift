/**
 * Living-city environment simulation.
 *
 * Weather, river level, flooding and time of day are DERIVED deterministically
 * from authoritative state (scenario weather, cycle clock, incident pressure
 * and the community's completed work). Nothing here mutates game state, so the
 * same inputs always produce the same world — safe for server validation,
 * client interpolation and reconnection replay.
 */

import type { Weather } from '../types';
import type { TownState } from '../types';
import { hashString } from '../daily';
import { SCENARIO_BY_ID } from '../scenarios';
import { CITY, RIVER_X } from '../city';
import { blockedRoadKeys, roadKeyFor, type GridPoint } from './road-graph';

export type WaterStage = 'normal' | 'elevated' | 'high' | 'flooding' | 'critical';
export type TimeOfDay = 'morning' | 'day' | 'evening' | 'night';
export type Visibility = 'clear' | 'hazy' | 'foggy';

export type EnvironmentView = {
  readonly weather: Weather;
  readonly hour: number;
  readonly timeOfDay: TimeOfDay;
  readonly waterLevel: number;
  readonly waterStage: WaterStage;
  readonly floodedRoadKeys: readonly string[];
  readonly rainIntensity: number;
  readonly wind: number;
  /** Screen-space smoke/vegetation drift: -1 blows left, +1 blows right. */
  readonly windDirection: 1 | -1;
  readonly visibility: Visibility;
  readonly flowDirection: 1 | -1;
};

export type EnvironmentIncident = {
  readonly id?: string;
  readonly category: string;
  readonly severity: string;
  readonly committed: number;
  readonly demand: number;
  readonly tile?: GridPoint;
};

export type EnvironmentMission = {
  readonly incidentId: string;
  readonly workUnits: number;
  readonly repairUnits?: number;
  readonly completed: boolean;
};

export type EnvironmentInput = {
  readonly weather: Weather;
  readonly nowMs: number;
  readonly openedAt: string;
  readonly cycleId?: string;
  readonly incidents: readonly EnvironmentIncident[];
  readonly missions: readonly EnvironmentMission[];
  readonly evacuated?: number;
};

const SEVERITY_PRESSURE: Record<string, number> = {
  low: 1,
  moderate: 2,
  high: 3,
  critical: 4,
};

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export const timeOfDayAt = (hour: number): TimeOfDay => {
  if (hour < 5 || hour >= 20) return 'night';
  if (hour < 8) return 'morning';
  if (hour < 17) return 'day';
  return 'evening';
};

const weatherBase = (weather: Weather): number => {
  if (weather === 'storm') return 50;
  if (weather === 'rain') return 38;
  if (weather === 'heat') return 20;
  return 16;
};

const weatherRise = (weather: Weather, elapsedMinutes: number): number => {
  if (weather === 'storm') return Math.min(30, elapsedMinutes * 0.4);
  if (weather === 'rain') return Math.min(18, elapsedMinutes * 0.25);
  return 0;
};

export const waterStageFor = (level: number): WaterStage => {
  if (level < 30) return 'normal';
  if (level < 50) return 'elevated';
  if (level < 68) return 'high';
  if (level < 85) return 'flooding';
  return 'critical';
};

/**
 * Water level 0–100. Rises with rain over the shift, is pushed up by unresolved
 * flood incidents, and falls when the community actually completes mitigation
 * work (work units, repairs, evacuations). Pure and idempotent.
 */
export const waterLevelAt = (input: EnvironmentInput): number => {
  const opened = Date.parse(input.openedAt);
  const elapsedMinutes = Number.isFinite(opened)
    ? clamp((input.nowMs - opened) / 60_000, 0, 24 * 60)
    : 0;

  let pressure = 0;
  for (const incident of input.incidents) {
    if (incident.category !== 'flood' && incident.category !== 'weather') continue;
    const weight = SEVERITY_PRESSURE[incident.severity] ?? 1;
    const unresolved = incident.demand <= 0 ? 1 : clamp(1 - incident.committed / incident.demand, 0, 1);
    pressure += (incident.category === 'flood' ? 3 : 1) * weight * unresolved;
  }
  pressure = Math.min(36, pressure);

  let mitigation = 0;
  const floodIncidentIds = new Set(
    input.incidents
      .filter((incident) => incident.category === 'flood')
      .map((incident) => incident.id)
      .filter((id): id is string => typeof id === 'string'),
  );
  for (const mission of input.missions) {
    const relevant = floodIncidentIds.size === 0 || floodIncidentIds.has(mission.incidentId);
    if (!relevant) continue;
    mitigation += (mission.workUnits ?? 0) * 1.5 + (mission.repairUnits ?? 0) * 1.5 + (mission.completed ? 8 : 0);
  }
  mitigation += clamp(input.evacuated ?? 0, 0, 60) * 0.25;
  mitigation = Math.min(48, mitigation);

  return Math.round(clamp(
    weatherBase(input.weather) + weatherRise(input.weather, elapsedMinutes) + pressure - mitigation,
    5,
    100,
  ));
};

/**
 * Low-lying road tiles that flood first. Bridges stay clear unless the river
 * reaches critical level; incident tiles and their neighbours are protected so
 * responders can always reach an active crisis.
 */
export const floodedRoadKeysAt = (level: number, incidents: readonly EnvironmentIncident[] = []): string[] => {
  const stage = waterStageFor(level);
  if (stage !== 'flooding' && stage !== 'critical') return [];

  const protectedKeys = new Set<string>();
  for (const incident of incidents) {
    if (!incident.tile) continue;
    protectedKeys.add(roadKeyFor(incident.tile.x, incident.tile.y));
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      protectedKeys.add(roadKeyFor(incident.tile.x + dx, incident.tile.y + dy));
    }
  }

  const maxDistance = stage === 'critical' ? 6 : 3;
  const limit = stage === 'critical' ? 18 : 8;
  // The river runs down column x = 1; roads on both banks flood, nearest first.
  const fromRiver = (x: number): number => Math.abs(x - RIVER_X);
  return CITY.roads
    .filter((road) => road.terrain !== 'bridge')
    .filter((road) => fromRiver(road.x) <= maxDistance)
    .filter((road) => !protectedKeys.has(roadKeyFor(road.x, road.y)))
    .sort((a, b) => fromRiver(a.x) - fromRiver(b.x) || a.x - b.x || a.y - b.y)
    .slice(0, limit)
    .map((road) => roadKeyFor(road.x, road.y));
};

/** Full derived environment for the current authoritative state. */
export const environmentAt = (input: EnvironmentInput): EnvironmentView => {
  const hour = new Date(input.nowMs).getUTCHours();
  const waterLevel = waterLevelAt(input);
  const waterStage = waterStageFor(waterLevel);
  const rainIntensity =
    input.weather === 'storm' ? 0.9
      : input.weather === 'rain' ? 0.55
        : 0;
  const wind =
    input.weather === 'storm' ? 0.85
      : input.weather === 'rain' ? 0.4
        : input.weather === 'heat' ? 0.12
          : 0.18;
  const visibility: Visibility =
    input.weather === 'storm' && hour < 9 ? 'foggy'
      : input.weather === 'heat' ? 'hazy'
        : 'clear';
  return {
    weather: input.weather,
    hour,
    timeOfDay: timeOfDayAt(hour),
    waterLevel,
    waterStage,
    floodedRoadKeys: floodedRoadKeysAt(waterLevel, input.incidents),
    rainIntensity,
    wind,
    windDirection: hashString(`${input.cycleId ?? 'live'}:wind`) % 2 === 0 ? 1 : -1,
    visibility,
    flowDirection: 1,
  };
};

/** Environment for a persisted town, resolved from the configured scenario. */
export const townEnvironmentAt = (town: TownState, nowMs: number): EnvironmentView => {
  const scenario = SCENARIO_BY_ID.get(town.cycle.scenarioId);
  const incidents: EnvironmentIncident[] = [...(scenario?.incidents ?? []), ...town.extraIncidents].map((incident) => ({
    id: incident.id,
    category: incident.category,
    severity: incident.severity,
    committed: town.missions.find((mission) => mission.incidentId === incident.id)?.workUnits ?? 0,
    demand: incident.demand,
    tile: incident.tile,
  }));
  const evacuated = Object.values(town.civilianState).reduce((sum, district) => sum + district.evacuated, 0);
  return environmentAt({
    weather: scenario?.weather ?? 'clear',
    nowMs,
    openedAt: town.cycle.openedAt,
    cycleId: town.cycle.id,
    incidents,
    missions: town.missions.map((mission) => ({
      incidentId: mission.incidentId,
      workUnits: mission.workUnits,
      repairUnits: mission.repairUnits,
      completed: mission.completed,
    })),
    evacuated,
  });
};

/** Roads unavailable to routing: closures, damage and active flooding. */
export const effectiveBlockedRoadKeys = (town: TownState, nowMs: number): Set<string> =>
  blockedRoadKeys(
    town.roadClosures,
    town.roadStates,
    townEnvironmentAt(town, nowMs).floodedRoadKeys,
  );
