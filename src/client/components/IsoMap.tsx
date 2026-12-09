import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import { VehicleSprite } from './vehicles/VehicleSprite';
import { variantForTrafficKind, variantForUnitType } from './vehicles/vehicleCatalog';
import {
  MAP_ORIGIN_X,
  MAP_ORIGIN_Y,
  TILE_HEIGHT,
  TILE_WIDTH,
} from '../../shared/constants';
import { BUILDING_PROFILE, CITY, DISTRICTS, type CityBuilding, type CityTile } from '../../shared/city';
import { buildingForm } from '../../shared/world/buildingForm';
import { findRoute } from '../../shared/routing';
import { depthSort, tilePolygon, tileToScreen } from '../../shared/iso';
import { computeCityBounds, fitCityToViewport, type CameraFit } from '../../shared/world/camera';
import {
  CITY_GRAPH,
  blockedRoadKeys,
  roadKeyFor,
  type RoadNode,
} from '../../shared/world/road-graph';
import {
  EMERGENCY_TYPES,
  routeScreenPoints,
  vehiclePoseAt,
  type VehicleStatus,
} from '../../shared/world/vehicles';
import {
  createTrafficRoutes,
  greenAxisAt,
  hasTrafficSignal,
  trafficPosesAt,
  type TrafficPose,
} from '../../shared/world/traffic';
import {
  createPedestrianRoutes,
  pedestrianPosesAt,
  type PedestrianPose,
} from '../../shared/world/pedestrians';
import {
  environmentAt,
  timeOfDayAt,
  type EnvironmentView,
} from '../../shared/world/environment';
import {
  QUALITY_SETTINGS,
  VISIBLE_PEDESTRIAN_TARGET,
  VISIBLE_VEHICLE_TARGET,
  type QualityTier,
} from '../../shared/performance';
import { hashString } from '../../shared/daily';
import type { DistrictCivilianState, StructureCondition, Vehicle, Weather } from '../../shared/types';
import type { ViewIncident } from '../../shared/api';
import {
  BuildingExtras,
  RiverDetails,
  BridgeDetails,
  RoadDetails,
  SmokePuffs,
  VegetationDetails,
} from './CityDetails';
import { IncidentVisuals2D } from './IncidentVisuals2D';
import type { ResponseScene } from '../../shared/world/response';

export type IsoMapProps = {
  readonly incidents: readonly ViewIncident[];
  readonly responseScenes?: readonly ResponseScene[];
  readonly selectedId: string | null;
  readonly onSelect: (incidentId: string) => void;
  readonly weather: string;
  readonly compact?: boolean;
  readonly interactive?: boolean;
  readonly hour?: number;
  readonly lastDispatch?: { readonly x: number; readonly y: number } | null;
  readonly conditions?: Readonly<Record<string, StructureCondition>>;
  readonly focusedDistrict?: string | null;
  readonly roadStates?: Readonly<Record<string, { health: number; blocked: boolean }>>;
  /** Real authoritative vehicles. */
  readonly vehicles?: readonly Vehicle[];
  readonly selectedVehicleId?: string | null;
  readonly onSelectVehicle?: (vehicleId: string) => void;
  readonly selectedBuildingId?: string | null;
  readonly onSelectBuilding?: (buildingId: string) => void;
  readonly selectedRoadKey?: string | null;
  readonly onSelectRoad?: (roadKey: string) => void;
  /** Derived living-world state from the server. */
  readonly environment?: EnvironmentView;
  readonly civilianState?: Readonly<Record<string, DistrictCivilianState>>;
  readonly quality?: QualityTier;
  readonly cycleId?: string;
  /** Exposes camera controls to parents. */
  readonly onCameraReady?: (controls: CameraControls) => void;
  readonly onToggleViewMode?: () => void;
  readonly viewMode?: '2d' | '3d';
  /** Called by Reset so the app can clear district/selection focus too. */
  readonly onReset?: () => void;
};

export type { CameraControls } from '../cameraControls';
import type { CameraControls } from '../cameraControls';

const SEVERITY_COLORS: Record<string, string> = {
  low: '#7bb7e8',
  moderate: '#69c99a',
  high: '#e8c46a',
  critical: '#f07878',
};

const STATUS_COLORS: Record<VehicleStatus, string> = {
  idle: '#7a8a93',
  available: '#69c99a',
  dispatched: '#7bb7e8',
  traveling: '#7bb7e8',
  arriving: '#f2a65a',
  working: '#f2a65a',
  returning: '#9fc6dd',
  disabled: '#6b6259',
};

const WEATHER_VALUES: readonly Weather[] = ['clear', 'rain', 'storm', 'heat'];
const asWeather = (value: string): Weather =>
  WEATHER_VALUES.includes(value as Weather) ? (value as Weather) : 'clear';

// ---------- Building ----------

