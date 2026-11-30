import { describe, expect, it } from 'vitest';
import { MAP_ORIGIN_X, MAP_ORIGIN_Y, TILE_HEIGHT, TILE_WIDTH } from './constants';
import { depthSort, screenToTile, tilePolygon, tileToScreen } from './iso';

describe('isometric projection', () => {
  it('maps the documented origin correctly', () => {
    expect(tileToScreen(0, 0)).toEqual({ x: MAP_ORIGIN_X, y: MAP_ORIGIN_Y });
  });

  it('uses the diamond transform with consistent tile dimensions', () => {
    expect(tileToScreen(1, 0)).toEqual({
      x: MAP_ORIGIN_X + TILE_WIDTH / 2,
      y: MAP_ORIGIN_Y + TILE_HEIGHT / 2,
    });
    expect(tileToScreen(0, 1)).toEqual({
      x: MAP_ORIGIN_X - TILE_WIDTH / 2,
      y: MAP_ORIGIN_Y + TILE_HEIGHT / 2,
    });
    expect(tileToScreen(3, 3)).toEqual({
      x: MAP_ORIGIN_X,
      y: MAP_ORIGIN_Y + 3 * TILE_HEIGHT,
    });
  });

  it('round-trips tile centers through inverse hit testing', () => {
    for (let x = 0; x < 7; x += 1) {
      for (let y = 0; y < 7; y += 1) {
        const p = tileToScreen(x, y);
        expect(screenToTile(p.x, p.y)).toEqual({ x, y });
      }
    }
  });

  it('produces four-point diamonds', () => {
    const points = tilePolygon(2, 2).split(' ');
    expect(points).toHaveLength(4);
  });

  it('sorts objects back-to-front by grid depth', () => {
    const sorted = depthSort([
      { x: 2, y: 2, id: 'c' },
      { x: 0, y: 0, id: 'a' },
      { x: 1, y: 1, id: 'b' },
    ]);
    expect(sorted.map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });
});
