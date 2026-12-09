/**
 * Shared 2D incident visuals.
 *
 * Every effect is derived from the same `visualForIncident` model used by the
 * 3D city, so the SVG map and the isometric renderer can never disagree about
 * what is happening or where. The vocabulary is deliberately layered — fire
 * has flame cores, embers, heat haze and smoke; water has depth, flow, foam and
 * wet building edges; structural incidents have cracks, dust and debris.
 */

import { BUILDING_PROFILE, CITY, buildingAt } from '../../shared/city';
import { DISTRICT_LABELS, TILE_HEIGHT, TILE_WIDTH } from '../../shared/constants';
import { hashString } from '../../shared/daily';
import { tilePolygon, tileToScreen } from '../../shared/iso';
import type { ViewIncident } from '../../shared/api';
import { responseStatusText, type ResponseScene } from '../../shared/world/response';
import {
  BESPOKE_INCIDENT_KINDS,
  INCIDENT_PRESETS,
  visualForIncident,
  type IncidentRecipe,
  type IncidentVisualKind,
} from '../../shared/world/incidentVisuals';

const HW = TILE_WIDTH / 2 - 6;
const HH = TILE_HEIGHT / 2 - 3;

/** Make incident effects read clearly at normal zoom instead of hiding in the city. */
const EXAGGERATE = 1.35;

const ALERT_COLORS: Record<string, string> = {
  low: '#7bb7e8',
  moderate: '#69c99a',
  high: '#e8c46a',
  critical: '#f07878',
};

