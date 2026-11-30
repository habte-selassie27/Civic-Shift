import { describe, expect, it } from 'vitest';
import { isDuplicateAction } from './multiplayer';
import { smoothOrientation } from './render-interpolation';
import { applyVehicleWork } from './incident';

describe('multiplayer + interpolation + incident modules', () => {
  it('idempotency key check', () => {
    expect(isDuplicateAction(['a','b'], 'b')).toBe(true);
    expect(isDuplicateAction(['a'], 'z')).toBe(false);
  });
  it('rendering interpolation exposes smooth orientation', () => {
    expect(typeof smoothOrientation).toBe('function');
    expect(typeof applyVehicleWork).toBe('function');
  });
});
