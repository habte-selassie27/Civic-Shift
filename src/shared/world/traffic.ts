/**
 * Ambient traffic simulation.
 *
 * Decorative vehicles must still obey the same road graph and closures as the
 * authoritative emergency fleet. Routes are generated deterministically from
 * the cycle id, and poses are pure functions of time — the renderer only draws
 * them. This is deliberately NOT authoritative game state; no player action
 * depends on an ambient car.
 */

import { hashString } from '../daily';
import { CITY } from '../city';
import { CITY_GRAPH, findPath, type GridPoint, type RoadGraph, type RoadNode } from './road-graph';
import { segmentOrientation } from './vehicles';

export type TrafficKind = 'car' | 'taxi' | 'bus' | 'van' | 'truck';

export type TrafficRoute = {
  readonly id: string;
  readonly kind: TrafficKind;
  readonly color: string;
  readonly speed: number;
  readonly points: readonly GridPoint[];
  readonly nodeIds: readonly string[];
  readonly cumulative: readonly number[];
  readonly length: number;
  readonly offset: number;
  readonly lane: 1 | -1;
};

export type TrafficPose = {
  readonly id: string;
  readonly kind: TrafficKind;
  readonly color: string;
  readonly x: number;
  readonly y: number;
  readonly orientation: number;
  readonly stopped: boolean;
  /** Approaching a junction where the next segment changes direction. */
  readonly turning: boolean;
  /** Braking for a signal or for the vehicle ahead. */
  readonly slowing: boolean;
  readonly progress: number;
};

export type TrafficOptions = {
  readonly count: number;
  readonly cycleId: string;
  readonly blocked: ReadonlySet<string>;
  readonly graph?: RoadGraph;
};

const TRAFFIC_COLORS: Record<TrafficKind, readonly string[]> = {
  car: ['#d9dde0', '#c66b5a', '#5f8db0', '#d6b57e', '#a9b6c0'],
  taxi: ['#e8c46a'],
  bus: ['#6fa8a0'],
  van: ['#b9c6cd'],
  truck: ['#9aa7b0'],
};

/** Tiles per second. Fast enough to read as motion, calm enough to follow a car. */
const TRAFFIC_SPEED: Record<TrafficKind, number> = {
  car: 4.5,
  taxi: 5.2,
  bus: 3.4,
  van: 4.0,
  truck: 3.2,
};