const BuildingShape = memo(({
  building,
  condition,
  selected,
  interactive,
  onSelect,
  night,
  unpowered = false,
  windDirection = 1,
  nowMs,
  shadowDx = 2,
  shadowDy = 0.6,
  fine = false,
}: {
  readonly building: CityBuilding;
  readonly condition?: StructureCondition | undefined;
  readonly selected?: boolean;
  readonly interactive?: boolean;
  readonly onSelect?: ((id: string) => void) | undefined;
  readonly night?: boolean;
  readonly unpowered?: boolean;
  readonly windDirection?: 1 | -1;
  readonly nowMs?: number;
  readonly shadowDx?: number;
  readonly shadowDy?: number;
  readonly fine?: boolean;
}) => {
  const { x, y } = tileToScreen(building.x, building.y);
  const profile = BUILDING_PROFILE[building.kind];
  // Shared per-building form: varied footprints, heights and colours.
  const form = buildingForm(building);
  const h = Math.max(4, form.height * 11);
  const hw = (TILE_WIDTH / 2 - 4) * (form.width / 0.82);
  const hh = (TILE_HEIGHT / 2 - 2) * (form.depth / 0.82);
  const damaged = condition === 'damaged';
  const color = damaged ? '#6b6259' : form.color;
  const industrial = ['factory', 'power', 'power_station', 'substation', 'transformer'].includes(building.kind);
  const hit = (
    <polygon
      points={tilePolygon(building.x, building.y)}
      fill="transparent"
      stroke="none"
      style={{ pointerEvents: interactive ? 'all' : 'none', cursor: interactive ? 'pointer' : 'default' }}
    />
  );
  const inner = profile.shape === 'green' ? (
    <>
      <ellipse cx={x} cy={y + 3} rx={hw - 1} ry={hh - 1} fill="rgba(3,8,13,0.35)" />
      <g className="tree tree--park" style={{ animationDelay: `${(building.x * 7 + building.y * 3) % 40}00ms` }}>
        <path d={`M ${x} ${y - 16} l 7 14 h -14 z`} fill="#3f7a55" stroke="#1d3b2c" strokeWidth="0.6" />
        <path d={`M ${x - 6} ${y - 11} l 6 12 h -12 z`} fill="#4d8f63" />
        <path d={`M ${x + 7} ${y - 9} l 5 10 h -10 z`} fill="#3f7a55" />
      </g>
    </>
  ) : (
    <>
      <ellipse cx={x} cy={y + 3} rx={hw - 1} ry={hh - 1} fill="rgba(3,8,13,0.4)" />
      <polygon points={`${x - hw},${y} ${x},${y + hh} ${x},${y + hh - h} ${x - hw},${y - h}`} fill={color} stroke="#17232d" strokeWidth="0.6" />
      <polygon points={`${x},${y + hh} ${x + hw},${y} ${x + hw},${y - h} ${x},${y + hh - h}`} fill={color} opacity="0.78" stroke="#17232d" strokeWidth="0.6" />
      <polygon points={`${x},${y - hh - h} ${x + hw},${y - h} ${x},${y + hh - h} ${x - hw},${y - h}`} fill={condition === 'restored' ? '#69c99a' : '#7b6a5d'} opacity="0.92" stroke="#17232d" strokeWidth="0.6" />
      {['home', 'apartment', 'shop', 'restaurant', 'school', 'shelter', 'warehouse', 'community'].includes(building.kind) && (
        <polygon points={`${x - hw - 1},${y - h} ${x},${y - h - hh - 4} ${x + hw + 1},${y - h}`} fill={form.roof} stroke="#17232d" strokeWidth="0.6" />
      )}
      {profile.shape === 'stepped' && <polygon points={`${x - 6},${y - h - 2} ${x},${y - h + 1} ${x + 6},${y - h - 2} ${x},${y - h - 5}`} fill="#9aa7b0" stroke="#17232d" strokeWidth="0.5" />}
      {profile.shape === 'tower' && (<g stroke="#8fa2aa" strokeWidth="1.4"><line x1={x} y1={y - h - 2} x2={x} y2={y - h - 12} /><circle cx={x} cy={y - h - 13} r="1.8" fill={night ? '#ffd98a' : '#7bb7e8'} stroke="none" /></g>)}
      {profile.shape === 'tank' && <ellipse cx={x} cy={y - h - 3} rx="7" ry="3" fill="#a9c9d1" stroke="#17232d" strokeWidth="0.5" />}
      {profile.shape === 'chimney' && <rect x={x - 8} y={y - h - 10} width="4" height="10" fill="#6c6259" stroke="#17232d" strokeWidth="0.5" />}
      {profile.shape === 'canopy' && <rect x={x - 10} y={y - 3} width="20" height="3" fill="#e0c08a" stroke="#17232d" strokeWidth="0.5" />}
      {profile.shape === 'dome' && <path d={`M ${x - 8} ${y - h} q 8 -12 16 0 z`} fill="#c9b78f" stroke="#17232d" strokeWidth="0.5" />}
      {profile.shape === 'steeple' && (
        <g style={{ pointerEvents: 'none' }}>
          <path d={`M ${x} ${y - h - 19} L ${x + 7} ${y - h} L ${x - 7} ${y - h} Z`} fill="#8b5e4b" stroke="#17232d" strokeWidth="0.6" />
          <line x1={x} y1={y - h - 26} x2={x} y2={y - h - 15} stroke="#f2c46a" strokeWidth="1.4" />
          <line x1={x - 3.5} y1={y - h - 22} x2={x + 3.5} y2={y - h - 22} stroke="#f2c46a" strokeWidth="1.4" />
          <circle cx={x} cy={y - h - 9} r="1.8" fill={night ? '#ffd98a' : '#cfe0e4'} stroke="none" />
        </g>
      )}
      {building.kind === 'hospital' && (<g stroke="#ff5d5d" strokeWidth="2.6"><line x1={x - 4} y1={y - h - 3} x2={x + 4} y2={y - h - 3} /><line x1={x} y1={y - h - 7} x2={x} y2={y - h + 1} /></g>)}
      {building.kind === 'hotel' && (
        <g style={{ pointerEvents: 'none' }}>
          <line x1={x} y1={y - h - 2} x2={x} y2={y - h - 10} stroke="#8a6a35" strokeWidth="0.6" />
          <rect x={x - 12} y={y - h - 17} width="24" height="8" rx="1" fill="#f2c46a" stroke="#3a2a12" strokeWidth="0.7" />
          <rect x={x - 10.5} y={y - h - 15.5} width="5" height="5" fill="#3a2a12" />
          <text x={x - 8} y={y - h - 11.6} fill="#f2c46a" fontSize="4" fontWeight="800" textAnchor="middle">H</text>
          <text x={x + 2} y={y - h - 11.2} fill="#3a2a12" fontSize="3.6" fontWeight="800" textAnchor="middle">HOTEL</text>
        </g>
      )}
      {building.kind === 'fire' && (<g stroke="#d8b25e" strokeWidth="1.6"><line x1={x + 5} y1={y - h} x2={x + 5} y2={y + 2} /><line x1={x + 2} y1={y - h + 2} x2={x + 8} y2={y - h + 2} /></g>)}
      {building.kind === 'school' && (<g stroke="#c9d2d6" strokeWidth="1.2"><line x1={x - 6} y1={y - h - 2} x2={x - 6} y2={y - h - 10} /><path d={`M ${x - 6} ${y - h - 10} l 7 2 l -7 2 z`} fill="#f2a65a" stroke="none" /></g>)}
      {/* Windows are only lit when it is dark and the structure still has power. */}
      {!damaged && (
        <g className={unpowered ? 'window-dark' : night ? 'window-lit' : 'window-dim'}>
          {/* One row of windows per floor on both visible faces. */}
          {Array.from({ length: form.floors }, (_, row) => {
            const wy = y - h + 5 + row * ((h - 8) / form.floors);
            return (
              <g key={row}>
                <rect x={x - hw * 0.72} y={wy + hh * 0.28} width="2.6" height="2.6" />
                <rect x={x - hw * 0.36} y={wy + hh * 0.62} width="2.6" height="2.6" />
                <rect x={x + hw * 0.24} y={wy + hh * 0.62} width="2.6" height="2.6" />
                <rect x={x + hw * 0.58} y={wy + hh * 0.28} width="2.6" height="2.6" />
              </g>
            );
          })}
        </g>
      )}
      {damaged && (
        <g stroke="#2b1f1c" strokeWidth="1" style={{ pointerEvents: 'none' }}>
          <path d={`M ${x - 4} ${y - h * 0.5} l 4 3 l -2 4`} fill="none" />
          <path d={`M ${x + 4} ${y - h * 0.25} l -3 2 l 2 3`} fill="none" />
        </g>
      )}
      <rect x={x - 2} y={y - 4} width="4" height="5" fill="#5b463a" />
      <BuildingExtras
        building={building}
        night={night ?? false}
        unpowered={unpowered}
        condition={condition}
        windDirection={windDirection}
        nowMs={nowMs ?? 0}
        shadowDx={shadowDx}
        shadowDy={shadowDy}
        fine={fine}
      />
      {industrial && !damaged && condition !== 'restored' && (
        <SmokePuffs x={x - 6} y={y - h - 8} nowMs={nowMs ?? 0} windDirection={windDirection} intensity="heavy" />
      )}
      {(building.kind === 'home' || building.kind === 'apartment') && !damaged && hashString(`chimney:${building.id}`) % 5 === 0 && (
        <SmokePuffs x={x - 5} y={y - h - 5} nowMs={nowMs ?? 0} windDirection={windDirection} intensity="light" color="#c9d2d6" />
      )}
      {condition === 'worksite' && (
        <g style={{ pointerEvents: 'none' }}>
          <g stroke="#f2a65a" strokeWidth="1.6"><line x1={x - 8} y1={y - h} x2={x - 8} y2={y + 4} /><line x1={x + 8} y1={y - h} x2={x + 8} y2={y + 4} /><line x1={x - 10} y1={y - h - 1} x2={x + 10} y2={y - h - 1} /></g>
          <g className="crane">
            <line x1={x + 8} y1={y - h - 2} x2={x + 8} y2={y - h - 18} stroke="#f2a65a" strokeWidth="1.2" />
            <line x1={x - 2} y1={y - h - 18} x2={x + 16} y2={y - h - 18} stroke="#f2a65a" strokeWidth="1.2" />
            <line x1={x + 3} y1={y - h - 18} x2={x + 3} y2={y - h - 9} stroke="#d8b25e" strokeWidth="0.7" />
          </g>
        </g>
      )}
      {condition === 'restored' && (
        <ellipse cx={x} cy={y + 2} rx={hw} ry={hh} fill="none" stroke="#69c99a" strokeWidth="1.2" opacity="0.85" style={{ pointerEvents: 'none' }} />
      )}
    </>
  );
  return (
    <g
      className={`building${selected ? ' is-selected' : ''}`}
      data-building-id={building.id}
      style={{ pointerEvents: 'none' }}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? `${building.name}, ${building.kind.replace(/_/g, ' ')}` : undefined}
    >
      <g style={{ pointerEvents: 'none' }}>{inner}</g>
      {selected && <polygon points={tilePolygon(building.x, building.y)} fill="none" stroke="#ffd08a" strokeWidth="1.5" style={{ pointerEvents: 'none' }} />}
      {/* hit area rendered last so it receives clicks without stealing from neighbours' visuals */}
      <g
        style={{ pointerEvents: interactive ? 'all' : 'none' }}
        onClick={interactive ? (event) => { event.stopPropagation(); onSelect?.(building.id); } : undefined}
        onKeyDown={interactive ? (event: KeyboardEvent<SVGGElement>) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect?.(building.id); } } : undefined}
      >
        {hit}
      </g>
    </g>
  );
});

// ---------- Incident ----------

