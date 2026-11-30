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
import { INCIDENT_PRESETS, visualForIncident, type IncidentRecipe } from '../../shared/world/incidentVisuals';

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

const EmergencyVehicles = ({ x, y, nowMs }: { readonly x: number; readonly y: number; readonly nowMs: number }) => {
  const blink = Math.floor(nowMs / 260) % 2 === 0;
  return (
    <g style={{ pointerEvents: 'none' }}>
      {[{ dx: -20, dy: 9, angle: -12 }, { dx: 21, dy: 12, angle: 14 }].map((pose, index) => (
        <g key={index} transform={`translate(${x + pose.dx} ${y + pose.dy}) rotate(${pose.angle})`}>
          <rect x="-10" y="-4.5" width="20" height="9" rx="2" fill="#b23c38" stroke="#742824" strokeWidth="0.7" />
          <rect x="3" y="-4.5" width="6" height="9" fill="#e8e2d2" />
          <rect x="-6" y="-3.5" width="4" height="7" fill="#dfe8ea" opacity="0.8" />
          {[-6, 6].map((offset) => <circle key={offset} cx={offset} cy={5} r="2" fill="#20282e" stroke="#59656d" strokeWidth="0.5" />)}
          <rect x="-2" y="-6" width="4" height="2" fill={blink ? '#7bb7e8' : '#2f3c44'} className="incident-flash" />
          <rect x="2" y="-6" width="4" height="2" fill={blink ? '#f07878' : '#2f3c44'} className="incident-flash" />
        </g>
      ))}
      <path d={`M ${x - 12} ${y + 7} Q ${x - 2} ${y + 2} ${x} ${y - 2}`} fill="none" stroke="#dfe8ea" strokeWidth="0.8" opacity="0.75" />
    </g>
  );
};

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
const PresetEffects2D = ({ recipe, screen, tile, height, nowMs, windDirection, seed }: {
  readonly recipe: IncidentRecipe;
  readonly screen: { readonly x: number; readonly y: number };
  readonly tile: { readonly x: number; readonly y: number };
  readonly height: number;
  readonly nowMs: number;
  readonly windDirection: 1 | -1;
  readonly seed: number;
}) => (
  <g style={{ pointerEvents: 'none' }}>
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

export const IncidentVisuals2D = (props: Props) => (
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
              <EmergencyVehicles x={screen.x} y={screen.y + 16} nowMs={props.nowMs} />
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
              <EmergencyVehicles x={screen.x + 3} y={screen.y + 15} nowMs={props.nowMs} />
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
              <EmergencyVehicles x={screen.x} y={screen.y + 16} nowMs={props.nowMs} />
              <Cones x={screen.x} y={screen.y + 12} />
            </g>
          );

        case 'market-stall-fire':
          return (
            <g key={`market-fire-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 2} rx="16" ry="8" fill="url(#iv-fire-glow)" className="fire-glow" />
              {[-8, 0, 8].map((offset, index) => (
                <g key={offset}>
                  <rect x={screen.x + offset - 5} y={screen.y - 9} width="10" height="8" fill={index % 2 ? '#d96f4a' : '#e8c46a'} stroke="#6b6259" strokeWidth="0.5" />
                  <path d={`M ${screen.x + offset - 6} ${screen.y - 9} q 6 -4 12 0`} fill="none" stroke="#8a5e4b" strokeWidth="1" />
                  <Flames x={screen.x + offset} y={screen.y - 3} scale={0.55} count={2} nowMs={props.nowMs + index * 130} />
                </g>
              ))}
              <Debris x={screen.x} y={screen.y + 3} count={7} spread={11} color="#8a6a3c" dust />
              <DenseSmoke x={screen.x + 2} y={screen.y - 14} nowMs={props.nowMs} windDirection={props.windDirection} heavy={false} />
              <Crowd x={screen.x + 18} y={screen.y + 6} count={5} nowMs={props.nowMs} alarm />
              <Cones x={screen.x} y={screen.y + 12} />
            </g>
          );

        case 'parkland-wildfire':
          return (
            <g key={`wildfire-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 2} rx="20" ry="11" fill="none" stroke="#f07878" strokeWidth="1.6" strokeDasharray="6 3" className="fire-glow" />
              {([[-11, 2], [0, -4], [11, 3]] as const).map(([dx, dy], index) => (
                <g key={dx}>
                  <path d={`M ${screen.x + dx} ${screen.y + dy - 16} l 7 16 h -14 z`} fill="#3f5f45" stroke="#1d3b2c" strokeWidth="0.6" />
                  <ellipse cx={screen.x + dx} cy={screen.y + dy + 2} rx="6" ry="3" fill="#4a4035" opacity="0.6" />
                  <Flames x={screen.x + dx} y={screen.y + dy - 2} scale={0.8} count={2} nowMs={props.nowMs + index * 170} />
                </g>
              ))}
              <DenseSmoke x={screen.x + 2} y={screen.y - 20} nowMs={props.nowMs} windDirection={props.windDirection} />
              <Sparks x={screen.x} y={screen.y - 10} count={9} spread={18} nowMs={props.nowMs} />
              <Cones x={screen.x} y={screen.y + 14} />
            </g>
          );

        case 'hospital-wing-fire':
          return (
            <g key={`hospital-fire-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 3} rx="18" ry="9" fill="none" stroke="#f07878" strokeWidth="1.5" strokeDasharray="5 3" className="fire-glow" />
              <SootAndWindows x={screen.x} y={screen.y} height={height} />
              {[-6, 0, 6].map((offset, index) => (
                <Flames key={offset} x={screen.x + offset} y={screen.y - height * 0.72} scale={0.7} count={2} nowMs={props.nowMs + index * 140} />
              ))}
              <DenseSmoke x={screen.x} y={screen.y - height - 3} nowMs={props.nowMs} windDirection={props.windDirection} />
              <path d={`M ${screen.x - 4} ${screen.y - height * 0.85} l 8 -6`} stroke="#ff5d5d" strokeWidth="2.4" />
              <path d={`M ${screen.x} ${screen.y - height * 0.9} l 0 8`} stroke="#ff5d5d" strokeWidth="2.4" />
              <Crowd x={screen.x + 17} y={screen.y + 6} count={6} nowMs={props.nowMs} alarm />
              <EmergencyVehicles x={screen.x} y={screen.y + 15} nowMs={props.nowMs} />
              <Cones x={screen.x} y={screen.y + 12} />
            </g>
          );

        case 'ambulance-backlog':
          return (
            <g key={`ambulance-${incident.id}`}>
              <rect x={screen.x - 10} y={screen.y - height * 0.5} width="20" height="10" fill="#2f3c44" stroke="#9aa8b1" strokeWidth="0.7" />
              <text x={screen.x} y={screen.y - height * 0.5 + 7} fill="#eaf2f4" fontSize="4.5" textAnchor="middle">EMERGENCY</text>
              {[0, 1, 2].map((index) => {
                const dx = -14 + index * 13;
                return (
                  <g key={index} transform={`translate(${screen.x + dx} ${screen.y + 9 + (index % 2) * 4})`}>
                    <rect x="-6" y="-3.5" width="12" height="7" rx="1" fill="#eaf2f4" stroke="#9aa8b1" strokeWidth="0.6" />
                    <rect x="-1" y="-2.5" width="2" height="5" fill="#ff5d5d" />
                    <rect x="-3" y="-0.5" width="6" height="1.5" fill="#ff5d5d" />
                    <rect x="-1" y="-5" width="2" height="1.5" fill={index % 2 === 0 ? '#7bb7e8' : '#f07878'} className="incident-flash" />
                  </g>
                );
              })}
              <Crowd x={screen.x + 4} y={screen.y - 2} count={5} nowMs={props.nowMs} alarm />
            </g>
          );

        case 'clinic-blackout':
          return (
            <g key={`blackout-${incident.id}`}>
              <polygon points={tilePolygon(visual.tile.x, visual.tile.y)} fill="#0a1018" opacity="0.72" />
              <SootAndWindows x={screen.x} y={screen.y} height={height} glow={false} />
              {[-7, 7].map((offset) => (
                <rect key={offset} x={screen.x + offset - 2} y={screen.y - height * 0.5} width="4" height="3" fill="#ff5d5d" className="incident-glow" />
              ))}
              <rect x={screen.x - 12} y={screen.y - height - 4} width="24" height="6" rx="1" fill="rgba(8,16,24,0.9)" stroke="#ff5d5d" strokeWidth="0.6" />
              <text x={screen.x} y={screen.y - height} fill="#ff9a9a" fontSize="4.2" textAnchor="middle">BACKUP FAIL</text>
            </g>
          );

        case 'heatstroke-cluster':
          return (
            <g key={`heat-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 2} rx="15" ry="7" fill="#f2c46a" opacity="0.18" />
              <path d={`M ${screen.x - 13} ${screen.y - 9} q 13 -7 26 0 l -3 3 h -20 z`} fill="#8fbf83" opacity="0.6" stroke="#4f8a5b" strokeWidth="0.6" />
              <Crowd x={screen.x} y={screen.y + 3} count={5} nowMs={props.nowMs} alarm />
              {[-7, 0, 7].map((offset) => (
                <g key={offset}>
                  <circle cx={screen.x + offset} cy={screen.y - 2} r="3.4" fill="none" stroke="#f2a65a" strokeWidth="0.9" className="incident-blink" />
                  <path d={`M ${screen.x + offset - 1.4} ${screen.y - 2} h 2.8 M ${screen.x + offset} ${screen.y - 3.4} v 2.8`} stroke="#eaf2f4" strokeWidth="0.9" />
                </g>
              ))}
              <circle cx={screen.x + 17} cy={screen.y + 2} r="4.5" fill="none" stroke="#69c99a" strokeWidth="1" className="incident-crowd" />
            </g>
          );

        case 'market-contamination':
          return (
            <g key={`contamination-${incident.id}`}>
              <ellipse cx={screen.x} cy={screen.y + 3} rx="14" ry="7" fill="#6f8a6a" opacity="0.55" className="flood-overlay" />
              <rect x={screen.x - 8} y={screen.y - 8} width="16" height="9" fill="#9fb6bd" stroke="#4f5a60" strokeWidth="0.7" />
              <path d={`M ${screen.x - 6} ${screen.y - 6} l 12 5 m 0 -5 l -12 5`} stroke="#f07878" strokeWidth="1.6" />
              <Crowd x={screen.x + 15} y={screen.y + 5} count={5} nowMs={props.nowMs} alarm />
              <path d={`M ${screen.x - 4} ${screen.y - 13} l 4 -6 l 4 6 z`} fill="#e8c46a" stroke="#3a2a12" strokeWidth="0.5" />
              <text x={screen.x} y={screen.y - 14} fill="#3a2a12" fontSize="4" textAnchor="middle">!</text>
            </g>
          );

        case 'school-flu':
          return (
            <g key={`school-flu-${incident.id}`}>
              <polygon points={tilePolygon(visual.tile.x, visual.tile.y)} fill="#6b6259" opacity="0.25" />
              {[-6, 0, 6].map((offset) => (
                <g key={offset}>
                  <rect x={screen.x + offset - 2.5} y={screen.y - height * 0.7} width="5" height="6" fill="#20282e" opacity="0.85" />
                  <path d={`M ${screen.x + offset - 1.2} ${screen.y - height * 0.68} h 2.4 M ${screen.x + offset} ${screen.y - height * 0.7} v 2.4`} stroke="#8fd3b8" strokeWidth="0.7" className="incident-blink" />
                </g>
              ))}
              <Crowd x={screen.x + 14} y={screen.y + 4} count={4} nowMs={props.nowMs} />
              <circle cx={screen.x - 14} cy={screen.y + 3} r="4" fill="none" stroke="#8fd3b8" strokeWidth="1" className="incident-crowd" />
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
            />
          );
        }
      }
      })();

      const where = `${DISTRICT_LABELS[incident.district] ?? incident.district} · ${visual.tile.x},${visual.tile.y}`;
      const what = truncate(visual.spec?.summary ?? incident.summary, 48);
      return (
        <g key={`incident-view-${incident.id}`}>
          <g
            transform={`translate(${screen.x} ${screen.y}) scale(${EXAGGERATE}) translate(${-screen.x} ${-screen.y})`}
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
          <g className="incident-label" transform={`translate(${screen.x} ${screen.y - 50})`}>
            <rect x={-72} y={-15} width={144} height={28} rx={4} fill="rgba(8,16,24,0.92)" stroke={alert} strokeWidth="1.1" />
            <rect x={-72} y={-15} width={4} height={28} fill={alert} />
            <text x={-64} y={-5} fill={alert} fontSize="7.5" fontWeight="800">
              {truncate(incident.title, 26)}
            </text>
            <text x={-64} y={6} fill="#c9d6dc" fontSize="6">
              {truncate(`${where} — ${what}`, 34)}
            </text>
          </g>
        </g>
      );
    })}
  </g>
);
