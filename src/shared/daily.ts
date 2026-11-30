import { ALL_SCENARIOS, CAMPAIGN_SCENARIOS, FALLBACK_SCENARIO_ID, SCENARIO_BY_ID } from './scenarios';
import { validateScenario } from './validate';
import type { ScenarioDefinition } from './types';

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
