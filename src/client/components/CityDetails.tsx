/**
 * Reusable SVG detail layers for the isometric city.
 *
 * Everything here is decorative and derived from the static city map plus the
 * derived environment. No gameplay state is read or written. Detail density is
 * controlled by the caller (quality tier / compact view) to stay cheap inside
 * a Devvit webview.
 */

import { useMemo, type CSSProperties } from 'react';
import { TILE_HEIGHT, TILE_WIDTH } from '../../shared/constants';
import { BUILDING_PROFILE, CITY, RIVER_X, tileAt, type CityBuilding, type CityTile } from '../../shared/city';
import { buildingForm } from '../../shared/world/buildingForm';
import { RIVERBANK_LOTS, RIVER_PROFILE, ROAD_COLORS, ROAD_LAYOUTS, SIDES, STREET_METRICS, sideDelta, type RiverSample, type Side } from '../../shared/world/streetscape';
import { tileToScreen } from '../../shared/iso';
import { CITY_GRAPH } from '../../shared/world/road-graph';
import { hashString } from '../../shared/daily';
import type { QualityTier } from '../../shared/performance';

const HW = TILE_WIDTH / 2 - 4;
const HH = TILE_HEIGHT / 2 - 2;

const PARK_TILES = CITY.tiles.filter((tile) => tile.terrain === 'park');

/** Screen-space unit perpendicular to a grid direction. */
const perpendicular = (dx: number, dy: number): [number, number] => {
  const vx = (dx - dy) * (TILE_WIDTH / 2);
  const vy = (dx + dy) * (TILE_HEIGHT / 2);
  const len = Math.max(0.001, Math.hypot(vx, vy));
  return [(-vy / len) * 3.2, (vx / len) * 3.2];
};


/** A grid-space rectangle projected to an isometric polygon. */
const gridQuad = (x0: number, y0: number, x1: number, y1: number): string =>
  [tileToScreen(x0, y0), tileToScreen(x1, y0), tileToScreen(x1, y1), tileToScreen(x0, y1)]
    .map((p) => `${p.x},${p.y}`)
    .join(' ');

/** Grid rectangle of the band along one side of tile (x, y), from `from` to `to` tiles inside the edge. */
const sideBand = (x: number, y: number, side: Side, from: number, to: number): [number, number, number, number] => {
  switch (side) {
    case 'n': return [x - 0.5, y - 0.5 + from, x + 0.5, y - 0.5 + to];
    case 's': return [x - 0.5, y + 0.5 - to, x + 0.5, y + 0.5 - from];
    case 'w': return [x - 0.5 + from, y - 0.5, x - 0.5 + to, y + 0.5];
    default: return [x + 0.5 - to, y - 0.5, x + 0.5 - from, y + 0.5];
  }
};

/** Grid line parallel to one side of tile (x, y), `inset` tiles inside the edge. */
const sideLine = (x: number, y: number, side: Side, inset: number): [number, number, number, number] => {
  switch (side) {
    case 'n': return [x - 0.5, y - 0.5 + inset, x + 0.5, y - 0.5 + inset];
    case 's': return [x - 0.5, y + 0.5 - inset, x + 0.5, y + 0.5 - inset];
    case 'w': return [x - 0.5 + inset, y - 0.5, x - 0.5 + inset, y + 0.5];
    default: return [x + 0.5 - inset, y - 0.5, x + 0.5 - inset, y + 0.5];
  }
};

/** Darken (negative) or lighten (positive) a hex colour. */
const shadeHex = (hex: string, amount: number): string => {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift: number): number => {
    const c = (value >> shift) & 0xff;
    return Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount));
  };
  return `#${((channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).padStart(6, '0')}`;
};

// ---------- Roads ----------

const BUS_LANE_DISTRICTS: ReadonlySet<string> = new Set(['downtown', 'transit']);

