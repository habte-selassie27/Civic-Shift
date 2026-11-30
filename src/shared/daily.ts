import { ALL_SCENARIOS, CAMPAIGN_SCENARIOS, DIRECTIVE_OPTIONS, FALLBACK_SCENARIO_ID, SCENARIO_BY_ID } from './scenarios';
import { validateScenario } from './validate';
import { INCIDENT_OBJECTIVES_BY_KIND, INCIDENT_VISUAL_SPECS } from './world/incidentVisuals';
import type { DailyChallenge, IncidentCategory, IncidentDefinition, ScenarioDefinition } from './types';

export const UTC_DAY_MS = 86_400_000;

/** Cycle IDs are UTC calendar dates. Server time is the only clock used. */
export const cycleIdFor = (now: Date): string => now.toISOString().slice(0, 10);

export const startOfUtcDay = (cycleId: string): number => Date.parse(`${cycleId}T00:00:00.000Z`);

export const isCycleExpired = (cycleId: string, now: Date): boolean =>
  cycleIdFor(now) > cycleId;

export const dayNumberFor = (installedOn: string, now: Date): number => {
  const start = startOfUtcDay(installedOn.slice(0, 10));
  const current = startOfUtcDay(cycleIdFor(now));
  if (!Number.isFinite(start) || !Number.isFinite(current)) return 1;
  return Math.max(1, Math.floor((current - start) / UTC_DAY_MS) + 1);
};

