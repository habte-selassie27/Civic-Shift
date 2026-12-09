/**
 * Streetscape: how each road tile is laid out, and the shape of the river.
 *
 * Pure and deterministic, shared by the 2D map, the 3D city and the citizen
 * simulation so all three agree on where pavements, medians, crossings and
 * riverbanks are.
 *
 * - A tile edge that faces a non-road tile gets a kerb and a pavement.
 * - Two parallel roads side by side (the dual carriageways at x = 3/4,
 *   y = 4/5 and y = 16/17) share a planted median, never a pavement.
 * - Zebra crossings sit on the approaches to junctions where an avenue or
 *   street meets another road.
 */
import { CITY, RIVER_X, buildingAt, tileAt, type CityTile, type RoadClass } from '../city';

export type Side = 'n' | 's' | 'e' | 'w';
export const SIDES: readonly Side[] = ['n', 's', 'e', 'w'];

/** What lies beyond one edge of a road tile. */
export type EdgeKind =
  /** The road continues: open asphalt. */
  | 'open'
  /** A parallel road runs alongside: shared central median. */
  | 'median'
  /** Pavement and kerb (land, buildings, parks). */
  | 'kerb'
  /** River: embankment wall instead of a pavement. */
  | 'water';

export type RoadAxis = 'h' | 'v' | 'junction';

export type RoadLayout = {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly road: RoadClass;
  readonly axis: RoadAxis;
  readonly edges: Readonly<Record<Side, EdgeKind>>;
  /** Edges of this tile that carry a zebra crossing (they face a junction). */
  readonly crossings: readonly Side[];
  /** A signalised junction (an avenue meets another through road). */
  readonly signals: boolean;
};

const DELTA: Record<Side, { readonly dx: number; readonly dy: number }> = {
  n: { dx: 0, dy: -1 },
  s: { dx: 0, dy: 1 },
  e: { dx: 1, dy: 0 },
  w: { dx: -1, dy: 0 },
};

export const sideDelta = (side: Side): { readonly dx: number; readonly dy: number } => DELTA[side];

const key = (x: number, y: number): string => `${x},${y}`;
const roadTiles = new Map<string, CityTile>(CITY.roads.map((tile) => [key(tile.x, tile.y), tile]));
const isRoad = (x: number, y: number): boolean => roadTiles.has(key(x, y));

/** Length of the straight run of road through (x, y) along one axis. */
const runLength = (x: number, y: number, dx: number, dy: number): number => {
  let length = 1;
  for (let step = 1; isRoad(x + dx * step, y + dy * step); step += 1) length += 1;
  for (let step = 1; isRoad(x - dx * step, y - dy * step); step += 1) length += 1;
  return length;
};

/** A run shorter than this is the width of a dual carriageway, not a road along that axis. */
const MIN_RUN = 3;

const layoutFor = (tile: CityTile): Omit<RoadLayout, 'crossings' | 'signals'> => {
  const horizontal = runLength(tile.x, tile.y, 1, 0) >= MIN_RUN;
  const vertical = runLength(tile.x, tile.y, 0, 1) >= MIN_RUN;
  const axis: RoadAxis = horizontal && vertical ? 'junction' : vertical ? 'v' : 'h';
  const edges = {} as Record<Side, EdgeKind>;
  for (const side of SIDES) {
    const { dx, dy } = DELTA[side];
    const nx = tile.x + dx;
    const ny = tile.y + dy;
    if (isRoad(nx, ny)) {
      const along = dx !== 0 ? horizontal : vertical;
      edges[side] = along ? 'open' : 'median';
    } else {
      edges[side] = tileAt(nx, ny)?.terrain === 'water' ? 'water' : 'kerb';
    }
  }
  return { key: key(tile.x, tile.y), x: tile.x, y: tile.y, road: tile.road ?? 'street', axis, edges };
};

const buildLayouts = (): ReadonlyMap<string, RoadLayout> => {
  const base = new Map(CITY.roads.map((tile) => [key(tile.x, tile.y), layoutFor(tile)]));
  const result = new Map<string, RoadLayout>();
  for (const layout of base.values()) {
    const crossings: Side[] = [];
    if (layout.axis !== 'junction' && layout.road !== 'bridge' && layout.road !== 'service') {
      for (const side of SIDES) {
        if (layout.edges[side] !== 'open') continue;
        const { dx, dy } = DELTA[side];
        const next = base.get(key(layout.x + dx, layout.y + dy));
        if (next?.axis !== 'junction') continue;
        // Only busy junctions get zebra crossings.
        if (layout.road === 'avenue' || layout.road === 'street' || next.road === 'avenue') crossings.push(side);
      }
    }
    let signals = false;
    if (layout.axis === 'junction' && layout.road === 'avenue') {
      // Signals where the avenue meets a through road on the other axis.
      signals = SIDES.some((side) => layout.edges[side] === 'open' && base.get(key(layout.x + DELTA[side].dx, layout.y + DELTA[side].dy))?.road !== 'local');
    }
    result.set(layout.key, { ...layout, crossings, signals });
  }
  return result;
};