export const RoadDetails = ({
  quality,
  compact,
  night,
  fine,
  roadStates,
}: {
  readonly quality: QualityTier;
  readonly compact: boolean;
  readonly night: boolean;
  readonly fine: boolean;
  readonly roadStates: Readonly<Record<string, { health: number; blocked: boolean }>>;
}) => {
  const detail = !compact && quality !== 'low';
  const features = useMemo(() => CITY_GRAPH.nodes.filter((node) => hashString(`bus:${node.id}`) % 23 === 0), []);

  return (
    <g className="road-details" style={{ pointerEvents: 'none' }}>
      {[...ROAD_LAYOUTS.values()].filter((layout) => layout.road !== 'bridge').map((layout) => {
        const { x, y } = layout;
        const walk = STREET_METRICS.pavement[layout.road];
        const median = STREET_METRICS.medianHalf;
        const asphalt = night ? shadeHex(ROAD_COLORS[layout.road], -0.45) : ROAD_COLORS[layout.road];
        const dual = SIDES.some((side) => layout.edges[side] === 'median');
        const horizontal = layout.axis === 'h';
        const seed = hashString(`street:${x}:${y}`);
        const state = roadStates[`${x},${y}`];
        return (
          <g key={`street-${x}-${y}`}>
            {/* Seamless asphalt: roads read as continuous streets, not tiles. */}
            <polygon points={gridQuad(x - 0.5, y - 0.5, x + 0.5, y + 0.5)} fill={asphalt} />
            {/* Pavements and kerbs only where the street meets land or water. */}
            {SIDES.map((side) => {
              const edge = layout.edges[side];
              if (edge === 'kerb' || edge === 'water') {
                const [ax, ay, bx, by] = sideBand(x, y, side, 0, walk);
                const [kx1, ky1, kx2, ky2] = sideLine(x, y, side, walk);
                const a = tileToScreen(kx1, ky1);
                const b = tileToScreen(kx2, ky2);
                const [ox1, oy1, ox2, oy2] = sideLine(x, y, side, 0.01);
                const o1 = tileToScreen(ox1, oy1);
                const o2 = tileToScreen(ox2, oy2);
                return (
                  <g key={`walk-${side}`}>
                    <polygon points={gridQuad(ax, ay, bx, by)} fill={night ? '#6b6558' : '#d6c6a8'} />
                    <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={night ? '#9a8a72' : '#8a795f'} strokeWidth="0.7" />
                    {edge === 'water' && <line x1={o1.x} y1={o1.y} x2={o2.x} y2={o2.y} stroke="#b8c2c8" strokeWidth="0.9" />}
                  </g>
                );
              }
              if (edge === 'median' && (side === 's' || side === 'e')) {
                const [ax, ay, bx, by] = sideBand(x, y, side, -median, median);
                const centre = tileToScreen(x + (side === 'e' ? 0.5 : 0), y + (side === 's' ? 0.5 : 0));
                return (
                  <g key={`median-${side}`}>
                    <polygon points={gridQuad(ax, ay, bx, by)} fill={night ? '#2c4a35' : '#5d9466'} stroke={night ? '#56504a' : '#8f8676'} strokeWidth="0.5" />
                    {detail && seed % 2 === 0 && <circle cx={centre.x} cy={centre.y - 1.5} r="2.2" fill={night ? '#2e5638' : '#4f8f55'} />}
                  </g>
                );
              }
              return null;
            })}
            {/* Lane markings follow the road's own direction. */}
            {layout.axis !== 'junction' && (() => {
              const from = horizontal ? tileToScreen(x - 0.5, y) : tileToScreen(x, y - 0.5);
              const to = horizontal ? tileToScreen(x + 0.5, y) : tileToScreen(x, y + 0.5);
              if (dual || layout.road === 'street') {
                return <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#eef0ee" strokeWidth="0.7" strokeDasharray="3 3" opacity="0.75" />;
              }
              if (layout.road === 'avenue') {
                const [px, py] = perpendicular(horizontal ? 1 : 0, horizontal ? 0 : 1);
                return (
                  <g stroke="#e8c95a" strokeWidth="0.6" opacity="0.9">
                    <line x1={from.x + px * 0.25} y1={from.y + py * 0.25} x2={to.x + px * 0.25} y2={to.y + py * 0.25} />
                    <line x1={from.x - px * 0.25} y1={from.y - py * 0.25} x2={to.x - px * 0.25} y2={to.y - py * 0.25} />
                  </g>
                );
              }
              return null;
            })()}
            {/* Bus lanes hug the kerb on downtown and rail-yard avenues. */}
            {fine && layout.road === 'avenue' && layout.axis !== 'junction' && BUS_LANE_DISTRICTS.has(tileAt(x, y)?.district ?? '') && (() => {
              const side: Side = horizontal ? 's' : 'e';
              if (layout.edges[side] !== 'kerb' && layout.edges[side] !== 'water') return null;
              const [ax, ay, bx, by] = sideBand(x, y, side, walk, walk + 0.14);
              const [lx1, ly1, lx2, ly2] = sideLine(x, y, side, walk + 0.14);
              const a = tileToScreen(lx1, ly1);
              const b = tileToScreen(lx2, ly2);
              return (
                <g data-bus-lane="true">
                  <polygon points={gridQuad(ax, ay, bx, by)} fill="#b8433a" opacity={night ? 0.25 : 0.35} />
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#eef0ee" strokeWidth="0.6" strokeDasharray="3 3" opacity="0.7" />
                </g>
              );
            })()}
            {/* Zebra crossings and stop lines on junction approaches. */}
            {detail && layout.crossings.map((side) => {
              const { dx, dy } = sideDelta(side);
              const across = dx !== 0 ? 'y' : 'x';
              const span = 1 - walk * 2;
              const at = 0.5 - 0.17;
              return (
                <g key={`zebra-${side}`} stroke="#eef0ee" opacity="0.85">
                  {[-3, -2, -1, 0, 1, 2, 3].map((i) => {
                    const t = (i / 7) * span;
                    const cx = x + dx * at + (across === 'x' ? t : 0);
                    const cy = y + dy * at + (across === 'y' ? t : 0);
                    const a = tileToScreen(cx - (dx !== 0 ? 0.08 : 0), cy - (dy !== 0 ? 0.08 : 0));
                    const b = tileToScreen(cx + (dx !== 0 ? 0.08 : 0), cy + (dy !== 0 ? 0.08 : 0));
                    return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth="1.3" />;
                  })}
                  {(() => {
                    const stop = 0.5 - 0.3;
                    const a = tileToScreen(x + dx * stop - (across === 'x' ? span / 2 : 0), y + dy * stop - (across === 'y' ? span / 2 : 0));
                    const b = tileToScreen(x + dx * stop + (across === 'x' ? span / 2 : 0), y + dy * stop + (across === 'y' ? span / 2 : 0));
                    return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth="0.8" />;
                  })()}
                </g>
              );
            })}
            {(state?.blocked || (state?.health ?? 100) < 70) && (() => {
              const p = tileToScreen(x, y);
              return (
                <g style={{ pointerEvents: 'none' }}>
                  <polygon points={tilePolygonInset(x, y, 0.86)} fill="#d8b25e" opacity="0.25" />
                  {[-5, 0, 5].map((offset) => (
                    <line key={offset} x1={p.x + offset - 3} y1={p.y + 4} x2={p.x + offset + 3} y2={p.y - 3} stroke="#f2a65a" strokeWidth="1.4" opacity="0.85" />
                  ))}
                </g>
              );
            })()}
          </g>
        );
      })}

      {/* Bus shelters and a few roadside signs */}
      {detail && features.map((node) => {
        const p = tileToScreen(node.x, node.y);
        return (
          <g key={`bus-${node.id}`}>
            <rect x={p.x + 5} y={p.y - 12} width="9" height="5" rx="1" fill={night ? '#4a5b64' : '#9fb6bd'} stroke="#243139" strokeWidth="0.5" />
            <rect x={p.x + 6} y={p.y - 11} width="3" height="3" fill={night ? '#ffd98a' : '#cfe0e4'} opacity="0.8" />
            <line x1={p.x + 14} y1={p.y - 7} x2={p.x + 14} y2={p.y + 2} stroke="#8fa2aa" strokeWidth="0.7" />
            <path d={`M ${p.x + 11} ${p.y - 10} l 3 -4 l 3 4 z`} fill="#e8c46a" stroke="#243139" strokeWidth="0.4" />
          </g>
        );
      })}
    </g>
  );
};

