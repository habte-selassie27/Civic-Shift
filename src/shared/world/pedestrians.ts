/**
 * Lightweight citizen simulation.
 *
 * Pedestrians follow the same road graph + closures as vehicles, walk between
 * real buildings, gather in parks, and evacuate toward shelters when their
 * district is affected by an incident. Routes and poses are pure and derived
 * from authoritative data; renderers only interpolate the result.
 */

import { hashString } from '../daily';
import { CITY, type CityBuilding } from '../city';
import { CITY_GRAPH, findPath, nearestRoadNode, type GridPoint, type RoadGraph } from './road-graph';
import { segmentOrientation } from './vehicles';
import { pavementOffset } from './streetscape';

export type PedestrianKind = 'resident' | 'worker' | 'student' | 'medical' | 'shopper' | 'responder';
export type PedestrianActivity = 'walking' | 'waiting' | 'gathering' | 'evacuating';

export type PedestrianRoute = {
  readonly id: string;
  readonly kind: PedestrianKind;
  readonly color: string;
  readonly speed: number;
  readonly district: string;
  readonly activity: 'walk' | 'gather' | 'evacuate';
  readonly points: readonly GridPoint[];
  readonly cumulative: readonly number[];
  readonly length: number;
  readonly offset: number;
  /** Which side of the road this citizen uses: -1 or +1. */
  readonly side: 1 | -1;
};

export type PedestrianPose = {
  readonly id: string;
  readonly kind: PedestrianKind;
  readonly color: string;
  readonly x: number;
  readonly y: number;
  readonly orientation: number;
  readonly activity: PedestrianActivity;
};

export type PedestrianIncident = {
  readonly district?: string;
  readonly tile?: GridPoint;
};

export type PedestrianOptions = {
  readonly count: number;
  readonly cycleId: string;
  readonly blocked: ReadonlySet<string>;
  readonly incidents?: readonly PedestrianIncident[];
  readonly graph?: RoadGraph;
};

const PEDESTRIAN_COLORS: Record<PedestrianKind, string> = {
  resident: '#d8e0e6',
  worker: '#f2a65a',
  student: '#8fd3b8',
  medical: '#eaf2f4',
  shopper: '#d6b57e',
  responder: '#ff6b6b',
};

const PEDESTRIAN_SPEED: Record<PedestrianKind, number> = {
  resident: 0.9,
  worker: 1.0,
  student: 1.15,
  medical: 1.2,
  shopper: 0.85,
  responder: 1.4,
};

const SHELTER_KINDS = new Set(['shelter', 'emergency_center', 'city_hall', 'hospital', 'community']);
const PARK_KINDS = new Set(['park', 'forest', 'recreation']);

const seededRandom = (seed: string): (() => number) => {
  let state = hashString(seed) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

const kindFor = (building: CityBuilding, roll: number): PedestrianKind => {
  if (building.kind === 'hospital' || building.kind === 'clinic') return 'medical';
  if (PARK_KINDS.has(building.kind)) return roll < 0.5 ? 'student' : 'resident';
  if (['school', 'community'].includes(building.kind)) return 'student';
  if (['factory', 'warehouse', 'logistics', 'power_station', 'substation'].includes(building.kind)) return 'worker';
  if (['shop', 'restaurant', 'market', 'hotel'].includes(building.kind)) return 'shopper';
  return 'resident';
};

const cumulativeFor = (points: readonly GridPoint[]): number[] => {
  const result = [0];
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1]!;
    const point = points[i]!;
    result.push(result[i - 1]! + Math.abs(point.x - prev.x) + Math.abs(point.y - prev.y));
  }
  return result;
};

const nearIncident = (building: CityBuilding, incidents: readonly PedestrianIncident[]): boolean =>
  incidents.some((incident) => {
    if (incident.district === building.district) return true;
    if (!incident.tile) return false;
    return Math.abs(incident.tile.x - building.x) + Math.abs(incident.tile.y - building.y) <= 4;
  });

/**
 * Generate deterministic pedestrian routes anchored to real city buildings.
 * Affected districts route to shelters; some citizens head to parks instead of
 * another building. Closed or flooded roads are never traversed.
 */
