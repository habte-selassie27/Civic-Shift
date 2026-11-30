/**
 * Real vehicle entities on the road graph.
 *
 * Vehicles are authoritative simulation state (server-persisted), NOT
 * decorative SVG. Movement is TIME-PARAMETERIZED and deterministic: given a
 * route, a start timestamp, and a speed, any client can compute the exact pose
 * at any `now` — so a reconnecting client reconstructs the same truth, and
 * renderers may interpolate smoothly between ticks without being authoritative.
 */

import { CITY } from '../city';
import { tileToScreen, type Point } from '../iso';
import { TILE_HEIGHT, TILE_WIDTH } from '../constants';
import type { UnitType, Vehicle, VehiclePhase, VehicleStatus } from '../types';
import { CITY_GRAPH, nodeById, roadKeyFor, type GridPoint, type RoadGraph, type RoadNode } from './road-graph';

/** Speed in tiles/second per vehicle class. */
export const VEHICLE_SPEED: Record<UnitType, number> = {
  rescue: 4.2,
  engineer: 3.4,
  medical: 4.4,
  supply: 3.1,
};

/** Work duration (ms) per vehicle class before becoming available again. */
export const WORK_DURATION_MS: Record<UnitType, number> = {
  rescue: 4200,
  engineer: 5200,
  medical: 3800,
  supply: 4600,
};

/** Emergency (lights-flashing) vehicle classes. */
export const EMERGENCY_TYPES: readonly UnitType[] = ['rescue', 'engineer', 'medical'];



const STATION_KINDS: Record<UnitType, readonly string[]> = {
  rescue: ['fire', 'emergency_center', 'shelter', 'city_hall'],
  engineer: ['emergency_center', 'logistics', 'substation', 'water_plant', 'power_station', 'transformer'],
  medical: ['ambulance', 'hospital', 'clinic', 'emergency_center'],
  supply: ['logistics', 'bus_terminal', 'rail_station', 'warehouse', 'emergency_center'],
};

const roadNear = (x: number, y: number, graph: RoadGraph): RoadNode | undefined => {
  let best: RoadNode | undefined;
  let bestDist = Infinity;
  for (const node of graph.nodes) {
    const d = Math.abs(node.x - x) + Math.abs(node.y - y);
    if (d < bestDist || (d === bestDist && best !== undefined && node.id < best.id)) {
      best = node;
      bestDist = d;
    }
  }
  return best;
};

const stationFor = (
  type: UnitType,
  graph: RoadGraph,
  index: number,
  city: typeof CITY,
): { node: RoadNode | undefined; name: string } => {
  const kinds = STATION_KINDS[type];
  const buildings = city.buildings.filter((b) => kinds.includes(b.kind));
  const chosen = buildings[index % Math.max(1, buildings.length)];
  if (chosen) {
    return { node: roadNear(chosen.x, chosen.y, graph), name: chosen.name };
  }
  // Deterministic fallback: spread across road nodes.
  const node = graph.nodes[(index * 7) % Math.max(1, graph.nodes.length)];
  return { node, name: `${type} station` };
};

const VEHICLE_BLUEPRINTS: readonly { readonly id: string; readonly type: UnitType; readonly name: string; readonly stationIndex: number }[] = [
  { id: 'rescue-1', type: 'rescue', name: 'Rescue 1', stationIndex: 0 },
  { id: 'rescue-2', type: 'rescue', name: 'Rescue 2', stationIndex: 1 },
  { id: 'rescue-3', type: 'rescue', name: 'Rescue 3', stationIndex: 2 },
  { id: 'engineer-1', type: 'engineer', name: 'Engineering 1', stationIndex: 0 },
  { id: 'engineer-2', type: 'engineer', name: 'Engineering 2', stationIndex: 1 },
  { id: 'engineer-3', type: 'engineer', name: 'Engineering 3', stationIndex: 2 },
  { id: 'medical-1', type: 'medical', name: 'Ambulance 1', stationIndex: 0 },
  { id: 'medical-2', type: 'medical', name: 'Ambulance 2', stationIndex: 1 },
  { id: 'supply-1', type: 'supply', name: 'Supply 1', stationIndex: 0 },
  { id: 'supply-2', type: 'supply', name: 'Supply 2', stationIndex: 1 },
];