const tilePolygonInset = (x: number, y: number, scale: number): string => {
  const p = tileToScreen(x, y);
  const hw = HW * scale;
  const hh = HH * scale;
  return `${p.x - hw},${p.y} ${p.x},${p.y + hh} ${p.x + hw},${p.y} ${p.x},${p.y - hh}`;
};

// ---------- River ----------

/** A closed polygon between two lines that follow the river profile. */
const riverBand = (west: (sample: RiverSample) => number, east: (sample: RiverSample) => number): string => {
  const left = RIVER_PROFILE.map((sample) => tileToScreen(west(sample), sample.y));
  const right = [...RIVER_PROFILE].reverse().map((sample) => tileToScreen(east(sample), sample.y));
  return [...left, ...right].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
};

const riverLine = (at: (sample: RiverSample) => number, keep: (sample: RiverSample) => boolean): string[] => {
  // Split into runs so walls stop at bridges and open banks.
  const runs: string[] = [];
  let current: string[] = [];
  for (const sample of RIVER_PROFILE) {
    if (!keep(sample)) {
      if (current.length > 1) runs.push(current.join(' '));
      current = [];
      continue;
    }
    const p = tileToScreen(at(sample), sample.y);
    current.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
  }
  if (current.length > 1) runs.push(current.join(' '));
  return runs;
};

