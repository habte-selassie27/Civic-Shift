import { describe, expect, it } from 'vitest';
import {
  CHALLENGE_VERSION,
  challengeIncidents,
  dailyChallengeFor,
  scenarioForChallenge,
} from './daily';
import { INCIDENT_VISUAL_SPECS } from './world/incidentVisuals';

describe('daily ten-incident challenge', () => {
  it('generates exactly ten unique incidents from the 70-item library', () => {
    const challenge = dailyChallengeFor('2026-11-30');
    expect(challenge.incidentIds).toHaveLength(10);
    expect(new Set(challenge.incidentIds).size).toBe(10);
    expect(challenge.version).toBe(CHALLENGE_VERSION);
    expect(challenge.timezone).toBe('UTC');
    for (const id of challenge.incidentIds) {
      expect(INCIDENT_VISUAL_SPECS.some((spec) => spec.id === id)).toBe(true);
    }
  });

  it('is deterministic and persisted by date', () => {
    expect(dailyChallengeFor('2026-11-30')).toEqual(dailyChallengeFor('2026-11-30'));
  });

  it('changes the incident set across days', () => {
    const a = dailyChallengeFor('2026-11-30').incidentIds.join(',');
    const b = dailyChallengeFor('2026-12-01').incidentIds.join(',');
    expect(a).not.toBe(b);
  });

  it('builds ten playable incident definitions and a scenario', () => {
    const challenge = dailyChallengeFor('2026-12-01');
    expect(challengeIncidents(challenge)).toHaveLength(10);
    const scenario = scenarioForChallenge(challenge);
    expect(scenario.incidents).toHaveLength(10);
    expect(scenario.directives).toHaveLength(3);
  });

  it('keeps seeded scenario incidents in the daily set', () => {
    const challenge = dailyChallengeFor('2026-11-30', CHALLENGE_VERSION, ['riverside-flood', 'clinic-check']);
    expect(challenge.incidentIds.slice(0, 2)).toEqual(['riverside-flood', 'clinic-check']);
    expect(challengeIncidents(challenge).map((incident) => incident.id)).toContain('clinic-check');
  });
});
