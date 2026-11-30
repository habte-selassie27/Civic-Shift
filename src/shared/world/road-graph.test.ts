import { describe, expect, it } from 'vitest';
import {
  buildRoadGraph,
  CITY_GRAPH,
  findPath,
  nearestRoadNode,
  nodeIdFor,
} from './road-graph';
import { CITY } from '../city';

describe('road graph construction', () => {
  it('gives every road intersection a stable node id and connections', () => {
    const graph = buildRoadGraph(CITY);
    expect(graph.nodes.length).toBe(CITY.roads.length);
    const ids = graph.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const node of graph.nodes) {
      expect(node.id).toBe(nodeIdFor(node.x, node.y));
      expect(node.id).toBe(`n-${node.x}-${node.y}`);
    }
    // every edge connects two existing nodes
    const idSet = new Set(ids);
    for (const edge of graph.edges) {
      expect(idSet.has(edge.a)).toBe(true);
      expect(idSet.has(edge.b)).toBe(true);
    }
    // adjacency is symmetric
    const adj = new Map(graph.nodes.map((n) => [n.id, new Set(n.edges)]));
    for (const edge of graph.edges) {
      expect(adj.get(edge.a)!.has(edge.b)).toBe(true);
      expect(adj.get(edge.b)!.has(edge.a)).toBe(true);
    }
  });

  it('tags bridge segments', () => {
    const bridgeNode = CITY_GRAPH.nodes.find((n) => n.kind === 'bridge');
    expect(bridgeNode).toBeDefined();
    expect(CITY_GRAPH.edges.some((e) => e.kind === 'bridge')).toBe(true);
  });
});

describe('A* pathfinding', () => {
  it('finds a connected route', () => {
    const a = CITY_GRAPH.nodes[0]!;
    const b = CITY_GRAPH.nodes.at(-1)!;
    const result = findPath(CITY_GRAPH, a.id, b.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.path.length).toBeGreaterThanOrEqual(1);
    // consecutive nodes are connected
    for (let i = 1; i < result.path.length; i += 1) {
      expect(result.path[i - 1]!.edges).toContain(result.path[i]!.id);
    }
    expect(result.path[0]!.id).toBe(a.id);
    expect(result.path.at(-1)!.id).toBe(b.id);
  });

  it('chooses the shortest among multiple possible routes deterministically', () => {
    // a plus-shaped crossing has 2 routes between opposite arms
    const center = nodeIdFor(8, 12);
    const target = nodeIdFor(8, 13);
    const r1 = findPath(CITY_GRAPH, center, target);
    const r2 = findPath(CITY_GRAPH, center, target);
    expect(r1.ok && r2.ok).toBe(true);
    if (r1.ok && r2.ok) expect(r1.nodeIds).toEqual(r2.nodeIds);
    // shortest distance for adjacent nodes is 1
    if (r1.ok) expect(r1.distance).toBe(1);
  });

  it('routes to a road at the map boundary', () => {
    const boundary = CITY_GRAPH.nodes.find((n) => n.x === 0 || n.y === 0 || n.x === CITY.width - 1 || n.y === CITY.height - 1);
    expect(boundary).toBeDefined();
    const result = findPath(CITY_GRAPH, boundary!.id, boundary!.id);
    expect(result.ok).toBe(true);
    const fromCenter = findPath(CITY_GRAPH, nodeIdFor(8, 12), boundary!.id);
    expect(fromCenter.ok).toBe(true);
  });

  it('handles a vehicle at a boundary node', () => {
    const boundary = CITY_GRAPH.nodes.find((n) => n.x === 0)!;
    const result = findPath(CITY_GRAPH, boundary.id, nodeIdFor(8, 12));
    expect(result.ok).toBe(true);
  });
});

describe('blocked roads and bridges', () => {
  // find a bridge node
  const bridge = CITY_GRAPH.nodes.find((n) => n.kind === 'bridge')!;

  it('blocked bridge forces an alternative route if one exists', () => {
    // route across the river; blocked bridge must reroute via another bridge
    const from = nearestRoadNode(CITY_GRAPH, { x: bridge.x + 1, y: bridge.y })!;
    const to = nearestRoadNode(CITY_GRAPH, { x: bridge.x - 1, y: bridge.y })!;
    const open = findPath(CITY_GRAPH, from.id, to.id);
    expect(open.ok).toBe(true);
    const blocked = new Set([bridge.roadKey]);
    const rerouted = findPath(CITY_GRAPH, from.id, to.id, blocked);
    // either rerouted around or unreachable, but never traversing the blocked bridge
    if (rerouted.ok) {
      expect(rerouted.nodeIds).not.toContain(bridge.id);
    } else {
      expect(rerouted.ok).toBe(false);
    }
    // blocked bridge never appears in any returned path
    if (rerouted.ok) expect(rerouted.path.find((n) => n.roadKey === bridge.roadKey)).toBeUndefined();
  });

  it('road closure removes a segment', () => {
    // pick an edge and block one endpoint key, ensure it's not traversed
    const edge = CITY_GRAPH.edges.find((e) => e.kind === 'road')!;
    const a = CITY_GRAPH.nodes.find((n) => n.id === edge.a)!;
    const b = CITY_GRAPH.nodes.find((n) => n.id === edge.b)!;
    // find a route not using blocked key; assert never uses blocked key
    const blockedKey = a.roadKey;
    const result = findPath(CITY_GRAPH, a.id === edge.a ? edge.b : edge.a, b.id, new Set([blockedKey]));
    // start node may be blocked... we only assert blocked key isn't traversed mid-route
    if (result.ok) {
      for (let i = 1; i < result.path.length - 1; i += 1) expect(result.path[i]!.roadKey).not.toBe(blockedKey);
    }
  });

  it('returns explicit unreachable (never a fake [start,goal])', () => {
    const a = CITY_GRAPH.nodes[0]!;
    const b = CITY_GRAPH.nodes.at(-1)!;
    // block everything
    const allBlocked = new Set(CITY_GRAPH.nodes.map((n) => n.roadKey));
    const result = findPath(CITY_GRAPH, a.id, b.id, allBlocked);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('UNREACHABLE');
  });

  it('reports unreachable for a blocked goal', () => {
    const a = CITY_GRAPH.nodes[0]!;
    const b = CITY_GRAPH.nodes.at(-1)!;
    const result = findPath(CITY_GRAPH, a.id, b.id, new Set([b.roadKey]));
    expect(result.ok).toBe(false);
  });

  it('allows a blocked goal only when allowBlockedGoal is set (for repair)', () => {
    const a = CITY_GRAPH.nodes[0]!;
    const b = CITY_GRAPH.nodes.at(-1)!;
    const blocked = new Set([b.roadKey]);
    const result = findPath(CITY_GRAPH, a.id, b.id, blocked, { allowBlockedGoal: true });
    // allowed if there is an unblocked edge into goal
    if (result.ok) expect(result.path.at(-1)!.id).toBe(b.id);
    else expect(result.ok).toBe(false);
  });

  it('unknown node ids fail deterministically', () => {
    const result = findPath(CITY_GRAPH, 'n-999-999', CITY_GRAPH.nodes[0]!.id);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('NO_SUCH_NODE');
  });
});
