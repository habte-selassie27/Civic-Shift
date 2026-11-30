import type {
  BuildingKind,
  DistrictCivilianState,
  DistrictId,
} from './types';

export type CityTile = {
  readonly x: number;
  readonly y: number;
  readonly terrain: 'grass' | 'water' | 'road' | 'bridge' | 'park' | 'plaza';
  readonly district: DistrictId;
};

export type CityBuilding = {
  readonly id: string;
  readonly name: string;
  readonly kind: BuildingKind;
  readonly district: DistrictId;
  readonly x: number;
  readonly y: number;
  readonly health: number;
  readonly population: number;
  readonly importance: number;
  readonly vulnerability: number;
};

export type CityDistrict = {
  readonly id: DistrictId;
  readonly name: string;
  readonly color: string;
  readonly description: string;
};

export type CityMap = {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly CityTile[];
  readonly buildings: readonly CityBuilding[];
  readonly roads: readonly CityTile[];
  readonly districts: readonly CityDistrict[];
};

export const DISTRICTS: readonly CityDistrict[] = [
  { id: 'downtown', name: 'Downtown', color: '#d6b57e', description: 'Towers, commerce and dense traffic.' },
  { id: 'residential', name: 'Residential North', color: '#8fbf83', description: 'Homes, schools and neighbourhood streets.' },
  { id: 'riverside', name: 'Riverside', color: '#79b6cf', description: 'Waterfront homes, bridges and flood barriers.' },
  { id: 'industrial', name: 'Industrial District', color: '#b09d85', description: 'Factories, warehouses and logistics.' },
  { id: 'medical', name: 'Medical District', color: '#dfeaec', description: 'Hospital, clinics and ambulance services.' },
  { id: 'civic', name: 'Civic District', color: '#d8cbb0', description: 'City hall and community coordination.' },
  { id: 'energy', name: 'Energy District', color: '#e0a45c', description: 'Power station, substations and grid corridors.' },
  { id: 'water', name: 'Water District', color: '#72b7d6', description: 'Reservoir, treatment plant and pumps.' },
  { id: 'transport', name: 'Transport District', color: '#9aa9b5', description: 'Terminals, rail and freight routes.' },
  { id: 'green', name: 'Green District', color: '#79b288', description: 'Parks, forest and recreation areas.' },
];

const WIDTH = 20;
const HEIGHT = 20;

const hash = (seed: string): number => {
  let value = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    value ^= seed.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
};

const districtAt = (x: number, y: number): DistrictId => {
  if (x <= 3 && y >= 14) return 'water';
  if (x <= 1) return 'riverside';
  if (y <= 4 && x >= 4 && x <= 8) return 'green';
  if (y <= 5 && x >= 9 && x <= 15) return 'residential';
  if (x >= 16 && y <= 7) return 'industrial';
  if (x >= 16 && y >= 8 && y <= 12) return 'medical';
  if (x >= 16 && y >= 13) return 'energy';
  if (x >= 4 && x <= 7 && y >= 16) return 'transport';
  if (x >= 8 && x <= 13 && y >= 13 && y <= 16) return 'civic';
  if (x >= 8 && x <= 14 && y >= 6 && y <= 12) return 'downtown';
  return 'riverside';
};

const isRiver = (x: number): boolean => x === 1;

const isBridge = (x: number, y: number): boolean =>
  x === 1 && (y === 4 || y === 10 || y === 16);

const isRoad = (x: number, y: number): boolean => {
  if (isRiver(x)) return isBridge(x, y);
  const main = x === 3 || x === 8 || x === 14 || y === 5 || y === 12 || y === 17;
  const secondary = x % 4 === 0 || y % 4 === 0;
  return main || secondary;
};

