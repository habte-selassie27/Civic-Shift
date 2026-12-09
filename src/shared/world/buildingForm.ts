/**
 * Per-building form: footprint, height and colours, derived deterministically
 * from the building's id so the city has varied blocks instead of identical
 * boxes, and every renderer and the camera agree on the same sizes.
 */
import { hashString } from '../daily';
import { BUILDING_PROFILE, districtCenter, type CityBuilding } from '../city';
import type { BuildingKind } from '../types';

export type BuildingForm = {
  /** Footprint along world X and Z, in 3D world units (a tile is 1.15). */
  readonly width: number;
  readonly depth: number;
  /** Height in 3D world units. */
  readonly height: number;
  /** Wall colour (hex). */
  readonly color: string;
  /** Pitched-roof colour (hex). */
  readonly roof: string;
  /** Number of window rows on each visible face. */
  readonly floors: number;
};

type Family = 'house' | 'block' | 'tower' | 'shed' | 'civic' | 'open';

const FAMILY: Partial<Record<BuildingKind, Family>> = {
  home: 'house', shop: 'house', restaurant: 'house', school: 'house', community: 'house', shelter: 'house',
  apartment: 'block', hotel: 'block', clinic: 'block', medical_supply: 'block', emergency_center: 'block',
  office: 'tower', tower: 'tower',
  warehouse: 'shed', factory: 'shed', logistics: 'shed', bus_terminal: 'shed', rail_station: 'shed',
  power_station: 'shed', substation: 'shed', transformer: 'shed', water_plant: 'shed', pump: 'shed',
  hospital: 'civic', city_hall: 'civic', church: 'civic', civic: 'civic', fire: 'civic', ambulance: 'civic',
  park: 'open', forest: 'open', recreation: 'open', reservoir: 'open', market: 'house',
};

/** Footprint range (min, max) and height multiplier range by family. */
const SHAPE: Record<Family, { readonly foot: readonly [number, number]; readonly tall: readonly [number, number] }> = {
  house: { foot: [0.6, 0.8], tall: [0.85, 1.2] },
  block: { foot: [0.72, 0.88], tall: [0.85, 1.35] },
  tower: { foot: [0.66, 0.8], tall: [0.9, 1.5] },
  shed: { foot: [0.84, 0.96], tall: [0.75, 1.05] },
  civic: { foot: [0.82, 0.82], tall: [1, 1] },
  open: { foot: [0.82, 0.82], tall: [1, 1] },
};

const HOUSE_WALLS = ['#d8b391', '#c98f72', '#e0cfa9', '#b9c4b0', '#a9b8c6', '#d6a27a', '#cdbfa8'];
const ROOFS = ['#8b5e4b', '#6e5a52', '#9a4e3c', '#5f6a6e', '#7a6040'];

const unit = (seed: number, salt: number): number => ((seed >>> salt) % 1000) / 1000;

const shade = (hex: string, amount: number): string => {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift: number): number => {
    const c = (value >> shift) & 0xff;
    const next = amount >= 0 ? c + (255 - c) * amount : c * (1 + amount);
    return Math.max(0, Math.min(255, Math.round(next)));
  };
  return `#${((channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).padStart(6, '0')}`;
};

const downtown = districtCenter('downtown');

const cache = new Map<string, BuildingForm>();

export const buildingForm = (building: CityBuilding): BuildingForm => {
  const cached = cache.get(building.id);
  if (cached) return cached;
  const profile = BUILDING_PROFILE[building.kind];
  const family = FAMILY[building.kind] ?? 'block';
  const shape = SHAPE[family];
  const seed = hashString(`form:${building.id}`);
  const span = (range: readonly [number, number], salt: number): number => range[0] + (range[1] - range[0]) * unit(seed, salt);
  const width = span(shape.foot, 0);
  // Mostly square, sometimes a longer side, never thinner than a house.
  const depth = Math.max(shape.foot[0], Math.min(shape.foot[1], width * (0.88 + unit(seed, 3) * 0.24)));
  let height = profile.height * span(shape.tall, 6);
  // A skyline: towers and blocks rise towards the downtown core.
  if ((family === 'tower' || family === 'block') && building.district === 'downtown') {
    const distance = Math.hypot(building.x - downtown.x, building.y - downtown.y);
    height *= 1 + 0.6 * Math.max(0, 1 - distance / 5);
  }
  const color = family === 'house' && building.kind === 'home'
    ? HOUSE_WALLS[seed % HOUSE_WALLS.length]!
    : shade(profile.color, (unit(seed, 9) - 0.5) * 0.18);
  const form: BuildingForm = {
    width,
    depth,
    height,
    color,
    roof: ROOFS[(seed >>> 12) % ROOFS.length]!,
    floors: Math.max(1, Math.min(6, Math.round(height / 0.42))),
  };
  cache.set(building.id, form);
  return form;
};
