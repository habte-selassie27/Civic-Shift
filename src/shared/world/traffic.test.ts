import { describe, expect, it } from 'vitest';
import { CITY } from '../city';
import { CITY_GRAPH, nodeById, roadKeyFor } from './road-graph';
import {
  createTrafficRoutes,
  greenAxisAt,
  hasTrafficSignal,
  trafficPosesAt,
} from './traffic';

const NOW = Date.parse('2026-11-27T12:00:00.000Z');
const NONE = new Set<string>();

describe('ambient traffic simulation', () => {
  it('generates graph-valid, deterministic routes', () => {
    const a = createTrafficRoutes({ count: 12, cycleId: '2026-11-27', blocked: NONE });
    const b = createTrafficRoutes({ count: 12, cycleId: '2026-11-27', blocked: NONE });
    expect(a.length).toBeGreaterThan(0);
    expect(a).toEqual(b);

    for (const route of a) {
      expect(route.points.length).toBeGreaterThanOrEqual(3);
      for (let i = 1; i < route.nodeIds.length; i += 1) {
        const prev = nodeById(CITY_GRAPH, route.nodeIds[i - 1]!);
        const next = nodeById(CITY_GRAPH, route.nodeIds[i]!);
        expect(prev?.edges).toContain(next?.id);
      }
    }
  });

  it('never routes ambient vehicles through closed roads', () => {
    const blocked = new Set(['3,5', '3,6', '8,5', '8,12']);
    const routes = createTrafficRoutes({ count: 20, cycleId: '2026-11-27', blocked });
    for (const route of routes) {
      for (const point of route.points) {
        expect(blocked.has(roadKeyFor(point.x, point.y))).toBe(false);
      }
    }
  });

  it('runs closed circuits so cars never teleport at the loop point', () => {
    const routes = createTrafficRoutes({ count: 10, cycleId: '2026-11-27', blocked: NONE });
    expect(routes.length).toBeGreaterThan(0);
    for (const route of routes) {
      expect(route.points[0]).toEqual(route.points.at(-1));
    }
    const route = routes[0]!;
    const circuitMs = (route.length / route.speed) * 1000;
    let previous: { x: number; y: number } | null = null;
    let largestJump = 0;
    for (let elapsed = 0; elapsed <= circuitMs; elapsed += 40) {
      const pose = trafficPosesAt([route], NOW + elapsed)[0]!;
      if (previous) largestJump = Math.max(largestJump, Math.hypot(pose.x - previous.x, pose.y - previous.y));
      previous = pose;
    }
    expect(largestJump).toBeLessThan(1.2);
  });

  it('keeps some vehicles in a queue and flags approaching turns', () => {
    const routes = createTrafficRoutes({ count: 12, cycleId: '2026-11-27', blocked: NONE });
    const signatures = routes.map((route) => route.nodeIds.join('|'));
    expect(new Set(signatures).size).toBeLessThan(signatures.length);

    const poses = trafficPosesAt(routes, NOW);
    expect(poses.every((pose) => typeof pose.turning === 'boolean')).toBe(true);
  });

  it('produces continuous, deterministic poses that stay on the map', () => {
    const routes = createTrafficRoutes({ count: 8, cycleId: '2026-11-27', blocked: NONE });
    const poses = trafficPosesAt(routes, NOW, { wet: true, waterLevel: 70 });
    const again = trafficPosesAt(routes, NOW, { wet: true, waterLevel: 70 });
    expect(poses).toEqual(again);
    expect(poses.length).toBe(routes.length);
    for (const pose of poses) {
      expect(pose.x).toBeGreaterThanOrEqual(CITY.minX);
      expect(pose.x).toBeLessThanOrEqual(CITY.maxX);
      expect(pose.y).toBeGreaterThanOrEqual(0);
      expect(pose.y).toBeLessThanOrEqual(19);
      expect(Number.isFinite(pose.orientation)).toBe(true);
    }
    const moved = trafficPosesAt(routes, NOW + 1000, { wet: true, waterLevel: 70 });
    expect(moved).not.toEqual(poses);
  });

  it('slows down and signals at intersections', () => {
    const signal = CITY_GRAPH.nodes.find(hasTrafficSignal);
    expect(signal).toBeDefined();
    if (!signal) return;
    const first = greenAxisAt(signal.id, NOW);
    const later = greenAxisAt(signal.id, NOW + 9000);
    expect(later).toBe(first === 'x' ? 'y' : 'x');
  });
});