const BUILDING_POOL: Record<DistrictId, readonly BuildingKind[]> = {
  downtown: ['office', 'office', 'hotel', 'shop', 'restaurant', 'tower'],
  residential: ['home', 'home', 'apartment', 'school', 'home'],
  riverside: ['home', 'shelter', 'warehouse', 'restaurant'],
  industrial: ['factory', 'warehouse', 'logistics', 'substation'],
  medical: ['hospital', 'clinic', 'ambulance', 'medical_supply'],
  civic: ['city_hall', 'community', 'emergency_center', 'office'],
  energy: ['power_station', 'substation', 'transformer', 'warehouse'],
  water: ['water_plant', 'reservoir', 'pump', 'warehouse'],
  transport: ['bus_terminal', 'rail_station', 'logistics', 'warehouse'],
  green: ['park', 'forest', 'recreation', 'community'],
  commercial: ['shop', 'office', 'restaurant'],
  transit: ['bus_terminal', 'rail_station', 'logistics'],
};

/** District-specific objective chains; each scenario mission inherits its district chain. */
export const DISTRICT_OBJECTIVES: Record<DistrictId, readonly string[]> = {
  downtown: ['Survey affected towers', 'Establish traffic perimeter', 'Evacuate occupied floors', 'Restore district power', 'Reopen streets'],
  residential: ['Check household safety', 'Evacuate vulnerable residents', 'Restore water supply', 'Reopen local streets'],
  riverside: ['Locate drainage blockage', 'Deploy water rescue', 'Protect waterfront homes', 'Repair drainage', 'Reopen bridge access'],
  industrial: ['Inspect facility hazards', 'Contain industrial fire', 'Rescue site workers', 'Repair plant equipment', 'Secure logistics route'],
  medical: ['Protect the hospital', 'Restore emergency power', 'Deliver medical supplies', 'Dispatch ambulances', 'Stabilize patient capacity'],
  civic: ['Coordinate city response', 'Secure public buildings', 'Restore communications', 'Confirm community directive'],
  energy: ['Inspect damaged substation', 'Dispatch utility engineers', 'Deliver spare components', 'Repair transformer', 'Restore district grid'],
  water: ['Survey pump station', 'Check water quality', 'Restore pump operation', 'Clear contamination', 'Stabilize reservoir'],
  transport: ['Clear blocked route', 'Rescue stranded passengers', 'Deploy engineering crew', 'Repair road surface', 'Reopen transport link'],
  green: ['Survey storm damage', 'Clear fallen trees', 'Protect recreation areas', 'Restore green corridor'],
  commercial: ['Inspect shops', 'Protect stock', 'Restore power', 'Reopen market'],
  transit: ['Inspect transit route', 'Clear blockage', 'Restore service'],
};

export const initialCivilianState = (): Record<string, DistrictCivilianState> => {
  const result: Record<string, DistrictCivilianState> = {};
  for (const district of DISTRICTS) {
    const buildings = CITY.buildings.filter((building) => building.district === district.id);
    const population = buildings.reduce((sum, building) => sum + building.population, 0);
    result[district.id] = {
      district: district.id,
      population,
      atRisk: Math.round(population * 0.12),
      evacuated: 0,
      shelter: Math.round(population * 0.04),
      medicalDemand: Math.round(population * 0.03),
      safety: 70,
      wellbeing: 70,
    };
  }
  return result;
};

export type BuildingShape =
  | 'gable'
  | 'flat'
  | 'stepped'
  | 'tower'
  | 'dome'
  | 'steeple'
  | 'chimney'
  | 'tank'
  | 'canopy'
  | 'green';

export const BUILDING_PROFILE: Record<
  BuildingKind,
  { color: string; height: number; shape: BuildingShape }