const truncate = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, max - 1)}…`;

type Props = {
  readonly incidents: readonly ViewIncident[];
  readonly floodedRoadKeys: readonly string[];
  readonly nowMs: number;
  readonly windDirection: 1 | -1;
  readonly night: boolean;
  readonly responseScenes?: readonly ResponseScene[];
};

const blob = (x: number, y: number, rx: number, ry: number, seed: number): string => {
  const steps = 12;
  let path = '';
  for (let index = 0; index <= steps; index += 1) {
    const angle = (index / steps) * Math.PI * 2;
    const wobble = 1 + Math.sin(seed * 0.7 + index * 2.3) * 0.1 + Math.cos(seed + index * 1.7) * 0.06;
    const px = x + Math.cos(angle) * rx * wobble;
    const py = y + Math.sin(angle) * ry * wobble;
    path += `${index === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)} `;
  }
  return `${path}Z`;
};

const Flames = ({ x, y, scale = 1, count = 3, nowMs, seed = 0 }: {
  readonly x: number;
  readonly y: number;
  readonly scale?: number;
  readonly count?: number;
  readonly nowMs: number;
  readonly seed?: number;
}) => (
  <g style={{ pointerEvents: 'none' }}>
    {Array.from({ length: count }, (_, index) => {
      const offset = (index - (count - 1) / 2) * 6 * scale;
      const phase = (nowMs / 380 + index * 0.37 + seed) % 1;
      const h = (11 + phase * 9) * scale;
      const lean = (index % 2 === 0 ? 5 : -5) * scale;
      return (
        <g key={index}>
          <path
            className="flame"
            d={`M ${x + offset} ${y} q ${lean} ${-h * 0.45} 0 ${-h} q ${-lean * 0.8} ${h * 0.5} 0 ${h} z`}
            fill="#e8642f"
            opacity={0.55 + phase * 0.3}
            style={{ animationDelay: `${index * 110}ms` }}
          />
          <path
            className="flame"
            d={`M ${x + offset} ${y} q ${lean * 0.65} ${-h * 0.32} 0 ${-h * 0.72} q ${-lean * 0.5} ${h * 0.38} 0 ${h * 0.72} z`}
            fill="#ffd98a"
            opacity={0.75 + phase * 0.25}
            style={{ animationDelay: `${index * 110 + 60}ms` }}
          />
          <circle
            className="incident-ember"
            cx={x + offset + lean * 0.4}
            cy={y - h * 0.8}
            r={0.7 + phase * 0.9}
            fill="#ffe4a3"
            opacity={1 - phase}
            style={{ animationDelay: `${index * 90}ms` }}
          />
        </g>
      );
    })}
    <path
      className="incident-heat"
      d={`M ${x - 9 * scale} ${y - 6 * scale} q ${6 * scale} ${-5 * scale} ${12 * scale} 0 q ${6 * scale} ${5 * scale} ${9 * scale} 0`}
      fill="none"
      stroke="#ffd08a"
      strokeWidth="0.7"
      opacity="0.28"
    />
  </g>
);

const DenseSmoke = ({ x, y, nowMs, windDirection, heavy = true }: {
  readonly x: number;
  readonly y: number;
  readonly nowMs: number;
  readonly windDirection: 1 | -1;
  readonly heavy?: boolean;
}) => (
  <g style={{ pointerEvents: 'none' }}>
    {Array.from({ length: heavy ? 8 : 5 }, (_, index) => {
      const count = heavy ? 8 : 5;
      const phase = (nowMs / (heavy ? 2800 : 2000) + index / count) % 1;
      const drift = windDirection * phase * (heavy ? 22 : 14);
      const radius = (heavy ? 4 : 2.5) + phase * (heavy ? 8 : 5);
      return (
        <circle
          key={index}
          cx={x + drift + Math.sin(index * 2.1) * phase * 5}
          cy={y - phase * (heavy ? 34 : 24)}
          r={radius}
          fill={heavy ? '#3f474c' : '#6f787d'}
          opacity={(1 - phase) * (heavy ? 0.34 : 0.26)}
          filter="url(#iv-smoke-blur)"
        />
      );
    })}
  </g>
);

const WaterPool = ({ x, y, rx, ry, opacity = 0.5, seed = 1, flow = true }: {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly opacity?: number;
  readonly seed?: number;
  readonly flow?: boolean;
}) => {
  const shape = blob(x, y, rx, ry, seed);
  return (
    <g style={{ pointerEvents: 'none' }}>
      <path d={shape} fill="url(#iv-water-fill)" opacity={opacity} className="flood-overlay" />
      <path d={shape} fill="none" stroke="#dff1f5" strokeWidth="0.9" opacity="0.55" className="water-reflection" />
      {[0, 1, 2].map((index) => (
        <ellipse
          key={index}
          className="incident-ripple"
          cx={x + Math.sin(seed + index) * rx * 0.3}
          cy={y + Math.cos(seed + index) * ry * 0.25}
          rx={rx * (0.2 + index * 0.16)}
          ry={ry * (0.12 + index * 0.1)}
          fill="none"
          stroke="#c6e6ee"
          strokeWidth="0.7"
          opacity="0.5"
          style={{ animationDelay: `${index * 420}ms` }}
        />
      ))}
      {flow && [-0.55, 0.2, 0.65].map((fraction, index) => (
        <line
          key={fraction}
          className="incident-flow"
          x1={x + fraction * rx - 6}
          y1={y + fraction * ry * 0.5}
          x2={x + fraction * rx + 6}
          y2={y + fraction * ry * 0.5 + 3}
          stroke="#dff1f5"
          strokeWidth="0.8"
          opacity="0.6"
          style={{ animationDelay: `${index * 260}ms` }}
        />
      ))}
      {[0, 1, 2, 3].map((index) => {
        const angle = (index / 4) * Math.PI * 2 + seed;
        return (
          <circle
            key={index}
            className="incident-foam"
            cx={x + Math.cos(angle) * rx * 0.92}
            cy={y + Math.sin(angle) * ry * 0.92}
            r={1.1 + (index % 2) * 0.6}
            fill="#e8f6f8"
            opacity="0.65"
          />
        );
      })}
    </g>
  );
};

const Drips = ({ x, y, count = 5, spread = 10, nowMs }: {
  readonly x: number;
  readonly y: number;
  readonly count?: number;
  readonly spread?: number;
  readonly nowMs: number;
}) => (
  <g style={{ pointerEvents: 'none' }}>
    {Array.from({ length: count }, (_, index) => {
      const phase = (nowMs / 1000 + index / count) % 1;
      const dx = ((index % 3) - 1) * spread * 0.45;
      return (
        <g key={index}>
          <line
            className="incident-drip"
            x1={x + dx}
            y1={y - 5}
            x2={x + dx}
            y2={y + phase * 16}
            stroke="#8fd0ef"
            strokeWidth="0.7"
            opacity={0.6 - phase * 0.4}
          />
          <circle
            className="incident-drip"
            cx={x + dx}
            cy={y + phase * 16}
            r={1.2 + phase * 0.8}
            fill="#8fd0ef"
            opacity={1 - phase * 0.6}
            style={{ animationDelay: `${index * 140}ms` }}
          />
        </g>
      );
    })}
  </g>
);

const Sparks = ({ x, y, count = 8, spread = 16, nowMs }: {
  readonly x: number;
  readonly y: number;
  readonly count?: number;
  readonly spread?: number;
  readonly nowMs: number;
}) => (
  <g style={{ pointerEvents: 'none' }}>
    {Array.from({ length: count }, (_, index) => {
      const phase = (nowMs / 620 + index / count) % 1;
      const dx = (hashString(`spark:${index}`) % (spread * 2)) - spread;
      return (
        <g key={index}>
          <line
            className="incident-spark"
            x1={x + dx * phase * 0.7}
            y1={y - phase * 24 + 4}
            x2={x + dx * phase}
            y2={y - phase * 24}
            stroke={index % 2 === 0 ? '#ffe4a3' : '#f2a65a'}
            strokeWidth="0.9"
            opacity={1 - phase}
            style={{ animationDelay: `${index * 80}ms` }}
          />
        </g>
      );
    })}
  </g>
);

const Debris = ({ x, y, count = 6, spread = 12, color = '#8a7b66', dust = false }: {
  readonly x: number;
  readonly y: number;
  readonly count?: number;
  readonly spread?: number;
  readonly color?: string;
  readonly dust?: boolean;
}) => (
  <g style={{ pointerEvents: 'none' }}>
    {Array.from({ length: count }, (_, index) => {
      const seed = hashString(`debris:${index}:${x}:${y}`);
      const dx = (seed % (spread * 2)) - spread;
      const dy = ((seed >> 3) % 10) - 5;
      const size = 1.5 + (seed % 4);
      return (
        <g key={index}>
          <polygon
            points={`${x + dx},${y + dy} ${x + dx + size},${y + dy - 1} ${x + dx + size + 1},${y + dy + 2}`}
            fill={color}
            opacity="0.9"
          />
          {dust && index % 2 === 0 && (
            <circle cx={x + dx} cy={y + dy - 2} r={size * 1.3} fill="#a8a196" opacity="0.28" filter="url(#iv-smoke-blur)" />
          )}
        </g>
      );
    })}
  </g>
);

const Grate = ({ x, y }: { readonly x: number; readonly y: number }) => (
  <g style={{ pointerEvents: 'none' }}>
    <rect x={x - 8} y={y - 5} width="16" height="10" rx="1" fill="#26323a" stroke="#9aa8b1" strokeWidth="0.8" />
    {[-6, -3, 0, 3, 6].map((offset) => (
      <line key={offset} x1={x + offset} y1={y - 4} x2={x + offset} y2={y + 4} stroke="#c6d2d8" strokeWidth="0.7" />
    ))}
    <rect x={x - 8} y={y - 5} width="16" height="1.2" fill="#e8d9a3" opacity="0.6" />
  </g>
);

const Barrier = ({ x, y, bent = false }: { readonly x: number; readonly y: number; readonly bent?: boolean }) => (
  <g style={{ pointerEvents: 'none' }} transform={bent ? `rotate(-18 ${x} ${y})` : undefined}>
    <rect x={x - 14} y={y - 4} width="28" height="8" rx="1" fill={bent ? '#8f3f3f' : '#c9bda4'} stroke="#4a565e" strokeWidth="0.9" />
    <rect x={x - 14} y={y - 4} width="28" height="8" fill="url(#iv-hazard)" opacity="0.85" />
    {[-11, 11].map((offset) => (
      <rect key={offset} x={x + offset} y={y - 6} width="2.5" height="12" fill="#5c6870" />
    ))}
    {bent && <path d={`M ${x - 2} ${y - 4} q 6 6 2 8`} fill="none" stroke="#f07878" strokeWidth="1.2" />}
  </g>
);

const Crowd = ({ x, y, count = 5, nowMs, alarm = false }: {
  readonly x: number;
  readonly y: number;
  readonly count?: number;
  readonly nowMs: number;
  readonly alarm?: boolean;
}) => (
  <g style={{ pointerEvents: 'none' }}>
    {Array.from({ length: count }, (_, index) => {
      const phase = (nowMs / 700 + index * 0.31) % 1;
      const dx = (index - (count - 1) / 2) * 5 + Math.sin(phase * Math.PI * 2) * 1.8;
      const dy = (index % 2) * 2;
      return (
        <g key={index} className="incident-crowd" style={{ animationDelay: `${index * 120}ms` }}>
          <circle cx={x + dx} cy={y - 6 + dy} r="1.7" fill={alarm ? '#f2a65a' : '#b9c6cd'} />
          <line x1={x + dx} y1={y - 4.5 + dy} x2={x + dx} y2={y + dy} stroke={alarm ? '#f2a65a' : '#93a7b0'} strokeWidth="1.5" />
        </g>
      );
    })}
  </g>
);

const Cones = ({ x, y }: { readonly x: number; readonly y: number }) => (
  <g style={{ pointerEvents: 'none' }}>
    {[-12, 0, 12].map((offset) => (
      <g key={offset}>
        <polygon points={`${x + offset},${y - 7} ${x + offset - 3},${y} ${x + offset + 3},${y}`} fill="#e8843f" stroke="#8f4f26" strokeWidth="0.5" />
        <line x1={x + offset - 2} y1={y - 2} x2={x + offset + 2} y2={y - 2} stroke="#f5e6c8" strokeWidth="1" />
      </g>
    ))}
    <line x1={x - 14} y1={y + 1} x2={x + 14} y2={y + 1} stroke="#f2a65a" strokeWidth="0.8" strokeDasharray="3 2" className="incident-blink" />
  </g>
);

const SootAndWindows = ({ x, y, height, glow = true }: {
  readonly x: number;
  readonly y: number;
  readonly height: number;
  readonly glow?: boolean;
}) => (
  <g style={{ pointerEvents: 'none' }}>
    <polygon points={`${x - 7},${y - height * 0.8} ${x + 6},${y - height * 0.78} ${x + 9},${y - height * 0.45} ${x - 9},${y - height * 0.48}`} fill="#2b2624" opacity="0.45" filter="url(#iv-smoke-blur)" />
    {[-6, 0, 6].map((offset, index) => (
      <g key={offset}>
        <rect x={x + offset - 2.5} y={y - height * 0.72} width="5" height="7" fill="#20282e" opacity="0.9" />
        {glow && <rect x={x + offset - 2} y={y - height * 0.71} width="4" height="5" fill="#ff9a4a" opacity={index % 2 === 0 ? 0.85 : 0.55} className="incident-glow" />}
      </g>
    ))}
  </g>
);

const buildingHeight = (kind: keyof typeof BUILDING_PROFILE): number =>
  Math.max(4, BUILDING_PROFILE[kind].height * 11);

const Defs = () => (
  <defs>
    <linearGradient id="iv-water-fill" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0%" stopColor="#7fc8e6" />
      <stop offset="55%" stopColor="#3f97c2" />
      <stop offset="100%" stopColor="#1f5f80" />
    </linearGradient>
    <linearGradient id="iv-hazard" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stopColor="#f2a65a" stopOpacity="0.75" />
      <stop offset="50%" stopColor="#f2a65a" stopOpacity="0.05" />
      <stop offset="100%" stopColor="#f2a65a" stopOpacity="0.75" />
    </linearGradient>
    <radialGradient id="iv-fire-glow">
      <stop offset="0%" stopColor="#ffd08a" stopOpacity="0.8" />
      <stop offset="60%" stopColor="#f07878" stopOpacity="0.35" />
      <stop offset="100%" stopColor="#f07878" stopOpacity="0" />
    </radialGradient>
    <filter id="iv-smoke-blur" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="1.4" />
    </filter>
  </defs>
);

/** Generic SVG preset renderer for incidents 31–70. Each incident supplies a
 * recipe of reusable effects rather than a bespoke renderer. */
const PresetEffects2D = ({ recipe, screen, tile, height, nowMs, windDirection, seed, intensity }: {
  readonly recipe: IncidentRecipe;
  readonly screen: { readonly x: number; readonly y: number };
  readonly tile: { readonly x: number; readonly y: number };
  readonly height: number;
  readonly nowMs: number;
  readonly windDirection: 1 | -1;
  readonly seed: number;
  readonly intensity: number;
}) => (
  <g style={{ pointerEvents: 'none' }} opacity={0.65 + intensity * 0.35}>
    {/* City context: the crisis affects nearby road and building tiles. */}
    {recipe.effects.includes('water') && CITY.roads
      .filter((road) => Math.abs(road.x - tile.x) + Math.abs(road.y - tile.y) <= 2)
      .map((road) => (
        <polygon key={`wet-${road.x}-${road.y}`} className="flood-overlay" points={tilePolygon(road.x, road.y)} fill="#3f97c2" opacity="0.16" />
      ))}
    {recipe.effects.includes('dark') && CITY.buildings
      .filter((building) => Math.abs(building.x - tile.x) + Math.abs(building.y - tile.y) <= 2)
      .map((building) => (
        <polygon key={`dim-${building.id}`} points={tilePolygon(building.x, building.y)} fill="#0a1018" opacity="0.16" />
      ))}
    {recipe.effects.includes('weather') && CITY.roads
      .filter((road) => Math.abs(road.x - tile.x) + Math.abs(road.y - tile.y) <= 2)
      .slice(0, 8)
      .map((road) => (
        <polygon key={`wx-${road.x}-${road.y}`} points={tilePolygon(road.x, road.y)} fill={recipe.weather === 'heat' ? '#f2c46a' : recipe.weather === 'ice' ? '#bfe8ff' : '#9fc6dd'} opacity="0.08" />
      ))}
    {recipe.effects.includes('dark') && (
      <>
        <polygon points={tilePolygon(tile.x, tile.y)} fill="#0a1018" opacity="0.42" />
        {[-7, 0, 7].map((offset) => (
          <rect key={offset} x={screen.x + offset - 2} y={screen.y - height * 0.6} width="4" height="5" fill="#18232a" opacity="0.9" />
        ))}
        {[-8, 8].map((offset) => (
          <circle key={offset} cx={screen.x + offset} cy={screen.y - height * 0.8} r="1.6" fill="#ff5d5d" className="incident-glow" />
        ))}
      </>
    )}
    {recipe.effects.includes('smoke') && (
      <>
        <DenseSmoke x={screen.x + 2} y={screen.y - height - 2} nowMs={nowMs} windDirection={windDirection} />
        <Debris x={screen.x + 4} y={screen.y - height * 0.55} count={5} spread={10} color="#6f6a62" dust />
      </>
    )}
    {recipe.effects.includes('fire') && (
      <>
        <circle cx={screen.x} cy={screen.y - 7} r="11" fill="url(#iv-fire-glow)" className="fire-glow" />
        <Flames x={screen.x} y={screen.y - 4} count={5} scale={1.1} nowMs={nowMs} seed={seed} />
        <Sparks x={screen.x} y={screen.y - 8} count={8} spread={14} nowMs={nowMs} />
      </>
    )}
    {recipe.effects.includes('water') && (
      <>
        <WaterPool x={screen.x} y={screen.y + 4} rx={HW * 0.9} ry={HH * 0.75} opacity={0.68} seed={seed + 5} />
        <WaterPool x={screen.x + 3} y={screen.y + 8} rx={HW * 0.55} ry={HH * 0.4} opacity={0.45} seed={seed + 6} flow={false} />
        {recipe.infra === 'pipe' && (
          <ellipse cx={screen.x} cy={screen.y + 2} rx="7" ry="4" fill="#a4643f" opacity="0.55" />
        )}
      </>
    )}
    {recipe.effects.includes('debris') && <Debris x={screen.x} y={screen.y + 5} count={11} spread={15} dust />}
    {recipe.effects.includes('crowd') && (
      <>
        <Crowd x={screen.x + 12} y={screen.y + 5} count={6} nowMs={nowMs} alarm />
        <Crowd x={screen.x - 13} y={screen.y + 4} count={3} nowMs={nowMs} />
      </>
    )}
    {recipe.effects.includes('barrier') && (
      <>
        <Cones x={screen.x} y={screen.y + 12} />
        <path d={`M ${screen.x - 14} ${screen.y + 9} l 28 0`} stroke="#d8cbb0" strokeWidth="2" strokeDasharray="4 2" className="incident-blink" />
      </>
    )}
    {recipe.effects.includes('electric') && (
      <>
        <Sparks x={screen.x} y={screen.y - 7} count={11} spread={18} nowMs={nowMs} />
        <path d={`M ${screen.x - 11} ${screen.y - 12} l 6 6 l -4 1 l 7 7`} fill="none" stroke="#bfe8ff" strokeWidth="1.4" className="incident-spark" />
        <path d={`M ${screen.x + 2} ${screen.y - 14} l 5 7 l -3 2 l 6 6`} fill="none" stroke="#ffe4a3" strokeWidth="1" className="incident-spark" />
      </>
    )}
    {recipe.effects.includes('crack') && (
      <>
        <path d={`M ${screen.x - 12} ${screen.y - 4} l 6 5 l 5 -7 l 7 8`} fill="none" stroke="#20282e" strokeWidth="2.8" />
        <path d={`M ${screen.x - 11} ${screen.y - 3} l 6 5 l 5 -7 l 7 8`} fill="none" stroke="#c6d2d8" strokeWidth="0.9" />
      </>
    )}
    {recipe.effects.includes('lights') && (
      <>
        {[-8, 0, 8].map((offset) => (
          <rect key={offset} x={screen.x + offset - 2} y={screen.y - height * 0.5} width="4" height="3" fill="#ff5d5d" className="incident-blink" />
        ))}
      </>
    )}
    {recipe.effects.includes('weather') && recipe.weather === 'rain' && (
      <g className="weather" opacity="0.75">
        {[-12, -5, 2, 9, 16].map((offset, index) => (
          <line key={offset} className="rain-streak" x1={screen.x + offset} y1={screen.y - 20} x2={screen.x + offset - 5} y2={screen.y + 8} stroke="#9fc6dd" strokeWidth="1.1" style={{ animationDelay: `${index * 110}ms` }} />
        ))}
        <WaterPool x={screen.x} y={screen.y + 5} rx={HW * 0.8} ry={HH * 0.6} opacity={0.45} seed={seed + 7} />
      </g>
    )}
    {recipe.effects.includes('weather') && recipe.weather === 'storm' && (
      <>
        <ellipse cx={screen.x} cy={screen.y - 22} rx="20" ry="9" fill="#3f474c" opacity="0.5" filter="url(#iv-smoke-blur)" />
        <path d={`M ${screen.x - 5} ${screen.y - 30} l 7 -10 l -2 8 l 7 -3 l -10 14 l 3 -9 z`} fill="#ffe4a3" className="incident-blink" />
        <g className="weather" opacity="0.6">
          {[-10, 0, 10].map((offset) => (
            <line key={offset} className="rain-streak" x1={screen.x + offset} y1={screen.y - 16} x2={screen.x + offset - 4} y2={screen.y + 6} stroke="#9fc6dd" strokeWidth="1" />
          ))}
        </g>
      </>
    )}
    {recipe.effects.includes('weather') && recipe.weather === 'heat' && (
      <>
        <path className="incident-heat" d={`M ${screen.x - 14} ${screen.y - 5} q 14 -7 28 0`} fill="none" stroke="#f2a65a" strokeWidth="1.4" opacity="0.5" />
        <ellipse cx={screen.x} cy={screen.y + 3} rx="18" ry="7" fill="#f2c46a" opacity="0.18" />
        <Crowd x={screen.x + 12} y={screen.y + 5} count={4} nowMs={nowMs} alarm />
      </>
    )}
    {recipe.effects.includes('weather') && recipe.weather === 'fog' && (
      <>
        <ellipse cx={screen.x} cy={screen.y - 3} rx="26" ry="11" fill="#b9c9d2" opacity="0.45" filter="url(#iv-smoke-blur)" />
        <ellipse cx={screen.x + 6} cy={screen.y + 3} rx="18" ry="7" fill="#b9c9d2" opacity="0.3" filter="url(#iv-smoke-blur)" />
      </>
    )}
    {recipe.effects.includes('weather') && recipe.weather === 'wind' && (
      <>
        <g className="incident-flow">
          {[-10, -2, 6, 14].map((offset) => (
            <line key={offset} x1={screen.x + offset - 8} y1={screen.y - 12} x2={screen.x + offset + 10 * windDirection} y2={screen.y - 9} stroke="#c9d6dc" strokeWidth="1" opacity="0.8" />
          ))}
        </g>
        <Debris x={screen.x + 8} y={screen.y + 3} count={10} spread={14} />
      </>
    )}
    {recipe.effects.includes('weather') && recipe.weather === 'hail' && (
      <>
        <Sparks x={screen.x} y={screen.y - 10} count={14} spread={18} nowMs={nowMs} />
        <WaterPool x={screen.x} y={screen.y + 4} rx={HW * 0.7} ry={HH * 0.5} opacity={0.4} seed={seed + 8} flow={false} />
      </>
    )}
    {recipe.effects.includes('weather') && recipe.weather === 'ice' && (
      <>
        <g className="water-reflection">
          {[-11, 0, 11].map((offset) => (
            <line key={offset} x1={screen.x + offset - 6} y1={screen.y - 5} x2={screen.x + offset + 6} y2={screen.y - 7} stroke="#dff1f5" strokeWidth="1.4" opacity="0.85" />
          ))}
        </g>
        <ellipse cx={screen.x} cy={screen.y + 4} rx="16" ry="7" fill="#bfe8ff" opacity="0.3" />
      </>
    )}
    {recipe.effects.includes('vehicle') && (
      <g transform={`translate(${screen.x - 15} ${screen.y + 7})`}>
        <rect x="0" y="-4" width={recipe.vehicle === 'bus' ? 19 : 14} height="8" rx="1.5" fill={recipe.vehicle === 'bus' ? '#d8b25e' : recipe.vehicle === 'tanker' ? '#9fb6bd' : '#9fadb8'} stroke="#3f4a52" strokeWidth="0.6" />
        {recipe.vehicle === 'tanker' && <rect x="3" y="-6" width="9" height="4" rx="2" fill="#dfe8ea" stroke="#8fa2aa" strokeWidth="0.4" />}
        {recipe.vehicle === 'engineer' && <rect x="5" y="-6" width="5" height="2" fill="#f2a65a" className="incident-blink" />}
        <rect x="2" y="-3" width="4" height="6" fill="#4a565e" />
        {[3, 11].map((offset) => <circle key={offset} cx={offset} cy="4" r="1.6" fill="#20282e" stroke="#59656d" strokeWidth="0.4" />)}
      </g>
    )}
    {recipe.effects.includes('cargo') && (
      <>
        {[-8, 0, 8].map((offset, index) => (
          <g key={offset} transform={`rotate(${index === 1 ? 18 : 0} ${screen.x + offset} ${screen.y - 3})`}>
            <rect x={screen.x + offset - 4} y={screen.y - 7} width="8" height="7" fill={index === 1 ? '#8a795f' : '#b09d85'} stroke="#6b6259" strokeWidth="0.5" />
            <line x1={screen.x + offset - 4} y1={screen.y - 3} x2={screen.x + offset + 4} y2={screen.y - 3} stroke="#e8d9a3" strokeWidth="0.6" />
          </g>
        ))}
      </>
    )}
    {recipe.effects.includes('signal') && (
      <>
        <path d={`M ${screen.x} ${screen.y - 10} q 10 -10 17 0 m -21 7 q 14 -14 28 0`} fill="none" stroke="#7bb7e8" strokeWidth="1.2" strokeDasharray="3 2" className="incident-blink" />
        <path d={`M ${screen.x + 5} ${screen.y - 5} l 6 6 m 0 -6 l -6 6`} stroke="#f07878" strokeWidth="1.4" />
        <rect x={screen.x - 6} y={screen.y - height * 0.7} width="12" height="5" rx="1" fill="#101a23" stroke="#7bb7e8" strokeWidth="0.6" />
      </>
    )}
    {recipe.effects.includes('infra') && (
      <g>
        {recipe.infra === 'pump' && (
          <>
            <rect x={screen.x - 8} y={screen.y - 5} width="16" height="7" fill="#5c6870" stroke="#2f3c44" strokeWidth="0.6" />
            {[-4, 4].map((offset) => <circle key={offset} cx={screen.x + offset} cy={screen.y - 7} r="3" fill="#8fa2aa" stroke="#4a565e" strokeWidth="0.5" />)}
          </>
        )}
        {recipe.infra === 'panel' && (
          <polygon points={`${screen.x - 9},${screen.y - 11} ${screen.x + 9},${screen.y - 11} ${screen.x + 5},${screen.y - 3} ${screen.x - 5},${screen.y - 3}`} fill="#7bb7e8" opacity="0.75" stroke="#3f97c2" strokeWidth="0.6" />
        )}
        {recipe.infra === 'hydrant' && (
          <>
            <rect x={screen.x - 3} y={screen.y - 10} width="6" height="10" rx="1" fill="#c8473f" stroke="#7a2f2a" strokeWidth="0.5" />
            <rect x={screen.x - 4} y={screen.y - 11} width="8" height="2" fill="#e8d9a3" />
          </>
        )}
        {recipe.infra === 'tower' && (
          <>
            <line x1={screen.x - 5} y1={screen.y} x2={screen.x} y2={screen.y - height - 8} stroke="#8fa2aa" strokeWidth="1.2" />
            <line x1={screen.x + 5} y1={screen.y} x2={screen.x} y2={screen.y - height - 8} stroke="#8fa2aa" strokeWidth="1.2" />
            <circle cx={screen.x} cy={screen.y - height - 9} r="2" fill="#ff5d5d" className="incident-glow" />
          </>
        )}
        {!['pump', 'panel', 'hydrant', 'tower', 'radar'].includes(recipe.infra ?? '') && (
          <>
            <rect x={screen.x - 6} y={screen.y - 8} width="12" height="10" fill="#5c6870" stroke="#2f3c44" strokeWidth="0.6" />
            <circle cx={screen.x} cy={screen.y - 3} r="3.5" fill="#8d98a1" stroke="#4a565e" strokeWidth="0.5" />
          </>
        )}
      </g>
    )}
  </g>
);

/** Small SVG primitives shared by the authored incident compositions below. */
const BRect = ({ x, y, w, h, fill, stroke, sw = 0.6, opacity = 1, rx = 0, className, style, transform }: {
  readonly x: number; readonly y: number; readonly w: number; readonly h: number;
  readonly fill: string; readonly stroke?: string; readonly sw?: number;
  readonly opacity?: number; readonly rx?: number; readonly className?: string;
  readonly style?: { readonly animationDelay?: string }; readonly transform?: string;
}) => (
  <rect x={x} y={y} width={w} height={h} rx={rx} fill={fill} stroke={stroke} strokeWidth={sw} opacity={opacity} className={className} style={style} transform={transform} />
);

const BLine = ({ d, c, w = 1.2, dash, className, opacity = 1, style }: {
  readonly d: string; readonly c: string; readonly w?: number; readonly dash?: string;
  readonly className?: string; readonly opacity?: number;
  readonly style?: { readonly animationDelay?: string };
}) => (
  <path d={d} fill="none" stroke={c} strokeWidth={w} strokeDasharray={dash} className={className} opacity={opacity} style={style} />
);

const BCircle = ({ cx, cy, r, fill, stroke, sw = 0.6, opacity = 1, className }: {
  readonly cx: number; readonly cy: number; readonly r: number; readonly fill: string;
  readonly stroke?: string; readonly sw?: number; readonly opacity?: number; readonly className?: string;
}) => (
  <circle cx={cx} cy={cy} r={r} fill={fill} stroke={stroke} strokeWidth={sw} opacity={opacity} className={className} />
);

const BText = ({ x, y, text, fill = '#e8d9a3', size = 4, weight = 800 }: {
  readonly x: number; readonly y: number; readonly text: string; readonly fill?: string;
  readonly size?: number; readonly weight?: number;
}) => (
  <text x={x} y={y} fill={fill} fontSize={size} fontWeight={weight} textAnchor="middle">{text}</text>
);

/** Authored visual states for preview incidents 31–70. Every kind has its own
 * composition; the generic recipe renderer remains only as a live fallback. */
type BespokeProps = {
  readonly kind: IncidentVisualKind;
  readonly screen: { readonly x: number; readonly y: number };
  readonly tile: { readonly x: number; readonly y: number };
  readonly height: number;
  readonly nowMs: number;
  readonly windDirection: 1 | -1;
  readonly seed: number;
  readonly intensity: number;
};

const BespokeEffects2D = (p: BespokeProps) => {
  const { kind, screen, height: h, nowMs, windDirection, seed } = p;
  const x = screen.x;
  const y = screen.y;
  const top = y - h;
  switch (kind) {
    case 'grid-cascade':
      return (
        <>
          {[-14, 0, 14].map((off, index) => (
            <g key={off} style={{ animationDelay: `${index * 420}ms` }}>
              <BRect x={x + off - 5} y={top} w={10} h={h * 0.85} fill="#0a1018" opacity={0.3 + index * 0.18} stroke="#1d2a33" />
              <BRect x={x + off - 3} y={top + 4} w={2.4} h={3} fill="#e8c46a" opacity={index === 0 ? 0.2 : 0.9} className="incident-blink" />
            </g>
          ))}
          <BLine d={`M ${x - 13} ${top - 2} l 6 5 l -3 1 l 7 6`} c="#bfe8ff" w={1.5} className="incident-spark" />
          <Crowd x={x + 20} y={y + 5} count={3} nowMs={nowMs} alarm />
        </>
      );
    case 'transformer-explosion':
      return (
        <>
          <BCircle cx={x} cy={y - 8} r={14} fill="url(#iv-fire-glow)" className="fire-glow" />
          <BRect x={x - 9} y={y - h * 0.62} w={18} h={h * 0.55} fill="#26323a" stroke="#10161c" />
          <Flames x={x} y={y - h * 0.55} count={5} scale={1.1} nowMs={nowMs} seed={seed} />
          <DenseSmoke x={x + 3} y={top - 5} nowMs={nowMs} windDirection={windDirection} />
          <Sparks x={x} y={y - 13} count={12} spread={17} nowMs={nowMs} />
          <Debris x={x} y={y + 5} count={10} spread={16} />
          <Cones x={x} y={y + 12} />
        </>
      );
    case 'hospital-generator-failure':
      return (
        <>
          <BRect x={x - 10} y={top} w={20} h={h * 0.9} fill="#18232a" stroke="#3f4a52" />
          {[-6, 0, 6].map((off, index) => (
            <BRect key={off} x={x + off - 2} y={top + 5} w={4} h={5} fill="#e8c46a" opacity={index === 1 ? 0.12 : 0.75} className="incident-blink" style={{ animationDelay: `${index * 300}ms` }} />
          ))}
          <BText x={x} y={top - 5} text="BACKUP FAIL" fill="#f07878" size={4} />
          <BRect x={x + 12} y={y - 7} w={9} h={10} rx={2} fill="#6b6259" stroke="#3f4a52" />
          <BLine d={`M ${x + 16} ${y - 7} v -5`} c="#f07878" w={1.2} className="incident-blink" />
          <Crowd x={x - 16} y={y + 5} count={3} nowMs={nowMs} />
        </>
      );
    case 'avenue-blackout':
      return (
        <>
          {[-16, -8, 0, 8, 16].map((off, index) => (
            <g key={off}>
              <BLine d={`M ${x + off} ${y + 6} v -14`} c="#2f3c44" w={1.2} />
              <BCircle cx={x + off} cy={y - 9} r={1.9} fill={index === 2 ? '#e8c46a' : '#10161c'} className={index === 2 ? '' : 'incident-blink'} />
            </g>
          ))}
          <ellipse cx={x - 5} cy={y + 7} rx={5} ry={2} fill="#f2c46a" opacity={0.55} />
          <ellipse cx={x + 7} cy={y + 8} rx={5} ry={2} fill="#f2c46a" opacity={0.4} />
          <BText x={x} y={top - 5} text="AVENUE DARK" fill="#f07878" size={4} />
        </>
      );
    case 'solar-array-damage':
      return (
        <>
          {[-10, 0, 10].map((off, index) => (
            <g key={off} transform={`rotate(${index === 1 ? 14 : -9} ${x + off} ${y - 6})`}>
              <polygon points={`${x + off - 7},${y - 11} ${x + off + 7},${y - 11} ${x + off + 5},${y - 2} ${x + off - 5},${y - 2}`} fill={index === 1 ? '#3f4a52' : '#7bb7e8'} opacity={0.8} stroke="#3f97c2" strokeWidth={0.6} />
              <BLine d={`M ${x + off - 6} ${y - 8} l 5 4 l 4 -6`} c="#e8d9a3" w={0.9} />
            </g>
          ))}
          <Debris x={x} y={y + 5} count={8} spread={14} />
          <Crowd x={x + 18} y={y + 4} count={2} nowMs={nowMs} />
        </>
      );
    case 'treatment-contamination':
      return (
        <>
          <BRect x={x - 9} y={y - h * 0.6} w={18} h={h * 0.55} rx={2} fill="#9fb6bd" stroke="#4f5a60" />
          <BRect x={x - 9} y={y - h * 0.38} w={18} h={h * 0.3} fill="#6f8a6a" opacity={0.85} className="water-reflection" />
          <BLine d={`M ${x - 8} ${y - h * 0.4} q 8 -3 16 0`} c="#b6c9a2" w={0.8} className="water-reflection" />
          <BCircle cx={x} cy={y - h * 0.72} r={3} fill="#3a2a12" stroke="#e8c46a" sw={0.6} />
          <BText x={x} y={y - h * 0.72 + 1.4} text="!" fill="#e8c46a" size={3.6} />
          <BLine d={`M ${x + 10} ${y - h * 0.5} h 8 v 8`} c="#8a7b66" w={1.6} />
        </>
      );
    case 'pump-station-failure':
      return (
        <>
          {[-6, 6].map((off) => (
            <g key={off}>
              <BRect x={x + off - 4} y={y - 8} w={8} h={8} fill="#5c6870" stroke="#2f3c44" />
              <BCircle cx={x + off} cy={y - 10} r={3} fill="#8fa2aa" stroke="#4a565e" sw={0.5} />
              <BLine d={`M ${x + off - 2} ${y - 10} h 4 M ${x + off} ${y - 12} v 4`} c="#2f3c44" w={0.7} />
            </g>
          ))}
          <BLine d={`M ${x} ${top - 3} v 9 m -3 -3 l 3 3 l 3 -3`} c="#f07878" w={1.4} className="incident-blink" />
          <WaterPool x={x} y={y + 6} rx={13} ry={6} opacity={0.3} seed={seed} flow={false} />
        </>
      );
    case 'reservoir-valve-burst':
      return (
        <>
          <BRect x={x - 9} y={y - 9} w={18} h={9} fill="#5c6870" stroke="#2f3c44" />
          <BCircle cx={x} cy={y - 5} r={3.5} fill="none" stroke="#d9a28c" sw={1.4} />
          <BLine d={`M ${x - 2} ${y - 5} l 4 4 m 0 -4 l -4 4`} c="#d9a28c" w={1} />
          <BLine d={`M ${x + 2} ${y - 3} q 7 3 10 9`} c="#8fd0ef" w={2} className="water-reflection" />
          <WaterPool x={x + 6} y={y + 8} rx={15} ry={7} opacity={0.62} seed={seed + 2} />
          <Cones x={x - 10} y={y + 10} />
        </>
      );
    case 'turbid-tap-water':
      return (
        <>
          <BRect x={x - 8} y={top} w={16} h={h * 0.85} fill="#c9b8a4" stroke="#6b6259" />
          <BRect x={x - 2} y={top + 4} w={4} h={5} fill="#18232a" />
          <path d={`M ${x} ${top + 9} q -3 5 0 7 q 3 -2 0 -7 z`} fill="#a9a07e" stroke="#6f8a6a" strokeWidth="0.5" className="water-reflection" />
          <BRect x={x + 10} y={y - 12} w={12} h={7} rx={1} fill="#3a2a12" stroke="#e8c46a" sw={0.5} />
          <BText x={x + 16} y={y - 7.5} text="BOIL" fill="#e8c46a" size={3.4} />
          <Crowd x={x - 14} y={y + 5} count={3} nowMs={nowMs} />
        </>
      );
    case 'dry-fire-hydrant':
      return (
        <>
          <BRect x={x - 3} y={y - 11} w={6} h={11} rx={1} fill="#c8473f" stroke="#7a2f2a" />
          <BRect x={x - 4} y={y - 12} w={8} h={2} fill="#e8d9a3" />
          <BLine d={`M ${x + 2} ${y - 6} q 4 3 3 6`} c="#8fa2aa" w={0.9} className="incident-blink" />
          <BRect x={x - 15} y={y - 4} w={10} h={7} rx={1} fill="#9fadb8" stroke="#3f4a52" />
          <BRect x={x - 14} y={y - 6} w={4} h={2} fill="#f2a65a" className="incident-blink" />
          <BText x={x + 10} y={top - 4} text="NO FLOW" fill="#f07878" size={3.6} />
        </>
      );
    case 'brown-water-main':
      return (
        <>
          <ellipse cx={x} cy={y + 4} rx={16} ry={8} fill="#8a6a44" opacity={0.6} className="flood-overlay" />
          <BLine d={`M ${x} ${y + 2} q -2 -9 1 -15`} c="#a4643f" w={2.6} className="incident-flow" />
          <Sparks x={x} y={y - 12} count={8} spread={10} nowMs={nowMs} />
          <BCircle cx={x - 2} cy={y - 4} r={2} fill="#6b4a30" opacity={0.8} />
          <Cones x={x} y={y + 12} />
        </>
      );
    case 'filtration-bed-damage':
      return (
        <>
          {[-8, 4].map((off, index) => (
            <g key={off}>
              <BRect x={x + off} y={y - 9} w={12} h={9} fill="#8d98a1" stroke="#4a565e" />
              <BRect x={x + off} y={y - 5} w={12} h={5} fill="#6f8a6a" opacity={0.75} />
              {index === 1 && <path d={`M ${x + off} ${y - 4} q 4 3 7 0 q 3 2 5 0`} fill="#5b7050" />}
            </g>
          ))}
          <Debris x={x - 4} y={y + 6} count={7} spread={12} />
          <BLine d={`M ${x - 15} ${y + 9} h 30`} c="#d8cbb0" w={2} dash="4 2" className="incident-blink" />
        </>
      );
    case 'thunderstorm-front':
      return (
        <>
          <ellipse cx={x} cy={top - 7} rx={22} ry={9} fill="#3f474c" opacity={0.7} filter="url(#iv-smoke-blur)" />
          <ellipse cx={x + 8} cy={top - 12} rx={14} ry={7} fill="#2f363b" opacity={0.7} filter="url(#iv-smoke-blur)" />
          <path d={`M ${x - 4} ${top - 8} l 8 -11 l -2 8 l 8 -3 l -11 15 l 3 -9 z`} fill="#ffe4a3" className="incident-blink" />
          {[-12, -4, 4, 12].map((off, index) => (
            <BLine key={off} d={`M ${x + off} ${top + 2} l -4 12`} c="#9fc6dd" w={1} className="rain-streak" style={{ animationDelay: `${index * 90}ms` }} />
          ))}
        </>
      );
    case 'heavy-rain-warning':
      return (
        <>
          <g className="weather">
            {[-14, -7, 0, 7, 14].map((off, index) => (
              <BLine key={off} d={`M ${x + off} ${top - 4} l -6 20`} c="#9fc6dd" w={1.1} className="rain-streak" style={{ animationDelay: `${index * 80}ms` }} />
            ))}
          </g>
          <WaterPool x={x} y={y + 6} rx={16} ry={7} opacity={0.6} seed={seed + 1} />
          <BLine d={`M ${x - 15} ${y + 2} q 15 -5 30 0`} c="#3f97c2" w={1} className="water-reflection" />
        </>
      );
    case 'heatwave':
      return (
        <>
          <BCircle cx={x - 14} cy={top - 8} r={6} fill="#f2c46a" opacity={0.85} className="fire-glow" />
          <BLine d={`M ${x - 15} ${y - 2} q 15 -8 30 0`} c="#f2a65a" w={1.5} opacity={0.55} className="incident-heat" />
          <BLine d={`M ${x - 12} ${y + 3} q 12 -7 24 0`} c="#f2a65a" w={1.2} opacity={0.4} className="incident-heat" />
          <BRect x={x + 12} y={y - 10} w={12} h={2} fill="#b09d85" />
          <BLine d={`M ${x + 14} ${y - 8} v 8 M ${x + 22} ${y - 8} v 8`} c="#8a795f" w={0.8} />
          <Crowd x={x + 18} y={y + 4} count={4} nowMs={nowMs} />
        </>
      );
    case 'high-wind-event':
      return (
        <>
          <g className="incident-flow">
            {[-12, -4, 4, 12].map((off, index) => (
              <BLine key={off} d={`M ${x + off - 8} ${top + index * 3} h ${20 * windDirection}`} c="#c9d6dc" w={1} opacity={0.8} />
            ))}
          </g>
          <BLine d={`M ${x - 8} ${y + 4} q -3 -14 4 -22`} c="#6f8a6a" w={2} />
          <path d={`M ${x - 4} ${top - 4} q 8 -8 16 -2 q -9 0 -16 6 z`} fill="#6f8a6a" opacity={0.8} />
          <Debris x={x + 8} y={y + 4} count={11} spread={16} />
        </>
      );
    case 'dense-fog-bank':
      return (
        <>
          <ellipse cx={x} cy={y - 3} rx={27} ry={11} fill="#b9c9d2" opacity={0.5} filter="url(#iv-smoke-blur)" />
          <ellipse cx={x + 8} cy={y + 5} rx={19} ry={7} fill="#b9c9d2" opacity={0.35} filter="url(#iv-smoke-blur)" />
          <BLine d={`M ${x - 12} ${y + 8} h 24`} c="#cfdde3" w={0.8} dash="5 3" opacity={0.8} />
        </>
      );
    case 'hailstorm':
      return (
        <>
          {[-10, -2, 6, 14].map((off, index) => (
            <BCircle key={off} cx={x + off} cy={top + index * 3} r={1.4} fill="#dff1f5" stroke="#8fa2aa" sw={0.4} className="incident-blink" />
          ))}
          <BRect x={x - 12} y={y - 7} w={24} h={2} fill="#b09d85" />
          <path d={`M ${x - 12} ${y - 5} l 5 4 l 5 -4 l 5 4 l 5 -4 l 4 4`} fill="#d96f4a" opacity={0.75} />
          <WaterPool x={x} y={y + 6} rx={14} ry={6} opacity={0.45} seed={seed} flow={false} />
        </>
      );
    case 'ice-storm':
      return (
        <>
          <BLine d={`M ${x - 14} ${top + 2} q 14 -6 28 0`} c="#dff1f5" w={1.6} />
          <BLine d={`M ${x - 14} ${top + 7} q 14 -6 28 0`} c="#bfe8ff" w={1.2} />
          <ellipse cx={x} cy={y + 5} rx={17} ry={7} fill="#bfe8ff" opacity={0.35} />
          <BLine d={`M ${x - 10} ${y + 3} l 7 -2 m 4 5 l 8 -2`} c="#eaf7ff" w={0.9} opacity={0.9} className="water-reflection" />
          <Cones x={x} y={y + 12} />
        </>
      );
    case 'shelter-overflow':
      return (
        <>
          <BRect x={x - 12} y={top} w={24} h={h * 0.9} fill="#9fb6bd" stroke="#4f5a60" />
          <BRect x={x - 5} y={y - 7} w={10} h={7} fill="#2f3c44" />
          <BRect x={x + 12} y={top - 5} w={16} h={7} rx={1} fill="#3a2a12" stroke="#e8c46a" sw={0.5} />
          <BText x={x + 20} y={top - 0.5} text="FULL" fill="#f07878" size={3.6} />
          <Crowd x={x - 4} y={y + 7} count={9} nowMs={nowMs} alarm />
          <BLine d={`M ${x - 18} ${y + 12} h 36`} c="#d8cbb0" w={1.2} dash="4 2" />
        </>
      );
    case 'temporary-shelter-collapse':
      return (
        <>
          <path d={`M ${x - 14} ${y - 2} l 10 -11 l 6 6 l 8 -8 l 6 9 z`} fill="#b09d85" stroke="#6b6259" strokeWidth="0.6" opacity={0.85} />
          <BLine d={`M ${x - 12} ${y + 2} l 5 -12 M ${x + 11} ${y + 2} l -6 -12`} c="#5c6870" w={1.2} />
          <path d={`M ${x - 2} ${y - 6} l 5 5 l -3 3 l 4 4`} fill="none" stroke="#e8d9a3" strokeWidth={0.8} />
          <Debris x={x} y={y + 6} count={9} spread={15} />
          <Crowd x={x + 16} y={y + 5} count={5} nowMs={nowMs} alarm />
        </>
      );
    case 'evacuation-route-blocked':
      return (
        <>
          <BRect x={x - 18} y={y - 8} w={15} h={9} rx={1} fill="#d8b25e" stroke="#3f4a52" />
          <BRect x={x - 2} y={y - 8} w={15} h={9} rx={1} fill="#d8b25e" stroke="#3f4a52" />
          <Barrier x={x} y={y + 2} />
          <BLine d={`M ${x + 12} ${y - 14} q 10 8 0 16 m -4 -8 l 4 8 l 4 -8`} c="#8fd3b8" w={1.4} className="incident-blink" />
          <Crowd x={x - 8} y={y + 8} count={5} nowMs={nowMs} alarm />
        </>
      );
    case 'school-lockdown':
      return (
        <>
          <BRect x={x - 12} y={top} w={24} h={h * 0.9} fill="#c9b8a4" stroke="#6b6259" />
          <BRect x={x - 3} y={y - 8} w={6} h={8} fill="#3f4a52" />
          <BLine d={`M ${x - 3} ${y - 4} h 6`} c="#f07878" w={1.2} />
          <BRect x={x - 11} y={top - 6} w={22} h={5} fill="#3a2a12" />
          <BText x={x} y={top - 2.4} text="LOCKDOWN" fill="#f07878" size={3.6} />
          {[-7, 7].map((off) => (
            <BCircle key={off} cx={x + off} cy={top + 8} r={2} fill="#e8c46a" opacity={0.8} className="incident-blink" />
          ))}
        </>
      );
    case 'nursing-home-evacuation':
      return (
        <>
          <BRect x={x - 14} y={y - 9} w={16} h={10} rx={1} fill="#d8b25e" stroke="#3f4a52" />
          <BRect x={x - 12} y={y - 11} w={5} h={2} fill="#4a565e" />
          <BCircle cx={x + 6} cy={y - 8} r={2.5} fill="none" stroke="#8fd3b8" sw={1.2} />
          <BLine d={`M ${x + 6} ${y - 5} v 7 m -3 -4 h 6 M ${x + 6} ${y + 2} l -3 4 m 3 -4 l 3 4`} c="#8fd3b8" w={1.1} />
          <Crowd x={x + 15} y={y + 5} count={4} nowMs={nowMs} />
          <BLine d={`M ${x + 2} ${y + 10} h 14`} c="#8fd3b8" w={1} dash="3 2" className="incident-blink" />
        </>
      );
    case 'displaced-families-arrival':
      return (
        <>
          <BRect x={x - 13} y={top} w={26} h={h * 0.9} fill="#9fb6bd" stroke="#4f5a60" />
          <BRect x={x - 6} y={y - 8} w={12} h={8} fill="#2f3c44" />
          <BRect x={x - 11} y={top - 6} w={22} h={5} fill="#3a2a12" />
          <BText x={x} y={top - 2.4} text="WELCOME" fill="#8fd3b8" size={3.6} />
          <Crowd x={x - 2} y={y + 7} count={7} nowMs={nowMs} />
          <BLine d={`M ${x - 18} ${y + 12} q 18 -6 36 0`} c="#8fd3b8" w={0.9} dash="4 2" className="incident-blink" />
        </>
      );
    case 'night-cold-exposure':
      return (
        <>
          <path d={`M ${x + 14} ${top - 10} a 5 5 0 1 0 5 8 a 6 6 0 1 1 -5 -8 z`} fill="#c9d6dc" opacity={0.8} />
          {[-8, 0, 8].map((off) => (
            <BCircle key={off} cx={x + off} cy={y + 2} r={2.4} fill="#8fa2aa" />
          ))}
          <path d={`M ${x - 13} ${y + 6} q 13 -5 26 0 l -2 4 q -11 -4 -22 0 z`} fill="#7bb7e8" opacity={0.6} />
          <BRect x={x + 14} y={y - 6} w={8} h={7} rx={1} fill="#8a795f" />
          <BText x={x + 18} y={y - 1.5} text="+" fill="#8fd3b8" size={3.4} />
        </>
      );
    case 'cell-tower-down':
      return (
        <>
          <g transform={`rotate(24 ${x} ${y})`}>
            <BLine d={`M ${x - 5} ${y + 2} L ${x} ${top - 6} M ${x + 5} ${y + 2} L ${x} ${top - 6}`} c="#8fa2aa" w={1.3} />
            <BLine d={`M ${x - 3} ${y - h * 0.5} h 6`} c="#5c6870" w={1} />
          </g>
          <BCircle cx={x + 7} cy={top - 4} r={2} fill="#10161c" stroke="#f07878" sw={0.7} className="incident-blink" />
          <BRect x={x - 12} y={y - 6} w={9} h={7} fill="#3f4a52" />
          <Crowd x={x + 14} y={y + 5} count={3} nowMs={nowMs} />
        </>
      );
    case 'emergency-radio-failure':
      return (
        <>
          <BRect x={x - 5} y={y - 10} w={10} h={10} rx={1} fill="#5c6870" stroke="#2f3c44" />
          <BLine d={`M ${x - 2} ${y - 7} h 4 M ${x} ${y - 7} v 4`} c="#7bb7e8" w={0.8} />
          <BLine d={`M ${x + 1} ${y - 13} q 8 -7 14 0 m -19 -5 q 12 -11 23 0`} c="#7bb7e8" w={1.1} dash="3 2" className="incident-blink" />
          <BLine d={`M ${x + 3} ${y - 15} l 12 10 m 0 -10 l -12 10`} c="#f07878" w={1.6} />
          <Crowd x={x - 14} y={y + 5} count={3} nowMs={nowMs} alarm />
        </>
      );
    case 'fiber-cut':
      return (
        <>
          <path d={`M ${x - 13} ${y + 3} l 5 -8 h 16 l 5 8 z`} fill="#8a7b66" stroke="#4a4139" strokeWidth={0.6} />
          <BLine d={`M ${x - 12} ${y - 5} q 6 5 11 1 m 2 0 q 7 -5 12 1`} c="#f07878" w={1.4} />
          <BCircle cx={x} cy={y - 3} r={1.6} fill="#ffe4a3" className="incident-blink" />
          <Crowd x={x + 14} y={y + 6} count={3} nowMs={nowMs} />
          <Cones x={x} y={y + 12} />
        </>
      );
    case 'call-centre-overload':
      return (
        <>
          <BRect x={x - 12} y={top} w={24} h={h * 0.85} fill="#9fb6bd" stroke="#4f5a60" />
          {[-7, 0, 7].map((off, index) => (
            <g key={off}>
              <BRect x={x + off - 3} y={top + 5} w={6} h={4} rx={1} fill="#18232a" />
              <BCircle cx={x + off} cy={top + 12} r={2} fill="#f07878" opacity={0.5 + index * 0.2} className="incident-blink" />
            </g>
          ))}
          <BRect x={x - 10} y={top - 6} w={20} h={5} fill="#3a2a12" />
          <BText x={x} y={top - 2.4} text="ALL LINES BUSY" fill="#f07878" size={3.4} />
          <Crowd x={x + 16} y={y + 6} count={4} nowMs={nowMs} alarm />
        </>
      );
    case 'public-alert-failure':
      return (
        <>
          <BLine d={`M ${x} ${y + 2} v -14`} c="#5c6870" w={1.4} />
          <path d={`M ${x - 5} ${top - 5} l 5 -6 l 5 6 z`} fill="#b23c38" stroke="#7a2f2a" strokeWidth={0.6} />
          <BLine d={`M ${x - 9} ${top - 12} q 9 -8 18 0`} c="#7bb7e8" w={1} dash="3 2" />
          <BLine d={`M ${x - 7} ${top - 15} l 14 9 m 0 -9 l -14 9`} c="#f07878" w={1.4} />
          <BRect x={x + 10} y={y - 8} w={11} h={6} fill="#3a2a12" />
          <BText x={x + 15.5} y={y - 3.8} text="OFFLINE" fill="#f07878" size={3.2} />
        </>
      );
    case 'weather-radar-offline':
      return (
        <>
          <BLine d={`M ${x} ${y + 2} v -12`} c="#8fa2aa" w={1.2} />
          <path d={`M ${x - 9} ${top - 7} a 9 7 0 0 1 18 0 z`} fill="#6b7480" stroke="#4a565e" strokeWidth={0.6} />
          <BRect x={x + 9} y={y - 11} w={13} h={9} fill="#10161c" stroke="#3f4a52" />
          <BLine d={`M ${x + 11} ${y - 7} h 9 m -9 -2 h 5`} c="#2f3c44" w={0.8} />
          <BLine d={`M ${x + 11} ${y - 9} l 9 6 m 0 -6 l -9 6`} c="#f07878" w={1.1} />
          <Crowd x={x - 14} y={y + 5} count={2} nowMs={nowMs} />
        </>
      );
    case 'digital-signage-jamming':
      return (
        <>
          <BLine d={`M ${x} ${y + 3} v -10`} c="#5c6870" w={1.2} />
          <BRect x={x - 13} y={top - 8} w={26} h={13} fill="#101a23" stroke="#3f4a52" />
          <BRect x={x - 11} y={top - 6} w={22} h={2} fill="#7bb7e8" opacity={0.9} />
          <BRect x={x - 11} y={top - 2} w={14} h={2} fill="#f07878" opacity={0.8} transform={`translate(5 0)`} className="incident-blink" />
          <BRect x={x - 11} y={top + 2} w={19} h={2} fill="#e8c46a" opacity={0.75} transform={`translate(-3 0)`} />
          <BText x={x} y={top + 7} text="SIGNAL LOST" fill="#f07878" size={3.2} />
        </>
      );
    case 'stranded-delivery-van':
      return (
        <>
          <BRect x={x - 12} y={y - 7} w={20} h={9} rx={1} fill="#9fadb8" stroke="#3f4a52" />
          <BRect x={x - 10} y={y - 9} w={7} h={3} fill="#4a565e" />
          <BRect x={x + 3} y={y - 6} w={6} h={6} fill="#b09d85" stroke="#6b6259" sw={0.4} />
          <Barrier x={x + 14} y={y + 2} />
          <BLine d={`M ${x - 14} ${y - 13} q 12 -6 22 0 m -6 -4 l 6 4 l -6 4`} c="#e8c46a" w={1.2} className="incident-blink" />
        </>
      );
    case 'warehouse-roof-collapse':
      return (
        <>
          <BRect x={x - 13} y={top} w={26} h={h * 0.6} fill="#7f8a91" stroke="#3f4a52" />
          <path d={`M ${x - 13} ${top} l 9 8 l 7 -5 l 10 7 z`} fill="#4a565e" stroke="#2f3c44" strokeWidth={0.7} />
          <Debris x={x} y={y + 4} count={13} spread={18} />
          {[-8, 0, 8].map((off) => (
            <BRect key={off} x={x + off - 4} y={y - 5} w={8} h={6} fill="#b09d85" stroke="#6b6259" sw={0.4} opacity={0.9} />
          ))}
          <Cones x={x} y={y + 13} />
        </>
      );
    case 'cargo-spill-at-depot':
      return (
        <>
          {[-10, 0, 10].map((off, index) => (
            <g key={off} transform={`rotate(${index === 0 ? -55 : index === 2 ? 40 : 0} ${x + off} ${y - 4})`}>
              <BRect x={x + off - 5} y={y - 9} w={10} h={9} fill={index === 1 ? '#8a795f' : '#b09d85'} stroke="#6b6259" sw={0.5} />
              <BLine d={`M ${x + off - 5} ${y - 5} h 10`} c="#e8d9a3" w={0.6} />
            </g>
          ))}
          <Debris x={x} y={y + 7} count={12} spread={17} />
          <BLine d={`M ${x - 16} ${y + 11} h 32`} c="#d8cbb0" w={1.2} dash="4 2" className="incident-blink" />
        </>
      );
    case 'fuel-tanker-leak':
      return (
        <>
          <BRect x={x - 14} y={y - 7} w={17} h={9} rx={1} fill="#9fb6bd" stroke="#3f4a52" />
          <rect x={x - 12} y={y - 10} width="12" height="5" rx="2" fill="#dfe8ea" stroke="#8fa2aa" strokeWidth={0.4} />
          <ellipse cx={x + 7} cy={y + 6} rx={16} ry={8} fill="#3a3230" opacity={0.7} className="flood-overlay" />
          <BLine d={`M ${x - 1} ${y - 2} q 6 4 9 8`} c="#5c4a3a" w={1.8} className="incident-flow" />
          <HazardRing x={x} y={y} />
          <Cones x={x + 2} y={y + 13} />
        </>
      );
    case 'medical-supply-shortage':
      return (
        <>
          <BRect x={x - 12} y={top} w={24} h={h * 0.85} fill="#9fb6bd" stroke="#4f5a60" />
          {[-8, 0, 8].map((off) => (
            <g key={off}>
              <BLine d={`M ${x + off - 5} ${top + 10} h 10 M ${x + off - 5} ${top + 17} h 10`} c="#4f5a60" w={0.9} />
              <BRect x={x + off - 4} y={top + 4} w={8} h={4} fill="#18232a" opacity={0.8} />
            </g>
          ))}
          <BRect x={x + 13} y={y - 7} w={11} h={8} rx={1} fill="#9fadb8" stroke="#3f4a52" />
          <BLine d={`M ${x + 18.5} ${y - 5} v 4 M ${x + 16.5} ${y - 3} h 4`} c="#8fd3b8" w={1.1} />
        </>
      );
    case 'grocery-stockout':
      return (
        <>
          {[-11, 0, 11].map((off) => (
            <g key={off}>
              <BRect x={x + off - 7} y={top + 2} w={14} h={h * 0.7} fill="#c9b8a4" stroke="#6b6259" sw={0.5} />
              <BLine d={`M ${x + off - 7} ${top + 9} h 14 M ${x + off - 7} ${top + 16} h 14`} c="#8a795f" w={0.7} />
            </g>
          ))}
          <BRect x={x + 15} y={y - 8} w={10} h={9} fill="#b09d85" stroke="#6b6259" sw={0.5} />
          <BText x={x + 20} y={y - 3} text="+" fill="#8fd3b8" size={4} />
          <Crowd x={x - 16} y={y + 6} count={3} nowMs={nowMs} />
        </>
      );
    case 'rail-freight-derailment':
      return (
        <>
          <BLine d={`M ${x - 20} ${y + 8} l 14 -3 l 8 2 l 8 -4 l 10 2`} c="#5c6870" w={2.2} dash="5 2" />
          {[-9, 3].map((off, index) => (
            <g key={off} transform={`rotate(${index === 0 ? -28 : 34} ${x + off} ${y - 3})`}>
              <BRect x={x + off - 7} y={y - 8} w={14} h={7} fill={index === 0 ? '#8a7b66' : '#6b6259'} stroke="#3f4a52" sw={0.5} />
              <BRect x={x + off - 5} y={y - 10} w={4} h={2} fill="#b09d85" />
            </g>
          ))}
          <Debris x={x} y={y + 8} count={12} spread={19} />
          <Cones x={x} y={y + 14} />
        </>
      );
    default:
      return null;
  }
};

/** Dashed danger perimeter used by spill and hazardous-material incidents. */
const HazardRing = ({ x, y }: { readonly x: number; readonly y: number }) => (
  <ellipse cx={x} cy={y + 3} rx="17" ry="9" fill="none" stroke="#f07878" strokeWidth={1.2} strokeDasharray="5 3" className="fire-glow" />
);

/** Authoritative response choreography, projected into the SVG city. */
const ResponseVisuals2D = ({ scenes }: { readonly scenes: readonly ResponseScene[] }) => (
  <g className="response-visuals" style={{ pointerEvents: 'none' }}>
    {scenes.map((scene) => {
      // Fixed incidents leave the map; nothing is drawn for them.
      if (scene.phase === 'idle' || scene.phase === 'resolved') return null;
      const screen = tileToScreen(scene.tile.x, scene.tile.y);
      const startX = screen.x - 64;
      const startY = screen.y + 34;
      const stageX = screen.x - 14;
      const stageY = screen.y + 10;
      const vx = startX + (stageX - startX) * scene.vehicleProgress;
      const vy = startY + (stageY - startY) * scene.vehicleProgress;
      const walking = scene.crewProgress;
      const crewX = vx + (screen.x - 6 - vx) * walking;
      const crewY = vy + (screen.y - 4 - vy) * walking;
      const waterOpacity = Math.max(0, 0.5 * (1 - scene.waterProgress));
      return (
        <g key={scene.incidentId}>
          {/* Real fleet vehicles drive the roads on the map itself; this layer shows the fix. */}
          {(scene.crews.length > 0 || scene.fix > 0) && (
            <g transform={`translate(${screen.x - 22} ${screen.y + 22})`}>
              <rect x="0" y="0" width="44" height="4" rx="2" fill="#10202a" opacity="0.8" />
              <rect x="0" y="0" width={44 * scene.fix} height="4" rx="2" fill={scene.fix > 0.6 ? '#b6d66a' : '#f2a65a'} />
              {responseStatusText(scene) && (
                <text x="22" y="13" textAnchor="middle" fontSize="6.5" fill="#e9f1f4" stroke="#0b141b" strokeWidth="1.6" paintOrder="stroke">
                  {responseStatusText(scene)}
                </text>
              )}
            </g>
          )}
          {scene.phase === 'staged' && (
            <g opacity={scene.barrierProgress}>
              <Cones x={screen.x} y={screen.y + 12} />
              <rect x={screen.x - 12} y={screen.y + 8} width="24" height="2" fill="#d8cbb0" />
            </g>
          )}
          {scene.crewProgress > 0 && (
            <g>
              <circle cx={crewX} cy={crewY - 5} r="1.7" fill="#ffd98a" />
              <line x1={crewX} y1={crewY - 3.5} x2={crewX} y2={crewY + 2} stroke="#eaf2f4" strokeWidth="1.5" />
              <line x1={crewX - 3} y1={crewY - 1} x2={crewX + 3} y2={crewY - 1} stroke="#eaf2f4" strokeWidth="1" />
            </g>
          )}
          {scene.phase === 'clearing' && (
            <g opacity={scene.progress}>
              <Grate x={screen.x} y={screen.y} />
              <Debris x={screen.x} y={screen.y + 3} count={Math.max(1, Math.round(6 * (1 - scene.progress)))} spread={10} color="#6f5d43" />
            </g>
          )}
          {scene.phase === 'pumping' && (
            <g opacity={Math.min(1, scene.progress * 2)}>
              <rect x={screen.x - 18} y={screen.y + 2} width="10" height="7" rx="1" fill="#9fadb8" stroke="#4a565e" strokeWidth="0.5" />
              <path d={`M ${screen.x - 9} ${screen.y + 4} q 6 3 10 1`} fill="none" stroke="#8fd0ef" strokeWidth="1.5" className="incident-flow" />
              <Drips x={screen.x + 2} y={screen.y - 6} count={3} spread={6} nowMs={scene.progress * 1000} />
            </g>
          )}
          {scene.phase === 'repairing' && (
            <rect x={screen.x - 8} y={screen.y + 1} width={16 * scene.repairProgress} height="3" fill="#8d98a1" opacity="0.9" />
          )}
          {waterOpacity > 0 && (
            <ellipse cx={screen.x} cy={screen.y + 3} rx={HW * 0.8} ry={HH * 0.6} fill="#3f97c2" opacity={waterOpacity} className="flood-overlay" />
          )}
        </g>
      );
    })}
  </g>
);

const SEVERITY_ORDER: Record<string, number> = { critical: 3, high: 2, moderate: 1, low: 0 };
const LABEL_LIFT = 46;
const LABEL_H = 15;

/**
 * Where each incident's label pill sits, in map units above its tile. Labels
 * live in map space, so their overlaps do not change with zoom: place the
 * most severe first and lift any later label clear of those already placed.
 */
export const layoutIncidentLabels = (incidents: readonly ViewIncident[]): ReadonlyMap<string, number> => {
  const items = incidents.map((incident) => {
    const tile = visualForIncident(incident).tile;
    const screen = tileToScreen(tile.x, tile.y);
    const half = 8 + truncate(incident.title, 22).length * 2.15;
    return { id: incident.id, x: screen.x, y: screen.y - LABEL_LIFT, half, priority: SEVERITY_ORDER[incident.severity] ?? 0 };
  });
  items.sort((a, b) => b.priority - a.priority || b.y - a.y || a.id.localeCompare(b.id));
  const placed: { x: number; y: number; half: number }[] = [];
  const lifts = new Map<string, number>();
  for (const item of items) {
    let y = item.y;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const hit = placed.find((rect) => Math.abs(rect.x - item.x) < rect.half + item.half + 2 && Math.abs(rect.y - y) < LABEL_H + 2);
      if (!hit) break;
      y = hit.y - LABEL_H - 3;
    }
    placed.push({ x: item.x, y, half: item.half });
    lifts.set(item.id, item.y - y);
  }
  return lifts;
};

export const IncidentVisuals2D = (props: Props) => {
  const lifts = layoutIncidentLabels(props.incidents);
  return (
  <g className="incident-visuals" style={{ pointerEvents: 'none' }}>
    <Defs />
    {props.incidents.map((incident) => {
      const visual = visualForIncident(incident);
      const screen = tileToScreen(visual.tile.x, visual.tile.y);
      const building = buildingAt(visual.tile.x, visual.tile.y);
      const height = building ? buildingHeight(building.kind) : 12;
      const seed = hashString(incident.id) % 17;
      const alert = ALERT_COLORS[incident.severity] ?? '#f07878';

      const effect = (() => {
      switch (visual.kind) {
        case 'flood-lane': {
          const keys = new Set([...props.floodedRoadKeys]);
          for (const road of CITY.roads) {
            if (Math.abs(road.x - visual.tile.x) + Math.abs(road.y - visual.tile.y) <= 2 && road.terrain !== 'bridge') {
              keys.add(`${road.x},${road.y}`);
            }
          }
          const nearbyBuildings = CITY.buildings.filter(
            (item) => Math.abs(item.x - visual.tile.x) + Math.abs(item.y - visual.tile.y) <= 3,
          );
          return (
            <g key={`flood-lane-${incident.id}`}>
              {[...keys].map((key) => {
                const [x, y] = key.split(',').map(Number);
                return x === undefined || y === undefined ? null : (
                  <polygon key={key} className="flood-overlay" points={tilePolygon(x, y)} fill="url(#iv-water-fill)" opacity={0.55} />
                );
              })}
              {nearbyBuildings.map((item) => {
                const p = tileToScreen(item.x, item.y);
                return (
                  <ellipse
                    key={`wet-${item.id}`}
                    cx={p.x}
                    cy={p.y + 3}
                    rx={HW * 0.62}
                    ry={HH * 0.45}
                    fill="#3f97c2"
                    opacity="0.3"
                    className="flood-overlay"
                  />
                );
              })}
              <WaterPool x={screen.x} y={screen.y + 4} rx={HW * 0.82} ry={HH * 0.72} opacity={0.62} seed={seed} />
              <g className="incident-depth">
                <rect x={screen.x - 12} y={screen.y - 20} width="24" height="7" rx="2" fill="rgba(8,16,24,0.85)" stroke="#7bb7e8" strokeWidth="0.7" />
                <rect x={screen.x - 11} y={screen.y - 19} width={18 * visual.intensity} height="5" fill="#3f97c2" />
                <text x={screen.x} y={screen.y - 15} fill="#dff1f5" fontSize="4.5" textAnchor="middle">DEPTH</text>
              </g>
            </g>
          );
        }

        case 'bridge-pier-scour':
          return (
            <g key={`scour-${incident.id}`}>
              <polygon points={tilePolygon(visual.tile.x, visual.tile.y)} fill="url(#iv-water-fill)" opacity="0.5" className="flood-overlay" />
              <WaterPool x={screen.x} y={screen.y + 2} rx={HW * 0.95} ry={HH * 0.85} opacity={0.6} seed={seed + 2} />
              <ellipse cx={screen.x} cy={screen.y + 3} rx={HW * 0.58} ry={HH * 0.52} fill="#8a7b66" opacity="0.65" />
              <ellipse cx={screen.x} cy={screen.y + 4} rx={HW * 0.4} ry={HH * 0.36} fill="#5f5140" opacity="0.7" />
              {[-9, -3, 3, 9].map((offset, index) => (
                <line key={offset} className="incident-flow" x1={screen.x + offset - 5} y1={screen.y - 5 + index} x2={screen.x + offset + 6} y2={screen.y + 5 + index} stroke="#dff1f5" strokeWidth="1" opacity="0.75" style={{ animationDelay: `${index * 150}ms` }} />
              ))}
              <line x1={screen.x - 4} y1={screen.y - 9} x2={screen.x + 3} y2={screen.y + 7} stroke="#4a4139" strokeWidth="3" opacity="0.9" />
              <line x1={screen.x - 2} y1={screen.y - 7} x2={screen.x - 7} y2={screen.y - 1} stroke="#2f2822" strokeWidth="1" />
              <Debris x={screen.x} y={screen.y + 7} count={8} spread={12} color="#746453" dust />
              <Cones x={screen.x} y={screen.y + 12} />
            </g>
          );

        case 'storm-drain-blockage':
          return (
            <g key={`drain-${incident.id}`}>
              <WaterPool x={screen.x} y={screen.y + 2} rx={HW * 0.95} ry={HH * 0.78} opacity={0.6} seed={seed + 4} />
              <Grate x={screen.x} y={screen.y} />
              <Debris x={screen.x} y={screen.y - 2} count={9} spread={9} color="#6f5d43" dust />
              <Drips x={screen.x} y={screen.y - 6} count={6} spread={10} nowMs={props.nowMs} />
              <path d={`M ${screen.x + 9} ${screen.y - 11} l 7 7 m 0 -7 l -7 7`} stroke="#f07878" strokeWidth="1.6" />
            </g>
          );

        case 'basement-flooding':
          return (
            <g key={`basement-${incident.id}`}>
              <WaterPool x={screen.x} y={screen.y + 5} rx={HW * 0.82} ry={HH * 0.65} opacity={0.65} seed={seed + 6} />
              {[0, 1, 2, 3, 4].map((step) => (
                <g key={step}>
                  <rect x={screen.x - 7 + step * 2} y={screen.y - 2 + step * 2.2} width={11 - step * 2} height="2.2" fill="#8d98a1" stroke="#5c6870" strokeWidth="0.3" />
                  <rect x={screen.x - 7 + step * 2} y={screen.y - 2 + step * 2.2} width={11 - step * 2} height="0.7" fill="#8fd0ef" opacity="0.7" />
                </g>
              ))}
              <Drips x={screen.x + 2} y={screen.y - 7} count={6} spread={9} nowMs={props.nowMs} />
              <rect x={screen.x - 10} y={screen.y - height - 5} width="20" height="8" rx="2" fill="rgba(8,16,24,0.9)" stroke="#7bb7e8" strokeWidth="0.8" />
              <text x={screen.x} y={screen.y - height} fill="#dff1f5" fontSize="5.5" textAnchor="middle">FLOODED BASEMENT</text>
              <SootAndWindows x={screen.x} y={screen.y} height={height} glow={false} />
            </g>
          );

        case 'reservoir-overflow':
          return (
            <g key={`reservoir-${incident.id}`}>
              <polygon points={tilePolygon(visual.tile.x, visual.tile.y)} fill="url(#iv-water-fill)" opacity="0.55" className="flood-overlay" />
              <WaterPool x={screen.x} y={screen.y - 2} rx={HW * 0.88} ry={HH * 0.58} opacity={0.75} seed={seed + 8} />
              <rect x={screen.x - HW * 0.92} y={screen.y - 4} width={HW * 1.84} height="3.5" fill="#8fd0ef" opacity="0.95" />
              <path d={`M ${screen.x - HW * 0.9} ${screen.y - 3} q ${HW * 0.4} 5 ${HW * 0.8} 0 q ${HW * 0.4} -5 ${HW * 0.9} 1`} fill="none" stroke="#dff1f5" strokeWidth="1" opacity="0.75" className="water-reflection" />
              <Drips x={screen.x + 2} y={screen.y - 2} count={7} spread={20} nowMs={props.nowMs} />
              <WaterPool x={screen.x} y={screen.y + 13} rx={HW} ry={HH * 0.65} opacity={0.6} seed={seed + 9} />
            </g>
          );

        case 'tunnel-seepage':
          return (
            <g key={`tunnel-${incident.id}`}>
              <polygon points={tilePolygon(visual.tile.x, visual.tile.y)} fill="url(#iv-water-fill)" opacity="0.35" className="flood-overlay" />
              <rect x={screen.x - 9} y={screen.y - height * 0.62} width="18" height="14" rx="1" fill="#26323a" stroke="#9aa8b1" strokeWidth="0.9" />
              <rect x={screen.x - 7} y={screen.y - height * 0.6} width="14" height="9" fill="#18232a" />
              <Drips x={screen.x} y={screen.y - height * 0.58} count={8} spread={13} nowMs={props.nowMs} />
              <WaterPool x={screen.x} y={screen.y + 3} rx={HW * 0.75} ry={HH * 0.55} opacity={0.62} seed={seed + 10} />
              <Barrier x={screen.x - 12} y={screen.y + 1} />
              <Barrier x={screen.x + 12} y={screen.y + 1} />
              <text x={screen.x} y={screen.y - height * 0.66} fill="#8fd0ef" fontSize="5" textAnchor="middle">SEEPAGE</text>
            </g>
          );

        case 'barrier-buckle':
          return (
            <g key={`barrier-${incident.id}`}>
              <WaterPool x={screen.x + 13} y={screen.y + 2} rx={HW * 0.95} ry={HH * 0.82} opacity={0.6} seed={seed + 11} />
              <Barrier x={screen.x - 5} y={screen.y - 2} />
              <Barrier x={screen.x + 8} y={screen.y + 1} bent />
              {[0, 1, 2, 3].map((index) => (
                <line key={index} className="incident-flow" x1={screen.x + 16 + index * 2} y1={screen.y - 6} x2={screen.x + 7 + index * 2} y2={screen.y + 2} stroke="#dff1f5" strokeWidth="1.1" opacity="0.75" style={{ animationDelay: `${index * 180}ms` }} />
              ))}
              <Debris x={screen.x + 6} y={screen.y + 5} count={7} spread={9} color="#746453" dust />
              <path d={`M ${screen.x + 4} ${screen.y - 11} l 5 6 l -5 6`} fill="none" stroke="#f07878" strokeWidth="1.8" className="incident-blink" />
              <Cones x={screen.x - 2} y={screen.y + 11} />
            </g>
          );

        case 'warehouse-fire':
          return (
            <g key={`warehouse-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 3} rx={HW * 1.15} ry={HH * 1.05} fill="url(#iv-fire-glow)" opacity="0.7" className="fire-glow" />
              <ellipse cx={screen.x} cy={screen.y + 3} rx={HW * 1.2} ry={HH * 1.1} fill="none" stroke="#f07878" strokeWidth="1.6" strokeDasharray="6 3" className="fire-glow" />
              <SootAndWindows x={screen.x} y={screen.y} height={height} />
              <rect x={screen.x - 9} y={screen.y - 8} width="18" height="10" rx="1" fill="#26323a" stroke="#85949c" strokeWidth="0.8" />
              <rect x={screen.x - 7} y={screen.y - 6} width="14" height="6" fill="#1a2127" />
              <Flames x={screen.x} y={screen.y - 2} scale={1.15} count={5} nowMs={props.nowMs} seed={seed} />
              {[-7, 0, 7].map((offset) => (
                <g key={offset}>
                  <rect x={screen.x + offset - 3} y={screen.y + 2} width="6" height="4" fill="#b09d85" stroke="#6b6259" strokeWidth="0.4" />
                  <Flames x={screen.x + offset} y={screen.y + 2} scale={0.4} count={1} nowMs={props.nowMs + offset * 40} />
                </g>
              ))}
              <DenseSmoke x={screen.x + 3} y={screen.y - height - 2} nowMs={props.nowMs} windDirection={props.windDirection} />
              <Cones x={screen.x} y={screen.y + 14} />
            </g>
          );

        case 'apartment-fire':
          return (
            <g key={`apartment-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 3} rx={HW * 1.05} ry={HH * 0.95} fill="url(#iv-fire-glow)" opacity="0.65" className="fire-glow" />
              <ellipse cx={screen.x} cy={screen.y + 3} rx={HW * 1.05} ry={HH * 0.95} fill="none" stroke="#f07878" strokeWidth="1.4" strokeDasharray="4 3" className="fire-glow" />
              <SootAndWindows x={screen.x} y={screen.y} height={height} />
              {[-7, 0, 7].map((offset, index) => (
                <Flames key={offset} x={screen.x + offset} y={screen.y - height * 0.68} scale={0.72} count={2} nowMs={props.nowMs + index * 150} />
              ))}
              <DenseSmoke x={screen.x + 2} y={screen.y - height - 3} nowMs={props.nowMs} windDirection={props.windDirection} />
              <Crowd x={screen.x + 18} y={screen.y + 6} count={6} nowMs={props.nowMs} alarm />
              <Cones x={screen.x} y={screen.y + 13} />
            </g>
          );

        case 'factory-chimney-fire':
          return (
            <g key={`chimney-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 3} rx={HW} ry={HH * 0.9} fill="url(#iv-fire-glow)" opacity="0.6" className="fire-glow" />
              <SootAndWindows x={screen.x} y={screen.y} height={height} />
              <rect x={screen.x + 5} y={screen.y - height - 10} width="7" height="16" fill={props.night ? '#8a4a3e' : '#9a6a55'} stroke="#ff9a4a" strokeWidth="1" className="incident-glow" />
              <rect x={screen.x + 6} y={screen.y - height - 9} width="5" height="14" fill="#ff7a4a" opacity="0.65" className="incident-glow" />
              <Flames x={screen.x + 8} y={screen.y - height - 10} scale={0.8} count={3} nowMs={props.nowMs} />
              <Sparks x={screen.x + 8} y={screen.y - height - 12} count={11} spread={20} nowMs={props.nowMs} />
              <DenseSmoke x={screen.x + 8} y={screen.y - height - 14} nowMs={props.nowMs} windDirection={props.windDirection} />
              <Cones x={screen.x} y={screen.y + 12} />
            </g>
          );

        case 'substation-fire':
          return (
            <g key={`substation-fire-${incident.id}`}>
              <circle cx={screen.x} cy={screen.y - 4} r="14" fill="url(#iv-fire-glow)" className="fire-glow" />
              <ellipse cx={screen.x} cy={screen.y + 2} rx="18" ry="10" fill="none" stroke="#f07878" strokeWidth="1.6" strokeDasharray="5 3" className="fire-glow" />
              <rect x={screen.x - 10} y={screen.y - height * 0.62} width="20" height={height * 0.62} rx="1" fill="#26323a" stroke="#85949c" strokeWidth="0.8" />
              {[-5, 5].map((offset) => (
                <g key={offset}>
                  <rect x={screen.x + offset - 3} y={screen.y - height * 0.5} width="6" height={height * 0.38} fill="#3f4a52" stroke="#f2a65a" strokeWidth="0.7" className="incident-glow" />
                  <line x1={screen.x + offset - 2} y1={screen.y - height * 0.45} x2={screen.x + offset + 2} y2={screen.y - height * 0.45} stroke="#ff9a4a" strokeWidth="0.8" className="incident-blink" />
                  <line x1={screen.x + offset - 2} y1={screen.y - height * 0.35} x2={screen.x + offset + 2} y2={screen.y - height * 0.35} stroke="#ff9a4a" strokeWidth="0.8" className="incident-blink" />
                </g>
              ))}
              <path d={`M ${screen.x - 10} ${screen.y - height * 0.72} l 6 6 l -4 1 l 8 8 l -3 1 l 6 7`} fill="none" stroke="#bfe8ff" strokeWidth="1.5" className="incident-spark" />
              <path d={`M ${screen.x + 2} ${screen.y - height * 0.78} l -5 7 l 4 1 l -6 8`} fill="none" stroke="#ffe4a3" strokeWidth="1.1" className="incident-spark" />
              <Sparks x={screen.x} y={screen.y - height * 0.45} count={13} spread={20} nowMs={props.nowMs} />
              <Flames x={screen.x} y={screen.y - 2} scale={0.9} count={5} nowMs={props.nowMs} />
              <Debris x={screen.x + 6} y={screen.y + 4} count={6} spread={10} color="#4a4139" dust />
              <DenseSmoke x={screen.x + 2} y={screen.y - height - 3} nowMs={props.nowMs} windDirection={props.windDirection} />
              <Cones x={screen.x} y={screen.y + 12} />
            </g>
          );

        case 'market-stall-fire':
          return (
            <g key={`market-fire-${incident.id}`}>
              <circle cx={screen.x} cy={screen.y - 4} r="14" fill="url(#iv-fire-glow)" className="fire-glow" />
              <ellipse cx={screen.x} cy={screen.y + 2} rx="17" ry="9" fill="none" stroke="#f07878" strokeWidth="1.5" strokeDasharray="5 3" className="fire-glow" />
              {[-9, 0, 9].map((offset, index) => (
                <g key={offset}>
                  <rect x={screen.x + offset - 5} y={screen.y - 10} width="10" height="9" fill={index === 1 ? '#8f4a32' : '#9fb6bd'} stroke="#4a565e" strokeWidth="0.6" />
                  <path d={`M ${screen.x + offset - 7} ${screen.y - 10} q 7 -6 14 0 l -2 3 h -10 z`} fill={index === 1 ? '#f07878' : '#d96f4a'} opacity="0.9" stroke="#6b6259" strokeWidth="0.5" />
                  <rect x={screen.x + offset - 4} y={screen.y - 4} width="4" height="3" fill="#b09d85" />
                  <rect x={screen.x + offset + 1} y={screen.y - 4} width="4" height="3" fill="#b09d85" />
                  <Flames x={screen.x + offset} y={screen.y - 2} scale={0.65} count={3} nowMs={props.nowMs + index * 130} />
                  <Sparks x={screen.x + offset} y={screen.y - 8} count={4} spread={7} nowMs={props.nowMs + index * 90} />
                </g>
              ))}
              <Debris x={screen.x} y={screen.y + 4} count={10} spread={13} color="#8a6a3c" dust />
              <DenseSmoke x={screen.x + 2} y={screen.y - 15} nowMs={props.nowMs} windDirection={props.windDirection} />
              <Crowd x={screen.x + 20} y={screen.y + 6} count={6} nowMs={props.nowMs} alarm />
              <Cones x={screen.x} y={screen.y + 13} />
            </g>
          );

        case 'parkland-wildfire':
          return (
            <g key={`wildfire-${incident.id}`}>
              <circle cx={screen.x} cy={screen.y - 6} r="18" fill="url(#iv-fire-glow)" opacity="0.75" className="fire-glow" />
              <ellipse cx={screen.x} cy={screen.y + 2} rx="21" ry="12" fill="none" stroke="#f07878" strokeWidth="1.8" strokeDasharray="6 3" className="fire-glow" />
              <path d={`M ${screen.x - 18} ${screen.y + 7} q 9 -5 18 0 q 9 4 18 -2`} fill="none" stroke="#f2a65a" strokeWidth="1.4" strokeDasharray="4 3" className="incident-flow" />
              {([[-12, 3], [-4, -3], [5, 4], [13, -2]] as const).map(([dx, dy], index) => (
                <g key={dx}>
                  <ellipse cx={screen.x + dx} cy={screen.y + dy + 3} rx="7" ry="3.5" fill="#4a4035" opacity="0.7" />
                  <path d={`M ${screen.x + dx} ${screen.y + dy - 18} l ${index % 2 ? 8 : 7} 18 h -15 z`} fill={index % 2 ? '#3f5f45' : '#334f3a'} stroke="#1d3b2c" strokeWidth="0.6" />
                  <path d={`M ${screen.x + dx} ${screen.y + dy - 12} l ${index % 2 ? 6 : 5} 12 h -11 z`} fill="#5f3f2e" opacity="0.7" />
                  <Flames x={screen.x + dx} y={screen.y + dy - 2} scale={0.85} count={3} nowMs={props.nowMs + index * 170} />
                  <Sparks x={screen.x + dx} y={screen.y + dy - 8} count={4} spread={8} nowMs={props.nowMs + index * 110} />
                </g>
              ))}
              <Debris x={screen.x} y={screen.y + 7} count={9} spread={16} color="#5f5140" dust />
              <DenseSmoke x={screen.x + 3} y={screen.y - 22} nowMs={props.nowMs} windDirection={props.windDirection} />
              <Crowd x={screen.x - 19} y={screen.y + 8} count={4} nowMs={props.nowMs} alarm />
              <Cones x={screen.x} y={screen.y + 15} />
            </g>
          );

        case 'hospital-wing-fire':
          return (
            <g key={`hospital-fire-${incident.id}`}>
              <circle cx={screen.x} cy={screen.y - height * 0.6} r="13" fill="url(#iv-fire-glow)" className="fire-glow" />
              <ellipse cx={screen.x} cy={screen.y + 3} rx="19" ry="10" fill="none" stroke="#f07878" strokeWidth="1.6" strokeDasharray="5 3" className="fire-glow" />
              <SootAndWindows x={screen.x} y={screen.y} height={height} />
              {[-7, 0, 7].map((offset, index) => (
                <g key={offset}>
                  <Flames x={screen.x + offset} y={screen.y - height * 0.72} scale={0.8} count={3} nowMs={props.nowMs + index * 140} />
                  <Sparks x={screen.x + offset} y={screen.y - height * 0.78} count={4} spread={7} nowMs={props.nowMs + index * 90} />
                </g>
              ))}
              <DenseSmoke x={screen.x} y={screen.y - height - 3} nowMs={props.nowMs} windDirection={props.windDirection} />
              <g stroke="#ff5d5d" strokeWidth="2.6">
                <line x1={screen.x - 5} y1={screen.y - height * 0.85} x2={screen.x + 5} y2={screen.y - height * 0.85} />
                <line x1={screen.x} y1={screen.y - height * 0.92} x2={screen.x} y2={screen.y - height * 0.78} />
              </g>
              <rect x={screen.x - 9} y={screen.y + 2} width="18" height="5" rx="1" fill="#eaf2f4" stroke="#9aa8b1" strokeWidth="0.5" />
              <text x={screen.x} y={screen.y + 6} fill="#b23c38" fontSize="4" textAnchor="middle">EVAC</text>
              <Crowd x={screen.x + 19} y={screen.y + 6} count={7} nowMs={props.nowMs} alarm />
              <Cones x={screen.x} y={screen.y + 13} />
            </g>
          );

        case 'ambulance-backlog':
          return (
            <g key={`ambulance-${incident.id}`}>
              <rect x={screen.x - 11} y={screen.y - height * 0.52} width="22" height="11" fill="#26323a" stroke="#9aa8b1" strokeWidth="0.7" />
              <rect x={screen.x - 9} y={screen.y - height * 0.5} width="18" height="4" fill="#eaf2f4" opacity="0.8" />
              <text x={screen.x} y={screen.y - height * 0.5 + 3} fill="#b23c38" fontSize="3.6" textAnchor="middle" fontWeight="800">EMERGENCY</text>
              {[0, 1, 2].map((index) => {
                const dx = -15 + index * 14;
                return (
                  <g key={index} transform={`translate(${screen.x + dx} ${screen.y + 10 + (index % 2) * 4})`}>
                    <rect x="-7" y="-4" width="14" height="8" rx="1.5" fill="#eaf2f4" stroke="#9aa8b1" strokeWidth="0.6" />
                    <rect x="-6" y="-3" width="5" height="6" fill="#4a565e" />
                    <rect x="-1" y="-2.6" width="2" height="5.2" fill="#ff5d5d" />
                    <rect x="-3" y="-0.6" width="6" height="1.4" fill="#ff5d5d" />
                    <rect x="-2" y="-6" width="4" height="2" fill={index % 2 === 0 ? '#7bb7e8' : '#f07878'} className="incident-flash" />
                    {[-4, 4].map((offset) => <circle key={offset} cx={offset} cy="4" r="1.8" fill="#20282e" stroke="#59656d" strokeWidth="0.4" />)}
                  </g>
                );
              })}
              <path d={`M ${screen.x - 16} ${screen.y + 16} q 16 5 32 0`} fill="none" stroke="#f2a65a" strokeWidth="0.8" strokeDasharray="3 2" className="incident-flow" />
              <Crowd x={screen.x + 5} y={screen.y - 2} count={6} nowMs={props.nowMs} alarm />
              <rect x={screen.x - 5} y={screen.y + 2} width="10" height="4" rx="1" fill="#dfe8ea" stroke="#9aa8b1" strokeWidth="0.4" />
            </g>
          );

        case 'clinic-blackout':
          return (
            <g key={`blackout-${incident.id}`}>
              <polygon points={tilePolygon(visual.tile.x, visual.tile.y)} fill="#0a1018" opacity="0.78" />
              <SootAndWindows x={screen.x} y={screen.y} height={height} glow={false} />
              <rect x={screen.x - 10} y={screen.y - height * 0.58} width="20" height="4" fill="#1a2430" opacity="0.9" />
              {[-8, 8].map((offset) => (
                <g key={offset}>
                  <rect x={screen.x + offset - 2} y={screen.y - height * 0.5} width="4" height="3" fill="#ff5d5d" className="incident-blink" />
                  <line x1={screen.x + offset} y1={screen.y - height * 0.5} x2={screen.x + offset} y2={screen.y - height * 0.25} stroke="#ff5d5d" strokeWidth="0.5" opacity="0.4" />
                </g>
              ))}
              <rect x={screen.x + 8} y={screen.y + 2} width="9" height="7" rx="1" fill="#7bb7e8" stroke="#3f97c2" strokeWidth="0.6" />
              <circle cx={screen.x + 12.5} cy={screen.y + 5.5} r="1.8" fill="#ff5d5d" className="incident-blink" />
              <line x1={screen.x + 8} y1={screen.y + 9} x2={screen.x + 5} y2={screen.y - height * 0.3} stroke="#5c6870" strokeWidth="0.8" />
              <rect x={screen.x - 13} y={screen.y - height - 5} width="26" height="7" rx="1" fill="rgba(8,16,24,0.92)" stroke="#ff5d5d" strokeWidth="0.7" />
              <text x={screen.x} y={screen.y - height} fill="#ff9a9a" fontSize="4.4" textAnchor="middle" fontWeight="800">BACKUP FAIL</text>
            </g>
          );

        case 'heatstroke-cluster':
          return (
            <g key={`heat-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 3} rx="18" ry="8" fill="#f2c46a" opacity="0.22" />
              <path className="incident-heat" d={`M ${screen.x - 16} ${screen.y - 6} q 16 -8 32 0`} fill="none" stroke="#f2a65a" strokeWidth="1.2" opacity="0.4" />
              <path d={`M ${screen.x - 14} ${screen.y - 10} q 14 -8 28 0 l -4 4 h -20 z`} fill="#8fbf83" opacity="0.75" stroke="#4f8a5b" strokeWidth="0.7" />
              <line x1={screen.x - 12} y1={screen.y - 8} x2={screen.x - 12} y2={screen.y + 2} stroke="#6b6259" strokeWidth="0.8" />
              <line x1={screen.x + 12} y1={screen.y - 8} x2={screen.x + 12} y2={screen.y + 2} stroke="#6b6259" strokeWidth="0.8" />
              <Crowd x={screen.x} y={screen.y + 4} count={5} nowMs={props.nowMs} alarm />
              {[-7, 0, 7].map((offset) => (
                <g key={offset}>
                  <circle cx={screen.x + offset} cy={screen.y - 2} r="3.6" fill="none" stroke="#f2a65a" strokeWidth="1" className="incident-blink" />
                  <path d={`M ${screen.x + offset - 1.5} ${screen.y - 2} h 3 M ${screen.x + offset} ${screen.y - 3.5} v 3`} stroke="#eaf2f4" strokeWidth="1" />
                </g>
              ))}
              <g transform={`translate(${screen.x + 18} ${screen.y + 2})`}>
                <circle cy="-5" r="2" fill="#8fd3b8" />
                <line x1="0" y1="-3" x2="0" y2="3" stroke="#8fd3b8" strokeWidth="1.6" />
                <rect x="-4" y="3" width="8" height="4" rx="1" fill="#dfe8ea" stroke="#9aa8b1" strokeWidth="0.4" />
              </g>
              <rect x={screen.x - 16} y={screen.y + 5} width="6" height="4" fill="#7bb7e8" opacity="0.8" />
            </g>
          );

        case 'market-contamination':
          return (
            <g key={`contamination-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 4} rx="17" ry="8" fill="#6f8a6a" opacity="0.6" className="flood-overlay" />
              <path d={`M ${screen.x - 11} ${screen.y + 2} q 11 -5 22 0`} fill="none" stroke="#b6c9a2" strokeWidth="0.8" className="water-reflection" />
              <rect x={screen.x - 9} y={screen.y - 9} width="18" height="10" fill="#9fb6bd" stroke="#4f5a60" strokeWidth="0.7" />
              <rect x={screen.x - 9} y={screen.y - 11} width="18" height="3" fill="#e8c46a" />
              <path d={`M ${screen.x - 7} ${screen.y - 7} l 14 6 m 0 -6 l -14 6`} stroke="#f07878" strokeWidth="1.8" />
              <rect x={screen.x - 6} y={screen.y - 1} width="12" height="3" fill="#3f4a52" opacity="0.8" />
              <text x={screen.x} y={screen.y + 1.5} fill="#f5e6c8" fontSize="3.6" textAnchor="middle">CLOSED</text>
              <Crowd x={screen.x + 17} y={screen.y + 6} count={6} nowMs={props.nowMs} alarm />
              <g transform={`translate(${screen.x - 16} ${screen.y + 3})`}>
                <circle cy="-5" r="2" fill="#8fd3b8" />
                <line x1="0" y1="-3" x2="0" y2="3" stroke="#8fd3b8" strokeWidth="1.6" />
                <path d="M -4 -1 h 8" stroke="#8fd3b8" strokeWidth="1.2" />
              </g>
              <path d={`M ${screen.x - 5} ${screen.y - 15} l 5 -7 l 5 7 z`} fill="#e8c46a" stroke="#3a2a12" strokeWidth="0.6" />
              <text x={screen.x} y={screen.y - 15} fill="#3a2a12" fontSize="4.4" fontWeight="800" textAnchor="middle">!</text>
            </g>
          );

        case 'school-flu':
          return (
            <g key={`school-flu-${incident.id}`}>
              <polygon points={tilePolygon(visual.tile.x, visual.tile.y)} fill="#6b6259" opacity="0.32" />
              <rect x={screen.x - 11} y={screen.y - height * 0.76} width="22" height="5" fill="#3a2a12" opacity="0.85" />
              <text x={screen.x} y={screen.y - height * 0.76 + 3.6} fill="#e8c46a" fontSize="3.6" textAnchor="middle" fontWeight="800">LOW ATTENDANCE</text>
              {[-7, 0, 7].map((offset) => (
                <g key={offset}>
                  <rect x={screen.x + offset - 3} y={screen.y - height * 0.66} width="6" height="7" fill="#18232a" opacity="0.92" />
                  <path d={`M ${screen.x + offset - 1.4} ${screen.y - height * 0.64} h 2.8 M ${screen.x + offset} ${screen.y - height * 0.66} v 2.8`} stroke="#8fd3b8" strokeWidth="0.8" className="incident-blink" />
                  <line x1={screen.x + offset - 2.5} y1={screen.y - height * 0.6} x2={screen.x + offset + 2.5} y2={screen.y - height * 0.6} stroke="#4a565e" strokeWidth="0.4" />
                </g>
              ))}
              <g transform={`translate(${screen.x + 15} ${screen.y + 3})`}>
                <circle cy="-5" r="2" fill="#8fd3b8" />
                <line x1="0" y1="-3" x2="0" y2="3" stroke="#8fd3b8" strokeWidth="1.6" />
                <path d="M -3 -1 h 6" stroke="#8fd3b8" strokeWidth="1.2" />
              </g>
              <Crowd x={screen.x - 16} y={screen.y + 5} count={3} nowMs={props.nowMs} />
              <ellipse cx={screen.x + 3} cy={screen.y + 8} rx="9" ry="4" fill="#8d98a1" opacity="0.25" />
              <line x1={screen.x - 12} y1={screen.y + 10} x2={screen.x + 12} y2={screen.y + 10} stroke="#f2a65a" strokeWidth="0.8" strokeDasharray="3 2" className="incident-blink" />
            </g>
          );

        case 'intersection-crash':
          return (
            <g key={`crash-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 2} rx="17" ry="9" fill="none" stroke="#f07878" strokeWidth="1.5" strokeDasharray="5 3" className="fire-glow" />
              <g transform={`translate(${screen.x - 6} ${screen.y - 3}) rotate(-28)`}>
                <rect x="-7" y="-3.5" width="14" height="7" rx="1.5" fill="#7f8a93" stroke="#3f4a52" strokeWidth="0.7" />
                <rect x="-2" y="-2.5" width="4" height="5" fill="#4a565e" />
              </g>
              <g transform={`translate(${screen.x + 7} ${screen.y + 2}) rotate(34)`}>
                <rect x="-7" y="-3.5" width="14" height="7" rx="1.5" fill="#a8a196" stroke="#3f4a52" strokeWidth="0.7" />
                <rect x="-2" y="-2.5" width="4" height="5" fill="#4a565e" />
              </g>
              <Debris x={screen.x} y={screen.y + 4} count={8} spread={12} color="#6b6259" dust />
              <Crowd x={screen.x + 15} y={screen.y + 7} count={5} nowMs={props.nowMs} alarm />
              <Cones x={screen.x} y={screen.y + 12} />
            </g>
          );

        case 'plaza-distress':
          return (
            <g key={`distress-${incident.id}`}>
              <path d={`M ${screen.x - 26} ${screen.y + 14} q 12 -8 22 -6`} fill="none" stroke="#7bb7e8" strokeWidth="1.4" strokeDasharray="4 3" className="incident-flow" />
              <circle cx={screen.x} cy={screen.y - 2} r="4.5" fill="none" stroke="#f2a65a" strokeWidth="1.2" className="incident-blink" />
              <circle cx={screen.x} cy={screen.y - 2} r="1.7" fill="#d8e0e6" />
              <Crowd x={screen.x + 12} y={screen.y + 4} count={5} nowMs={props.nowMs} />
              <circle cx={screen.x - 18} cy={screen.y + 6} r="3" fill="none" stroke="#69c99a" strokeWidth="1" className="incident-crowd" />
            </g>
          );

        case 'bridge-deck-crack':
          return (
            <g key={`bridge-crack-${incident.id}`}>
              <polygon points={tilePolygon(visual.tile.x, visual.tile.y)} fill="#3f4a52" opacity="0.35" />
              <path d={`M ${screen.x - 13} ${screen.y - 5} l 5 4 l 4 -6 l 6 7 l 5 -4`} fill="none" stroke="#20282e" strokeWidth="2.6" />
              <path d={`M ${screen.x - 13} ${screen.y - 5} l 5 4 l 4 -6 l 6 7 l 5 -4`} fill="none" stroke="#c6d2d8" strokeWidth="0.9" />
              {[-8, 8].map((offset) => (
                <g key={offset}>
                  <rect x={screen.x + offset - 4} y={screen.y - 8} width="8" height="4" fill="#d8cbb0" stroke="#4a565e" strokeWidth="0.5" />
                  <line x1={screen.x + offset - 4} y1={screen.y - 8} x2={screen.x + offset + 4} y2={screen.y - 4} stroke="#f2a65a" strokeWidth="0.8" />
                </g>
              ))}
              {[-10, 10].map((offset) => (
                <circle key={offset} cx={screen.x + offset} cy={screen.y - 12} r="2.4" fill="#101a23" stroke="#7bb7e8" strokeWidth="0.6" />
              ))}
              <Cones x={screen.x} y={screen.y + 12} />
            </g>
          );

        case 'road-collapse':
          return (
            <g key={`collapse-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 2} rx="13" ry="7" fill="#171f26" opacity="0.95" />
              <ellipse cx={screen.x} cy={screen.y + 2} rx="13" ry="7" fill="none" stroke="#8a6a3c" strokeWidth="1" strokeDasharray="3 2" />
              {[-10, 0, 10].map((offset) => (
                <polygon key={offset} points={`${screen.x + offset},${screen.y - 4} ${screen.x + offset + 5},${screen.y - 6} ${screen.x + offset + 3},${screen.y - 1}`} fill="#4a565e" opacity="0.9" />
              ))}
              <Debris x={screen.x} y={screen.y + 6} count={8} spread={12} color="#6b6259" dust />
              <path d={`M ${screen.x + 14} ${screen.y - 6} q 6 6 0 12`} fill="none" stroke="#f2a65a" strokeWidth="1.4" className="incident-flow" />
              <Cones x={screen.x} y={screen.y + 14} />
            </g>
          );

        case 'water-main-break':
          return (
            <g key={`main-break-${incident.id}`}>
              <rect x={screen.x - 5} y={screen.y - 4} width="10" height="5" fill="#5c6870" stroke="#2f3c44" strokeWidth="0.6" />
              <WaterPool x={screen.x} y={screen.y + 5} rx={HW * 0.9} ry={HH * 0.7} opacity={0.62} seed={seed + 12} />
              {[-3, 0, 3].map((offset, index) => (
                <line
                  key={offset}
                  className="incident-drip"
                  x1={screen.x + offset}
                  y1={screen.y - 4}
                  x2={screen.x + offset + 1}
                  y2={screen.y - 20 - index * 3}
                  stroke="#8fd0ef"
                  strokeWidth="1.6"
                  opacity="0.9"
                  style={{ animationDelay: `${index * 150}ms` }}
                />
              ))}
              <Sparks x={screen.x} y={screen.y - 6} count={5} spread={7} nowMs={props.nowMs} />
              <Cones x={screen.x} y={screen.y + 13} />
            </g>
          );

        case 'fallen-streetlight':
          return (
            <g key={`streetlight-${incident.id}`}>
              <g transform={`rotate(72 ${screen.x} ${screen.y})`}>
                <rect x={screen.x - 14} y={screen.y - 1} width="28" height="2.4" rx="1" fill="#5c6870" stroke="#2f3c44" strokeWidth="0.5" />
                <rect x={screen.x + 10} y={screen.y - 4} width="7" height="4" rx="1" fill="#e8d9a3" stroke="#5c6870" strokeWidth="0.5" />
              </g>
              <ellipse cx={screen.x + 8} cy={screen.y + 3} rx="5" ry="3" fill="#2f3c44" opacity="0.7" />
              <path d={`M ${screen.x - 15} ${screen.y + 5} l 30 0`} stroke="#f2a65a" strokeWidth="1" strokeDasharray="3 2" className="incident-blink" />
              <Cones x={screen.x} y={screen.y + 12} />
            </g>
          );

        case 'hydrant-burst':
          return (
            <g key={`hydrant-${incident.id}`}>
              <rect x={screen.x - 3} y={screen.y - 7} width="6" height="9" rx="1" fill="#c8473f" stroke="#7a2f2a" strokeWidth="0.6" />
              <rect x={screen.x - 4} y={screen.y - 8} width="8" height="2" fill="#e8d9a3" />
              {[-1, 1].map((side) => (
                <line
                  key={side}
                  className="incident-drip"
                  x1={screen.x + side * 2}
                  y1={screen.y - 7}
                  x2={screen.x + side * 12}
                  y2={screen.y - 16}
                  stroke="#8fd0ef"
                  strokeWidth="1.5"
                  opacity="0.9"
                />
              ))}
              <WaterPool x={screen.x} y={screen.y + 4} rx={HW * 0.8} ry={HH * 0.6} opacity={0.6} seed={seed + 14} />
              <Cones x={screen.x} y={screen.y + 12} />
            </g>
          );

        case 'sewer-backup':
          return (
            <g key={`sewer-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 2} rx={HW * 0.9} ry={HH * 0.7} fill="#3c4a3f" opacity="0.7" className="flood-overlay" />
              <Grate x={screen.x} y={screen.y} />
              <Debris x={screen.x} y={screen.y + 4} count={7} spread={11} color="#4f5a43" dust />
              {[-11, 0, 11].map((offset) => (
                <rect key={offset} x={screen.x + offset - 3} y={screen.y - 10} width="6" height="3" fill="#d8cbb0" stroke="#4a565e" strokeWidth="0.5" />
              ))}
            </g>
          );

        case 'retaining-wall-failure':
          return (
            <g key={`wall-${incident.id}`}>
              <polygon points={`${screen.x - 13},${screen.y + 5} ${screen.x - 8},${screen.y - 12} ${screen.x + 2},${screen.y - 10} ${screen.x - 3},${screen.y + 6}`} fill="#8a7b66" stroke="#4a4139" strokeWidth="0.8" />
              <path d={`M ${screen.x - 10} ${screen.y - 8} l 8 2 m -7 5 l 7 2`} stroke="#5f5140" strokeWidth="0.8" />
              <ellipse cx={screen.x + 4} cy={screen.y + 4} rx="7" ry="4" fill="#6b5c49" opacity="0.8" />
              <Debris x={screen.x + 5} y={screen.y + 6} count={8} spread={12} color="#746453" dust />
              <path d={`M ${screen.x + 10} ${screen.y - 4} l 5 5 l -5 5`} fill="none" stroke="#f07878" strokeWidth="1.5" className="incident-blink" />
              <Cones x={screen.x} y={screen.y + 14} />
            </g>
          );

        case 'substation-failure':
          return (
            <g key={`substation-fail-${incident.id}`}>
              <polygon points={tilePolygon(visual.tile.x, visual.tile.y)} fill="#0a1018" opacity="0.42" />
              <rect x={screen.x - 9} y={screen.y - height * 0.55} width="18" height={height * 0.55} fill="#3a4650" stroke="#85949c" strokeWidth="0.7" />
              {[-5, 5].map((offset) => (
                <rect key={offset} x={screen.x + offset - 3} y={screen.y - height * 0.45} width="6" height={height * 0.32} fill="#5c6870" />
              ))}
              {[-8, 8].map((offset) => (
                <circle key={offset} cx={screen.x + offset} cy={screen.y - height * 0.6} r="2" fill="#ff5d5d" className="incident-blink" />
              ))}
              <path d={`M ${screen.x - 12} ${screen.y - 4} q 12 -6 24 0`} fill="none" stroke="#7bb7e8" strokeWidth="0.8" strokeDasharray="3 3" opacity="0.5" />
            </g>
          );

        case 'downed-power-lines':
          return (
            <g key={`downed-lines-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 2} rx="17" ry="9" fill="none" stroke="#f2a65a" strokeWidth="1.4" strokeDasharray="5 3" className="fire-glow" />
              <path d={`M ${screen.x - 15} ${screen.y - 10} q 8 12 15 7 q 7 -5 15 6`} fill="none" stroke="#2f3c44" strokeWidth="2" />
              <path d={`M ${screen.x - 12} ${screen.y - 6} q 8 9 14 4`} fill="none" stroke="#4a565e" strokeWidth="1.4" />
              <Sparks x={screen.x} y={screen.y - 2} count={9} spread={14} nowMs={props.nowMs} />
              <Cones x={screen.x} y={screen.y + 13} />
            </g>
          );

        case 'fire':
          return (
            <g key={`generic-fire-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 2} rx="16" ry="8" fill="url(#iv-fire-glow)" className="fire-glow" />
              <Flames x={screen.x} y={screen.y - 4} count={4} nowMs={props.nowMs} seed={seed} />
              <DenseSmoke x={screen.x + 2} y={screen.y - 16} nowMs={props.nowMs} windDirection={props.windDirection} heavy={false} />
              <Cones x={screen.x} y={screen.y + 11} />
            </g>
          );

        case 'flood':
          return (
            <WaterPool
              key={`flood-${incident.id}`}
              x={screen.x}
              y={screen.y + 3}
              rx={HW * 0.9}
              ry={HH * 0.7}
              opacity={0.55}
              seed={seed}
            />
          );

        case 'structural':
          return (
            <g key={`structural-${incident.id}`}>
              <path d={`M ${screen.x - 13} ${screen.y - 3} l 6 -5 l 5 7 l 6 -6 l 6 5`} fill="none" stroke="#20282e" strokeWidth="2.6" opacity="0.9" />
              <path d={`M ${screen.x - 13} ${screen.y - 3} l 6 -5 l 5 7 l 6 -6 l 6 5`} fill="none" stroke="#8d98a1" strokeWidth="1" opacity="0.8" />
              <path d={`M ${screen.x - 1} ${screen.y - 1} l 5 4 l 5 -3`} fill="none" stroke="#3f4a52" strokeWidth="1.4" />
              <Debris x={screen.x} y={screen.y + 4} count={8} spread={13} dust />
            </g>
          );

        case 'power':
          return (
            <g key={`power-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y - 4} rx="11" ry="7" fill="#101a23" opacity="0.7" />
              <Sparks x={screen.x} y={screen.y - 4} count={10} spread={15} nowMs={props.nowMs} />
              <path d={`M ${screen.x - 8} ${screen.y - 10} l 5 6 l -3 1 l 6 7`} fill="none" stroke="#7bb7e8" strokeWidth="1" className="incident-spark" />
            </g>
          );

        case 'medical':
          return <Crowd key={`medical-${incident.id}`} x={screen.x} y={screen.y + 3} count={6} nowMs={props.nowMs} alarm />;

        case 'water':
          return <WaterPool key={`water-${incident.id}`} x={screen.x} y={screen.y + 3} rx={HW * 0.75} ry={HH * 0.6} opacity={0.6} seed={seed} />;

        case 'shelter':
          return <Crowd key={`shelter-${incident.id}`} x={screen.x} y={screen.y + 3} count={8} nowMs={props.nowMs} />;

        case 'comms':
          return (
            <g key={`comms-${incident.id}`}>
              <path d={`M ${screen.x} ${screen.y - 9} q 9 -9 15 0 m -19 6 q 12 -12 24 0`} fill="none" stroke="#7bb7e8" strokeWidth="1.2" strokeDasharray="3 2" className="incident-blink" />
              <path d={`M ${screen.x + 4} ${screen.y - 4} l 5 5 m 0 -5 l -5 5`} stroke="#f07878" strokeWidth="1.2" />
            </g>
          );

        case 'supply':
          return (
            <g key={`supply-${incident.id}`}>
              {[-7, 0, 7].map((offset, index) => (
                <g key={offset}>
                  <rect x={screen.x + offset - 3} y={screen.y - 6} width="6" height="6" fill="#b09d85" stroke="#6b6259" strokeWidth="0.5" />
                  <line x1={screen.x + offset - 3} y1={screen.y - 3} x2={screen.x + offset + 3} y2={screen.y - 3} stroke="#e8d9a3" strokeWidth="0.5" />
                  {index === 1 && <Debris x={screen.x} y={screen.y + 2} count={4} spread={8} />}
                </g>
              ))}
            </g>
          );

        case 'weather':
        default: {
          if (BESPOKE_INCIDENT_KINDS.has(visual.kind)) {
            return (
              <BespokeEffects2D
                key={`bespoke-${incident.id}`}
                kind={visual.kind}
                screen={screen}
                tile={visual.tile}
                height={height}
                nowMs={props.nowMs}
                windDirection={props.windDirection}
                seed={seed}
                intensity={visual.intensity}
              />
            );
          }
          const recipe = INCIDENT_PRESETS[visual.kind];
          if (!recipe) return null;
          return (
            <PresetEffects2D
              key={`preset-${incident.id}`}
              recipe={recipe}
              screen={screen}
              tile={visual.tile}
              height={height}
              nowMs={props.nowMs}
              windDirection={props.windDirection}
              seed={seed}
              intensity={visual.intensity}
            />
          );
        }
      }
      })();

      const where = `${DISTRICT_LABELS[incident.district] ?? incident.district} · ${visual.tile.x},${visual.tile.y}`;
      const what = truncate(visual.spec?.summary ?? incident.summary, 48);
      const label = truncate(incident.title, 22);
      const labelHalf = 8 + label.length * 2.15;
      return (
        <g key={`incident-view-${incident.id}`}>
          <g
            opacity={0.72 + visual.intensity * 0.28}
            transform={`translate(${screen.x} ${screen.y}) scale(${EXAGGERATE * (0.92 + visual.intensity * 0.16)}) translate(${-screen.x} ${-screen.y})`}
          >
            <ellipse
              className="incident-halo"
              cx={screen.x}
              cy={screen.y}
              rx={HW * 1.55}
              ry={HH * 1.4}
              fill={alert}
              opacity="0.22"
              filter="url(#iv-smoke-blur)"
            />
            {effect}
          </g>
          {/* One short line per incident keeps ten labels readable; the
              district and details are in the inspector and the tooltip. */}
          {(lifts.get(incident.id) ?? 0) > 0 && (
            <line x1={screen.x} y1={screen.y - LABEL_LIFT + 7} x2={screen.x} y2={screen.y - LABEL_LIFT - (lifts.get(incident.id) ?? 0) + 7} stroke={alert} strokeWidth="0.8" opacity="0.7" />
          )}
          <g className="incident-label" transform={`translate(${screen.x} ${screen.y - LABEL_LIFT - (lifts.get(incident.id) ?? 0)})`}>
            <title>{`${incident.title}: ${where}. ${what}`}</title>
            <rect x={-labelHalf} y={-8} width={labelHalf * 2} height={15} rx={7.5} fill="rgba(8,16,24,0.9)" stroke={alert} strokeWidth="1" />
            <text x={0} y={2.6} textAnchor="middle" fill="#eef4f7" fontSize="7.5" fontWeight="750">
              {label}
            </text>
          </g>
        </g>
      );
    })}
    {props.responseScenes && props.responseScenes.length > 0 && (
      <ResponseVisuals2D scenes={props.responseScenes} />
    )}
  </g>
  );
};
