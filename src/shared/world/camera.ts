/**
 * Camera mathematics for the isometric city renderer.
 *
 * Pure, renderer-agnostic geometry. The SVG renderer consumes a `CameraFit`
 * and applies `translate(translateX translateY) scale(scale)`; nothing here
 * touches the DOM so it can be unit tested exhaustively.
 *
 * Coordinate model
 * ----------------
 * World tiles are projected with `tileToScreen` (see `shared/iso.ts`):
 *   screenX = MAP_ORIGIN_X + (x - y) * (TILE_WIDTH / 2)
 *   screenY = MAP_ORIGIN_Y + (x + y) * (TILE_HEIGHT / 2)
 * Buildings rise upward from the tile base by `height`, with visual overhang
 * (roofs, antennae, trees, shadows, bridges, incident markers). We compute the
 * REAL projected bounding box of every rendered element rather than guessing a
 * viewBox, so the complete city always fits.
 */

import { BUILDING_PROFILE, CITY, type CityMap, type CityBuilding } from '../city';
import { buildingForm } from './buildingForm';
import { MAP_ORIGIN_X, MAP_ORIGIN_Y, TILE_HEIGHT, TILE_WIDTH } from '../constants';
import { tileToScreen, type Point } from '../iso';

/** Axis-aligned projected bounds in world screen units. */
export type Bounds = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
};

export type Viewport = {
  readonly width: number;
  readonly height: number;
};

/** A camera transform applied to the world group. */
export type CameraFit = {
  /** Uniform scale factor applied to world units. */
  readonly scale: number;
  /** Translation in viewport pixels applied before scaling. */
  readonly translateX: number;
  readonly translateY: number;
  /** World-space bounds that were fitted. */
  readonly bounds: Bounds;
  /** Center of the fitted bounds in viewport pixels. */
  readonly centerX: number;
  readonly centerY: number;
  /** SVG viewBox equivalent in world units (when not using explicit transform). */
  readonly viewBox: Bounds;
};

export type FitOptions = {
  /** Consistent visual margin in viewport pixels on every side. Default 24. */
  readonly margin?: number;
  /** Minimum zoom (scale). Default 0.02 — never degenerate. */
  readonly minZoom?: number;
  /** Maximum zoom (scale). Default 4. */
  readonly maxZoom?: number;
  /** Extra reserved pixels at the bottom (e.g. for a caption). Default 0. */
  readonly bottomReserved?: number;
};

export const CAMERA_MARGIN = 24;
export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 4;

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

const emptyBounds = (): { minX: number; minY: number; maxX: number; maxY: number } => ({
  minX: Infinity,
  minY: Infinity,
  maxX: -Infinity,
  maxY: -Infinity,
});

const expand = (
  b: { minX: number; minY: number; maxX: number; maxY: number },
  x: number,
  y: number,
): void => {
  if (x < b.minX) b.minX = x;
  if (y < b.minY) b.minY = y;
  if (x > b.maxX) b.maxX = x;
  if (y > b.maxY) b.maxY = y;
};

export const HALF_TILE_W = TILE_WIDTH / 2;
export const HALF_TILE_H = TILE_HEIGHT / 2;

/** Building body half-width / half-height as drawn by the renderer. */
export const BUILDING_HALF_W = TILE_WIDTH / 2 - 4;
export const BUILDING_HALF_H = TILE_HEIGHT / 2 - 2;

/** Conservative visual overhang applied around buildings and landmarks. */
export const BUILDING_OVERHANG = 16;
/** Extra room for incident beacons, selection rings and tree tops. */
export const FEATURE_OVERHANG = 14;

/** Projected height (screen units) a building rises above its tile base. */
export const buildingScreenHeight = (building: CityBuilding): number => {
  const profile = BUILDING_PROFILE[building.kind];
  if (profile.shape === 'green') return 16; // tree / park canopy reaches above the tile
  const h = Math.max(4, buildingForm(building).height * 11);
  // top face sits at -h; roofs/gables/antennae/tanks/domes add a little more.
  return h + BUILDING_OVERHANG;
};

/** Projected screen position of a tile center. */
export const projectTile = (x: number, y: number): Point => tileToScreen(x, y);

/**
 * Compute the actual projected bounding box of the ENTIRE city:
 * terrain, roads, bridges, buildings (with height + overhang), trees,
 * infrastructure and important landmarks. Pure and deterministic.
 */
export const computeCityBounds = (city: CityMap = CITY): Bounds => {
  const b = emptyBounds();
  const addDiamond = (cx: number, cy: number, hw: number, hh: number, up = 0, down = 0): void => {
    expand(b, cx - hw, cy - hh - up);
    expand(b, cx + hw, cy - hh - up);
    expand(b, cx - hw, cy + hh + down);
    expand(b, cx + hw, cy + hh + down);
  };

  // 1) Terrain + roads + bridges + trees/parks on every tile.
  for (const tile of city.tiles) {
    const p = projectTile(tile.x, tile.y);
    addDiamond(p.x, p.y, HALF_TILE_W, HALF_TILE_H);
    // water/land edges and shadows bleed a touch past the diamond edge.
    expand(b, p.x, p.y + HALF_TILE_H + 3);
  }

  // 2) Road tiles explicitly (bridges included) — same diamonds, kept explicit
  //    so road extents can never be silently dropped.
  for (const road of city.roads) {
    const p = projectTile(road.x, road.y);
    addDiamond(p.x, p.y, HALF_TILE_W, HALF_TILE_H);
  }

  // 3) Buildings, trees, infrastructure, landmarks — including height + overhang.
  for (const building of city.buildings) {
    const p = projectTile(building.x, building.y);
    const up = buildingScreenHeight(building);
    addDiamond(
      p.x,
      p.y,
      BUILDING_HALF_W + 1,
      BUILDING_HALF_H + 1,
      up + FEATURE_OVERHANG,
      HALF_TILE_H + 3, // base shadow
    );
  }

  if (!Number.isFinite(b.minX)) {
    // Degenerate empty city — return a unit box at origin rather than NaN.
    return { minX: MAP_ORIGIN_X, minY: MAP_ORIGIN_Y, maxX: MAP_ORIGIN_X + 1, maxY: MAP_ORIGIN_Y + 1 };
  }
  return { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY };
};