/** Deterministic starter fleet stationed on connected road nodes. */
export const createFleet = (graph: RoadGraph = CITY_GRAPH, city: typeof CITY = CITY): Vehicle[] =>
  VEHICLE_BLUEPRINTS.map((bp) => {
    const station = stationFor(bp.type, graph, bp.stationIndex, city);
    const node = station.node;
    return {
      id: bp.id,
      type: bp.type,
      name: bp.name,
      stationName: station.name,
      position: node ? { x: node.x, y: node.y } : { x: 0, y: 0 },
      currentNodeId: node?.id ?? null,
      homeNodeId: node?.id ?? null,
      destinationNodeId: null,
      destination: null,
      route: [],
      phase: 'none' as VehiclePhase,
      speed: VEHICLE_SPEED[bp.type],
      orientation: 0,
      assignedMission: null,
      incidentId: null,
      operationId: null,
      status: 'available' as VehicleStatus,
      health: 100,
      available: true,
      ownerKey: 'municipal',
      doctrine: null,
      action: null,
      targetKey: null,
      units: 1,
      departedAt: null,
      travelDurationMs: 0,
      workStartedAt: null,
      workDurationMs: 0,
      completedAt: null,
    };
  });

// ---------- Geometry / orientation ----------

const segScreenVector = (a: GridPoint, b: GridPoint): Point => ({
  x: (b.x - a.x - (b.y - a.y)) * (TILE_WIDTH / 2),
  y: (b.x - a.x + (b.y - a.y)) * (TILE_HEIGHT / 2),
});

/** Orientation angle (radians, screen space) of travel from a→b. */
export const segmentOrientation = (a: GridPoint, b: GridPoint): number => {
  const v = segScreenVector(a, b);
  if (v.x === 0 && v.y === 0) return 0;
  return Math.atan2(v.y, v.x);
};

/** Angular shortest-path interpolation (smooth turning at intersections). */
export const smoothOrientation = (current: number, target: number, maxStep = 0.25): number => {
  let delta = (target - current) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  if (Math.abs(delta) <= maxStep) return normalizeAngle(target);
  return normalizeAngle(current + Math.sign(delta) * maxStep);
};

export const normalizeAngle = (angle: number): number => {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
};

// ---------- Pose ----------

export type VehiclePose = {
  readonly position: GridPoint; // grid coordinates (float)
  readonly screen: Point; // projected screen
  readonly orientation: number;
  readonly currentNodeId: string | null;
  readonly segmentIndex: number;
  readonly segmentProgress: number; // 0..1 along current segment
  readonly travelProgress: number; // 0..1 along whole route
  readonly moving: boolean;
  readonly status: VehicleStatus;
};

const isoScreen = (p: GridPoint): Point => tileToScreen(p.x, p.y);

/** Fraction of total route distance covered, purely from timestamps + speed. */
export const travelProgressAt = (vehicle: Vehicle, nowMs: number): number => {
  if (vehicle.phase === 'none' || !vehicle.departedAt || vehicle.travelDurationMs <= 0) return 1;
  const elapsed = Math.max(0, nowMs - Date.parse(vehicle.departedAt));
  return Math.min(1, elapsed / vehicle.travelDurationMs);
};

const routePoints = (route: readonly string[], graph: RoadGraph): GridPoint[] => {
  const pts: GridPoint[] = [];
  for (const id of route) {
    const node = nodeById(graph, id);
    if (node) pts.push({ x: node.x, y: node.y });
  }
  return pts;
};

/** Cumulative arc lengths along a polyline. */
const arcLengths = (pts: readonly GridPoint[]): number[] => {
  const lens = [0];
  for (let i = 1; i < pts.length; i += 1) {
    lens.push(lens[i - 1]! + Math.abs(pts[i]!.x - pts[i - 1]!.x) + Math.abs(pts[i]!.y - pts[i - 1]!.y));
  }
  return lens;
};

/**
 * Compute the pose of a vehicle at `nowMs`. Pure; no state mutation; safe for
 * rendering interpolation, reconnection replay, and tests.
 */
