import { describe, expect, it } from 'vitest';
import {
  computeCityBounds,
  fitCityToViewport,
  focusBounds,
  pointBounds,
  type Viewport,
} from './camera';
import { CITY } from '../city';
import { tileToScreen } from '../iso';
import { BUILDING_PROFILE } from '../city';

const VIEWPORTS: readonly (readonly [string, Viewport])[] = [
  ['small viewport', { width: 320, height: 240 }],
  ['large viewport', { width: 1920, height: 1080 }],
  ['fullscreen', { width: 2560, height: 1440 }],
  ['mobile portrait', { width: 390, height: 844 }],
  ['mobile landscape', { width: 844, height: 390 }],
  ['reddit post', { width: 640, height: 420 }],
];

/** Project a world point through a fitted camera into viewport pixels. */
const toViewport = (p: { x: number; y: number }, fit: ReturnType<typeof fitCityToViewport>) => ({
  x: p.x * fit.scale + fit.translateX,
  y: p.y * fit.scale + fit.translateY,
});

describe('computeCityBounds', () => {
  it('encloses every terrain tile', () => {
    const b = computeCityBounds(CITY);
    for (const tile of CITY.tiles) {
      const p = tileToScreen(tile.x, tile.y);
      expect(p.x).toBeGreaterThanOrEqual(b.minX);
      expect(p.x).toBeLessThanOrEqual(b.maxX);
      expect(p.y).toBeGreaterThanOrEqual(b.minY);
      expect(p.y).toBeLessThanOrEqual(b.maxY);
    }
  });

  it('accounts for building height and visual overhang (tall buildings)', () => {
    const b = computeCityBounds(CITY);
    for (const building of CITY.buildings) {
      const p = tileToScreen(building.x, building.y);
      const profile = BUILDING_PROFILE[building.kind];
      const h = Math.max(4, profile.height * 11);
      // top of building must not poke above computed minY
      expect(p.y - h - 14).toBeGreaterThanOrEqual(b.minY - 1e-6);
    }
  });

  it('accounts for extreme edge objects', () => {
    const b = computeCityBounds(CITY);
    // corners of the grid are included with half-tile padding
    const topLeft = tileToScreen(CITY.minX, 0);
    const bottomRight = tileToScreen(CITY.maxX, CITY.height - 1);
    expect(topLeft.y - 7.5).toBeGreaterThanOrEqual(b.minY - 1e-6);
    expect(bottomRight.y + 7.5).toBeLessThanOrEqual(b.maxY + 1e-6);
    expect(Number.isFinite(b.minX)).toBe(true);
    expect(b.maxX).toBeGreaterThan(b.minX);
    expect(b.maxY).toBeGreaterThan(b.minY);
  });
});

describe('fitCityToViewport', () => {
  it.each(VIEWPORTS)('complete city visible + centered on %s', (_name, viewport) => {
    const bounds = computeCityBounds(CITY);
    const fit = fitCityToViewport(bounds, viewport, { margin: 24 });
    // all four projected corners fall inside viewport with margin
    const corners = [
      { x: bounds.minX, y: bounds.minY },
      { x: bounds.maxX, y: bounds.minY },
      { x: bounds.minX, y: bounds.maxY },
      { x: bounds.maxX, y: bounds.maxY },
    ].map((c) => toViewport(c, fit));
    for (const c of corners) {
      expect(c.x).toBeGreaterThanOrEqual(24 - 1e-6);
      expect(c.x).toBeLessThanOrEqual(viewport.width - 24 + 1e-6);
      expect(c.y).toBeGreaterThanOrEqual(24 - 1e-6);
      expect(c.y).toBeLessThanOrEqual(viewport.height - 24 + 1e-6);
    }
    // bottom + top not clipped
    expect(Math.max(...corners.map((c) => c.y))).toBeLessThanOrEqual(viewport.height - 24 + 1e-6);
    expect(Math.min(...corners.map((c) => c.y))).toBeGreaterThanOrEqual(24 - 1e-6);
    // centered
    const cx = (Math.min(...corners.map((c) => c.x)) + Math.max(...corners.map((c) => c.x))) / 2;
    const cy = (Math.min(...corners.map((c) => c.y)) + Math.max(...corners.map((c) => c.y))) / 2;
    expect(cx).toBeCloseTo(viewport.width / 2, 5);
    expect(cy).toBeCloseTo(viewport.height / 2, 5);
    expect(fit.scale).toBeGreaterThan(0);
  });

  it('recalculates framing when the viewport changes', () => {
    const bounds = computeCityBounds(CITY);
    const small = fitCityToViewport(bounds, { width: 320, height: 240 });
    const large = fitCityToViewport(bounds, { width: 1600, height: 900 });
    expect(large.scale).toBeGreaterThan(small.scale);
    // still fully inside both
    const inside = (fit: ReturnType<typeof fitCityToViewport>, vp: Viewport) => {
      const corners = [ {x:bounds.minX,y:bounds.minY},{x:bounds.maxX,y:bounds.minY},{x:bounds.minX,y:bounds.maxY},{x:bounds.maxX,y:bounds.maxY} ].map((c)=>toViewport(c,fit));
      return corners.every((c)=>c.x>=-1&&c.x<=vp.width+1&&c.y>=-1&&c.y<=vp.height+1);
    };
    expect(inside(small,{width:320,height:240})).toBe(true);
    expect(inside(large,{width:1600,height:900})).toBe(true);
  });

  it('respects sensible zoom limits', () => {
    const bounds = computeCityBounds(CITY);
    const huge = fitCityToViewport(bounds, { width: 100000, height: 100000 });
    expect(huge.scale).toBeLessThanOrEqual(4);
    const tiny = fitCityToViewport(bounds, { width: 1, height: 1 });
    expect(tiny.scale).toBeGreaterThan(0);
    expect(Number.isFinite(tiny.translateX)).toBe(true);
  });

  it('handles a degenerate tiny bounds box without NaN', () => {
    const fit = fitCityToViewport({ minX: 0, minY: 0, maxX: 0, maxY: 0 }, { width: 100, height: 100 });
    expect(Number.isFinite(fit.scale)).toBe(true);
    expect(Number.isFinite(fit.translateX)).toBe(true);
    expect(fit.scale).toBeGreaterThan(0);
  });

  it('applies a consistent visual margin', () => {
    const bounds = computeCityBounds(CITY);
    const fit = fitCityToViewport(bounds, { width: 800, height: 600 }, { margin: 40 });
    const corners = [ {x:bounds.minX,y:bounds.minY},{x:bounds.maxX,y:bounds.maxY} ].map((c)=>toViewport(c,fit));
    const minX = Math.min(...corners.map((c)=>c.x));
    expect(minX).toBeGreaterThanOrEqual(39);
  });
});

describe('focus', () => {
  it('focuses a sub-region', () => {
    const b = pointBounds(tileToScreen(4, 4), 60);
    const fit = focusBounds(b, { width: 400, height: 300 });
    expect(fit.scale).toBeGreaterThan(0);
    const center = toViewport({ x: (b.minX+b.maxX)/2, y: (b.minY+b.maxY)/2 }, fit);
    expect(center.x).toBeCloseTo(200, 1);
    expect(center.y).toBeCloseTo(150, 1);
  });
});