export const boundsWidth = (b: Bounds): number => Math.max(0, b.maxX - b.minX);
export const boundsHeight = (b: Bounds): number => Math.max(0, b.maxY - b.minY);
export const boundsCenter = (b: Bounds): Point => ({
  x: (b.minX + b.maxX) / 2,
  y: (b.minY + b.maxY) / 2,
});

/** Union of two bounds (used to add incidents/vehicles if ever required). */
export const mergeBounds = (a: Bounds, b: Bounds): Bounds => ({
  minX: Math.min(a.minX, b.minX),
  minY: Math.min(a.minY, b.minY),
  maxX: Math.max(a.maxX, b.maxX),
  maxY: Math.max(a.maxY, b.maxY),
});

/**
 * fitCityToViewport — calculate scale + translation so the complete city is
 * centered inside the available viewport with a consistent margin.
 *
 * 1. Caller supplies real projected world bounds.
 * 2. We reserve `margin` px on every side (+ optional bottom reserve).
 * 3. scale = min(availW / boundsW, availH / boundsH), clamped to sensible zoom.
 * 4. Translation centers the scaled bounds inside the remaining area.
 * 5. Returns BOTH an explicit camera transform AND an equivalent SVG viewBox.
 */
export const fitCityToViewport = (
  bounds: Bounds,
  viewport: Viewport,
  options: FitOptions = {},
): CameraFit => {
  const margin = options.margin ?? CAMERA_MARGIN;
  const minZoom = options.minZoom ?? MIN_ZOOM;
  const maxZoom = options.maxZoom ?? MAX_ZOOM;
  const bottomReserved = options.bottomReserved ?? 0;

  const viewW = Math.max(1, viewport.width);
  const viewH = Math.max(1, viewport.height);
  const availW = Math.max(1, viewW - margin * 2);
  const availH = Math.max(1, viewH - margin * 2 - bottomReserved);

  const bW = Math.max(1e-6, boundsWidth(bounds));
  const bH = Math.max(1e-6, boundsHeight(bounds));

  const rawScale = Math.min(availW / bW, availH / bH);
  const scale = clamp(Number.isFinite(rawScale) ? rawScale : 1, minZoom, maxZoom);

  const scaledW = bW * scale;
  const scaledH = bH * scale;
  // Center horizontally; center vertically inside the reserved area.
  const translateX = margin + (availW - scaledW) / 2 - bounds.minX * scale;
  const translateY = margin + (availH - scaledH) / 2 - bounds.minY * scale;

  const center = boundsCenter(bounds);
  const centerX = translateX + center.x * scale;
  const centerY = translateY + center.y * scale;

  // Equivalent viewBox (world units) honouring the same margin + aspect fit.
  const marginWorld = margin / scale;
  const viewBoxW = bW + marginWorld * 2;
  const viewBoxH = bH + marginWorld * 2 + bottomReserved / scale;
  // expand the shorter axis so nothing is cropped under preserveAspectRatio=meet
  const aspect = viewW / viewH;
  let vbW = viewBoxW;
  let vbH = viewBoxH;
  if (vbW / vbH < aspect) vbW = vbH * aspect;
  else vbH = vbW / aspect;
  const viewBox: Bounds = {
    minX: center.x - vbW / 2,
    minY: center.y - vbH / 2,
    maxX: center.x + vbW / 2,
    maxY: center.y + vbH / 2,
  };

  return { scale, translateX, translateY, bounds, centerX, centerY, viewBox };
};

/** SVG `viewBox` string for a world-space bounds box. */
export const viewBoxString = (b: Bounds): string =>
  `${b.minX} ${b.minY} ${boundsWidth(b)} ${boundsHeight(b)}`;

/** Camera transform string for an SVG group. */
export const cameraTransformString = (cam: CameraFit): string =>
  `translate(${cam.translateX} ${cam.translateY}) scale(${cam.scale})`;

/** Default fitted camera for the shared city. */
export const fitCityToViewportDefault = (viewport: Viewport, options?: FitOptions): CameraFit =>
  fitCityToViewport(computeCityBounds(), viewport, options);

/** Focus a sub-region (district, incident, vehicle, selection) inside the viewport. */
export const focusBounds = (
  bounds: Bounds,
  viewport: Viewport,
  options: FitOptions = {},
): CameraFit => fitCityToViewport(bounds, viewport, { margin: options.margin ?? 48, ...options });

/** Bounds around a single projected world point with a small radius. */
export const pointBounds = (p: Point, radius = HALF_TILE_W): Bounds => ({
  minX: p.x - radius,
  minY: p.y - radius - HALF_TILE_H,
  maxX: p.x + radius,
  maxY: p.y + radius + HALF_TILE_H,
});

/** Reset/fit alias kept explicit for UI clarity. */
export const resetCamera = fitCityToViewport;
