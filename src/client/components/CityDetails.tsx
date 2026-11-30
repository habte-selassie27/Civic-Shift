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
import { BUILDING_PROFILE, CITY, type CityBuilding, type CityTile } from '../../shared/city';
import { tileToScreen } from '../../shared/iso';
import { CITY_GRAPH, roadKeyFor } from '../../shared/world/road-graph';
import { hashString } from '../../shared/daily';
import type { QualityTier } from '../../shared/performance';

const HW = TILE_WIDTH / 2 - 4;
const HH = TILE_HEIGHT / 2 - 2;

const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const ROAD_KEYS = new Set(CITY.roads.map((road) => roadKeyFor(road.x, road.y)));
const WATER_TILES = CITY.tiles.filter((tile) => tile.terrain === 'water');
const PARK_TILES = CITY.tiles.filter((tile) => tile.terrain === 'park');

/** Narrow pavement strip along the edge shared with a neighbouring tile. */
const edgeStrip = (x: number, y: number, dx: number, dy: number): string => {
  const p = tileToScreen(x, y);
  const corners: Record<string, [number, number, number, number]> = {
    '1,0': [p.x + HW, p.y, p.x, p.y + HH],
    '-1,0': [p.x, p.y - HH, p.x - HW, p.y],
    '0,1': [p.x - HW, p.y, p.x, p.y + HH],
    '0,-1': [p.x, p.y - HH, p.x + HW, p.y],
  };
  const edge = corners[`${dx},${dy}`];
  if (!edge) return '';
  const [ax, ay, bx, by] = edge;
  const inset = (vx: number, vy: number): [number, number] => [
    p.x + (vx - p.x) * 0.82,
    p.y + (vy - p.y) * 0.82,
  ];
  const [ix, iy] = inset(ax, ay);
  const [jx, jy] = inset(bx, by);
  return `${ax},${ay} ${bx},${by} ${jx},${jy} ${ix},${iy}`;
};

/** Screen-space unit perpendicular to a grid direction. */
const perpendicular = (dx: number, dy: number): [number, number] => {
  const vx = (dx - dy) * (TILE_WIDTH / 2);
  const vy = (dx + dy) * (TILE_HEIGHT / 2);
  const len = Math.max(0.001, Math.hypot(vx, vy));
  return [(-vy / len) * 3.2, (vx / len) * 3.2];
};

const pointTowards = (x: number, y: number, dx: number, dy: number, distance: number) =>
  tileToScreen(x + dx * distance, y + dy * distance);