export const createPedestrianRoutes = ({
  count,
  cycleId,
  blocked,
  incidents = [],
  graph = CITY_GRAPH,
}: PedestrianOptions): readonly PedestrianRoute[] => {
  const buildings = CITY.buildings;
  if (buildings.length === 0 || count <= 0) return [];
  const shelters = buildings.filter((building) => SHELTER_KINDS.has(building.kind));
  const parks = buildings.filter((building) => PARK_KINDS.has(building.kind));
  const random = seededRandom(`${cycleId}:pedestrians:v2`);
  const routes: PedestrianRoute[] = [];

  for (let index = 0; index < count; index += 1) {
    let chosen: PedestrianRoute | null = null;
    for (let attempt = 0; attempt < 6 && chosen === null; attempt += 1) {
      const origin = buildings[Math.floor(random() * buildings.length)]!;
      const affected = nearIncident(origin, incidents);
      const pool = affected && shelters.length > 0 ? shelters : random() < 0.28 && parks.length > 0 ? parks : buildings;
      const destination = pool[Math.floor(random() * pool.length)]!;
      if (destination.id === origin.id && pool === buildings) continue;

      const originNode = nearestRoadNode(graph, origin, blocked);
      const destinationNode = nearestRoadNode(graph, destination, blocked);
      if (!originNode || !destinationNode) continue;
      const path = findPath(graph, originNode.id, destinationNode.id, blocked);
      if (!path.ok || path.path.length < 2) continue;

      const roadPoints = path.path.map((node) => ({ x: node.x, y: node.y }));
      const points: GridPoint[] = [
        { x: origin.x, y: origin.y },
        ...roadPoints,
        { x: destination.x, y: destination.y },
      ];
      const kind = affected && random() < 0.35 ? 'responder' : kindFor(origin, random());
      const activity = affected ? 'evacuate' : pool === parks ? 'gather' : 'walk';
      chosen = {
        id: `pedestrian-${index}`,
        kind,
        color: PEDESTRIAN_COLORS[kind],
        speed: PEDESTRIAN_SPEED[kind],
        district: origin.district,
        activity,
        points,
        cumulative: cumulativeFor(points),
        length: cumulativeFor(points).at(-1) ?? 0,
        offset: random(),
        side: random() < 0.5 ? -1 : 1,
      };
    }
    if (chosen && chosen.length > 0) routes.push(chosen);
  }
  return routes;
};

/** Pause at the destination, measured in tiles of equivalent walking time. */
const DESTINATION_PAUSE = 1.6;

/** Position every citizen at `nowMs`: outbound walk, pause, return, repeat. */
export const pedestrianPosesAt = (
  routes: readonly PedestrianRoute[],
  nowMs: number,
): readonly PedestrianPose[] =>
  routes.map((route) => {
    const length = Math.max(0.001, route.length);
    const pause = DESTINATION_PAUSE;
    const cycle = length * 2 + pause;
    const distance = ((nowMs / 1000) * route.speed + route.offset * cycle) % cycle;
    const returning = distance > length + pause;
    const along = returning ? Math.max(0, cycle - distance) : distance;
    const atDestination = distance >= length && distance <= length + pause;

    let segment = 0;
    while (segment < route.points.length - 2 && route.cumulative[segment + 1]! < along) segment += 1;
    const start = route.points[segment]!;
    const end = route.points[segment + 1] ?? start;
    const segmentLength = Math.max(0.001, route.cumulative[segment + 1]! - route.cumulative[segment]!);
    const progress = Math.max(0, Math.min(1, (along - route.cumulative[segment]!) / segmentLength));
    const dx = (end.x - start.x) * (returning ? -1 : 1);
    const dy = (end.y - start.y) * (returning ? -1 : 1);
    const orientation = segmentOrientation({ x: 0, y: 0 }, { x: dx || 0.001, y: dy });

    const waiting = atDestination;
    const activity: PedestrianActivity = route.activity === 'evacuate'
      ? 'evacuating'
      : waiting
        ? route.activity === 'gather' ? 'gathering' : 'waiting'
        : 'walking';

    // Walk on the pavement lane beside the carriageway instead of down the
    // centre of the road. The offset is perpendicular to the current segment.
    const rawX = start.x + (end.x - start.x) * progress;
    const rawY = start.y + (end.y - start.y) * progress;
    const segmentDx = (end.x - start.x) * (returning ? -1 : 1);
    const segmentDy = (end.y - start.y) * (returning ? -1 : 1);
    // Keep to the outer pavement (never the median of a dual carriageway).
    // `side` is relative to the walking direction; turn it into east/south (+1)
    // or west/north (-1) for the shared streetscape.
    const travel: 'h' | 'v' = Math.abs(segmentDx) >= Math.abs(segmentDy) ? 'h' : 'v';
    const absolute: 1 | -1 = travel === 'h'
      ? (Math.sign(segmentDx || 1) * route.side > 0 ? 1 : -1)
      : (-Math.sign(segmentDy || 1) * route.side > 0 ? 1 : -1);
    const offset = pavementOffset(Math.round(rawX), Math.round(rawY), travel, absolute);
    const x = travel === 'v' ? rawX + offset : rawX;
    const y = travel === 'h' ? rawY + offset : rawY;

    return {
      id: route.id,
      kind: route.kind,
      color: route.color,
      x,
      y,
      orientation,
      activity,
    };
  });

/** One-shot poses for simple renderers. */
export const ambientPedestriansAt = (
  nowMs: number,
  options: PedestrianOptions,
): readonly PedestrianPose[] => pedestrianPosesAt(createPedestrianRoutes(options), nowMs);