const IncidentMarker = ({ incident, selected, onSelect, interactive }: {
  readonly incident: ViewIncident; readonly selected: boolean; readonly onSelect: (id: string) => void; readonly interactive: boolean;
}) => {
  const { x, y } = tileToScreen(incident.tile.x, incident.tile.y);
  const cy = y - 26;
  const color = SEVERITY_COLORS[incident.severity] ?? '#e8c46a';
  const covered = incident.committed >= incident.demand;
  return (
    <g
      className={`incident-marker${selected ? ' is-selected' : ''}${interactive ? '' : ' is-static'}`}
      data-incident-id={incident.id}
      {...(interactive
        ? {
            role: 'button' as const, tabIndex: 0,
            'aria-label': `${incident.title}, ${incident.committed} of ${incident.demand} units committed`,
            'aria-pressed': selected,
            onClick: (event: React.MouseEvent<SVGGElement>) => { event.stopPropagation(); onSelect(incident.id); },
            onKeyDown: (event: KeyboardEvent<SVGGElement>) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(incident.id); } },
          }
        : { 'aria-hidden': true as const })}
    >
      <title>{`${incident.title} — ${incident.summary}`}</title>
      <ellipse cx={x} cy={y + 2} rx="14" ry="6" fill={covered ? '#69c99a' : color} opacity="0.2" />
      {selected && <circle className="marker-ring" cx={x} cy={cy} r="15" fill="none" stroke={color} strokeWidth="2" />}
      <circle cx={x} cy={cy} r="11" fill="#101a23" stroke={color} strokeWidth="2" />
      <text x={x} y={cy + 4} textAnchor="middle" fontSize="10" fontWeight="800" fill={color} style={{ pointerEvents: 'none' }}>{covered ? '✓' : incident.category.slice(0, 1).toUpperCase()}</text>
    </g>
  );
};

/** Axis-aligned bounds of a rectangle after rotation about its centre. */
const rotatedBounds = (
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  degrees: number,
) => {
  if (degrees === 0) return bounds;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corners = [
    [bounds.minX, bounds.minY],
    [bounds.maxX, bounds.minY],
    [bounds.maxX, bounds.maxY],
    [bounds.minX, bounds.maxY],
  ].map(([x, y]) => {
    const dx = x! - cx;
    const dy = y! - cy;
    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos] as const;
  });
  return {
    minX: Math.min(...corners.map((p) => p[0])),
    minY: Math.min(...corners.map((p) => p[1])),
    maxX: Math.max(...corners.map((p) => p[0])),
    maxY: Math.max(...corners.map((p) => p[1])),
  };
};

// ---------- Real authoritative vehicle ----------

/** Compact top-down car with four wheels, cabin glass and lamps. */
const VehicleShape = ({ vehicle, nowMs, selected, interactive, onSelect, night }: {
  readonly vehicle: Vehicle; readonly nowMs: number; readonly selected: boolean; readonly interactive: boolean; readonly night: boolean; readonly onSelect?: ((id: string) => void) | undefined;
}) => {
  const pose = vehiclePoseAt(vehicle, nowMs, CITY_GRAPH);
  const status = vehicle.status;
  const x = pose.screen.x;
  const y = pose.screen.y;
  const angleDeg = (pose.orientation * 180) / Math.PI;
  const emergency = EMERGENCY_TYPES.includes(vehicle.type) && (status === 'dispatched' || status === 'traveling' || status === 'arriving' || status === 'working');
  return (
    <g
      className={`vehicle vehicle--${status}${selected ? ' is-selected' : ''}`}
      data-vehicle-id={vehicle.id}
      transform={`translate(${x} ${y})`}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? `${vehicle.name}, ${vehicle.type}, ${status}` : undefined}
      style={{ cursor: interactive ? 'pointer' : 'default' }}
      onClick={interactive ? (event) => { event.stopPropagation(); onSelect?.(vehicle.id); } : undefined}
      onKeyDown={interactive ? (event: KeyboardEvent<SVGGElement>) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect?.(vehicle.id); } } : undefined}
    >
      <title>{`${vehicle.name} · ${status} · ${Math.round(pose.travelProgress * 100)}%`}</title>
      <ellipse cx={0} cy={3} rx={8} ry={3.2} fill="rgba(3,8,13,0.45)" style={{ pointerEvents: 'none' }} />
      {selected && <circle r={12} fill="none" stroke="#ffd08a" strokeWidth="1.6" style={{ pointerEvents: 'none' }} />}
      <circle r={10} fill="transparent" />
      <g transform={`rotate(${angleDeg})`} style={{ pointerEvents: 'none' }}>
        <VehicleSprite
          variant={variantForUnitType(vehicle.type)}
          night={night}
          emergency={emergency}
          stopped={status === 'arriving' || status === 'working'}
          scale={1.35}
        />
      </g>
      <circle r={9.5} fill="none" stroke={STATUS_COLORS[status]} strokeWidth="0.8" opacity={0.7} style={{ pointerEvents: 'none' }} />
      {status === 'working' && (
        <g style={{ pointerEvents: 'none' }}>
          <circle cx={8} cy={-8} r={2.4} fill="#f2a65a" className="work-sparkle" />
          <text x={8} y={-6} fontSize="6" fill="#f2a65a" textAnchor="middle">⚒</text>
        </g>
      )}
    </g>
  );
};

// ---------- Ambient traffic (renderer-only, graph-following) ----------

const AmbientVehicle = ({ pose, night, nowMs }: { readonly pose: TrafficPose; readonly night: boolean; readonly nowMs: number }) => {
  const screen = tileToScreen(pose.x, pose.y);
  const long = pose.kind === 'bus' || pose.kind === 'truck';
  const width = long ? 14 : pose.kind === 'van' ? 11 : 9;
  const height = long ? 5.5 : 4.5;
  return (
    <g
      className="traffic-agent"
      data-traffic-kind={pose.kind}
      transform={`translate(${screen.x} ${screen.y})`}
      style={{ pointerEvents: 'none' }}
      opacity={0.92}
    >
      <ellipse cy={2.2} rx={width / 2} ry={2} fill="rgba(3,8,13,0.4)" />
      <g transform={`rotate(${(pose.orientation * 180) / Math.PI})`}>
        <VehicleSprite
          variant={variantForTrafficKind(pose.kind, hashString(pose.id) % 3)}
          night={night}
          stopped={pose.stopped}
          turning={pose.turning}
          detail="high"
          scale={Math.max(1.1, (width || 9) / 9)}
        />
        {pose.turning && !pose.stopped && (
          <g className="turn-signal">
            <rect x={width / 2 - 2} y={-height / 2 - 1.4} width="2" height="1.2" fill="#f2a65a" />
            <rect x={width / 2 - 2} y={height / 2 + 0.2} width="2" height="1.2" fill="#f2a65a" />
          </g>
        )}
        {(long || pose.kind === 'van') && (() => {
          const phase = ((nowMs / 900) + (hashString(`exhaust:${pose.id}`) % 10) / 10) % 1;
          return (
            <circle
              cx={-width / 2 - 1.5 - phase * 4}
              cy={-height / 2}
              r={0.8 + phase * 1.4}
              fill="#aab4b8"
              opacity={(1 - phase) * 0.28}
            />
          );
        })()}
      </g>
    </g>
  );
};

// ---------- Citizens ----------