// ---------- Roads ----------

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
  const signals = useMemo(() => CITY_GRAPH.nodes.filter((node) => node.edges.length >= 3), []);
  const features = useMemo(() => CITY_GRAPH.nodes.filter((node) => hashString(`bus:${node.id}`) % 23 === 0), []);

  return (
    <g className="road-details" style={{ pointerEvents: 'none' }}>
      {CITY.roads.map((road) => {
        const p = tileToScreen(road.x, road.y);
        const neighbours = DIRECTIONS.filter(([dx, dy]) => ROAD_KEYS.has(roadKeyFor(road.x + dx, road.y + dy)));
        const horizontal = neighbours.some(([dx]) => dx !== 0) && !neighbours.some(([, dy]) => dy !== 0);
        const vertical = neighbours.some(([, dy]) => dy !== 0) && !neighbours.some(([dx]) => dx !== 0);
        const seed = hashString(`street:${road.x}:${road.y}`);
        const isBridge = road.terrain === 'bridge';
        return (
          <g key={`street-${road.x}-${road.y}`}>
            {/* Continuous pavement lane on BOTH sides of every carriageway.
                Road-to-road edges are lighter so intersections stay readable. */}
            {!isBridge && DIRECTIONS.map(([dx, dy]) => {
              const sharedWithRoad = ROAD_KEYS.has(roadKeyFor(road.x + dx, road.y + dy));
              return (
                <polygon
                  key={`walk-${dx}-${dy}`}
                  points={edgeStrip(road.x, road.y, dx, dy)}
                  fill={night ? '#6b6558' : '#d6c6a8'}
                  opacity={sharedWithRoad ? (night ? 0.55 : 0.72) : (night ? 0.78 : 0.92)}
                  stroke={night ? '#9a8a72' : '#8a795f'}
                  strokeWidth="0.5"
                />
              );
            })}
            {isBridge && (
              <rect x={p.x - HW} y={p.y - 2} width={HW * 2} height="4" fill="#9aa8b1" opacity="0.6" />
            )}
            {(horizontal || vertical) && (
              <line
                x1={horizontal ? p.x - 11 : p.x + 5}
                y1={horizontal ? p.y + 5.5 : p.y - 11}
                x2={horizontal ? p.x + 11 : p.x - 5}
                y2={horizontal ? p.y - 5.5 : p.y + 11}
                stroke="#d8c79b"
                strokeWidth="0.7"
                strokeDasharray="3 3"
                opacity="0.42"
              />
            )}
            {detail && seed % 13 === 0 && !isBridge && (
              <polygon
                points={tilePolygonInset(road.x, road.y, 0.7)}
                fill="#3f4b52"
                opacity="0.35"
              />
            )}
            {detail && seed % 9 === 0 && !isBridge && (
              <ellipse cx={p.x} cy={p.y} rx="2.6" ry="1.4" fill="#59656d" stroke="#2c3940" strokeWidth="0.4" />
            )}
            {detail && seed % 17 === 0 && !isBridge && (
              <g>
                <rect x={p.x - 8} y={p.y - 1} width="6" height="2.4" fill="#c3cbd0" opacity="0.75" />
                <rect x={p.x + 3} y={p.y - 1} width="6" height="2.4" fill="#c3cbd0" opacity="0.75" />
              </g>
            )}
            {fine && !isBridge && ['downtown', 'transit'].includes(road.district) && (horizontal || vertical) && (() => {
              const dx = horizontal ? 1 : 0;
              const dy = horizontal ? 0 : 1;
              const [px, py] = perpendicular(dx, dy);
              const a = pointTowards(road.x, road.y, dx, dy, -0.42);
              const b = pointTowards(road.x, road.y, dx, dy, 0.42);
              return (
                <g data-bus-lane="true">
                  <line x1={a.x + px * 1.5} y1={a.y + py * 1.5} x2={b.x + px * 1.5} y2={b.y + py * 1.5} stroke="#e8c46a" strokeWidth="2.6" opacity="0.18" />
                  <line x1={a.x + px * 3} y1={a.y + py * 3} x2={b.x + px * 3} y2={b.y + py * 3} stroke="#e8c46a" strokeWidth="0.6" strokeDasharray="3 3" opacity="0.4" />
                </g>
              );
            })()}
            {detail && seed % 19 === 0 && (horizontal || vertical) && !isBridge && (() => {
              const dx = horizontal ? 1 : 0;
              const dy = horizontal ? 0 : 1;
              const [px, py] = perpendicular(dx, dy);
              const tail = pointTowards(road.x, road.y, dx, dy, -0.28);
              const tip = pointTowards(road.x, road.y, dx, dy, 0.28);
              const back = pointTowards(road.x, road.y, dx, dy, 0.12);
              return (
                <g stroke="#e8d0a0" strokeWidth="1" opacity="0.7" fill="none">
                  <line x1={tail.x} y1={tail.y} x2={tip.x} y2={tip.y} />
                  <line x1={tip.x} y1={tip.y} x2={back.x + px} y2={back.y + py} />
                  <line x1={tip.x} y1={tip.y} x2={back.x - px} y2={back.y - py} />
                </g>
              );
            })()}
            {detail && seed % 11 === 0 && !isBridge && (() => {
              const dx = horizontal ? 1 : 0;
              const dy = horizontal ? 0 : 1;
              const [px, py] = perpendicular(dx, dy);
              const at = pointTowards(road.x, road.y, dx, dy, 0.24);
              return (
                <g stroke="#4d5a61" strokeWidth="0.6" opacity="0.75">
                  {[-2, 0, 2].map((offset) => (
                    <line key={offset} x1={at.x + px + offset * 0.5} y1={at.y + py + offset * 0.25} x2={at.x - px + offset * 0.5} y2={at.y - py + offset * 0.25} />
                  ))}
                </g>
              );
            })()}
            {(roadStates[`${road.x},${road.y}`]?.blocked || (roadStates[`${road.x},${road.y}`]?.health ?? 100) < 70) && (
              <g style={{ pointerEvents: 'none' }}>
                <polygon points={tilePolygonInset(road.x, road.y, 0.86)} fill="#d8b25e" opacity="0.25" />
                {[-5, 0, 5].map((offset) => (
                  <line key={offset} x1={p.x + offset - 3} y1={p.y + 4} x2={p.x + offset + 3} y2={p.y - 3} stroke="#f2a65a" strokeWidth="1.4" opacity="0.85" />
                ))}
              </g>
            )}
          </g>
        );
      })}

      {/* Zebra crossings and stop lines at real intersections */}
      {detail && signals.map((node) => {
        const directions = DIRECTIONS.filter(([dx, dy]) => ROAD_KEYS.has(roadKeyFor(node.x + dx, node.y + dy)));
        return (
          <g key={`cross-${node.id}`}>
            {directions.map(([dx, dy]) => {
              const [px, py] = perpendicular(dx, dy);
              return (
                <g key={`cross-${dx}-${dy}`}>
                  {[0.26, 0.34, 0.42].map((distance) => {
                    const at = pointTowards(node.x, node.y, dx, dy, distance);
                    return (
                      <line
                        key={distance}
                        x1={at.x - px} y1={at.y - py}
                        x2={at.x + px} y2={at.y + py}
                        stroke="#dbe3e5" strokeWidth="1.5" opacity="0.5"
                      />
                    );
                  })}
                  {(() => {
                    const at = pointTowards(node.x, node.y, dx, dy, 0.52);
                    return <line x1={at.x - px} y1={at.y - py} x2={at.x + px} y2={at.y + py} stroke="#e8c46a" strokeWidth="1" opacity="0.6" />;
                  })()}
                </g>
              );
            })}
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

export const RiverDetails = ({
  rising,
  contaminated,
  floodedKeys,
  night,
  quality,
}: {
  readonly rising: boolean;
  readonly contaminated: boolean;
  readonly floodedKeys: readonly string[];
  readonly night: boolean;
  readonly quality: QualityTier;
}) => {
  const flooded = useMemo(() => new Set(floodedKeys), [floodedKeys]);
  return (
    <g className="river-details" style={{ pointerEvents: 'none' }}>
      {WATER_TILES.map((tile) => {
        const p = tileToScreen(tile.x, tile.y);
        const seed = hashString(`bank:${tile.x}:${tile.y}`);
        const bankColor = night ? '#5d6a68' : '#b3ac8c';
        return (
          <g key={`bank-${tile.x}-${tile.y}`}>
            <polygon points={edgeStrip(tile.x, tile.y, -1, 0)} fill={bankColor} opacity="0.7" />
            <polygon points={edgeStrip(tile.x, tile.y, 1, 0)} fill={bankColor} opacity="0.7" />
            <polygon points={tilePolygonInset(tile.x, tile.y, 0.72)} fill={contaminated ? '#5c7459' : '#4b8ba6'} opacity={seed % 3 === 0 ? 0.24 : 0.12} />
            <line
              className="water-reflection"
              x1={p.x - 7} y1={p.y - 2}
              x2={p.x + 5} y2={p.y + 5}
              stroke={contaminated ? '#b6c9a2' : '#c6e6ee'}
              strokeWidth="0.8"
              opacity={0.35}
              style={{ animationDelay: `${(seed % 8) * 210}ms` }}
            />
            {seed % 4 === 0 && (
              <g stroke={night ? '#4a6b58' : '#6f9a63'} strokeWidth="0.8" strokeLinecap="round">
                <line x1={p.x - 12} y1={p.y + 3} x2={p.x - 12} y2={p.y - 4} />
                <line x1={p.x - 10} y1={p.y + 4} x2={p.x - 10} y2={p.y - 2} />
                <line x1={p.x + 11} y1={p.y + 1} x2={p.x + 11} y2={p.y - 6} />
              </g>
            )}
            {seed % 7 === 0 && <ellipse cx={p.x + 3} cy={p.y + 6} rx="2.4" ry="1.2" fill="#8d9aa0" opacity="0.7" />}
            {rising && flooded.has(roadKeyFor(tile.x + 1, tile.y)) && (
              <rect x={p.x + 10} y={p.y - 7} width="3" height="10" fill="#7d9aa8" stroke="#2b3b45" strokeWidth="0.4" />
            )}
            {quality !== 'low' && seed % 5 === 0 && (
              <path d={`M ${p.x - 3} ${p.y + 3} q 4 -3 8 0`} fill="none" stroke="#dff1f5" strokeWidth="0.7" opacity="0.35" />
            )}
          </g>
        );
      })}
    </g>
  );
};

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
  const h = Math.max(4, BUILDING_PROFILE[building.kind].height * 11);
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
