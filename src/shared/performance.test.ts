import { describe, expect, it } from 'vitest';
import {
  QUALITY_SETTINGS,
  VISIBLE_PEDESTRIAN_TARGET,
  VISIBLE_VEHICLE_TARGET,
  qualityFor,
  type DeviceProfile,
} from './performance';

const device = (overrides: Partial<DeviceProfile> = {}): DeviceProfile => ({
  hardwareConcurrency: 8,
  deviceMemory: 8,
  width: 1200,
  mobile: false,
  ...overrides,
});

describe('adaptive quality', () => {
  it('classifies weak hardware as low', () => {
    expect(qualityFor(device({ hardwareConcurrency: 2 }))).toBe('low');
    expect(qualityFor(device({ deviceMemory: 2 }))).toBe('low');
  });

  it('classifies mobile and narrow viewports as medium', () => {
    expect(qualityFor(device({ mobile: true }))).toBe('medium');
    expect(qualityFor(device({ width: 600 }))).toBe('medium');
  });

  it('classifies capable desktop hardware as high', () => {
    expect(qualityFor(device())).toBe('high');
  });

  it('caps total visible vehicles at 45 per map', () => {
    expect(VISIBLE_VEHICLE_TARGET).toBe(45);
  });

  it('draws 27 pedestrians in each playable map', () => {
    expect(VISIBLE_PEDESTRIAN_TARGET).toBe(27);
  });

  it('reduces visual load as quality drops', () => {
    expect(QUALITY_SETTINGS.low.cars).toBeLessThan(QUALITY_SETTINGS.high.cars);
    expect(QUALITY_SETTINGS.low.dprMax).toBeLessThan(QUALITY_SETTINGS.high.dprMax);
    expect(QUALITY_SETTINGS.low.shadows).toBe(false);
  });
});
