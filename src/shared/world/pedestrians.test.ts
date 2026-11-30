import { describe, expect, it } from 'vitest';
import { CITY, buildingAt } from '../city';
import { roadKeyFor } from './road-graph';
import {
  createPedestrianRoutes,
  pedestrianPosesAt,
} from './pedestrians';

const NOW = Date.parse('2026-11-27T12:00:00.000Z');
const NONE = new Set<string>();

describe('citizen simulation', () => {
  it('walks between real buildings along connected roads', () => {
    const routes = createPedestrianRoutes({ count: 10, cycleId: '2026-11-27', blocked: NONE });
    expect(routes.length).toBeGreaterThan(0);
    for (const route of routes) {
      const start = route.points[0]!;
      const end = route.points.at(-1)!;
      expect(buildingAt(start.x, start.y)).toBeDefined();
      expect(buildingAt(end.x, end.y)).toBeDefined();
      for (let i = 2; i < route.points.length - 1; i += 1) {
        const prev = route.points[i - 1]!;
        const point = route.points[i]!;
        expect(CITY.roads.some((road) => road.x === prev.x && road.y === prev.y)).toBe(true);
        expect(CITY.roads.some((road) => road.x === point.x && road.y === point.y)).toBe(true);
      }
    }
  });

  it('reroutes around closures and flooded roads', () => {
    const blocked = new Set(['3,5', '3,6', '8,5', '8,12']);
    const routes = createPedestrianRoutes({ count: 12, cycleId: '2026-11-27', blocked });
    for (const route of routes) {
      for (const point of route.points) {
        expect(blocked.has(roadKeyFor(point.x, point.y))).toBe(false);
      }
    }
  });

  it('evacuates citizens in an affected district toward shelters', () => {
    const routes = createPedestrianRoutes({
      count: 16,
      cycleId: '2026-11-27',
      blocked: NONE,
      incidents: [{ district: 'riverside', tile: { x: 1, y: 3 } }],
    });
    const evacuating = routes.filter((route) => route.activity === 'evacuate');
    expect(evacuating.length).toBeGreaterThan(0);
    for (const route of evacuating) {
      const destination = route.points.at(-1)!;
      expect(['shelter', 'emergency_center', 'city_hall', 'hospital', 'community'])
        .toContain(buildingAt(destination.x, destination.y)?.kind);
    }
  });

  it('keeps citizens on a pavement lane beside the carriageway', () => {
    const routes = createPedestrianRoutes({ count: 12, cycleId: '2026-11-27', blocked: NONE });
    const poses = pedestrianPosesAt(routes, NOW);
    expect(poses.length).toBeGreaterThan(0);
    for (const pose of poses) {
      const offCentre = Math.max(
        Math.abs(pose.x - Math.round(pose.x)),
        Math.abs(pose.y - Math.round(pose.y)),
      );
      expect(offCentre).toBeGreaterThan(0.2);
    }
    expect(routes.some((route) => route.side === 1)).toBe(true);
    expect(routes.some((route) => route.side === -1)).toBe(true);
  });

  it('produces deterministic poses with observable activity', () => {
    const routes = createPedestrianRoutes({ count: 8, cycleId: '2026-11-27', blocked: NONE });
    const poses = pedestrianPosesAt(routes, NOW);
    expect(poses).toEqual(pedestrianPosesAt(routes, NOW));
    expect(poses.length).toBe(routes.length);
    expect(poses.some((pose) => pose.activity === 'walking')).toBe(true);
    expect(poses.every((pose) => Number.isFinite(pose.orientation))).toBe(true);
  });
});