/** Deterministic pseudo-random generator seeded from the daily cycle. */
const seededRandom = (seed: string): (() => number) => {
  let state = hashString(seed) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

const kindFor = (roll: number): TrafficKind => {
  if (roll < 0.46) return 'car';
  if (roll < 0.62) return 'taxi';
  if (roll < 0.8) return 'van';
  if (roll < 0.91) return 'bus';
  return 'truck';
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

/** Append a graph leg to a loop, skipping the shared joint node. */
const appendLeg = (
  points: GridPoint[],
  nodeIds: string[],
  leg: readonly RoadNode[],
): void => {
  const first = points.length === 0 ? 0 : 1;
  for (let i = first; i < leg.length; i += 1) {
    const node = leg[i]!;
    points.push({ x: node.x, y: node.y });
    nodeIds.push(node.id);
  }
};

/**
 * Build fixed CLOSED graph-valid circuits for one cycle. A car finishes where
 * it started, so the loop wraps without teleporting across the city. Recompute
 * only when closures/flooding or the cycle changes; poses stay cheap per frame.
 */
export const createTrafficRoutes = ({
  count,
  cycleId,
  blocked,
  graph = CITY_GRAPH,
}: TrafficOptions): readonly TrafficRoute[] => {
  const nodes = graph.nodes.filter((node) => !blocked.has(node.roadKey));
  if (nodes.length < 2 || count <= 0) return [];
  const random = seededRandom(`${cycleId}:traffic:v3`);
  const routes: TrafficRoute[] = [];

  for (let index = 0; index < count; index += 1) {
    // Every fourth vehicle follows an existing car a short distance behind,
    // producing small, deterministic queues at red signals instead of an
    // evenly spaced, unrealistic stream.
    if (index % 4 === 3 && routes.length > 0) {
      const leader = routes[routes.length - 1]!;
      routes.push({
        ...leader,
        id: `traffic-${index}`,
        offset: (leader.offset + 0.16) % 1,
        lane: leader.lane,
      });
      continue;
    }
    let chosen: TrafficRoute | null = null;
    for (let attempt = 0; attempt < 12 && chosen === null; attempt += 1) {
      const a = nodes[Math.floor(random() * nodes.length)]!;
      const b = nodes[Math.floor(random() * nodes.length)]!;
      const c = nodes[Math.floor(random() * nodes.length)]!;
      if (a.id === b.id || b.id === c.id || c.id === a.id) continue;
      const first = findPath(graph, a.id, b.id, blocked);
      if (!first.ok || first.distance < 3) continue;

      // Prefer a three-corner circuit so the car never has to U-turn.
      const points: GridPoint[] = [];
      const nodeIds: string[] = [];
      appendLeg(points, nodeIds, first.path);
      const second = findPath(graph, b.id, c.id, blocked);
      if (second.ok && second.distance > 0) appendLeg(points, nodeIds, second.path);
      const closing = findPath(graph, second.ok ? c.id : b.id, a.id, blocked);
      if (!closing.ok || closing.distance < 1) continue;
      appendLeg(points, nodeIds, closing.path);

      const total = cumulativeFor(points).at(-1) ?? 0;
      if (points.length < 5 || total < 8) continue;

      const kind = kindFor(random());
      const colors = TRAFFIC_COLORS[kind];
      chosen = {
        id: `traffic-${index}`,
        kind,
        color: colors[Math.floor(random() * colors.length)] ?? colors[0]!,
        speed: TRAFFIC_SPEED[kind],
        points,
        nodeIds,
        cumulative: cumulativeFor(points),
        length: total,
        offset: random(),
        lane: random() < 0.5 ? 1 : -1,
      };
    }
    if (chosen) routes.push(chosen);
  }
  return routes;
};

/** Signalised intersection: only junctions with enough approaches get lights. */
export const hasTrafficSignal = (node: RoadNode): boolean =>
  node.edges.length >= 3 && hashString(`${node.id}:signal`) % 3 === 0;

export const SIGNAL_PERIOD_MS = 9000;

/** Deterministic green axis for a signal at a point in time. */
export const greenAxisAt = (nodeId: string, nowMs: number): 'x' | 'y' =>
  (Math.floor(nowMs / SIGNAL_PERIOD_MS) + hashString(`${nodeId}:phase`)) % 2 === 0 ? 'x' : 'y';

export type TrafficPoseOptions = {
  readonly wet?: boolean;
  readonly waterLevel?: number;
  readonly graph?: RoadGraph;
};

/**
 * Position every ambient vehicle along its route at `nowMs`. Cars slow in wet
 * weather, keep to a lane, turn at junctions, and stop at red signals. Pure.
 */
export const trafficPosesAt = (
  routes: readonly TrafficRoute[],
  nowMs: number,
  options: TrafficPoseOptions = {},
): readonly TrafficPose[] => {
  const graph = options.graph ?? CITY_GRAPH;
  const nodes = new Map(graph.nodes.map((node) => [node.id, node] as const));
  const weatherFactor = options.wet === true ? 0.78 : 1;
  const floodFactor = (options.waterLevel ?? 0) >= 68 ? 0.72 : 1;
  const factor = weatherFactor * floodFactor;

  const poses: TrafficPose[] = routes.map((route) => {
    const length = Math.max(0.001, route.length);
    let distance = ((nowMs / 1000) * route.speed * factor + route.offset * length) % length;
    let stopped = false;
    let slowing = false;

    // Signal stops: if the next junction is red for this approach, wait just
    // before the stop line instead of driving through it.
    for (let i = 1; i < route.cumulative.length; i += 1) {
      const nodeDistance = route.cumulative[i]!;
      const nodeId = route.nodeIds[i];
      const node = nodeId ? nodes.get(nodeId) : undefined;
      if (!node || !hasTrafficSignal(node)) continue;
      const prev = route.points[i - 1]!;
      const point = route.points[i]!;
      const axis = point.x !== prev.x ? 'x' : 'y';
      if (greenAxisAt(node.id, nowMs) !== axis && distance > nodeDistance - 1.3 && distance < nodeDistance + 0.05) {
        if (distance > nodeDistance - 0.55) {
          distance = Math.max(0, nodeDistance - 0.55);
          stopped = true;
        } else {
          slowing = true;
        }
      }
      if (distance < nodeDistance) break;
    }

    let segment = 0;
    while (segment < route.points.length - 2 && route.cumulative[segment + 1]! < distance) segment += 1;
    const start = route.points[segment]!;
    const end = route.points[segment + 1] ?? start;
    const segmentLength = Math.max(0.001, route.cumulative[segment + 1]! - route.cumulative[segment]!);
    const progress = Math.max(0, Math.min(1, (distance - route.cumulative[segment]!) / segmentLength));

    const dx = end.x - start.x;
    const dy = end.y - start.y;
    let orientation = segmentOrientation(start, end);
    // Closed circuits: the last segment blends into the first one at the wrap,
    // so orientation stays continuous instead of snapping at the loop point.
    const next = route.points[segment + 2]
      ?? (route.points[0]?.x === route.points.at(-1)?.x && route.points[0]?.y === route.points.at(-1)?.y
        ? route.points[1]
        : undefined);
    let turning = false;
    if (next && progress > 0.72) {
      const nextAngle = segmentOrientation(end, next);
      let delta = (nextAngle - orientation) % (Math.PI * 2);
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      turning = Math.abs(delta) > 0.3;
      if (progress > 0.8) orientation += delta * ((progress - 0.8) / 0.2) * 0.5;
    }

    // Lane offset perpendicular to travel direction (in tile coordinates).
    const magnitude = Math.max(0.001, Math.hypot(dx, dy));
    const laneShift = 0.11 * route.lane;
    const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
    return {
      id: route.id,
      kind: route.kind,
      color: route.color,
      x: clamp(start.x + dx * progress - (dy / magnitude) * laneShift, CITY.minX, CITY.maxX),
      y: clamp(start.y + dy * progress + (dx / magnitude) * laneShift, 0, CITY.height - 1),
      orientation,
      stopped,
      slowing,
      turning,
      progress: distance / length,
    };
  });

  // Safe following distance: a car that catches the one ahead brakes and holds
  // a deterministic gap instead of overlapping it. Still pure and time-based.
  for (let i = 0; i < poses.length; i += 1) {
    const current = poses[i]!;
    for (let j = 0; j < poses.length; j += 1) {
      if (i === j) continue;
      const ahead = poses[j]!;
      const dx = ahead.x - current.x;
      const dy = ahead.y - current.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 0.55 || distance < 0.001) continue;
      const forward = Math.cos(current.orientation) * dx + Math.sin(current.orientation) * dy;
      if (forward <= 0) continue;
      poses[i] = {
        ...current,
        x: Math.max(CITY.minX, current.x - Math.cos(current.orientation) * (0.55 - distance)),
        y: Math.max(0, current.y - Math.sin(current.orientation) * (0.55 - distance)),
        stopped: true,
        slowing: true,
      };
      break;
    }
  }
  return poses;
};

/** Convenience: one-shot poses for renderers that do not cache routes. */
export const ambientTrafficAt = (
  nowMs: number,
  options: TrafficOptions & TrafficPoseOptions,
): readonly TrafficPose[] => {
  const routes = createTrafficRoutes(options);
  return trafficPosesAt(routes, nowMs, options);
};

/** Stable id used by tests and debug overlays. */
export const trafficRouteNodeIds = (route: TrafficRoute): readonly string[] => route.nodeIds;
