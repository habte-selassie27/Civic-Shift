/**
 * Road graph for the shared city.
 *
 * Every road intersection is a stable node with a stable id; every road
 * segment connects two nodes. Vehicle routing runs A* over this graph and
 * respects road closures + blocked bridges. Pure and deterministic.
 */

import { CITY, type CityMap } from '../city';

export type RoadKind = 'road' | 'bridge';

export type RoadNode = {
  /** Stable node id, e.g. `n-3-5`. */
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly kind: RoadKind;
  /** Road key `x,y` of this tile. */
  readonly roadKey: string;
  /** Ids of adjacent connected nodes (4-neighbourhood). */
  readonly edges: readonly string[];
};

export type RoadEdge = {
  /** Stable edge id `e-<a>-<b>` with `a < b`. */
  readonly id: string;
  readonly a: string;
  readonly b: string;
  readonly kind: RoadKind;
  /** Road keys touched by this segment (for closure checks). */
  readonly roadKeys: readonly string[];
};

export type RoadGraph = {
  readonly nodes: readonly RoadNode[];
  readonly edges: readonly RoadEdge[];
};

export type GridPoint = { readonly x: number; readonly y: number };

export const nodeIdFor = (x: number, y: number): string => `n-${x}-${y}`;
export const roadKeyFor = (x: number, y: number): string => `${x},${y}`;

