import { describe, expect, it } from 'vitest';
import { ALL_SCENARIOS, CAMPAIGN_SCENARIOS } from './scenarios';
import { validateScenario } from './validate';

describe('scenario library', () => {
  it('contains the full curated library', () => {
    expect(ALL_SCENARIOS.length).toBeGreaterThanOrEqual(12);
    expect(CAMPAIGN_SCENARIOS).toHaveLength(7);
  });

  it.each(ALL_SCENARIOS.map((s) => [s.id, s] as const))(
    '%s passes full scenario validation',
    (_id, scenario) => {
      expect(validateScenario(scenario)).toEqual([]);
    },
  );

  it('uses unique identifiers', () => {
    const ids = ALL_SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('varies resources, incidents, weather and locations across days', () => {
    const signatures = ALL_SCENARIOS.map((s) =>
      [
        s.weather,
        s.incidents.map((i) => `${i.category}:${i.resource}:${i.tile.x},${i.tile.y}`).join('|'),
      ].join(':'),
    );
    expect(new Set(signatures).size).toBe(ALL_SCENARIOS.length);
  });

  it('rejects an invalid scenario with a circular dependency', () => {
    const valid = ALL_SCENARIOS[0]!;
    const first = valid.incidents[0]!;
    const second = valid.incidents[1]!;
    const invalid = {
      ...valid,
      incidents: [
        { ...first, requires: second.id },
        { ...second, requires: first.id },
      ],
    };
    expect(validateScenario(invalid)).toContain(
      `circular dependency involving ${first.id}`,
    );
  });
});