const OPEN_BANK_ROWS = new Set(RIVERBANK_LOTS.map((lot) => lot.y));
const BRIDGE_ROWS_2D = CITY.tiles.filter((tile) => tile.terrain === 'bridge').map((tile) => tile.y);
const nearBridge = (y: number): boolean => BRIDGE_ROWS_2D.some((row) => Math.abs(y - row) < 0.55);

export const RiverDetails = ({
  rising,
  contaminated,
  night,
  quality,
}: {
  readonly rising: boolean;
  readonly contaminated: boolean;
  readonly floodedKeys: readonly string[];
  readonly night: boolean;
  readonly quality: QualityTier;
}) => {
  const shallow = contaminated ? '#5f978c' : night ? '#2f7590' : '#4b98ad';
  const deep = contaminated ? '#3b6b62' : night ? '#1a4d68' : '#22607f';
  const sand = night ? '#4d4636' : '#b3a67c';
  const stone = night ? '#5a5650' : '#8d8676';
  const shape = useMemo(() => ({
    shore: riverBand((s) => s.west - 0.03, (s) => s.east + 0.08),
    water: riverBand((s) => s.west, (s) => s.east),
    channel: riverBand((s) => s.west + (s.east - s.west) * 0.28, (s) => s.east - (s.east - s.west) * 0.28),
    westWall: riverLine((s) => s.west - 0.01, (s) => !nearBridge(s.y)),
    eastWall: riverLine((s) => s.east + 0.01, (s) => !nearBridge(s.y) && !OPEN_BANK_ROWS.has(Math.round(s.y))),
    reeds: RIVER_PROFILE.filter((s) => OPEN_BANK_ROWS.has(Math.round(s.y))).map((s) => ({ p: tileToScreen(s.east + 0.05, s.y), seed: hashString(`reed:${s.y}`) })),
    streaks: Array.from({ length: 12 }, (_, i) => {
      const sample = RIVER_PROFILE[Math.floor(((i + 0.5) / 12) * (RIVER_PROFILE.length - 1))]!;
      const lane = 0.3 + ((i * 37) % 40) / 100;
      const x = sample.west + (sample.east - sample.west) * lane;
      return { a: tileToScreen(x, sample.y - 0.3), b: tileToScreen(x, sample.y + 0.3), i };
    }),
  }), []);
  return (
    <g className="river-details" style={{ pointerEvents: 'none' }}>
      <polygon points={shape.shore} fill={sand} />
      <polygon points={shape.water} fill={shallow} opacity={rising ? 1 : 0.96} />
      <polygon points={shape.channel} fill={deep} opacity="0.75" />
      {shape.westWall.map((points, index) => <polyline key={`ww-${index}`} points={points} fill="none" stroke={stone} strokeWidth="1.6" />)}
      {shape.eastWall.map((points, index) => <polyline key={`ew-${index}`} points={points} fill="none" stroke={stone} strokeWidth="1.6" />)}
      {quality !== 'low' && shape.reeds.map(({ p, seed }, index) => (
        <g key={`reed-${index}`} stroke={night ? '#4a6b58' : '#6f9a63'} strokeWidth="0.8" strokeLinecap="round">
          <line x1={p.x - 1.5} y1={p.y + 1} x2={p.x - 2} y2={p.y - 4 - (seed % 3)} />
          <line x1={p.x + 1} y1={p.y + 1} x2={p.x + 1.5} y2={p.y - 3 - (seed % 4)} />
          {seed % 3 === 0 && <ellipse cx={p.x - 3} cy={p.y + 1.5} rx="1.8" ry="1" fill="#8d9aa0" stroke="none" />}
        </g>
      ))}
      {/* A few slow streaks drift downstream: restrained, not one ring per tile. */}
      <g className="water-flow">
        {shape.streaks.map(({ a, b, i }) => (
          <line key={`streak-${i}`} className="water-flow__streak" x1={a.x} y1={a.y} x2={b.x} y2={b.y}
            stroke={contaminated ? '#b6c9a2' : '#cfeaf2'} strokeWidth={rising ? 1.2 : 0.8} opacity={rising ? 0.5 : 0.3}
            style={{ animationDelay: `${(i % 6) * 420}ms` }} />
        ))}
      </g>
    </g>
  );
};

