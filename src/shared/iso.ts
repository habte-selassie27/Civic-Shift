import { MAP_ORIGIN_X, MAP_ORIGIN_Y, TILE_HEIGHT, TILE_WIDTH } from './constants';
import type { Tile } from './types';

export type Point = { readonly x: number; readonly y: number };

/** Diamond-grid projection documented in the master prompt. */
export const tileToScreen = (x: number, y: number): Point => ({
  x: MAP_ORIGIN_X + (x - y) * (TILE_WIDTH / 2),
  y: MAP_ORIGIN_Y + (x + y) * (TILE_HEIGHT / 2),
});

/** Inverse projection, used for hit testing and tests around tile centers/edges. */
export const screenToTile = (screenX: number, screenY: number): Point => {
  const dx = (screenX - MAP_ORIGIN_X) / (TILE_WIDTH / 2);
  const dy = (screenY - MAP_ORIGIN_Y) / (TILE_HEIGHT / 2);
  return { x: Math.round((dy + dx) / 2), y: Math.round((dy - dx) / 2) };
};

export const tilePolygon = (x: number, y: number): string => {
  const p = tileToScreen(x, y);
  const hw = TILE_WIDTH / 2;
  const hh = TILE_HEIGHT / 2;
  return [
    `${p.x},${p.y - hh}`,
    `${p.x + hw},${p.y}`,
    `${p.x},${p.y + hh}`,
    `${p.x - hw},${p.y}`,
  ].join(' ');
};

/** Back-to-front draw order derived from grid coordinates. */
export const depthSort = <T extends { readonly x: number; readonly y: number }>(
  items: readonly T[],
): T[] => [...items].sort((a, b) => a.x + a.y - (b.x + b.y) || a.x - b.x);

export const tileKey = (x: number, y: number): string => `${x},${y}`;

export const tileAt = (
  tiles: readonly Tile[],
  x: number,
  y: number,
): Tile | undefined => tiles.find((t) => t.x === x && t.y === y);