> = {
  home: { color: '#d8b391', height: 0.95, shape: 'gable' },
  apartment: { color: '#c8a98f', height: 1.7, shape: 'gable' },
  office: { color: '#a9b6c0', height: 2.4, shape: 'stepped' },
  hotel: { color: '#c9b39c', height: 2.1, shape: 'stepped' },
  shop: { color: '#d6b57e', height: 0.8, shape: 'gable' },
  restaurant: { color: '#dca77a', height: 0.8, shape: 'gable' },
  hospital: { color: '#eaf2f4', height: 1.55, shape: 'flat' },
  clinic: { color: '#dce8ea', height: 1.0, shape: 'flat' },
  ambulance: { color: '#dfeaea', height: 0.9, shape: 'canopy' },
  medical_supply: { color: '#c8d5d8', height: 0.85, shape: 'flat' },
  school: { color: '#d9c39b', height: 1.0, shape: 'gable' },
  fire: { color: '#c87a67', height: 1.15, shape: 'canopy' },
  civic: { color: '#dfd3b4', height: 1.4, shape: 'dome' },
  church: { color: '#e2d7bf', height: 1.25, shape: 'steeple' },
  city_hall: { color: '#e0d2b0', height: 1.9, shape: 'dome' },
  community: { color: '#d7c7a4', height: 1.0, shape: 'gable' },
  emergency_center: { color: '#d9a28c', height: 1.3, shape: 'stepped' },
  power: { color: '#9aa6b0', height: 1.25, shape: 'chimney' },
  power_station: { color: '#a0aab3', height: 1.6, shape: 'chimney' },
  substation: { color: '#9aa7ae', height: 0.9, shape: 'chimney' },
  transformer: { color: '#8f9aa2', height: 0.7, shape: 'chimney' },
  water: { color: '#b6d3da', height: 0.95, shape: 'tank' },
  water_plant: { color: '#a9c9d1', height: 1.3, shape: 'tank' },
  reservoir: { color: '#79b6d6', height: 0.6, shape: 'tank' },
  pump: { color: '#a6c2ca', height: 0.8, shape: 'tank' },
  shelter: { color: '#dfc59b', height: 0.85, shape: 'gable' },
  market: { color: '#d3b17d', height: 0.75, shape: 'canopy' },
  tower: { color: '#a2b8c0', height: 2.0, shape: 'tower' },
  bridge: { color: '#aeb8be', height: 0.35, shape: 'flat' },
  factory: { color: '#a99d8d', height: 1.15, shape: 'chimney' },
  warehouse: { color: '#b0a48f', height: 0.9, shape: 'gable' },
  logistics: { color: '#a8b0b8', height: 1.0, shape: 'canopy' },
  bus_terminal: { color: '#9fadb8', height: 0.9, shape: 'canopy' },
  rail_station: { color: '#98a6b2', height: 1.2, shape: 'canopy' },
  park: { color: '#7fae7d', height: 0.2, shape: 'green' },
  forest: { color: '#5f9468', height: 0.4, shape: 'green' },
  recreation: { color: '#8ebc85', height: 0.3, shape: 'green' },
};

const NAMES: Record<BuildingKind, string> = {
  home: 'Residential Home',
  apartment: 'Apartment Block',
  office: 'Office Tower',
  hotel: 'City Hotel',
  shop: 'Retail Shop',
  restaurant: 'Restaurant',
  factory: 'Industrial Factory',
  warehouse: 'Warehouse',
  hospital: 'Civic Hospital',
  clinic: 'Neighbourhood Clinic',
  ambulance: 'Ambulance Station',
  medical_supply: 'Medical Depot',
  school: 'Community School',
  fire: 'Fire Station',
  civic: 'Civic Building',
  church: 'City Church',
  city_hall: 'City Hall',
  community: 'Community Centre',
  emergency_center: 'Emergency Operations Centre',
  power: 'Power Station',
  power_station: 'Power Station',
  substation: 'Electrical Substation',
  transformer: 'Transformer Yard',
  water: 'Water Facility',
  water_plant: 'Water Treatment Plant',
  reservoir: 'Reservoir',
  pump: 'Pump Station',
  shelter: 'Emergency Shelter',
  market: 'Market Hall',
  tower: 'Communications Tower',
  bridge: 'Bridge',
  bus_terminal: 'Bus Terminal',
  rail_station: 'Rail Station',
  logistics: 'Logistics Depot',
  park: 'District Park',
  forest: 'Green Corridor',
  recreation: 'Recreation Ground',
};