const ORTHOGONAL: readonly GridPoint[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

/**
 * True when stepping from (x, y) by (dx, dy) would cut across the median of a
 * dual carriageway: two parallel roads side by side, where the step is not
 * along a real road on that axis. Such pairs only connect at junctions.
 */
export const crossesMedian = (
  isRoadTile: (x: number, y: number) => boolean,
  x: number,
  y: number,
  dx: number,
  dy: number,
): boolean => {
  const run = (sx: number, sy: number): number => {
    let length = 1;
    for (let step = 1; isRoadTile(sx + dx * step, sy + dy * step); step += 1) length += 1;
    for (let step = 1; isRoadTile(sx - dx * step, sy - dy * step); step += 1) length += 1;
    return length;
  };
  // Fewer than three tiles in a row along the step is the width of the
  // carriageway pair, not a road running that way.
  return run(x, y) < 3;
};

/** Build the full road graph from city data. */
export const buildRoadGraph = (city: CityMap = CITY): RoadGraph => {
  const roadTiles = city.roads;
  const kindOf = (x: number, y: number): RoadKind => {
    const tile = roadTiles.find((t) => t.x === x && t.y === y);
    return tile?.terrain === 'bridge' ? 'bridge' : 'road';
  };
  const roadSet = new Set(roadTiles.map((t) => roadKeyFor(t.x, t.y)));
  const isRoadTile = (x: number, y: number): boolean => roadSet.has(roadKeyFor(x, y));

  const ids = new Set(roadTiles.map((t) => nodeIdFor(t.x, t.y)));
  const edges: RoadEdge[] = [];
  const seenEdge = new Set<string>();

  for (const tile of roadTiles) {
    const a = nodeIdFor(tile.x, tile.y);
    for (const dir of ORTHOGONAL) {
      const nx = tile.x + dir.x;
      const ny = tile.y + dir.y;
      if (!isRoadTile(nx, ny)) continue;
      if (crossesMedian(isRoadTile, tile.x, tile.y, dir.x, dir.y)) continue;
      const b = nodeIdFor(nx, ny);
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const id = `e-${lo}-${hi}`;
      if (seenEdge.has(id)) continue;
      seenEdge.add(id);
      const kind: RoadKind =
        kindOf(tile.x, tile.y) === 'bridge' || kindOf(nx, ny) === 'bridge' ? 'bridge' : 'road';
      edges.push({
        id,
        a: lo,
        b: hi,
        kind,
        roadKeys: [roadKeyFor(tile.x, tile.y), roadKeyFor(nx, ny)],
      });
    }
  }

  const adjacency = new Map<string, string[]>();
  for (const id of ids) adjacency.set(id, []);
  for (const edge of edges) {
    adjacency.get(edge.a)!.push(edge.b);
    adjacency.get(edge.b)!.push(edge.a);
  }
  for (const list of adjacency.values()) list.sort();

  const nodes: RoadNode[] = roadTiles
    .map((tile) => ({
      id: nodeIdFor(tile.x, tile.y),
      x: tile.x,
      y: tile.y,
      kind: kindOf(tile.x, tile.y),
      roadKey: roadKeyFor(tile.x, tile.y),
      edges: adjacency.get(nodeIdFor(tile.x, tile.y)) ?? [],
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  return { nodes, edges };
};

const nodeIndex = (graph: RoadGraph): Map<string, RoadNode> => {
  const map = new Map<string, RoadNode>();
  for (const node of graph.nodes) map.set(node.id, node);
  return map;
};

const edgeIndex = (graph: RoadGraph): Map<string, RoadEdge> => {
  const map = new Map<string, RoadEdge>();
  for (const edge of graph.edges) map.set(`${edge.a}|${edge.b}`, edge);
  return map;
};

export const nodeById = (graph: RoadGraph, id: string): RoadNode | undefined =>
  graph.nodes.find((node) => node.id === id);

export const roadTilesFromGraph = (graph: RoadGraph): readonly RoadNode[] => graph.nodes;

/** Effective blocked road keys from town state shapes. */
export const blockedRoadKeys = (
  roadClosures: readonly string[] = [],
  roadStates: Readonly<Record<string, { health: number; blocked: boolean }>> = {},
  extraBlocked: readonly string[] = [],
): Set<string> => {
  const blocked = new Set<string>(roadClosures);
  for (const [key, state] of Object.entries(roadStates)) {
    if (state.blocked) blocked.add(key);
  }
  for (const key of extraBlocked) blocked.add(key);
  return blocked;
};

const isNodeBlocked = (node: RoadNode, blocked: ReadonlySet<string>): boolean =>
  blocked.has(node.roadKey);

const isEdgeBlocked = (
  a: RoadNode,
  b: RoadNode,
  edges: Map<string, RoadEdge>,
  blocked: ReadonlySet<string>,
): boolean => {
  if (isNodeBlocked(a, blocked) || isNodeBlocked(b, blocked)) return true;
  const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
  const edge = edges.get(key);
  if (!edge) return true;
  return edge.roadKeys.some((roadKey) => blocked.has(roadKey));
};

const manhattan = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Nearest road node to a world grid point, excluding blocked nodes. */
export const nearestRoadNode = (
  graph: RoadGraph,
  point: GridPoint,
  blocked: ReadonlySet<string> = new Set(),
): RoadNode | undefined => {
  const pool = graph.nodes.filter((node) => !isNodeBlocked(node, blocked));
  const candidates = pool.length > 0 ? pool : graph.nodes;
  return [...candidates].sort(
    (a, b) =>
      manhattan(a, point) - manhattan(b, point) ||
      a.x - b.x ||
      a.y - b.y ||
      a.id.localeCompare(b.id),
  )[0];
};

export type PathResult =
  | { readonly ok: true; readonly path: readonly RoadNode[]; readonly nodeIds: readonly string[]; readonly distance: number; readonly usedBlockedGoal: boolean }
  | { readonly ok: false; readonly reason: 'UNREACHABLE' | 'NO_SUCH_NODE' | 'EMPTY_GRAPH'; readonly from: string; readonly to: string };

/**
 * Deterministic A* over road nodes honouring closures and blocked bridges.
 *
 * `from`/`to` accept stable node ids. `allowBlockedGoal` lets a vehicle route
 * TO a damaged/blocked tile (e.g. to repair it) while never traversing other
 * blocked roads. Returns an explicit failure — never a fake `[start,goal]`.
 */
export const findPath = (
  graph: RoadGraph,
  fromId: string,
  toId: string,
  blocked: ReadonlySet<string> = new Set(),
  options: { readonly allowBlockedGoal?: boolean } = {},
): PathResult => {
  if (graph.nodes.length === 0) return { ok: false, reason: 'EMPTY_GRAPH', from: fromId, to: toId };
  const nodes = nodeIndex(graph);
  const edges = edgeIndex(graph);
  const start = nodes.get(fromId);
  const goal = nodes.get(toId);
  if (!start) return { ok: false, reason: 'NO_SUCH_NODE', from: fromId, to: toId };
  if (!goal) return { ok: false, reason: 'NO_SUCH_NODE', from: fromId, to: toId };

  const goalBlocked = isNodeBlocked(goal, blocked);
  const allowBlockedGoal = options.allowBlockedGoal === true && goalBlocked;
  if (goalBlocked && !allowBlockedGoal) return { ok: false, reason: 'UNREACHABLE', from: fromId, to: toId };
  // A vehicle already sitting on a blocked tile may still leave it; it just
  // cannot enter or traverse other blocked roads.

  if (start.id === goal.id) {
    return { ok: true, path: [start], nodeIds: [start.id], distance: 0, usedBlockedGoal: goalBlocked };
  }

  const open = new Set<string>([start.id]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[start.id, 0]]);
  const fScore = new Map<string, number>([[start.id, manhattan(start, goal)]]);

  while (open.size > 0) {
    // Deterministic tie-breaking: lowest f, then lowest g, then id.
    let currentId: string | null = null;
    let bestF = Infinity;
    let bestG = Infinity;
    for (const id of [...open].sort()) {
      const f = fScore.get(id) ?? Infinity;
      const g = gScore.get(id) ?? Infinity;
      if (f < bestF || (f === bestF && g < bestG) || (f === bestF && g === bestG && (currentId === null || id < currentId))) {
        currentId = id;
        bestF = f;
        bestG = g;
      }
    }
    if (currentId === null) break;
    const current = nodes.get(currentId)!;
    open.delete(currentId);

    if (current.id === goal.id) {
      const path: RoadNode[] = [current];
      let cursor = currentId;
      while (cameFrom.has(cursor)) {
        const prev = cameFrom.get(cursor)!;
        path.unshift(nodes.get(prev)!);
        cursor = prev;
      }
      let distance = 0;
      for (let i = 1; i < path.length; i += 1) distance += manhattan(path[i - 1]!, path[i]!);
      return { ok: true, path, nodeIds: path.map((n) => n.id), distance, usedBlockedGoal: goalBlocked };
    }

    for (const neighbourId of current.edges) {
      const neighbour = nodes.get(neighbourId);
      if (!neighbour) continue;
      const lastLegIntoBlockedGoal = neighbour.id === goal.id && allowBlockedGoal;
      if (!lastLegIntoBlockedGoal && isNodeBlocked(neighbour, blocked)) continue;
      // Edge-blocked check: when allowed, permit only the final leg onto goal;
      // `isNodeBlocked(goal)` inside isEdgeBlocked would otherwise reject it.
      if (!lastLegIntoBlockedGoal) {
        if (isEdgeBlocked(current, neighbour, edges, blocked)) continue;
      } else {
        // Never traverse a blocked edge other than onto the goal node itself.
        const key = current.id < neighbour.id ? `${current.id}|${neighbour.id}` : `${neighbour.id}|${current.id}`;
        const edge = edges.get(key);
        if (!edge) continue;
        if (edge.roadKeys.some((rk) => blocked.has(rk) && rk !== neighbour.roadKey)) continue;
      }
      const tentative = (gScore.get(currentId) ?? Infinity) + manhattan(current, neighbour);
      if (tentative < (gScore.get(neighbourId) ?? Infinity)) {
        cameFrom.set(neighbourId, currentId);
        gScore.set(neighbourId, tentative);
        fScore.set(neighbourId, tentative + manhattan(neighbour, goal));
        open.add(neighbourId);
      }
    }
  }
  return { ok: false, reason: 'UNREACHABLE', from: fromId, to: toId };
};

/** Convenience: route between world grid points. */
export const findPathBetweenPoints = (
  graph: RoadGraph,
  from: GridPoint,
  to: GridPoint,
  blocked: ReadonlySet<string> = new Set(),
  options: { readonly allowBlockedGoal?: boolean } = {},
): PathResult => {
  const startNode = nearestRoadNode(graph, from, blocked);
  // For goal, prefer the exact tile if it is a road, else nearest road.
  const exactGoal = nodeById(graph, nodeIdFor(to.x, to.y));
  const goalNode =
    exactGoal && (!isNodeBlocked(exactGoal, blocked) || options.allowBlockedGoal)
      ? exactGoal
      : nearestRoadNode(graph, to, blocked);
  if (!startNode || !goalNode) return { ok: false, reason: 'EMPTY_GRAPH', from: '', to: '' };
  return findPath(graph, startNode.id, goalNode.id, blocked, options);
};

/** Shared singleton graph for the fixed shared city. */
export const CITY_GRAPH: RoadGraph = buildRoadGraph(CITY);