const Citizen = ({ pose }: { readonly pose: PedestrianPose }) => {
  const screen = tileToScreen(pose.x, pose.y);
  const walking = pose.activity === 'walking' || pose.activity === 'evacuating';
  const stride = walking ? Math.sin(pose.orientation + pose.x * 2 + pose.y * 2) * 1.2 : 0;
  const skin = '#f0c3a0';
  const hair = '#33291f';
  const shoes = '#171d24';
  const trousers = '#2b3946';
  const shirt = pose.activity === 'evacuating' ? '#f2a65a' : pose.color;
  return (
    <g
      className={`citizen citizen--${pose.activity}`}
      data-citizen-kind={pose.kind}
      transform={`translate(${screen.x} ${screen.y - 3})`}
      style={{ pointerEvents: 'none' }}
    >
      <ellipse cy={5.6} rx="3.1" ry="1.3" fill="rgba(3,8,13,0.45)" />
      {/* legs and shoes */}
      <path
        d={`M -0.9 0 L ${-1.2 + stride} 5 M 0.9 0 L ${1.2 - stride} 5`}
        stroke={trousers}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d={`M ${-1.2 + stride} 5 l 1.2 0 M ${1.2 - stride} 5 l 1.2 0`}
        stroke={shoes}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {/* shirt + collar */}
      <rect x="-2.1" y="-5.2" width="4.2" height="6.2" rx="1.5" fill={shirt} stroke="#14202a" strokeWidth="0.4" />
      <path d="M -1.2 -5.1 L 0 -3.4 L 1.2 -5.1" fill="none" stroke="#ffffff" strokeWidth="0.5" opacity="0.75" />
      {pose.kind === 'medical' && (
        <path d="M -0.5 -2.8 h 1 M 0 -3.3 v 1" stroke="#ffffff" strokeWidth="0.7" />
      )}
      {pose.kind === 'worker' && (
        <rect x="-2.3" y="-4.6" width="4.6" height="2" rx="0.6" fill="#f2c46a" opacity="0.9" />
      )}
      {/* arms and hands */}
      <path
        d={`M -2 -3.8 L ${-3.1 + stride * 0.5} 1.6 M 2 -3.8 L ${3.1 - stride * 0.5} 1.6`}
        stroke={shirt}
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <circle cx={-3.1 + stride * 0.5} cy="1.8" r="0.65" fill={skin} />
      <circle cx={3.1 - stride * 0.5} cy="1.8" r="0.65" fill={skin} />
      {/* neck + head + hair + face */}
      <rect x="-0.5" y="-6.6" width="1" height="1.4" fill={skin} />
      <circle cx="0" cy="-8" r="2.3" fill={skin} stroke="#14202a" strokeWidth="0.35" />
      <path d="M -2.4 -8.4 Q 0 -11 2.4 -8.4 L 2.1 -7.8 Q 0 -9.4 -2.1 -7.8 Z" fill={hair} />
      <circle cx="-0.8" cy="-7.9" r="0.32" fill="#1c2530" />
      <circle cx="0.8" cy="-7.9" r="0.32" fill="#1c2530" />
      {pose.activity === 'evacuating' && (
        <circle cy="-4" r="7" fill="none" stroke="#f2a65a" strokeWidth="0.7" opacity="0.85" />
      )}
    </g>
  );
};

// ---------- Map ----------