const buildMap = (): CityMap => {
  const tiles: CityTile[] = [];
  const roads: CityTile[] = [];
  const buildings: CityBuilding[] = [];

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const district = districtAt(x, y);
      let terrain: CityTile['terrain'] = 'grass';
      if (isRiver(x) && !isBridge(x, y)) terrain = 'water';
      else if (isBridge(x, y)) terrain = 'bridge';
      else if (isRoad(x, y)) terrain = 'road';
      else if (district === 'green' && hash(`g:${x}:${y}`) % 3 === 0) terrain = 'park';
      else if (x === 10 && y === 14) terrain = 'plaza';
      const tile: CityTile = { x, y, terrain, district };
      tiles.push(tile);
      if (terrain === 'road' || terrain === 'bridge') roads.push(tile);

      if (terrain !== 'grass' || hash(`b:${x}:${y}`) % 100 > 72) continue;
      const pool = BUILDING_POOL[district];
      const kind = pool[hash(`k:${x}:${y}`) % pool.length]!;
      const seed = hash(`s:${x}:${y}`);
      buildings.push({
        id: `b-${x}-${y}`,
        name: `${NAMES[kind]} ${x + 1}${String.fromCharCode(65 + (y % 26))}`,
        kind,
        district,
        x,
        y,
        health: 70 + (seed % 31),
        population: kind === 'home' ? 4 + (seed % 6) : kind === 'apartment' || kind === 'office' ? 20 + (seed % 60) : 2 + (seed % 12),
        importance: kind === 'hospital' || kind === 'power_station' || kind === 'city_hall' ? 3 : 1,
        vulnerability: kind === 'factory' || kind === 'substation' || kind === 'reservoir' ? 3 : 1,
      });
    }
  }
  // Multi-storey residential stock is deterministic rather than random: the
  // apartment-fire incident needs a real apartment block to burn. (13,2) is a
  // free residential grass tile in the generated map.
  if (!buildings.some((building) => building.x === 13 && building.y === 2)) {
    buildings.push({
      id: 'b-13-2',
      name: 'Apartment Block 14C',
      kind: 'apartment',
      district: 'residential',
      x: 13,
      y: 2,
      health: 88,
      population: 48,
      importance: 1,
      vulnerability: 1,
    });
  }

  // Landmark civic/downtown stock that the random pool does not guarantee:
  // one church with a steeple and two extra hotels beside the main avenues.
  const landmarks: readonly CityBuilding[] = [
    {
      id: 'b-10-13', name: 'St. Civic Church', kind: 'church', district: 'civic',
      x: 10, y: 13, health: 94, population: 30, importance: 2, vulnerability: 1,
    },
    {
      id: 'b-11-6', name: 'Avenue Hotel 12G', kind: 'hotel', district: 'downtown',
      x: 11, y: 6, health: 90, population: 42, importance: 1, vulnerability: 1,
    },
    {
      id: 'b-13-10', name: 'Metro Hotel 14K', kind: 'hotel', district: 'downtown',
      x: 13, y: 10, health: 88, population: 38, importance: 1, vulnerability: 1,
    },
    {
      id: 'b-13-9', name: 'Central Market Hall', kind: 'market', district: 'downtown',
      x: 13, y: 9, health: 86, population: 24, importance: 2, vulnerability: 2,
    },
  ];
  for (const building of landmarks) {
    if (!buildings.some((existing) => existing.x === building.x && existing.y === building.y)) {
      buildings.push(building);
    }
  }

  return { width: WIDTH, height: HEIGHT, tiles, buildings, roads, districts: DISTRICTS };
};

export const CITY: CityMap = buildMap();

export const tileAt = (x: number, y: number): CityTile | undefined =>
  CITY.tiles.find((tile) => tile.x === x && tile.y === y);

export const buildingAt = (x: number, y: number): CityBuilding | undefined =>
  CITY.buildings.find((building) => building.x === x && building.y === y);

export const districtCenter = (id: DistrictId): { x: number; y: number } => {
  const members = CITY.buildings.filter((building) => building.district === id);
  if (members.length === 0) return { x: 10, y: 10 };
  const sx = members.reduce((sum, b) => sum + b.x, 0);
  const sy = members.reduce((sum, b) => sum + b.y, 0);
  return { x: sx / members.length, y: sy / members.length };
};
