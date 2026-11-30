import { describe, expect, it } from 'vitest';
import {
  VEHICLE_PROFILES,
  variantForTrafficKind,
  variantForUnitType,
  type VehicleVariant,
} from './vehicleCatalog';

describe('vehicle catalogue', () => {
  it('defines all thirteen visually distinct vehicle variants', () => {
    const variants = Object.keys(VEHICLE_PROFILES) as VehicleVariant[];
    expect(variants).toHaveLength(13);
    for (const variant of variants) {
      const profile = VEHICLE_PROFILES[variant];
      expect(profile.length).toBeGreaterThan(0);
      expect(profile.width).toBeGreaterThan(0);
      expect(profile.cabinRatio).toBeGreaterThan(0);
      expect(profile.body).not.toBe('');
    }
  });

  it('maps response units to recognizable emergency variants', () => {
    expect(variantForUnitType('medical')).toBe('ambulance');
    expect(variantForUnitType('engineer')).toBe('utility');
    expect(variantForUnitType('rescue')).toBe('fire');
    expect(variantForUnitType('supply')).toBe('van');
  });

  it('maps ambient traffic kinds to distinct variants', () => {
    expect(variantForTrafficKind('taxi')).toBe('taxi');
    expect(variantForTrafficKind('bus')).toBe('bus');
    expect(variantForTrafficKind('van')).toBe('van');
    expect(variantForTrafficKind('truck', 0)).toBe('tanker');
    expect(variantForTrafficKind('truck', 1)).toBe('garbage');
    expect(variantForTrafficKind('truck', 2)).toBe('cargo');
    expect(variantForTrafficKind('car', 0)).toBe('compact');
    expect(variantForTrafficKind('car', 1)).toBe('sedan');
  });
});
