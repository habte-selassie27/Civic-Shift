export type QualityTier = 'low' | 'medium' | 'high';

/** Total vehicles drawn per map: ambient traffic fills the rest of the fleet. */
export const VISIBLE_VEHICLE_TARGET = 45;

/** Fixed pedestrian population drawn in each playable city view. */
export const VISIBLE_PEDESTRIAN_TARGET = 27;

export type DeviceProfile = {
  readonly hardwareConcurrency: number;
  readonly deviceMemory: number;
  readonly width: number;
  readonly mobile: boolean;
};

/** Pure, testable quality classifier used by the renderer. */
export const qualityFor = (device: DeviceProfile): QualityTier => {
  if (device.hardwareConcurrency <= 2 || device.deviceMemory <= 2) return 'low';
  if (device.mobile || device.width <= 700) return 'medium';
  if (device.hardwareConcurrency >= 8 && device.deviceMemory >= 8) return 'high';
  return 'medium';
};

export const QUALITY_SETTINGS: Record<
  QualityTier,
  {
    dprMax: number;
    shadows: boolean;
    cars: number;
    trees: number;
    civilians: number;
    rain: number;
    smoke: boolean;
  }
> = {
  low: { dprMax: 1, shadows: false, cars: 18, trees: 12, civilians: 12, rain: 24, smoke: false },
  medium: { dprMax: 1.35, shadows: true, cars: 40, trees: 24, civilians: 30, rain: 40, smoke: true },
  high: { dprMax: 1.75, shadows: true, cars: 70, trees: 40, civilians: 60, rain: 60, smoke: true },
};