/** Road bridges over the river: deck, pavements, centre line and side railings. */
export const BridgeDetails = ({ night }: { readonly night: boolean }) => (
  <g className="bridges" style={{ pointerEvents: 'none' }}>
    {BRIDGE_ROWS_2D.map((row) => {
      const samples = RIVER_PROFILE.filter((sample) => Math.abs(sample.y - row) <= 0.5);
      const west = Math.min(...samples.map((s) => s.west), RIVER_X - 0.5) - 0.08;
      const east = Math.max(...samples.map((s) => s.east), RIVER_X + 0.5) + 0.08;
      const half = 0.46;
      const rail = (y: number): [{ x: number; y: number }, { x: number; y: number }] => [tileToScreen(west, y), tileToScreen(east, y)];
      const [n1, n2] = rail(row - half);
      const [s1, s2] = rail(row + half);
      const [c1, c2] = rail(row);
      return (
        <g key={`bridge-${row}`}>
          <polygon points={gridQuad(west, row - half, east, row + half)} fill={night ? '#5f676d' : '#8d979e'} stroke="#2b353d" strokeWidth="0.6" />
          <polygon points={gridQuad(west, row - half, east, row - half + 0.12)} fill={night ? '#6d6659' : '#cfc3ab'} />
          <polygon points={gridQuad(west, row + half - 0.12, east, row + half)} fill={night ? '#6d6659' : '#cfc3ab'} />
          <line x1={c1.x} y1={c1.y} x2={c2.x} y2={c2.y} stroke="#e8c95a" strokeWidth="0.6" />
          <line x1={n1.x} y1={n1.y - 2} x2={n2.x} y2={n2.y - 2} stroke="#c2ccd2" strokeWidth="1" />
          <line x1={s1.x} y1={s1.y - 2} x2={s2.x} y2={s2.y - 2} stroke="#c2ccd2" strokeWidth="1" />
        </g>
      );
    })}
  </g>
);

// ---------- Vegetation ----------

