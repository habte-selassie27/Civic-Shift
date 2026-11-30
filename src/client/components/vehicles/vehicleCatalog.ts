import type { TrafficKind } from '../../../shared/world/traffic';
import type { UnitType } from '../../../shared/types';

export type VehicleVariant =
  | 'compact'
  | 'sedan'
  | 'suv'
  | 'taxi'
  | 'van'
  | 'cargo'
  | 'bus'
  | 'ambulance'
  | 'fire'
  | 'police'
  | 'utility'
  | 'tanker'
  | 'garbage';

export type VehicleProfile = {
  readonly label: string;
  readonly length: number;
  readonly width: number;
  readonly body: string;
  readonly roof: string;
  readonly accent: string;
  readonly glass: string;
  readonly cabinRatio: number;
  readonly emergency: boolean;
  readonly bodyStyle: 'car' | 'van' | 'truck';
};

export const VEHICLE_PROFILES: Record<VehicleVariant, VehicleProfile> = {
  compact: { label: 'Compact car', length: 12, width: 6.4, body: '#d9c27f', roof: '#b9a365', accent: '#f2d98a', glass: '#b9d6e2', cabinRatio: 0.42, emergency: false , bodyStyle: 'car' },
  sedan: { label: 'Sedan', length: 14, width: 6.8, body: '#8fb2c4', roof: '#6f93a6', accent: '#c9e2ee', glass: '#b9d6e2', cabinRatio: 0.4, emergency: false , bodyStyle: 'car' },
  suv: { label: 'SUV', length: 14.5, width: 7.4, body: '#9fae9b', roof: '#7b8b7a', accent: '#c8d6c2', glass: '#b9d6e2', cabinRatio: 0.5, emergency: false , bodyStyle: 'car' },
  taxi: { label: 'Taxi', length: 13.5, width: 6.8, body: '#f2c247', roof: '#d9a52f', accent: '#fff0b0', glass: '#b9d6e2', cabinRatio: 0.42, emergency: false , bodyStyle: 'car' },
  van: { label: 'Delivery van', length: 15, width: 7.6, body: '#d8e0e4', roof: '#b4c0c6', accent: '#8fb7d6', glass: '#b9d6e2', cabinRatio: 0.38, emergency: false , bodyStyle: 'van' },
  cargo: { label: 'Cargo truck', length: 18, width: 8, body: '#a8b5bd', roof: '#7f8f99', accent: '#d9e2e8', glass: '#b9d6e2', cabinRatio: 0.3, emergency: false , bodyStyle: 'truck' },
  bus: { label: 'City bus', length: 20, width: 8, body: '#79a9c4', roof: '#5d8aa3', accent: '#dcecf5', glass: '#c3e0ec', cabinRatio: 0.72, emergency: false , bodyStyle: 'truck' },
  ambulance: { label: 'Ambulance', length: 16, width: 7.4, body: '#eef4f5', roof: '#cbdde2', accent: '#ff5d5d', glass: '#b9d6e2', cabinRatio: 0.42, emergency: true , bodyStyle: 'van' },
  fire: { label: 'Fire engine', length: 18, width: 8, body: '#c84a3f', roof: '#9c382f', accent: '#f4d9a0', glass: '#b9d6e2', cabinRatio: 0.34, emergency: true , bodyStyle: 'truck' },
  police: { label: 'Police car', length: 14.5, width: 7, body: '#e8eef2', roof: '#aebdc7', accent: '#3f6ea8', glass: '#b9d6e2', cabinRatio: 0.42, emergency: true , bodyStyle: 'car' },
  utility: { label: 'Utility truck', length: 17, width: 8, body: '#e0a45c', roof: '#bd843d', accent: '#f5d19b', glass: '#b9d6e2', cabinRatio: 0.32, emergency: true , bodyStyle: 'truck' },
  tanker: { label: 'Water tanker', length: 19, width: 8, body: '#77b7cf', roof: '#568fa5', accent: '#cfe9f2', glass: '#b9d6e2', cabinRatio: 0.28, emergency: false , bodyStyle: 'truck' },
  garbage: { label: 'Refuse truck', length: 18, width: 8.4, body: '#6f9b72', roof: '#547a58', accent: '#c3ddc5', glass: '#b9d6e2', cabinRatio: 0.3, emergency: false , bodyStyle: 'truck' },
};

export const variantForUnitType = (type: UnitType): VehicleVariant => {
  if (type === 'medical') return 'ambulance';
  if (type === 'engineer') return 'utility';
  if (type === 'supply') return 'van';
  return 'fire';
};

export const variantForTrafficKind = (kind: TrafficKind, seed = 0): VehicleVariant => {
  switch (kind) {
    case 'taxi': return 'taxi';
    case 'bus': return 'bus';
    case 'van': return 'van';
    case 'truck': return seed % 3 === 0 ? 'tanker' : seed % 3 === 1 ? 'garbage' : 'cargo';
    default: return seed % 2 === 0 ? 'compact' : 'sedan';
  }
};

export const variantForUnitId = (id: string): VehicleVariant => {
  if (id.includes('rescue')) return 'fire';
  if (id.includes('engineer')) return 'utility';
  if (id.includes('medical')) return 'ambulance';
  if (id.includes('supply')) return 'van';
  if (id.includes('bus')) return 'bus';
  if (id.includes('garbage')) return 'garbage';
  if (id.includes('tanker')) return 'tanker';
  if (id.includes('police')) return 'police';
  if (id.includes('taxi')) return 'taxi';
  if (id.includes('suv')) return 'suv';
  return 'sedan';
};
