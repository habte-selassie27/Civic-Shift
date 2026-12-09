import { describe, expect, it } from 'vitest';
import { CITY, DISTRICTS, buildingAt, districtCenter } from './city';
import { DEPOT, findRoute, isRoad } from './routing';
import { SCENARIO_BY_ID } from './scenarios';
import { buildRoadGraph, nodeIdFor } from './world/road-graph';

describe('expanded city map', () => {
  it('is a large, structured urban map', () => {
    // 20 original columns plus 4 new ones on each side (+40% width).
    expect(CITY.minX).toBe(-4);
    expect(CITY.maxX).toBe(23);
    expect(CITY.width).toBe(28);
    expect(CITY.height).toBe(20);
    expect(CITY.tiles).toHaveLength(28 * 20);
    expect(CITY.buildings.length).toBeGreaterThanOrEqual(100);
    expect(CITY.roads.length).toBeGreaterThan(60);
  });

  it('contains twelve distinct districts, including the two new quarters', () => {
    expect(DISTRICTS).toHaveLength(12);
    const represented = new Set(CITY.buildings.map((building) => building.district));
    expect(represented.size).toBeGreaterThanOrEqual(10);
    expect(represented.has('commercial')).toBe(true);
    expect(represented.has('transit')).toBe(true);
  });

  it('gives every building a unique id, district and meaningful data', () => {
    const ids = CITY.buildings.map((building) => building.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const building of CITY.buildings) {
      expect(building.health).toBeGreaterThan(0);
      expect(building.population).toBeGreaterThan(0);
      expect(building.importance).toBeGreaterThan(0);
      expect(building.vulnerability).toBeGreaterThan(0);
      expect(buildingAt(building.x, building.y)?.id).toBe(building.id);
    }
  });

  it('uses multiple architectural shape families across building kinds', async () => {
    const { BUILDING_PROFILE } = await import('./city');
    const shapes = new Set(Object.values(BUILDING_PROFILE).map((profile) => profile.shape));
    expect(shapes.size).toBeGreaterThanOrEqual(6);
    const kinds = new Set(CITY.buildings.map((building) => building.kind));
    expect(kinds.size).toBeGreaterThanOrEqual(12);
  });

  it('contains a church and several hotels as visible landmarks', () => {
    expect(CITY.buildings.filter((building) => building.kind === 'church').length).toBeGreaterThan(0);
    expect(CITY.buildings.filter((building) => building.kind === 'hotel').length).toBeGreaterThanOrEqual(4);
    expect(buildingAt(10, 13)?.kind).toBe('church');
  });

  it('produces a connected road network for every scenario incident', () => {
    for (const scenario of SCENARIO_BY_ID.values()) {
      for (const incident of scenario.incidents) {
        const route = findRoute(DEPOT, incident.tile);
        expect(route.length).toBeGreaterThan(1);
        expect(isRoad(route[0]!.x, route[0]!.y)).toBe(true);
      }
    }
  });

  it('reroutes around closed roads', () => {
    const target = { x: 17, y: 5 };
    const normal = findRoute(DEPOT, target);
    const blocked = new Set(normal.filter((point) => isRoad(point.x, point.y)).map((p) => `${p.x},${p.y}`));
    const rerouted = findRoute(DEPOT, target, blocked);
    expect(rerouted.length).toBeGreaterThan(0);
  });

  it('gives every required district buildings and meaningful terrain', () => {
    for (const district of DISTRICTS) {
      expect(CITY.buildings.some((building) => building.district === district.id)).toBe(true);
    }
    expect(CITY.tiles.some((tile) => tile.terrain === 'park')).toBe(true);
    expect(CITY.tiles.some((tile) => tile.terrain === 'plaza')).toBe(true);
    expect(CITY.tiles.some((tile) => tile.terrain === 'bridge')).toBe(true);
  });

  it('connects the new quarters and every bridge to the core road network', () => {
    const graph = buildRoadGraph();
    const reach = new Set<string>([nodeIdFor(DEPOT.x, DEPOT.y)]);
    const queue = [nodeIdFor(DEPOT.x, DEPOT.y)];
    const byId = new Map(graph.nodes.map((node) => [node.id, node]));
    while (queue.length > 0) {
      for (const next of byId.get(queue.shift()!)!.edges) {
        if (!reach.has(next)) { reach.add(next); queue.push(next); }
      }
    }
    for (const road of CITY.roads) expect(reach.has(nodeIdFor(road.x, road.y)), `${road.x},${road.y}`).toBe(true);
    expect(CITY.roads.some((road) => road.x < 0)).toBe(true);
    expect(CITY.roads.some((road) => road.x > 19)).toBe(true);
  });

  it('gives every road a class and keeps a clear hierarchy', () => {
    for (const road of CITY.roads) expect(road.road).toBeDefined();
    const classes = new Set(CITY.roads.map((road) => road.road));
    for (const kind of ['avenue', 'street', 'local', 'service', 'bridge'] as const) expect(classes.has(kind)).toBe(true);
    for (const tile of CITY.tiles) if (tile.terrain !== 'road' && tile.terrain !== 'bridge') expect(tile.road).toBeUndefined();
  });

  it('puts every building in the new quarters next to a road', () => {
    const roads = new Set(CITY.roads.map((road) => `${road.x},${road.y}`));
    for (const building of CITY.buildings.filter((b) => b.x < 0 || b.x > 19)) {
      const touches = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => roads.has(`${building.x + dx!},${building.y + dy!}`));
      expect(touches, building.id).toBe(true);
    }
  });

  it('computes district centres for camera focus', () => {
    for (const district of DISTRICTS) {
      const centre = districtCenter(district.id);
      expect(centre.x).toBeGreaterThanOrEqual(CITY.minX);
      expect(centre.x).toBeLessThanOrEqual(CITY.maxX);
    }
  });
});