export const VegetationDetails = ({
  trees,
  windDirection,
  windStrength,
  compact,
  quality,
  fine,
  night,
}: {
  readonly trees: readonly CityTile[];
  readonly windDirection: 1 | -1;
  readonly windStrength: number;
  readonly compact: boolean;
  readonly quality: QualityTier;
  readonly fine: boolean;
  readonly night: boolean;
}) => {
  const extras = useMemo(
    () => PARK_TILES.filter((tile) => hashString(`park:${tile.x}:${tile.y}`) % 3 === 0),
    [],
  );
  const grass = useMemo(
    () => CITY.tiles.filter((tile) => tile.terrain === 'grass' && !CITY.buildings.some((building) => building.x === tile.x && building.y === tile.y)),
    [],
  );
  const styleFor = (seed: number): CSSProperties => ({
    animationDelay: `${(seed % 11) * 310}ms`,
    ['--sway' as string]: `${windDirection * 1.8}px`,
  });
  return (
    <g className="vegetation" style={{ pointerEvents: 'none' }}>
      {trees.map((tile) => {
        const p = tileToScreen(tile.x, tile.y);
        const seed = hashString(`tree-shape:${tile.x}:${tile.y}`);
        const variant = seed % 4;
        const canopy = variant === 1 ? '#3c7050' : variant === 2 ? '#4f8f63' : '#407d57';
        return (
          <g key={`tree-${tile.x}-${tile.y}`} className="tree" style={styleFor(seed)}>
            <ellipse cx={p.x + windDirection * 2} cy={p.y + 3} rx="4.5" ry="2" fill="rgba(3,8,13,0.35)" />
            <rect x={p.x - 0.8} y={p.y - 6} width="1.6" height="7" fill="#5c4636" />
            {variant === 1 ? (
              <>
                <path d={`M ${p.x} ${p.y - 19} l 5 10 h -10 z`} fill={canopy} stroke="#1d3b2c" strokeWidth="0.5" />
                <path d={`M ${p.x} ${p.y - 14} l 6.5 12 h -13 z`} fill="#4d8f63" stroke="#1d3b2c" strokeWidth="0.5" />
              </>
            ) : variant === 2 ? (
              <>
                <ellipse cx={p.x} cy={p.y - 12} rx="6" ry="5" fill={canopy} stroke="#1d3b2c" strokeWidth="0.5" />
                <ellipse cx={p.x - 3} cy={p.y - 9} rx="3.5" ry="3" fill="#5aa071" />
              </>
            ) : variant === 3 ? (
              <>
                <circle cx={p.x - 3} cy={p.y - 9} r="3.5" fill={canopy} />
                <circle cx={p.x + 3} cy={p.y - 10} r="4" fill="#4d8f63" />
                <circle cx={p.x} cy={p.y - 13} r="3.5" fill="#5aa071" />
              </>
            ) : (
              <>
                <path d={`M ${p.x} ${p.y - 18} l 7 15 h -14 z`} fill={canopy} stroke="#1d3b2c" strokeWidth="0.5" />
                <path d={`M ${p.x - 5} ${p.y - 11} l 5 11 h -10 z`} fill="#5aa071" />
              </>
            )}
          </g>
        );
      })}
      {/* grass tufts that sway gently */}
      {!compact && quality !== 'low' && grass.filter((tile) => hashString(`grass:${tile.x}:${tile.y}`) % 4 === 0).map((tile) => {
        const p = tileToScreen(tile.x, tile.y);
        const seed = hashString(`grass:${tile.x}:${tile.y}`);
        return (
          <g key={`grass-${tile.x}-${tile.y}`} className="grass-tuft" style={{ animationDelay: `${(seed % 9) * 240}ms`, ['--sway' as string]: `${windDirection * windStrength * 1.5}px` } as CSSProperties}>
            <line x1={p.x - 2} y1={p.y + 1} x2={p.x - 3} y2={p.y - 3} stroke="#6f9e62" strokeWidth="0.7" />
            <line x1={p.x} y1={p.y + 1} x2={p.x + 1} y2={p.y - 4} stroke="#5d8f55" strokeWidth="0.7" />
            <line x1={p.x + 2} y1={p.y + 1} x2={p.x + 4} y2={p.y - 2} stroke="#7fae70" strokeWidth="0.7" />
          </g>
        );
      })}
      {/* a few leaves drift downwind, never one particle per leaf */}
      {fine && windStrength > 0.3 && trees.slice(0, 8).map((tile, index) => {
        const p = tileToScreen(tile.x, tile.y);
        return (
          <ellipse
            key={`leaf-${tile.x}-${tile.y}`}
            className="drifting-leaf"
            cx={p.x - 5} cy={p.y - 12}
            rx="1.5" ry="0.9"
            fill={index % 2 === 0 ? '#8fbf83' : '#d8b25e'}
            opacity="0.7"
            style={{ animationDelay: `${index * 490}ms`, ['--leaf-drift' as string]: `${windDirection * (10 + windStrength * 14)}px` } as CSSProperties}
          />
        );
      })}
      {/* street planters on selected roadside tiles */}
      {fine && CITY.roads.filter((road) => road.terrain === 'road' && hashString(`planter:${road.x}:${road.y}`) % 17 === 0).map((tile) => {
        const p = tileToScreen(tile.x, tile.y);
        return (
          <g key={`planter-${tile.x}-${tile.y}`} data-street-planter="true">
            <rect x={p.x - 4} y={p.y - 2} width="8" height="3" rx="1" fill="#8b6a4b" stroke="#3a2e26" strokeWidth="0.4" />
            <circle cx={p.x - 2} cy={p.y - 3} r="1.2" fill="#d98fa0" />
            <circle cx={p.x + 1} cy={p.y - 4} r="1.2" fill="#e8c46a" />
            <circle cx={p.x + 3} cy={p.y - 3} r="1.1" fill="#7fae70" />
          </g>
        );
      })}
      {/* dim park lighting at night */}
      {night && extras.filter((tile) => hashString(`parklamp:${tile.x}:${tile.y}`) % 4 === 0).map((tile) => {
        const p = tileToScreen(tile.x, tile.y);
        return (
          <g key={`parklamp-${tile.x}-${tile.y}`}>
            <ellipse cx={p.x} cy={p.y + 1} rx="7" ry="3" fill="#ffd98a" opacity="0.12" className="park-lamp" />
            <circle cx={p.x + 5} cy={p.y - 5} r="1.4" fill="#ffd98a" opacity="0.8" />
          </g>
        );
      })}
      {!compact && quality !== 'low' && extras.map((tile) => {
        const p = tileToScreen(tile.x, tile.y);
        const seed = hashString(`furniture:${tile.x}:${tile.y}`);
        return seed % 3 === 0 ? (
          <g key={`bench-${tile.x}-${tile.y}`}>
            <rect x={p.x - 5} y={p.y - 1} width="10" height="2.4" rx="1" fill="#8b6a4b" stroke="#3a2e26" strokeWidth="0.4" />
            <line x1={p.x - 4} y1={p.y + 1} x2={p.x - 4} y2={p.y + 3} stroke="#5c4636" strokeWidth="0.7" />
            <line x1={p.x + 4} y1={p.y + 1} x2={p.x + 4} y2={p.y + 3} stroke="#5c4636" strokeWidth="0.7" />
          </g>
        ) : seed % 3 === 1 ? (
          <g key={`flowers-${tile.x}-${tile.y}`}>
            {[-4, -1, 2, 5].map((offset) => (
              <circle key={offset} cx={p.x + offset} cy={p.y - 1 + (offset % 2)} r="1.1" fill={offset % 3 === 0 ? '#e8c46a' : '#d98fa0'} />
            ))}
          </g>
        ) : (
          <g key={`play-${tile.x}-${tile.y}`} stroke="#d8b25e" strokeWidth="1" fill="none">
            <circle cx={p.x - 2} cy={p.y - 3} r="3.5" />
            <path d={`M ${p.x + 2} ${p.y + 2} l 5 -9 l 2 2`} />
          </g>
        );
      })}
    </g>
  );
};

