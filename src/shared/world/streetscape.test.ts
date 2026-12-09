import { describe, expect, it } from 'vitest';
import { CITY, RIVER_X, buildingAt, tileAt } from '../city';
import { createPedestrianRoutes, pedestrianPosesAt } from './pedestrians';
import { RIVER_PROFILE, ROAD_LAYOUTS, roadLayoutAt } from './streetscape';

describe('streetscape', () => {
  it('lays out every road and bridge tile', () => {
    expect(ROAD_LAYOUTS.size).toBe(CITY.roads.length);
  });

  it('puts a planted median, not a pavement, between parallel roads', () => {
    // Dual carriageways: rows 4/5 and 16/17, columns 3/4.
    expect(roadLayoutAt(10, 4)!.edges.s).toBe('median');
    expect(roadLayoutAt(10, 5)!.edges.n).toBe('median');
    expect(roadLayoutAt(10, 16)!.edges.s).toBe('median');
    expect(roadLayoutAt(3, 7)!.edges.e).toBe('median');
    expect(roadLayoutAt(4, 7)!.edges.w).toBe('median');
    // Outer edges keep their pavements.
    expect(roadLayoutAt(10, 4)!.edges.n).toBe('kerb');
    expect(roadLayoutAt(10, 5)!.edges.s).toBe('kerb');
  });

  it('never puts a pavement where the road continues', () => {
    for (const layout of ROAD_LAYOUTS.values()) {
      for (const [side, edge] of Object.entries(layout.edges)) {
        const dx = side === 'e' ? 1 : side === 'w' ? -1 : 0;
        const dy = side === 's' ? 1 : side === 'n' ? -1 : 0;
        const neighbour = tileAt(layout.x + dx, layout.y + dy);
        const road = neighbour?.terrain === 'road' || neighbour?.terrain === 'bridge';
        if (road) expect(edge === 'open' || edge === 'median').toBe(true);
        else expect(edge === 'kerb' || edge === 'water').toBe(true);
      }
    }
  });

  it('places crossings only on approaches to junctions and signals only at avenue junctions', () => {
    let crossings = 0;
    for (const layout of ROAD_LAYOUTS.values()) {
      crossings += layout.crossings.length;
      for (const side of layout.crossings) expect(layout.edges[side]).toBe('open');
      if (layout.signals) {
        expect(layout.road).toBe('avenue');
        expect(layout.axis).toBe('junction');
      }
    }
    expect(crossings).toBeGreaterThan(20);
  });

  it('keeps the river between its banks without touching buildings or the riverside road', () => {
    expect(RIVER_PROFILE.length).toBeGreaterThan(CITY.height * 3);
    for (const sample of RIVER_PROFILE) {
      expect(sample.west).toBeGreaterThan(RIVER_X - 0.5);
      expect(sample.east).toBeGreaterThan(sample.west + 0.6);
      expect(sample.east).toBeLessThan(RIVER_X + 1.5);
      // Wherever the bank pushes past the river tile, the lot must be empty.
      if (sample.east > RIVER_X + 0.5) {
        const row = Math.round(sample.y);
        if (sample.y - row > -0.26 && sample.y - row < 0.26) expect(buildingAt(RIVER_X + 1, row)).toBeUndefined();
      }
    }
    const widths = RIVER_PROFILE.map((sample) => sample.east - sample.west);
    expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(0.4);
  });

  it('walks citizens on outer pavements, never on a median', () => {
    const routes = createPedestrianRoutes({ count: 60, cycleId: '2026-12-09', blocked: new Set() });
    for (let t = 0; t < 60_000; t += 7_000) {
      for (const pose of pedestrianPosesAt(routes, 1_765_000_000_000 + t)) {
        const tx = Math.round(pose.x);
        const ty = Math.round(pose.y);
        const layout = roadLayoutAt(tx, ty);
        if (!layout || layout.axis === 'junction') continue;
        const fx = pose.x - tx;
        const fy = pose.y - ty;
        if (fy > 0.3) expect(layout.edges.s).not.toBe('median');
        if (fy < -0.3) expect(layout.edges.n).not.toBe('median');
        if (fx > 0.3) expect(layout.edges.e).not.toBe('median');
        if (fx < -0.3) expect(layout.edges.w).not.toBe('median');
      }
    }
  });
});
