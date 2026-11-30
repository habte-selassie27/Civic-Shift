import { describe, expect, it } from 'vitest';
import { uniqueKey } from './useGame';
import { parseDispatchInput } from '../shared/validate';

describe('client idempotency keys', () => {
  it('generates keys that pass server payload validation', () => {
    const key = uniqueKey('dispatch');
    expect(
      parseDispatchInput({
        cycleId: '2026-11-27',
        incidentId: 'riverside-flood',
        resource: 'team',
        effort: 1,
        doctrine: 'rescue',
        idempotencyKey: key,
      }).ok,
    ).toBe(true);
  });
});
