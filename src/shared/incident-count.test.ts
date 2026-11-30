import { expect, it } from 'vitest';
import { ALL_SCENARIOS, EVOLUTION_POOL } from './scenarios';

it('has 70 incident types', () => {
  const authored = ALL_SCENARIOS.flatMap((scenario) => scenario.incidents);
  const unique = new Set([...authored, ...EVOLUTION_POOL].map((incident) => incident.id));
  expect(unique.size).toBe(70);
});