/** Layout of every road and bridge tile, keyed `x,y`. */
export const ROAD_LAYOUTS: ReadonlyMap<string, RoadLayout> = buildLayouts();

export const roadLayoutAt = (x: number, y: number): RoadLayout | undefined => ROAD_LAYOUTS.get(key(x, y));

/** Visual widths, in tiles, used by both renderers. */
export const STREET_METRICS = {
  /** Pavement width inside the road tile, by road class. */
  pavement: { avenue: 0.17, street: 0.18, local: 0.22, service: 0.12, bridge: 0.12 } as Record<RoadClass, number>,
  kerb: 0.035,
  /** Half-width of the planted median straddling the shared edge. */
  medianHalf: 0.1,
} as const;

/** Asphalt colours by road class (day). */
export const ROAD_COLORS: Record<RoadClass, string> = {
  avenue: '#5d656d',
  street: '#6c747c',
  local: '#7a8086',
  service: '#6e6a62',
  bridge: '#8d979e',
};

/**
 * Pedestrian lane offset for a citizen walking along a road tile, in tiles
 * from the tile centre. Citizens walk on the pavement of the outer kerb, so
 * on a dual carriageway they keep to the outside instead of the median.
 * Returns the signed offset for the requested side (+1 = east/south).
 */
export const pavementOffset = (x: number, y: number, travel: 'h' | 'v', side: 1 | -1): number => {
  const layout = roadLayoutAt(x, y);
  const edgeOffset = 0.5 - (layout ? STREET_METRICS.pavement[layout.road] / 2 : 0.09);
  if (!layout) return side * edgeOffset;
  const [positive, negative]: [Side, Side] = travel === 'h' ? ['s', 'n'] : ['e', 'w'];
  const want = side === 1 ? positive : negative;
  if (layout.edges[want] === 'kerb' || layout.edges[want] === 'water') return side * edgeOffset;
  const other = side === 1 ? negative : positive;
  // The requested side is a median or open road: use the other side's pavement.
  if (layout.edges[other] === 'kerb') return -side * edgeOffset;
  return side * edgeOffset;
};

// ---- River ----------------------------------------------------------------

export type RiverSample = {
  /** Tile-space y of this cross-section. */
  readonly y: number;
  /** Tile-space x of the west and east waterline. */
  readonly west: number;
  readonly east: number;
};

/** Smooth deterministic wobble in [-1, 1]. */
const wobble = (y: number, seed: number): number =>
  Math.sin(y * 0.83 + seed) * 0.6 + Math.sin(y * 1.91 + seed * 2.3) * 0.4;

/**
 * The river's two banks, sampled every quarter tile from the top edge to the
 * bottom edge of the city. The west bank is walled against the riverside road
 * (x = 0); the east bank widens into open lots at x = 2 where nothing is
 * built, so the river's width changes naturally along its course.
 */
const buildRiver = (): readonly RiverSample[] => {
  const samples: RiverSample[] = [];
  const freeLot = (y: number): boolean => {
    const tile = tileAt(RIVER_X + 1, y);
    return Boolean(tile && tile.terrain === 'grass' && !buildingAt(RIVER_X + 1, y));
  };
  // How far east the bank may reach in each row: into a free lot, or just to the tile edge.
  const reach = (row: number): number => (freeLot(row) ? 0.62 : 0);
  for (let y = -0.5; y <= CITY.height - 0.5 + 1e-9; y += 0.25) {
    const row = Math.round(y);
    const frac = y - (row - 0.5); // 0..1 within the row
    // The bank swells into a free lot and tapers to nothing at the lot's edge,
    // unless the next lot is free too, so the river never touches a building.
    const towardsNext = frac >= 0.5;
    const continues = reach(towardsNext ? row + 1 : row - 1) > 0;
    const shape = continues ? 1 : Math.sin(Math.PI * frac);
    const bulge = reach(row) * shape;
    const west = RIVER_X - 0.5 + 0.08 + wobble(y, 1.7) * 0.04;
    const east = RIVER_X + 0.5 - 0.06 + wobble(y, 4.1) * 0.06 + bulge * (0.75 + 0.25 * wobble(y, 7.3));
    samples.push({ y, west, east });
  }
  return samples;
};

export const RIVER_PROFILE: readonly RiverSample[] = buildRiver();

/** Open lots on the river's east bank that get reeds, rocks and a shoreline. */
export const RIVERBANK_LOTS: readonly { readonly x: number; readonly y: number }[] = CITY.tiles
  .filter((tile) => tile.x === RIVER_X + 1 && tile.terrain === 'grass' && !buildingAt(tile.x, tile.y))
  .map((tile) => ({ x: tile.x, y: tile.y }));
