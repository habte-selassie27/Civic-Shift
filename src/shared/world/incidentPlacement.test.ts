import { describe, expect, it } from 'vitest';
import { CITY, RIVER_X, tileAt } from '../city';
import { INCIDENT_VISUAL_SPECS } from './incidentVisuals';

describe('incident placement fits the city geography', () => {
  it('places every incident and its focus inside the widened city', () => {
    for (const spec of INCIDENT_VISUAL_SPECS) {
      for (const point of [spec.tile, spec.focus]) {
        expect(point.x, spec.id).toBeGreaterThanOrEqual(CITY.minX);
        expect(point.x, spec.id).toBeLessThanOrEqual(CITY.maxX);
        expect(tileAt(point.x, point.y), spec.id).toBeDefined();
      }
    }
  });

  it('only blocks real road or bridge tiles', () => {
    for (const spec of INCIDENT_VISUAL_SPECS) {
      for (const key of spec.blockedRoadKeys) {
        const [x, y] = key.split(',').map(Number) as [number, number];
        expect(['road', 'bridge'], `${spec.id} blocks ${key}`).toContain(tileAt(x, y)?.terrain);
      }
    }
  });

  it('keeps flood incidents next to the river', () => {
    const riverside = INCIDENT_VISUAL_SPECS.filter((spec) => ['riverside-flood', 'bridge-pier-scour', 'flood-barrier-buckle', 'bridge-deck-crack', 'retaining-wall-failure'].includes(spec.id));
    expect(riverside).toHaveLength(5);
    for (const spec of riverside) expect(Math.abs(spec.tile.x - RIVER_X), spec.id).toBeLessThanOrEqual(1);
  });

  it('gives the new districts their own incidents', () => {
    expect(INCIDENT_VISUAL_SPECS.some((spec) => spec.district === 'commercial' && spec.tile.x < 0)).toBe(true);
    expect(INCIDENT_VISUAL_SPECS.some((spec) => spec.district === 'transit' && spec.tile.x >= 20)).toBe(true);
  });
});