/** Deterministic, reproducible string hash (FNV-1a, 32-bit). */
export const hashString = (value: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

export type ScenarioSelection = {
  readonly scenario: ScenarioDefinition;
  readonly selectionReason: 'campaign' | 'daily-hash' | 'fallback';
};

/**
 * Curated arc for the first seven installation days, then a date-hashed choice
 * from the full library. Consecutive duplicates are avoided deterministically.
 */
export const selectScenario = (input: {
  readonly cycleId: string;
  readonly dayNumber: number;
  readonly previousScenarioId: string | null;
}): ScenarioSelection => {
  if (input.dayNumber <= CAMPAIGN_SCENARIOS.length) {
    const campaignScenario = CAMPAIGN_SCENARIOS[input.dayNumber - 1];
    if (campaignScenario && validateScenario(campaignScenario).length === 0) {
      return { scenario: campaignScenario, selectionReason: 'campaign' };
    }
  }

  const count = ALL_SCENARIOS.length;
  const index = hashString(`${input.cycleId}:v1`) % count;
  const candidateIndex =
    ALL_SCENARIOS[index]?.id === input.previousScenarioId ? (index + 1) % count : index;
  const candidate = ALL_SCENARIOS[candidateIndex];
  if (candidate && validateScenario(candidate).length === 0) {
    return { scenario: candidate, selectionReason: 'daily-hash' };
  }

  const fallback = SCENARIO_BY_ID.get(FALLBACK_SCENARIO_ID);
  if (fallback && validateScenario(fallback).length === 0) {
    return { scenario: fallback, selectionReason: 'fallback' };
  }
  throw new Error('No valid fallback scenario is available');
};

export const nextCycleId = (cycleId: string): string => {
  const ms = startOfUtcDay(cycleId);
  return new Date(ms + UTC_DAY_MS).toISOString().slice(0, 10);
};

/* ------------------------------------------------------------------------- */
/* Daily 10-incident challenge                                                */
/* ------------------------------------------------------------------------- */

export const CHALLENGE_VERSION = 1;

const CHALLENGE_CATEGORIES: readonly IncidentCategory[] = [
  'flood', 'fire', 'medical', 'infrastructure', 'power',
  'water', 'weather', 'shelter', 'comms', 'supply',
];

/** Deterministic versioned seed for a UTC date. */
export const challengeSeedFor = (cycleId: string, version = CHALLENGE_VERSION): number =>
  hashString(`civic-shift:daily:v${version}:${cycleId}`);

/**
 * One incident from each of the ten categories, chosen by a versioned,
 * date-based seed. The result is stable for every player and every refresh,
 * persists conceptually through the cycle ID, and varies across days.
 */
export const dailyChallengeFor = (
  cycleId: string,
  version = CHALLENGE_VERSION,
  seedIds: readonly string[] = [],
): DailyChallenge => {
  const seed = challengeSeedFor(cycleId, version);
  const incidentIds: string[] = [...new Set(seedIds)].slice(0, 10);
  for (const category of CHALLENGE_CATEGORIES) {
    if (incidentIds.length >= 10) break;
    const pool = INCIDENT_VISUAL_SPECS.filter((spec) => spec.category === category);
    if (pool.length === 0) continue;
    const start = hashString(`${cycleId}:v${version}:${category}:${seed}`) % pool.length;
    for (let offset = 0; offset < pool.length && incidentIds.length < 10; offset += 1) {
      const chosen = pool[(start + offset) % pool.length]!;
      if (!incidentIds.includes(chosen.id)) {
        incidentIds.push(chosen.id);
        break;
      }
    }
  }
  // Defensive fill: the library has seven incidents per category, so this is
  // only reached if the registry ever changes.
  for (const spec of INCIDENT_VISUAL_SPECS) {
    if (incidentIds.length >= 10) break;
    if (!incidentIds.includes(spec.id)) incidentIds.push(spec.id);
  }
  const chosenSpecs = incidentIds
    .map((id) => INCIDENT_VISUAL_SPECS.find((spec) => spec.id === id))
    .filter((spec): spec is (typeof INCIDENT_VISUAL_SPECS)[number] => Boolean(spec));
  const critical = chosenSpecs.some((spec) => spec.severity === 'critical');
  const high = chosenSpecs.some((spec) => spec.severity === 'high');
  const openedAt = new Date(startOfUtcDay(cycleId)).toISOString();
  const closesAt = new Date(startOfUtcDay(cycleId) + UTC_DAY_MS).toISOString();
  return {
    id: `daily-${cycleId}-v${version}`,
    cycleId,
    timezone: 'UTC',
    version,
    title: `Daily Shift · ${cycleId}`,
    tagline: 'Ten incidents. One city. One day.',
    briefing: 'Ten distinct emergencies strike the city today. Investigate, dispatch, stabilize and score before UTC midnight.',
    severity: critical ? 'critical' : high ? 'high' : 'moderate',
    focusDistrict: chosenSpecs[0]?.district ?? 'downtown',
    weather: 'clear',
    seed,
    incidentIds,
    openedAt,
    closesAt,
  };
};

/** Convert challenge IDs into the authoritative incident definitions. */
const LEGACY_INCIDENTS: ReadonlyMap<string, IncidentDefinition> = new Map(
  ALL_SCENARIOS.flatMap((scenario) => scenario.incidents).map((incident) => [incident.id, incident]),
);

export const challengeIncidents = (challenge: DailyChallenge): readonly IncidentDefinition[] =>
  challenge.incidentIds
    .map((id) => {
      const spec = INCIDENT_VISUAL_SPECS.find((item) => item.id === id);
      if (spec) {
        return {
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
        } satisfies IncidentDefinition;
      }
      return LEGACY_INCIDENTS.get(id);
    })
    .filter((incident): incident is IncidentDefinition => Boolean(incident));

/** Build a normal ScenarioDefinition so the existing resolution engine works. */
export const scenarioForChallenge = (
  challenge: DailyChallenge,
  seedScenario?: ScenarioDefinition,
): ScenarioDefinition => ({
  id: challenge.id,
  version: challenge.version,
  title: seedScenario?.title ?? challenge.title,
  tagline: seedScenario?.tagline ?? challenge.tagline,
  briefing: seedScenario?.briefing ?? challenge.briefing,
  severity: seedScenario?.severity ?? challenge.severity,
  focusDistrict: seedScenario?.focusDistrict ?? challenge.focusDistrict,
  weather: seedScenario?.weather ?? challenge.weather,
  seed: seedScenario?.seed ?? challenge.seed,
  resources: seedScenario?.resources ?? { team: 16, kit: 14, generator: 10 },
  incidents: challengeIncidents(challenge),
  directives: seedScenario?.directives ?? DIRECTIVE_OPTIONS,
  designNotes: 'Generated daily challenge: one incident per category, ten total.',
});