export const vehiclePoseAt = (vehicle: Vehicle, nowMs: number, graph: RoadGraph = CITY_GRAPH): VehiclePose => {
  const moving = vehicle.phase !== 'none' && vehicle.route.length >= 2;
  if (!moving) {
    return {
      position: vehicle.position,
      screen: isoScreen(vehicle.position),
      orientation: vehicle.orientation,
      currentNodeId: vehicle.currentNodeId,
      segmentIndex: 0,
      segmentProgress: 0,
      travelProgress: 1,
      moving: false,
      status: vehicle.status,
    };
  }

  const pts = routePoints(vehicle.route, graph);
  const lens = arcLengths(pts);
  const total = lens[lens.length - 1] ?? 0;
  const t = travelProgressAt(vehicle, nowMs);
  const targetDist = t * total;

  // Find current segment by arc length.
  let seg = 0;
  while (seg < pts.length - 2 && lens[seg + 1]! < targetDist) seg += 1;
  const segStart = pts[seg]!;
  const segEnd = pts[seg + 1] ?? segStart;
  const segLen = (lens[seg + 1] ?? lens[seg]!) - lens[seg]!;
  const segProg = segLen <= 0 ? 0 : Math.max(0, Math.min(1, (targetDist - lens[seg]!) / segLen));

  const position: GridPoint = {
    x: segStart.x + (segEnd.x - segStart.x) * segProg,
    y: segStart.y + (segEnd.y - segStart.y) * segProg,
  };
  // Smoothly blend orientation into the current segment direction; when very
  // close to a corner, blend toward the next segment so turns aren't abrupt.
  let orientation = segmentOrientation(segStart, segEnd);
  const nextSeg = pts[seg + 2];
  if (nextSeg && segProg > 0.8) {
    const nextAngle = segmentOrientation(segEnd, nextSeg);
    const blend = (segProg - 0.8) / 0.2;
    let delta = (nextAngle - orientation) % (Math.PI * 2);
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    orientation = normalizeAngle(orientation + delta * blend * 0.5);
  }

  const currentNodeId =
    segProg >= 1 || targetDist >= (lens[seg + 1] ?? 0) ? vehicle.route[seg + 1] ?? null : vehicle.route[seg] ?? null;

  const status: VehicleStatus = t >= 1 ? (vehicle.status === 'returning' ? 'returning' : vehicle.status) : vehicle.phase === 'returning' ? 'returning' : 'traveling';

  return {
    position,
    screen: isoScreen(position),
    orientation,
    currentNodeId,
    segmentIndex: seg,
    segmentProgress: segProg,
    travelProgress: t,
    moving: t < 1,
    status,
  };
};

/** Screen-space polyline for a vehicle's active route (route visualization). */
export const routeScreenPoints = (vehicle: Vehicle, graph: RoadGraph = CITY_GRAPH): Point[] =>
  routePoints(vehicle.route, graph).map(isoScreen);

// ---------- Timeline / settlement ----------

export const workEndsAtMs = (vehicle: Vehicle): number | null =>
  vehicle.workStartedAt ? Date.parse(vehicle.workStartedAt) + vehicle.workDurationMs : null;

export const travelEndsAtMs = (vehicle: Vehicle): number | null =>
  vehicle.departedAt ? Date.parse(vehicle.departedAt) + vehicle.travelDurationMs : null;

/** Fully derived live status at `nowMs` (client display; server settles truth). */
export const liveStatusAt = (vehicle: Vehicle, nowMs: number): VehicleStatus => {
  if (vehicle.health <= 0 || vehicle.status === 'disabled') return 'disabled';
  if (vehicle.phase === 'none') return vehicle.status === 'dispatched' ? 'dispatched' : vehicle.available ? 'available' : vehicle.status;
  const pose = vehiclePoseAt(vehicle, nowMs);
  const travelEnd = travelEndsAtMs(vehicle) ?? 0;
  if (pose.travelProgress < 1) {
    // 'arriving' inside the final segment before the destination.
    return pose.travelProgress > 0.9 ? 'arriving' : vehicle.phase === 'returning' ? 'returning' : 'traveling';
  }
  if (vehicle.phase === 'returning') return 'returning';
  const wEnd = workEndsAtMs(vehicle);
  if (wEnd !== null && nowMs < wEnd) return 'working';
  if (wEnd !== null && nowMs < wEnd + 250 && pose.travelProgress >= 1) return 'arriving';
  if (nowMs >= travelEnd) return vehicle.phase === 'outbound' ? 'working' : vehicle.status;
  return vehicle.status;
};

export { roadKeyFor, type RoadNode, type RoadGraph };
export type { Vehicle, VehiclePhase, VehicleStatus };

/** Adapt a vehicle to the legacy CityUnit shape for renderers that need it. */
export const vehicleToCityUnit = (vehicle: Vehicle, graph: RoadGraph = CITY_GRAPH): import('../types').CityUnit => {
  const route: GridPoint[] = [];
  for (const id of vehicle.route) {
    const node = nodeById(graph, id);
    if (node) route.push({ x: node.x, y: node.y });
  }
  if (route.length === 0) route.push(vehicle.position);
  const startedAt = vehicle.departedAt ?? new Date().toISOString();
  const etaAt = new Date(Date.parse(startedAt) + vehicle.travelDurationMs).toISOString();
  const status: import('../types').UnitStatus = vehicle.phase === 'none' ? 'done' : vehicle.phase === 'working' ? 'working' : 'en-route';
  return {
    id: vehicle.id,
    type: vehicle.type,
    missionId: vehicle.assignedMission ?? '',
    incidentId: vehicle.incidentId ?? '',
    ownerKey: vehicle.ownerKey,
    route,
    startedAt,
    etaAt,
    status,
    units: vehicle.units,
    doctrine: (vehicle.doctrine as import('../types').DispatchDoctrine) ?? 'rescue',
  };
};
