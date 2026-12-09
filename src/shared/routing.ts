import { CITY } from './city';
import { crossesMedian } from './world/road-graph';

export type GridPoint = { readonly x: number; readonly y: number };

const key = (point: GridPoint): string => `${point.x},${point.y}`;
const manhattan = (a: GridPoint, b: GridPoint): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export const DEPOT: GridPoint = { x: 8, y: 5 };

const roadTiles = CITY.roads.filter((tile) => tile.terrain === 'road' || tile.terrain === 'bridge');

const roadSet = new Set(roadTiles.map((tile) => key(tile)));

export const isRoad = (x: number, y: number): boolean => roadSet.has(`${x},${y}`);

/** Nearest usable road tile to a target building tile. */
export const nearestRoad = (
  target: GridPoint,
  blocked: ReadonlySet<string> = new Set(),
): GridPoint => {
  if (isRoad(target.x, target.y) && !blocked.has(key(target))) return target;
  const candidates = roadTiles.filter((tile) => !blocked.has(key(tile)));
  const pool = candidates.length > 0 ? candidates : roadTiles;
  return [...pool].sort(
    (a, b) => manhattan(a, target) - manhattan(b, target) || a.x - b.x || a.y - b.y,
  )[0] ?? DEPOT;
};

const neighbours = (point: GridPoint, blocked: ReadonlySet<string>): GridPoint[] => {
  const candidates: GridPoint[] = [
    { x: point.x + 1, y: point.y },
    { x: point.x - 1, y: point.y },
    { x: point.x, y: point.y + 1 },
    { x: point.x, y: point.y - 1 },
  ];
  return candidates.filter(
    (candidate) =>
      isRoad(candidate.x, candidate.y) &&
      !blocked.has(key(candidate)) &&
      !crossesMedian(isRoad, point.x, point.y, candidate.x - point.x, candidate.y - point.y),
  );
};

/** Deterministic A* over the city's road network, honouring closures. */
export const findRoute = (
  from: GridPoint,
  to: GridPoint,
  blocked: ReadonlySet<string> = new Set(),
): GridPoint[] => {
  const start = nearestRoad(from, blocked);
  const goal = nearestRoad(to, blocked);
  const open: GridPoint[] = [start];
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[key(start), 0]]);
  const fScore = new Map<string, number>([[key(start), manhattan(start, goal)]]);

  while (open.length > 0) {
    open.sort((a, b) => (fScore.get(key(a)) ?? Infinity) - (fScore.get(key(b)) ?? Infinity));
    const current = open.shift()!;
    if (key(current) === key(goal)) {
      const path: GridPoint[] = [current];
      let cursor = key(current);
      while (cameFrom.has(cursor)) {
        const previous = cameFrom.get(cursor)!;
        const [x, y] = previous.split(',').map(Number);
        path.unshift({ x: x!, y: y! });
        cursor = previous;
      }
      if (!isRoad(to.x, to.y)) path.push(to);
      return path;
    }
    for (const neighbour of neighbours(current, blocked)) {
      const tentative = (gScore.get(key(current)) ?? Infinity) + 1;
      if (tentative < (gScore.get(key(neighbour)) ?? Infinity)) {
        cameFrom.set(key(neighbour), key(current));
        gScore.set(key(neighbour), tentative);
        fScore.set(key(neighbour), tentative + manhattan(neighbour, goal));
        if (!open.some((node) => key(node) === key(neighbour))) open.push(neighbour);
      }
    }
  }
  return [start, goal];
};

export const routeDurationMs = (route: readonly GridPoint[]): number =>
  Math.max(1500, route.length * 550);

export const pointAlongRoute = (
  route: readonly GridPoint[],
  progress: number,
): GridPoint => {
  if (route.length === 0) return DEPOT;
  if (route.length === 1) return route[0]!;
  const clamped = Math.max(0, Math.min(1, progress)) * (route.length - 1);
  const index = Math.floor(clamped);
  const fraction = clamped - index;
  const a = route[index]!;
  const b = route[index + 1] ?? a;
  return {
    x: a.x + (b.x - a.x) * fraction,
    y: a.y + (b.y - a.y) * fraction,
  };
};