export const IsoMap = (props: IsoMapProps) => {
  const {
    incidents, selectedId, onSelect, weather, compact = false, interactive = true, hour = 12,
    conditions = {}, focusedDistrict = null, roadStates = {}, vehicles = [],
    selectedVehicleId = null, onSelectVehicle, selectedBuildingId = null, onSelectBuilding,
    selectedRoadKey = null, onSelectRoad, onCameraReady, onToggleViewMode, viewMode = '2d', onReset,
    environment, civilianState = {}, quality = 'medium', cycleId = 'live', responseScenes = [],
  } = props;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 640, height: 420 });
  const [userZoom, setUserZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [focusOverride, setFocusOverride] = useState<null | { x: number; y: number; radius: number }>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [flatMap, setFlatMap] = useState(false);
  const [rotation, setRotation] = useState(0);
  const dragRef = useRef<{ startX: number; startRotation: number; moved: boolean } | null>(null);

  const tiles = useMemo(() => depthSort([...CITY.tiles]), []);
  const buildings = useMemo(() => depthSort([...CITY.buildings]), []);
  const cityBounds = useMemo(() => computeCityBounds(CITY), []);
  // Fallback for the inline splash / tests: stable for the life of the map so
  // route generation is not recomputed on every animation frame.
  const fallbackEnv = useMemo<EnvironmentView>(() => {
    const opened = Date.now();
    return environmentAt({
      weather: asWeather(weather),
      nowMs: opened,
      openedAt: new Date(opened).toISOString(),
      incidents: [],
      missions: [],
    });
  }, [weather]);
  const env = environment ?? fallbackEnv;
  // Lighting follows the player's own clock (the hour prop), not the UTC
  // simulation day, so a morning player never sees a night city.
  const timeOfDay = timeOfDayAt(hour);
  const night = timeOfDay === 'night';
  const wet = env.weather === 'rain' || env.weather === 'storm';
  const contaminated = incidents.some(
    (incident) => incident.category === 'water' && incident.committed < incident.demand,
  );

  // Closures, damage and flooding all remove road tiles from the ambient graph.
  const blocked = useMemo(
    () => blockedRoadKeys([], roadStates, env.floodedRoadKeys),
    [roadStates, env.floodedRoadKeys],
  );
  const blockedKey = useMemo(() => [...blocked].sort().join('|'), [blocked]);
  const settings = QUALITY_SETTINGS[quality];
  // Visual level of detail follows the actual camera zoom, not just the tier.
  const lod: 'low' | 'medium' | 'high' = userZoom >= 1.5 ? 'high' : userZoom >= 0.85 ? 'medium' : 'low';
  const detail = !compact && quality !== 'low' && lod !== 'low';
  // Fine assets are available at normal zoom on any non-low device; the
  // quality tier still controls their density inside the detail components.
  const fine = detail;
  const lodFactor = lod === 'low' ? 0.5 : lod === 'high' ? 1.15 : 1;

  // Routes are stable between closure/flood changes; only poses move per frame.
  const trafficRoutes = useMemo(() => {
    const set = new Set(blockedKey.length > 0 ? blockedKey.split('|') : []);
    return createTrafficRoutes({
      count: Math.max(
        4,
        compact
          ? Math.min(8, VISIBLE_VEHICLE_TARGET - vehicles.length)
          : VISIBLE_VEHICLE_TARGET - vehicles.length,
      ),
      cycleId,
      blocked: set,
    });
  }, [blockedKey, compact, cycleId, vehicles.length]);

  const atRisk = Object.values(civilianState).reduce((sum, district) => sum + district.atRisk, 0);
  const pedestrianInputs = useMemo(() => incidents.map((incident) => ({
    district: incident.district,
    tile: incident.tile,
  })), [incidents]);
  const pedestrianSignature = useMemo(
    () => `${cycleId}:${atRisk}:${pedestrianInputs.map((item) => `${item.district}/${item.tile.x}/${item.tile.y}`).join(',')}`,
    [cycleId, atRisk, pedestrianInputs],
  );
  const pedestrianRoutes = useMemo(() => {
    const set = new Set(blockedKey.length > 0 ? blockedKey.split('|') : []);
    const limit = compact ? Math.min(10, VISIBLE_PEDESTRIAN_TARGET) : VISIBLE_PEDESTRIAN_TARGET;
    return createPedestrianRoutes({
      count: limit,
      cycleId,
      blocked: set,
      incidents: pedestrianInputs,
    });
    // pedestrianSignature captures every meaningful input without re-creating routes each frame.
  }, [pedestrianSignature, blockedKey, compact]);

  const traffic = trafficPosesAt(trafficRoutes, nowMs, { wet, waterLevel: env.waterLevel });
  const pedestrians = pedestrianPosesAt(pedestrianRoutes, nowMs);

  const trees = useMemo(() => {
    const pool: CityTile[] = CITY.tiles.filter(
      (tile) => tile.terrain === 'park'
        || (tile.terrain === 'grass' && tile.district === 'green' && hashString(`tree:${tile.x}:${tile.y}`) % 3 === 0)
        || (tile.terrain === 'grass' && tile.x <= 4 && hashString(`tree:${tile.x}:${tile.y}`) % 5 === 0),
    );
    const poolLimit = Math.max(4, Math.round((compact ? Math.min(10, settings.trees) : settings.trees) * lodFactor));
    return pool.filter((_, index) => index % Math.max(1, Math.ceil(pool.length / poolLimit)) === 0).slice(0, poolLimit);
  }, [compact, settings.trees, lodFactor]);

  // ---- measure container; recompute on any viewport change ----
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    update();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => update());
      ro.observe(el);
    }
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    document.addEventListener('fullscreenchange', update);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      document.removeEventListener('fullscreenchange', update);
    };
  }, []);

  // ---- animation clock for every living entity ----
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      if (t - last >= 33) { last = t; setNowMs(Date.now()); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ---- camera ----
  const baseFit = useMemo<CameraFit>(() => {
    const bounds = focusOverride
      ? {
          minX: focusOverride.x - focusOverride.radius, minY: focusOverride.y - focusOverride.radius,
          maxX: focusOverride.x + focusOverride.radius, maxY: focusOverride.y + focusOverride.radius,
        }
      : cityBounds;
    // Keep the scale stable while rotating, exactly like the 3D camera. Using
    // the rotated AABB here would inflate the bounds and shrink the city.
    return fitCityToViewport(bounds, size, { margin: compact ? 12 : 24 });
  }, [cityBounds, size, focusOverride, compact]);

  const camera = useMemo<CameraFit>(() => {
    if (userZoom === 1 && pan.x === 0 && pan.y === 0) return baseFit;
    const scale = baseFit.scale * userZoom;
    const b = baseFit.bounds;
    const wcX = (b.minX + b.maxX) / 2;
    const wcY = (b.minY + b.maxY) / 2;
    const translateX = size.width / 2 - wcX * scale + pan.x;
    const translateY = size.height / 2 - wcY * scale + pan.y;
    return { ...baseFit, scale, translateX, translateY, centerX: size.width / 2 + pan.x, centerY: size.height / 2 + pan.y };
  }, [baseFit, userZoom, pan, size]);

  const fitCity = useCallback(() => { setUserZoom(1); setPan({ x: 0, y: 0 }); setFocusOverride(null); }, []);
  const resetCamera = useCallback(() => {
    setUserZoom(1);
    setPan({ x: 0, y: 0 });
    setFocusOverride(null);
    setRotation(0);
    onReset?.();
  }, [onReset]);
  const zoomIn = useCallback(() => setUserZoom((z) => Math.min(4, z * 1.2)), []);
  const zoomOut = useCallback(() => setUserZoom((z) => Math.max(0.4, z / 1.2)), []);
  const fillWidth = useCallback(() => {
    const bounds = rotatedBounds(cityBounds, rotation);
    const span = Math.max(1, bounds.maxX - bounds.minX);
    const margin = compact ? 24 : 48;
    const fit = fitCityToViewport(bounds, size, { margin });
    const target = size.width / (span + margin);
    setFocusOverride(null);
    setPan({ x: 0, y: 0 });
    setUserZoom(Math.max(0.4, Math.min(4, target / Math.max(0.001, fit.scale))));
  }, [cityBounds, rotation, size, compact]);
  const rotateLeft = useCallback(() => setRotation((value) => (value - 45 + 360) % 360), []);
  const rotateRight = useCallback(() => setRotation((value) => (value + 45) % 360), []);

  // Left-drag anywhere on the map orbits the isometric view. A short drag is
  // ignored so incident/building clicks still select normally.
  const onMapPointerDown = useCallback((event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    dragRef.current = { startX: event.clientX, startRotation: rotation, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [rotation]);
  const onMapPointerMove = useCallback((event: PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const delta = event.clientX - drag.startX;
    if (Math.abs(delta) < 4 && !drag.moved) return;
    drag.moved = true;
    setRotation((drag.startRotation + delta * 0.35 + 3600) % 360);
  }, []);
  const onMapPointerUp = useCallback((event: PointerEvent<SVGSVGElement>) => {
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);
  const onMapWheel = useCallback((event: WheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
    setUserZoom((value) => Math.min(4, Math.max(0.4, value * factor)));
  }, []);

  const focusOnWorldPoint = useCallback((x: number, y: number, radius: number) => {
    setFocusOverride({ x, y, radius });
    setUserZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const focusDistrict = useCallback((districtId: string) => {
    const members = CITY.tiles.filter((t) => t.district === districtId);
    if (members.length === 0) return;
    const pts = members.map((t) => tileToScreen(t.x, t.y));
    const minX = Math.min(...pts.map((p) => p.x)); const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y)); const maxY = Math.max(...pts.map((p) => p.y));
    const cx = (minX + maxX) / 2; const cy = (minY + maxY) / 2;
    const radius = Math.max(TILE_WIDTH, (maxX - minX) / 2 + TILE_WIDTH, (maxY - minY) / 2 + TILE_HEIGHT);
    focusOnWorldPoint(cx, cy, radius);
  }, [focusOnWorldPoint]);

  const focusPoint = useCallback((x: number, y: number) => {
    const p = tileToScreen(x, y);
    focusOnWorldPoint(p.x, p.y, TILE_WIDTH * 5.5);
  }, [focusOnWorldPoint]);

  const focusIncident = useCallback((incidentId: string) => {
    const incident = incidents.find((i) => i.id === incidentId);
    if (!incident) return;
    const p = tileToScreen(incident.tile.x, incident.tile.y);
    focusOnWorldPoint(p.x, p.y, TILE_WIDTH * 3);
  }, [incidents, focusOnWorldPoint]);

  const focusVehicle = useCallback((vehicleId: string) => {
    const vehicle = vehicles.find((v) => v.id === vehicleId);
    if (!vehicle) return;
    const pose = vehiclePoseAt(vehicle, Date.now(), CITY_GRAPH);
    focusOnWorldPoint(pose.screen.x, pose.screen.y, TILE_WIDTH * 4);
  }, [vehicles, focusOnWorldPoint]);

  const controls = useMemo<CameraControls>(() => ({ fitCity, fillWidth, resetCamera, zoomIn, zoomOut, rotateLeft, rotateRight, focusDistrict, focusPoint, focusIncident, focusVehicle }), [fitCity, fillWidth, resetCamera, zoomIn, zoomOut, rotateLeft, rotateRight, focusDistrict, focusPoint, focusIncident, focusVehicle]);
  useEffect(() => { onCameraReady?.(controls); }, [onCameraReady, controls]);

  // ---- selections ----
  const selectedIncident = incidents.find((incident) => incident.id === selectedId);
  const route = selectedIncident ? findRoute({ x: (CITY.minX + CITY.maxX) / 2, y: CITY.height / 2 }, selectedIncident.tile) : [];
  const incidentRoutePoints = route.map((point) => { const s = tileToScreen(point.x, point.y); return `${s.x},${s.y - 10}`; }).join(' ');
  const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId) ?? null;
  const vehicleRoutePoints = selectedVehicle ? routeScreenPoints(selectedVehicle, CITY_GRAPH).map((p) => `${p.x},${p.y}`).join(' ') : '';
  const districtColor = DISTRICTS.find((district) => district.id === focusedDistrict)?.color ?? '#f2a65a';
  const districtTiles = focusedDistrict ? CITY.tiles.filter((tile) => tile.district === focusedDistrict) : [];
  const signalNodes = useMemo(() => CITY_GRAPH.nodes.filter(hasTrafficSignal), []);

  const fitCenterX = (camera.bounds.minX + camera.bounds.maxX) / 2;
  const fitCenterY = (camera.bounds.minY + camera.bounds.maxY) / 2;
  const transform =
    `translate(${camera.translateX} ${camera.translateY}) scale(${camera.scale})` +
    ` translate(${fitCenterX} ${fitCenterY}) rotate(${rotation}) translate(${-fitCenterX} ${-fitCenterY})`;
  const rising = env.waterStage === 'high' || env.waterStage === 'flooding' || env.waterStage === 'critical';
  const windDirection = env.windDirection;
  // Sun direction and shadow length vary across morning/day/sunset/night.
  const sunLow = timeOfDay === 'morning' || timeOfDay === 'evening';
  const sunSign = hour < 12 ? -1 : 1;
  const shadowDx = sunSign * (sunLow ? 5 : 2);
  const shadowDy = sunSign * (sunLow ? 2 : 0.6);
  // Power incidents visibly darken nearby buildings until crews restore supply.
  const unpowered = useMemo(() => {
    const result = new Set<string>();
    for (const incident of incidents) {
      if (incident.category !== 'power' || incident.committed >= incident.demand) continue;
      for (const building of CITY.buildings) {
        if (Math.abs(building.x - incident.tile.x) + Math.abs(building.y - incident.tile.y) <= 3) {
          result.add(building.id);
        }
      }
    }
    return result;
  }, [incidents]);
  // Only buildings with smoke or an active worksite need the animation clock.
  const animatedBuildings = useMemo(() => new Set(
    CITY.buildings
      .filter((building) =>
        ['factory', 'power', 'power_station', 'substation', 'transformer'].includes(building.kind)
        || (['home', 'apartment'].includes(building.kind) && hashString(`chimney:${building.id}`) % 5 === 0)
        || conditions[`${building.x},${building.y}`] === 'worksite')
      .map((building) => building.id),
  ), [conditions]);

  // Static detail layers are built once per state change, never per frame.
  const roadLayer = useMemo(
    () => <RoadDetails quality={quality} compact={compact} night={night} fine={fine} roadStates={roadStates} />,
    [quality, compact, night, fine, roadStates],
  );
  const riverLayer = useMemo(
    () => (
      <RiverDetails
        rising={rising}
        contaminated={contaminated}
        floodedKeys={env.floodedRoadKeys}
        night={night}
        quality={quality}
      />
    ),
    [rising, contaminated, env.floodedRoadKeys, night, quality],
  );
  const vegetationLayer = useMemo(
    () => (
      <VegetationDetails
        trees={trees}
        windDirection={windDirection}
        windStrength={env.wind}
        compact={compact}
        quality={quality}
        fine={fine}
        night={night}
      />
    ),
    [trees, windDirection, env.wind, compact, quality, fine, night],
  );

  // Painter's-order depth sorting: moving entities are interleaved with
  // buildings by isometric depth (x + y) instead of always painting on top.
  const vehiclePoses = useMemo(
    () => vehicles.map((vehicle) => ({ vehicle, pose: vehiclePoseAt(vehicle, nowMs, CITY_GRAPH) })),
    [vehicles, nowMs],
  );
  const drawables = [
    ...buildings.map((building) => ({
      key: `structure-${building.id}`,
      depth: building.x + building.y + 0.2,
      node: (
        <BuildingShape
          building={building}
          condition={conditions[`${building.x},${building.y}`]}
          selected={selectedBuildingId === building.id}
          interactive={interactive && onSelectBuilding !== undefined}
          onSelect={onSelectBuilding}
          night={night}
          unpowered={unpowered.has(building.id)}
          windDirection={windDirection}
          nowMs={animatedBuildings.has(building.id) ? nowMs : 0}
          shadowDx={shadowDx}
          shadowDy={shadowDy}
          fine={fine}
        />
      ),
    })),
    ...traffic.map((pose) => ({
      key: `traffic-${pose.id}`,
      depth: pose.x + pose.y,
      node: <AmbientVehicle pose={pose} night={night} nowMs={nowMs} />,
    })),
    ...pedestrians.map((pose) => ({
      key: `citizen-${pose.id}`,
      depth: pose.x + pose.y - 0.05,
      node: <Citizen pose={pose} />,
    })),
    ...vehiclePoses.map(({ vehicle, pose }) => ({
      key: `unit-${vehicle.id}`,
      depth: pose.position.x + pose.position.y + 0.05,
      node: (
        <VehicleShape
          vehicle={vehicle}
          nowMs={nowMs}
          selected={vehicle.id === selectedVehicleId}
          interactive={interactive}
          night={night}
          onSelect={onSelectVehicle}
        />
      ),
    })),
  ].sort((a, b) => a.depth - b.depth || a.key.localeCompare(b.key));

  // ---- Square (top-down) city layout ----
  const FLAT_TILE = 28;
  const flatBounds = {
    minX: CITY.minX * FLAT_TILE,
    minY: 0,
    maxX: (CITY.maxX + 1) * FLAT_TILE,
    maxY: CITY.height * FLAT_TILE,
  };
  const flatFit = fitCityToViewport(flatBounds, size, { margin: compact ? 12 : 20 });
  const flatCenterX = (flatFit.bounds.minX + flatFit.bounds.maxX) / 2;
  const flatCenterY = (flatFit.bounds.minY + flatFit.bounds.maxY) / 2;
  const flatTransform =
    `translate(${flatFit.translateX} ${flatFit.translateY}) scale(${flatFit.scale})` +
    ` translate(${flatCenterX} ${flatCenterY}) rotate(${rotation}) translate(${-flatCenterX} ${-flatCenterY})`;

  if (flatMap) {
    return (
      <div className="map-frame" ref={containerRef} style={{ height: '100%', minHeight: compact ? 120 : 240 }}>
        <svg
          viewBox={`0 0 ${size.width} ${size.height}`}
          width="100%"
          height="100%"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label="Top-down square view of the shared city"
        >
          <rect x={0} y={0} width={size.width} height={size.height} fill={night ? '#0c1625' : '#1a2f3e'} />
          <g transform={flatTransform}>
            {CITY.tiles.map((tile) => {
              const tone =
                tile.terrain === 'water' ? '#2f6d8d'
                  : tile.terrain === 'road' || tile.terrain === 'bridge' ? '#737d86'
                    : tile.terrain === 'park' ? '#4f8a5b'
                      : tile.terrain === 'plaza' ? '#b9ae98' : '#3d6049';
              const blocked = roadStates[`${tile.x},${tile.y}`]?.blocked;
              return (
                <rect
                  key={`flat-tile-${tile.x}-${tile.y}`}
                  x={tile.x * FLAT_TILE}
                  y={tile.y * FLAT_TILE}
                  width={FLAT_TILE}
                  height={FLAT_TILE}
                  fill={blocked ? '#a55252' : tone}
                  stroke="rgba(9,16,22,0.5)"
                  strokeWidth="0.6"
                />
              );
            })}
            {focusedDistrict && CITY.tiles.filter((tile) => tile.district === focusedDistrict).map((tile) => (
              <rect
                key={`flat-district-${tile.x}-${tile.y}`}
                x={tile.x * FLAT_TILE}
                y={tile.y * FLAT_TILE}
                width={FLAT_TILE}
                height={FLAT_TILE}
                fill={districtColor}
                opacity="0.22"
                style={{ pointerEvents: 'none' }}
              />
            ))}
            {CITY.buildings.map((building) => {
              const condition = conditions[`${building.x},${building.y}`];
              const profile = BUILDING_PROFILE[building.kind];
              const bx = building.x * FLAT_TILE + 3;
              const by = building.y * FLAT_TILE + 3;
              const sizePx = FLAT_TILE - 6;
              return (
                <g
                  key={`flat-building-${building.id}`}
                  role={interactive && onSelectBuilding ? 'button' : undefined}
                  tabIndex={interactive && onSelectBuilding ? 0 : undefined}
                  aria-label={`${building.name}, ${building.kind}`}
                  onClick={interactive ? () => onSelectBuilding?.(building.id) : undefined}
                  onKeyDown={interactive ? (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelectBuilding?.(building.id);
                    }
                  } : undefined}
                  style={{ cursor: interactive ? 'pointer' : 'default' }}
                >
                  <rect
                    x={bx}
                    y={by}
                    width={sizePx}
                    height={sizePx}
                    rx="2"
                    fill={condition === 'damaged' ? '#6b6259' : profile.color}
                    stroke={selectedBuildingId === building.id ? '#ffd08a' : '#17232d'}
                    strokeWidth={selectedBuildingId === building.id ? 2 : 0.6}
                  />
                  <rect x={bx + 3} y={by + 3} width={sizePx - 6} height={sizePx - 6} rx="1" fill={condition === 'restored' ? '#69c99a' : '#000000'} opacity="0.18" />
                  {condition === 'worksite' && (
                    <path d={`M ${bx} ${by + 6} h ${sizePx} M ${bx + 6} ${by} v ${sizePx}`} stroke="#f2a65a" strokeWidth="1.4" />
                  )}
                </g>
              );
            })}
            {incidents.map((incident) => {
              const cx = incident.tile.x * FLAT_TILE + FLAT_TILE / 2;
              const cy = incident.tile.y * FLAT_TILE + FLAT_TILE / 2;
              const color = incident.severity === 'critical' ? '#ff6b6b' : incident.severity === 'high' ? '#f2b84b' : incident.severity === 'moderate' ? '#69d6a0' : '#7bb7e8';
              return (
                <g key={`flat-incident-${incident.id}`} onClick={() => onSelect(incident.id)} style={{ cursor: 'pointer' }} role="button" tabIndex={0} aria-label={incident.title}>
                  <circle cx={cx} cy={cy} r="8" fill="#0d1620" stroke={color} strokeWidth="2" />
                  <circle cx={cx} cy={cy} r="4" fill={color} opacity="0.8" />
                  <text x={cx} y={cy + 3} textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff">
                    {incident.committed}/{incident.demand}
                  </text>
                </g>
              );
            })}
            {pedestrians.map((pose) => {
              const px = pose.x * FLAT_TILE + FLAT_TILE / 2;
              const py = pose.y * FLAT_TILE + FLAT_TILE / 2;
              return (
                <g key={`flat-citizen-${pose.id}`} style={{ pointerEvents: 'none' }} className={`citizen citizen--${pose.activity}`} data-citizen-kind={pose.kind}>
                  <ellipse cx={px} cy={py + 4.5} rx="3" ry="1.2" fill="rgba(3,8,13,0.45)" />
                  <path d={`M ${px - 1} ${py + 1} L ${px - 1.4} ${py + 5} M ${px + 1} ${py + 1} L ${px + 1.4} ${py + 5}`} stroke="#2b3946" strokeWidth="1.5" strokeLinecap="round" />
                  <path d={`M ${px - 1.4} ${py + 5} h 1.2 M ${px + 1.4} ${py + 5} h 1.2`} stroke="#171d24" strokeWidth="1.3" strokeLinecap="round" />
                  <rect x={px - 2.1} y={py - 5.2} width="4.2" height="6.2" rx="1.5" fill={pose.activity === 'evacuating' ? '#f2a65a' : pose.color} stroke="#14202a" strokeWidth="0.35" />
                  <path d={`M ${px - 2} ${py - 3.8} L ${px - 3} ${py + 1.6} M ${px + 2} ${py - 3.8} L ${px + 3} ${py + 1.6}`} stroke={pose.color} strokeWidth="1.25" strokeLinecap="round" />
                  <circle cx={px} cy={py - 8} r="2.3" fill="#f0c3a0" stroke="#14202a" strokeWidth="0.3" />
                  <path d={`M ${px - 2.3} ${py - 8.4} Q ${px} ${py - 11} ${px + 2.3} ${py - 8.4}`} fill="#33291f" />
                  <circle cx={px - 0.8} cy={py - 7.9} r="0.3" fill="#1c2530" />
                  <circle cx={px + 0.8} cy={py - 7.9} r="0.3" fill="#1c2530" />
                </g>
              );
            })}
            {traffic.map((pose) => (
              <g
                key={`flat-traffic-${pose.id}`}
                transform={`translate(${pose.x * FLAT_TILE} ${pose.y * FLAT_TILE}) rotate(${(pose.orientation * 180) / Math.PI})`}
                style={{ pointerEvents: 'none' }}
              >
                <VehicleSprite
                  variant={variantForTrafficKind(pose.kind, hashString(pose.id) % 3)}
                  night={night}
                  stopped={pose.stopped}
                  turning={pose.turning}
                  detail="high"
                  scale={1.15}
                />
              </g>
            ))}
            {vehiclePoses.map(({ vehicle, pose }) => (
              <g
                key={`flat-unit-${vehicle.id}`}
                transform={`translate(${pose.position.x * FLAT_TILE} ${pose.position.y * FLAT_TILE}) rotate(${(pose.orientation * 180) / Math.PI})`}
                style={{ pointerEvents: 'none' }}
              >
                <VehicleSprite
                  variant={variantForUnitType(vehicle.type)}
                  night={night}
                  emergency={vehicle.status !== 'available'}
                  stopped={vehicle.status === 'arriving' || vehicle.status === 'working'}
                  scale={1.2}
                />
              </g>
            ))}
          </g>
        </svg>
        <div className="map-controls" role="group" aria-label="Map layout" data-tutorial="mapcontrols">
          <button className="map-control" onClick={() => setFlatMap(false)} title="Switch to isometric diamond" aria-label="Isometric diamond">◇</button>
          <button className="map-control" onClick={() => setRotation((value) => (value - 45 + 360) % 360)} title="Rotate left 45°" aria-label="Rotate left">↺</button>
          <button className="map-control" onClick={() => setRotation((value) => (value + 45) % 360)} title="Rotate right 45°" aria-label="Rotate right">↻</button>
          <button className="map-control" onClick={() => setRotation(0)} title="Reset rotation" aria-label="Reset rotation">⟲</button>
        </div>
      </div>
    );
  }

  return (
    <div className="map-frame" ref={containerRef} style={{ height: '100%', minHeight: compact ? 120 : 240 }}>
      <svg
        viewBox={`0 0 ${size.width} ${size.height}`}
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Living isometric view of the shared city"
        onClick={() => { /* selection handled by objects */ }}
        onPointerDown={onMapPointerDown}
        onPointerMove={onMapPointerMove}
        onPointerUp={onMapPointerUp}
        onPointerCancel={onMapPointerUp}
        onWheel={onMapWheel}
        style={{ cursor: 'grab', touchAction: 'none' }}
      >
        <defs>
          <linearGradient id="civic-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={night ? '#070d17' : timeOfDay === 'evening' ? '#4a3346' : '#1d3c50'} />
            <stop offset="100%" stopColor={night ? '#142433' : timeOfDay === 'morning' ? '#4a4a52' : '#24465a'} />
          </linearGradient>
          <radialGradient id="civic-haze" cx="50%" cy="18%" r="72%">
            <stop offset="0%" stopColor="#dbe6ec" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#dbe6ec" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect x={0} y={0} width={size.width} height={size.height} fill="url(#civic-sky)" style={{ pointerEvents: 'none' }} />
        <g transform={transform}>
          <g>
            {tiles.map((tile) => {
              // The river and bridges are drawn as one continuous shape on top;
              // their tiles are plain ground underneath.
              const terrain = tile.terrain === 'water' || tile.terrain === 'bridge' ? 'grass' : tile.terrain;
              return (
                <polygon
                  key={`tile-${tile.x}-${tile.y}`}
                  className={`tile tile--${terrain}${tile.district === 'green' ? ' alt' : ''}`}
                  points={tilePolygon(tile.x, tile.y)}
                />
              );
            })}
          </g>

          {/* the river: curved banks, shaded channel, quay walls, reeds */}
          {riverLayer}
          <BridgeDetails night={night} />

          {/* flooded low-lying roads */}
          {env.floodedRoadKeys.map((key) => {
            const [fx, fy] = key.split(',').map(Number);
            if (fx === undefined || fy === undefined) return null;
            return (
              <polygon
                key={`flooded-${key}`}
                className="flooded-road"
                points={tilePolygon(fx, fy)}
                fill="#3f97c2"
                opacity={0.5}
                style={{ pointerEvents: 'none' }}
              />
            );
          })}

          {/* sidewalks, lane dashes, crossings, stop lines, manholes and bus stops */}
          {roadLayer}

          {/* roads: damaged + closure + selection, real hit areas; bridges + intersections selectable */}
          <g>
            {CITY.roads.map((road) => {
              const key = roadKeyFor(road.x, road.y);
              const screen = tileToScreen(road.x, road.y);
              const state = roadStates[key];
              const blockedRoad = blocked.has(key);
              const damaged = (state?.health ?? 100) < 70;
              const isBridge = road.terrain === 'bridge';
              const roadSel = selectedRoadKey === key;
              return (
                <g key={`road-${key}`} data-road-key={key} data-bridge={isBridge ? 'true' : 'false'}>
                  {(blockedRoad || damaged) && !env.floodedRoadKeys.includes(key) && (
                    <polygon points={tilePolygon(road.x, road.y)} fill={blockedRoad ? '#3a1414' : '#3a2a14'} opacity={0.55} style={{ pointerEvents: 'none' }} />
                  )}
                  {blockedRoad && !env.floodedRoadKeys.includes(key) && (
                    <g stroke="#f07878" strokeWidth="1.2" style={{ pointerEvents: 'none' }}>
                      <line x1={screen.x - 5} y1={screen.y - 3} x2={screen.x + 5} y2={screen.y + 3} />
                      <line x1={screen.x - 5} y1={screen.y + 3} x2={screen.x + 5} y2={screen.y - 3} />
                    </g>
                  )}
                  {env.floodedRoadKeys.includes(key) && (
                    <polygon
                      points={tilePolygon(road.x, road.y)}
                      fill="none"
                      stroke="#f07878"
                      strokeWidth="1.4"
                      strokeDasharray="3 2"
                      opacity="0.9"
                      style={{ pointerEvents: 'none' }}
                    />
                  )}
                  {roadSel && <polygon points={tilePolygon(road.x, road.y)} fill="none" stroke="#ffd08a" strokeWidth="1.4" style={{ pointerEvents: 'none' }} />}
                  {interactive && onSelectRoad && (
                    <polygon
                      points={tilePolygon(road.x, road.y)}
                      fill="transparent"
                      stroke="none"
                      style={{ pointerEvents: 'all', cursor: 'pointer' }}
                      onClick={(event) => { event.stopPropagation(); onSelectRoad(key); }}
                      aria-label={`Road ${key}${blockedRoad ? ' closed' : ''}${isBridge ? ' bridge' : ''}`}
                    />
                  )}
                </g>
              );
            })}
          </g>

          {/* trees, street lights and live traffic signals */}
          <g style={{ pointerEvents: 'none' }}>
            {vegetationLayer}
            {!compact && CITY_GRAPH.nodes.filter((node) => hashString(`lamp:${node.id}`) % 7 === 0).map((node) => {
              const p = tileToScreen(node.x, node.y);
              return (
                <g key={`lamp-${node.id}`}>
                  <line x1={p.x + 9} y1={p.y + 2} x2={p.x + 9} y2={p.y - 12} stroke="#8fa2aa" strokeWidth="0.8" />
                  <circle cx={p.x + 9} cy={p.y - 12} r={night ? 2.6 : 1.6} fill={night ? '#ffd98a' : '#9fb0b8'} opacity={night ? 0.95 : 0.6} className={night ? 'streetlamp-glow' : ''} />
                </g>
              );
            })}
            {!compact && signalNodes.map((node) => {
              const p = tileToScreen(node.x, node.y);
              const greenX = greenAxisAt(node.id, nowMs) === 'x';
              return (
                <g key={`signal-${node.id}`} transform={`translate(${p.x - 8} ${p.y - 8})`}>
                  <rect x="-2" y="-2" width="4" height="4" rx="1" fill="#101a23" stroke="#8fa2aa" strokeWidth="0.5" />
                  <circle cx={greenX ? -0.6 : 0.6} cy="0" r="1" fill={greenX ? '#69c99a' : '#f07878'} />
                </g>
              );
            })}
          </g>

          {/* intersection nodes (selectable) */}
          {interactive && onSelectRoad && (
            <g>
              {CITY_GRAPH.nodes.map((node: RoadNode) => {
                const screen = tileToScreen(node.x, node.y);
                const key = roadKeyFor(node.x, node.y);
                return <circle key={`node-${node.id}`} cx={screen.x} cy={screen.y} r={1.6} fill="rgba(255,208,138,0.25)" style={{ pointerEvents: 'none' }} data-node-id={node.id} data-node-key={key} />;
              })}
            </g>
          )}

          {/* incident route (fallback preview for selected incident) */}
          {incidentRoutePoints.length > 0 && !selectedVehicle && (
            <polyline points={incidentRoutePoints} fill="none" stroke="#ffd08a" strokeWidth="2.5" strokeDasharray="6 4" opacity={0.85} style={{ pointerEvents: 'none' }} />
          )}
          {/* selected vehicle route line */}
          {vehicleRoutePoints.length > 0 && (
            <polyline points={vehicleRoutePoints} fill="none" stroke="#7bb7e8" strokeWidth="2.5" strokeDasharray="4 3" opacity={0.9} style={{ pointerEvents: 'none' }} />
          )}

          {/* buildings, traffic, citizens and units in isometric depth order */}
          <g>
            {drawables.map((drawable) => (
              <Fragment key={drawable.key}>{drawable.node}</Fragment>
            ))}
          </g>

          {/* incident effects — shared visual model, same as the 3D city */}
          <IncidentVisuals2D
            incidents={incidents}
            floodedRoadKeys={env.floodedRoadKeys}
            nowMs={nowMs}
            windDirection={windDirection}
            night={night}
            responseScenes={responseScenes}
          />

          {/* incidents */}
          <g>
            {incidents.map((incident) => (
              <IncidentMarker key={incident.id} incident={incident} selected={incident.id === selectedId} onSelect={onSelect} interactive={interactive} />
            ))}
          </g>

          {/* focused district highlight — drawn on top so it's clearly visible while active */}
          {focusedDistrict && (
            <g style={{ pointerEvents: 'none' }} data-district-focus={focusedDistrict}>
              {districtTiles.map((tile) => (
                <g key={`district-${tile.x}-${tile.y}`}>
                  <polygon points={tilePolygon(tile.x, tile.y)} fill={districtColor} opacity={0.3} />
                  <polygon points={tilePolygon(tile.x, tile.y)} fill="none" stroke={districtColor} strokeWidth={1.6} opacity={0.95} />
                </g>
              ))}
            </g>
          )}

          {/* weather overlay — sized to computed city bounds, not hardcoded */}
          {wet && !compact && (
            <g className="weather" opacity={0.42} style={{ pointerEvents: 'none' }}>
              {Array.from({ length: env.weather === 'storm' ? 64 : 40 }, (_, index) => {
                const spanX = cityBounds.maxX - cityBounds.minX + 80;
                const spanY = cityBounds.maxY - cityBounds.minY + 80;
                const xpos = cityBounds.minX - 20 + (index * 73) % spanX;
                const ypos = cityBounds.minY - 20 + (index * 47) % spanY;
                return (
                  <line
                    key={`rain-${index}`}
                    className="rain-streak"
                    x1={xpos} y1={ypos} x2={xpos - 5} y2={ypos + 14}
                    stroke="#9fc6dd" strokeWidth="1.2"
                    style={{ animationDelay: `${(index % 9) * 130}ms` }}
                  />
                );
              })}
            </g>
          )}
          {env.visibility === 'foggy' && (
            <ellipse cx={(cityBounds.minX + cityBounds.maxX) / 2} cy={(cityBounds.minY + cityBounds.maxY) / 2} rx={620} ry={220} fill="#b9c9d2" opacity={0.1} style={{ pointerEvents: 'none' }} />
          )}
          {detail && (
            <ellipse
              cx={(cityBounds.minX + cityBounds.maxX) / 2}
              cy={(cityBounds.minY + cityBounds.maxY) / 2}
              rx={560}
              ry={230}
              fill="url(#civic-haze)"
              style={{ pointerEvents: 'none' }}
            />
          )}
          {timeOfDay === 'evening' && (
            <rect
              x={cityBounds.minX - 40} y={cityBounds.minY - 40}
              width={cityBounds.maxX - cityBounds.minX + 80}
              height={cityBounds.maxY - cityBounds.minY + 80}
              fill="#e8a56a"
              opacity="0.07"
              style={{ pointerEvents: 'none' }}
            />
          )}
        </g>
      </svg>
      {interactive && !compact && (
        <div className="map-hint">Drag to rotate · scroll to zoom · click to select</div>
      )}
      {interactive && !compact && (
        <div className="map-controls" role="group" aria-label="Camera controls" data-tutorial="mapcontrols">
          {onToggleViewMode && (
            <button className="map-control" aria-label="Toggle 2D or 3D city" title="Toggle 2D / 3D" onClick={onToggleViewMode} style={{ fontWeight: 800, fontSize: 12 }}>
              {viewMode === '2d' ? '3D' : '2D'}
            </button>
          )}
          <button className="map-control" aria-label="Switch to square top-down city" title="Square map" onClick={() => setFlatMap(true)} style={{ fontWeight: 800, fontSize: 12 }}>□</button>
          <button className="map-control" aria-label="Fit entire city" title="Fit the whole city in view" onClick={fitCity}>⤢</button>
          <button className="map-control" aria-label="Fill panel width" title="Fill the panel width" onClick={fillWidth} style={{ fontWeight: 800, fontSize: 10 }}>↔</button>
          <button className="map-control" aria-label="Reset camera and clear focus" title="Reset view to home and clear district / incident / unit focus" onClick={resetCamera}>⟲</button>
          <button
            className="map-control"
            aria-label="Rotate city left"
            title="Rotate left 45°"
            onClick={() => setRotation((value) => (value - 45 + 360) % 360)}
            style={{ fontWeight: 800, fontSize: 12 }}
          >
            ↺
          </button>
          <button
            className="map-control"
            aria-label="Rotate city right"
            title="Rotate right 45°"
            onClick={() => setRotation((value) => (value + 45) % 360)}
            style={{ fontWeight: 800, fontSize: 12 }}
          >
            ↻
          </button>
          <button className="map-control" aria-label="Zoom in" title="Zoom in" onClick={zoomIn}>+</button>
          <button className="map-control" aria-label="Zoom out" title="Zoom out" onClick={zoomOut}>−</button>
        </div>
      )}
    </div>
  );
};

export { MAP_ORIGIN_X, MAP_ORIGIN_Y };