// ---------- Building architecture ----------

export const BuildingExtras = ({
  building,
  night,
  unpowered,
  condition,
  windDirection,
  nowMs,
  shadowDx,
  shadowDy,
  fine,
}: {
  readonly building: CityBuilding;
  readonly night: boolean;
  readonly unpowered: boolean;
  readonly condition?: string | undefined;
  readonly windDirection: 1 | -1;
  readonly nowMs: number;
  readonly shadowDx: number;
  readonly shadowDy: number;
  readonly fine: boolean;
}) => {
  if (BUILDING_PROFILE[building.kind].shape === 'green') return null;
  const p = tileToScreen(building.x, building.y);
  const h = Math.max(4, buildingForm(building).height * 11);
  const seed = hashString(`details:${building.id}`);
  const dark = unpowered || condition === 'damaged';

  const residential = ['home', 'apartment', 'shelter', 'community'].includes(building.kind);
  const highrise = ['office', 'hotel', 'tower'].includes(building.kind);
  const retail = ['shop', 'restaurant', 'market', 'hotel'].includes(building.kind);
  const industrial = ['factory', 'power', 'power_station', 'substation', 'transformer', 'warehouse', 'logistics'].includes(building.kind);
  const waterworks = ['water', 'water_plant', 'reservoir', 'pump'].includes(building.kind);

  return (
    <g style={{ pointerEvents: 'none' }}>
      {/* directional ground shadow, longer at sunrise and sunset */}
      <ellipse cx={p.x + shadowDx + windDirection * 1.5} cy={p.y + 4 + shadowDy} rx={12 + Math.abs(shadowDx) * 0.4} ry="5.5" fill="rgba(3,8,13,0.3)" />
      {fine && !dark && BUILDING_PROFILE[building.kind].height <= 1.2 && seed % 7 === 0 && (
        <g style={{ pointerEvents: 'none' }} data-rooftop-garden="true">
          <polygon points={tilePolygonInset(building.x, building.y, 0.62)} fill="#5f9468" opacity="0.85" />
          <circle cx={p.x - 3} cy={p.y - 2} r="1.1" fill="#d98fa0" />
          <circle cx={p.x + 2} cy={p.y - 1} r="1.1" fill="#e8c46a" />
          <line x1={p.x} y1={p.y - 4} x2={p.x} y2={p.y - 8} stroke="#4d8f63" strokeWidth="1.2" />
        </g>
      )}
      {residential && (
        <>
          <rect x={p.x - 3} y={p.y - 6} width="5" height="6" fill="#5b463a" stroke="#17232d" strokeWidth="0.4" />
          {seed % 2 === 0 && (
            <g stroke="#d8e0e6" strokeWidth="0.8" opacity="0.85">
              <rect x={p.x + 3} y={p.y - h * 0.5} width="6" height="3.5" fill="none" />
              <line x1={p.x + 3} y1={p.y - h * 0.5 + 1.5} x2={p.x + 9} y2={p.y - h * 0.5 + 1.5} />
            </g>
          )}
          {building.kind === 'apartment' && (
            <rect x={p.x - 8} y={p.y - h - 3} width="4" height="3" fill="#98a7ae" stroke="#17232d" strokeWidth="0.4" />
          )}
          {night && !dark && <rect x={p.x + 4} y={p.y - h * 0.28} width="3" height="3" fill="#ffd98a" opacity="0.8" />}
        </>
      )}
      {highrise && (
        <>
          <g fill={dark ? '#2b3a42' : night ? '#ffd98a' : '#9bb7c4'} opacity={dark ? 0.6 : 0.8}>
            {[0.28, 0.46, 0.64].map((fraction, index) => (
              <rect key={fraction} x={p.x - 8 + index * 5} y={p.y - h * fraction} width="3" height="3" />
            ))}
          </g>
          <rect x={p.x - 6} y={p.y - h - 5} width="9" height="3" fill="#8fa2aa" stroke="#17232d" strokeWidth="0.4" />
          {seed % 2 === 0 && <line x1={p.x} y1={p.y - h - 5} x2={p.x} y2={p.y - h - 13} stroke="#9aa7ae" strokeWidth="0.8" />}
        </>
      )}
      {retail && (
        <>
          <rect x={p.x - 9} y={p.y - 7} width="18" height="5" fill={dark ? '#3d4a50' : '#d8b25e'} opacity="0.9" />
          <rect x={p.x - 9} y={p.y - 9} width="18" height="2" fill="#e8d0a0" />
          <rect x={p.x - 6} y={p.y - 6} width="4" height="3" fill={dark ? '#3d4a50' : '#cfe4e8'} />
          <rect x={p.x + 2} y={p.y - 6} width="4" height="3" fill={dark ? '#3d4a50' : '#cfe4e8'} />
        </>
      )}
      {industrial && (
        <>
          <rect x={p.x + 5} y={p.y - h * 0.55} width="5" height="9" fill="#7b8790" stroke="#17232d" strokeWidth="0.4" />
          <ellipse cx={p.x - 6} cy={p.y - h - 4} rx="4" ry="2" fill="#a9b4ba" stroke="#17232d" strokeWidth="0.4" />
          <line x1={p.x - 6} y1={p.y - h - 2} x2={p.x + 2} y2={p.y - 2} stroke="#87949b" strokeWidth="1.2" />
          {building.kind === 'warehouse' || building.kind === 'logistics' ? (
            <rect x={p.x - 8} y={p.y - 3} width="7" height="3" fill="#6f7d85" />
          ) : null}
        </>
      )}
      {waterworks && (
        <>
          <circle cx={p.x - 6} cy={p.y - h - 3} r="4.5" fill="#b6d3da" stroke="#17232d" strokeWidth="0.5" />
          <line x1={p.x - 2} y1={p.y - h - 3} x2={p.x + 6} y2={p.y - 4} stroke="#9bb7c4" strokeWidth="1.4" />
        </>
      )}
      {building.kind === 'school' && (
        <g>
          <circle cx={p.x - 9} cy={p.y + 1} r="4" fill="none" stroke="#d8b25e" strokeWidth="0.8" opacity="0.7" />
          <line x1={p.x - 9} y1={p.y - 3} x2={p.x - 9} y2={p.y + 5} stroke="#d8b25e" strokeWidth="0.6" />
        </g>
      )}
      {building.kind === 'hospital' && night && !dark && (
        <rect x={p.x - 9} y={p.y - 4} width="7" height="4" fill="#ffd98a" opacity="0.85" />
      )}
      {condition === 'worksite' && (
        <g>
          <rect x={p.x - 11} y={p.y - 2} width="22" height="2" fill="#e8c46a" opacity="0.7" />
          {[-9, -3, 3, 9].map((offset) => (
            <rect key={offset} x={p.x + offset} y={p.y - 3} width="3" height="3" fill="#d8b25e" />
          ))}
          <circle cx={p.x + Math.sin(nowMs / 400) * 6} cy={p.y - h * 0.5} r="1.6" fill="#f2a65a" className="site-worker" />
        </g>
      )}
    </g>
  );
};

// ---------- Smoke ----------

export const SmokePuffs = ({
  x,
  y,
  nowMs,
  windDirection,
  intensity,
  color = '#adb8bc',
}: {
  readonly x: number;
  readonly y: number;
  readonly nowMs: number;
  readonly windDirection: 1 | -1;
  readonly intensity: 'light' | 'heavy' | 'fire';
  readonly color?: string;
}) => {
  const count = intensity === 'fire' ? 5 : intensity === 'heavy' ? 4 : 2;
  const lifetime = intensity === 'heavy' ? 2800 : intensity === 'fire' ? 1600 : 2200;
  return (
    <g style={{ pointerEvents: 'none' }}>
      {Array.from({ length: count }, (_, index) => {
        const phase = ((nowMs / lifetime) + index / count) % 1;
        const drift = windDirection * phase * (intensity === 'light' ? 5 : 10);
        return (
          <circle
            key={index}
            className="smoke-puff"
            cx={x + drift}
            cy={y - phase * (intensity === 'fire' ? 26 : 20)}
            r={1.8 + phase * (intensity === 'light' ? 2.4 : 4)}
            fill={color}
            opacity={(1 - phase) * (intensity === 'light' ? 0.22 : 0.34)}
          />
        );
      })}
    </g>
  );
};
