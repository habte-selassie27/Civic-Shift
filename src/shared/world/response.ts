/**
 * Derived response choreography.
 *
 * The server owns mission and vehicle state; this module turns it into a small
 * deterministic scene description that both renderers interpolate. Timing
 * comes from the real vehicle timeline (departure, travel, work window), so
 * every client sees the same crews arrive and the same hazard shrink at the
 * same moment. No consequential state is created here.
 */

import type { IncidentCategory, Mission, UnitType, Vehicle } from '../types';
import { missionUnitType } from '../types';
import { CITY_GRAPH, findPath, nearestRoadNode, nodeById, type GridPoint, type RoadGraph } from './road-graph';
import { createFleet } from './vehicles';
import { FULL_FIX_MS } from './dispatch';

export type ResponsePhase =
  | 'idle'
  | 'inspect'
  | 'enroute'
  | 'staged'
  | 'clearing'
  | 'pumping'
  | 'repairing'
  | 'verifying'
  | 'resolved';

/** How the on-scene work looks. Every incident kind maps to one. */
export type ResponseTemplate =
  | 'fire'
  | 'flood'
  | 'structural'
  | 'medical'
  | 'power'
  | 'water'
  | 'traffic'
  | 'supply'
  | 'generic';

/** Kinds whose response differs from their category's default scene. */
const TEMPLATE_BY_KIND: Readonly<Record<string, ResponseTemplate>> = {
  // Surface water that crews hold back and pump, rather than a broken pipe.
  'reservoir-overflow': 'flood',
  'thunderstorm-front': 'flood',
  'heavy-rain-warning': 'flood',
  // Vehicles and cargo blocking a road: towed and swept clear.
  'intersection-crash': 'traffic',
  'stranded-delivery-van': 'traffic',
  'fuel-tanker-leak': 'traffic',
  'rail-freight-derailment': 'traffic',
  'evacuation-route-blocked': 'traffic',
  'dense-fog-bank': 'traffic',
  'cargo-spill-at-depot': 'traffic',
  // Collapses and storm damage: shored up and rebuilt.
  'temporary-shelter-collapse': 'structural',
  'warehouse-roof-collapse': 'structural',
  hailstorm: 'structural',
  'ice-storm': 'structural',
  'high-wind-event': 'structural',
  // People who need care rather than goods.
  heatwave: 'medical',
  'nursing-home-evacuation': 'medical',
  'school-lockdown': 'medical',
  // People who need goods handed out.
  'shelter-overflow': 'supply',
  'displaced-families-arrival': 'supply',
  'night-cold-exposure': 'supply',
};

const TEMPLATE_BY_CATEGORY: Readonly<Record<IncidentCategory, ResponseTemplate>> = {
  fire: 'fire',
  flood: 'flood',
  infrastructure: 'structural',
  medical: 'medical',
  shelter: 'medical',
  power: 'power',
  comms: 'power',
  water: 'water',
  weather: 'flood',
  supply: 'supply',
};

export const responseTemplateFor = (category: IncidentCategory, kind?: string): ResponseTemplate =>
  (kind !== undefined ? TEMPLATE_BY_KIND[kind] : undefined) ?? TEMPLATE_BY_CATEGORY[category] ?? 'generic';

/** One vehicle's crew at an incident. */
export type ResponseCrew = {
  readonly vehicleId: string;
  readonly unitType: UnitType;
  /** Road tile the vehicle parks on (last node of its route). */
  readonly parkedAt: GridPoint;
  readonly state: 'enroute' | 'working' | 'done';
  /** 0–1 along the outbound route. */
  readonly travelProgress: number;
  /** 0–1 through this vehicle's on-scene work window. */
  readonly workFraction: number;
  /** Milliseconds since the vehicle arrived (0 while en route). */
  readonly onSceneMs: number;
  readonly arrivalMs: number;
  readonly workEndMs: number;
  readonly units: number;
};

export type ResponseScene = {
  readonly incidentId: string;
  readonly tile: { readonly x: number; readonly y: number };
  readonly template: ResponseTemplate;
  readonly phase: ResponsePhase;
  /** Progress inside the current phase, 0–1. */
  readonly progress: number;
  /** How much of the incident is fixed, 0–1. Rises smoothly while crews work. */
  readonly fix: number;
  /** How much of the hazard is still visible, 0–1 (1 − fix). */
  readonly hazard: number;
  readonly crews: readonly ResponseCrew[];
  /** Work units on scene or en route, against the incident's demand. */
  readonly committedUnits: number;
  readonly demand: number;
  /** Milliseconds until the first crew arrives, when one is en route. */
  readonly etaMs: number | null;
  /** Milliseconds until fully fixed, when enough units are committed. */
  readonly remainingMs: number | null;
  /** Overall response progress, 0–1 (same as `fix`). */
  readonly overall: number;
  readonly vehicleProgress: number;
  readonly crewProgress: number;
  readonly waterProgress: number;
  readonly barrierProgress: number;
  readonly repairProgress: number;
  /** Local demo choreography, never authoritative. */
  readonly demo: boolean;
};

export type ResponseIncident = {
  readonly id: string;
  readonly tile: { readonly x: number; readonly y: number };
  readonly category: IncidentCategory;
  readonly demand: number;
  /** Visual incident kind, when known; refines the response scene. */
  readonly kind?: string | undefined;
};

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

/** Time a crew takes to walk from its vehicle to the work spot. */
export const CREW_WALK_MS = 4000;

const parkedTile = (vehicle: Vehicle, graph: RoadGraph): GridPoint => {
  const last = vehicle.route[vehicle.route.length - 1];
  const node = last ? nodeById(graph, last) : undefined;
  if (node) return { x: node.x, y: node.y };
  return vehicle.destination ?? vehicle.position;
};

/**
 * Where a vehicle is in its incident timeline at `nowMs`. Derived from the
 * stored timestamps, so a client slightly ahead of the server's last settle
 * still sees the crew arrive and start work on time.
 */
const crewFor = (vehicle: Vehicle, nowMs: number, graph: RoadGraph): ResponseCrew | null => {
  if (vehicle.phase !== 'outbound' && vehicle.phase !== 'working') return null;
  const departed = vehicle.departedAt ? Date.parse(vehicle.departedAt) : nowMs;
  const arrivalMs = vehicle.phase === 'working' && vehicle.workStartedAt
    ? Date.parse(vehicle.workStartedAt)
    : departed + vehicle.travelDurationMs;
  const workEndMs = arrivalMs + vehicle.workDurationMs;
  const arrived = nowMs >= arrivalMs;
  const travelProgress = arrived ? 1 : clamp01((nowMs - departed) / Math.max(1, vehicle.travelDurationMs));
  const workFraction = arrived ? clamp01((nowMs - arrivalMs) / Math.max(1, vehicle.workDurationMs)) : 0;
  return {
    vehicleId: vehicle.id,
    unitType: vehicle.type,
    parkedAt: parkedTile(vehicle, graph),
    state: !arrived ? 'enroute' : workFraction >= 1 ? 'done' : 'working',
    travelProgress,
    workFraction,
    onSceneMs: arrived ? nowMs - arrivalMs : 0,
    arrivalMs,
    workEndMs,
    units: Math.max(1, vehicle.units),
  };
};

const sceneFromCrews = (
  incident: ResponseIncident,
  mission: Mission | undefined,
  crews: readonly ResponseCrew[],
  landedUnits: number,
  nowMs: number,
  demo: boolean,
): ResponseScene => {
  const demand = Math.max(1, incident.demand);
  const template = responseTemplateFor(incident.category, incident.kind);
  const completed = mission?.completed === true;
  // Units already landed on the server plus the in-flight share of every crew
  // still on its work window. A crew whose window the client has passed but the
  // server has not yet settled counts fully; it is not yet in `landedUnits`.
  const inFlight = crews.reduce((sum, crew) => sum + crew.units * crew.workFraction, 0);
  const fix = completed ? 1 : clamp01((landedUnits + inFlight) / demand);
  const committedUnits = landedUnits + crews.reduce((sum, crew) => sum + crew.units, 0);

  const enroute = crews.filter((crew) => crew.state === 'enroute');
  const working = crews.filter((crew) => crew.state === 'working');
  const etaMs = enroute.length > 0 ? Math.max(0, Math.min(...enroute.map((c) => c.arrivalMs)) - nowMs) : null;
  const remainingMs = !completed && committedUnits >= demand && crews.length > 0
    ? Math.max(0, Math.max(...crews.map((c) => c.workEndMs)) - nowMs)
    : null;

  let phase: ResponsePhase = 'idle';
  let progress = 0;
  if (completed || fix >= 1) {
    phase = 'resolved';
    progress = 1;
  } else if (working.length > 0) {
    const firstOnScene = Math.max(...working.map((c) => c.onSceneMs));
    if (firstOnScene < CREW_WALK_MS) {
      phase = 'staged';
      progress = clamp01(firstOnScene / CREW_WALK_MS);
    } else if (fix > 0.9) {
      phase = 'verifying';
      progress = clamp01((fix - 0.9) / 0.1);
    } else {
      phase = template === 'flood' ? 'pumping' : template === 'fire' || template === 'traffic' ? 'clearing' : 'repairing';
      progress = fix;
    }
  } else if (enroute.length > 0) {
    phase = 'enroute';
    progress = Math.max(...enroute.map((c) => c.travelProgress));
  } else if (mission && mission.stage === 'locate') {
    phase = 'inspect';
  } else if (fix > 0) {
    // Partial work landed and nobody is on scene: the site waits for more units.
    phase = 'repairing';
    progress = fix;
  }

  const onScene = crews.filter((c) => c.state !== 'enroute');
  const crewProgress = onScene.length > 0 ? clamp01(Math.max(...onScene.map((c) => c.onSceneMs)) / CREW_WALK_MS) : 0;
  return {
    incidentId: incident.id,
    tile: incident.tile,
    template,
    phase,
    progress,
    fix,
    hazard: 1 - fix,
    crews,
    committedUnits,
    demand,
    etaMs,
    remainingMs,
    overall: fix,
    vehicleProgress: enroute.length > 0 ? Math.max(...enroute.map((c) => c.travelProgress)) : onScene.length > 0 ? 1 : 0,
    crewProgress,
    waterProgress: fix,
    barrierProgress: clamp01(crewProgress + fix),
    repairProgress: fix,
    demo,
  };
};

/** Derive the visual response for a live incident from authoritative state. */
export const responseSceneFor = (
  incident: ResponseIncident,
  mission: Mission | undefined,
  vehicles: readonly Vehicle[],
  nowMs: number,
  graph: RoadGraph = CITY_GRAPH,
): ResponseScene => {
  const crews = vehicles
    .filter((v) => v.incidentId === incident.id)
    .map((v) => crewFor(v, nowMs, graph))
    .filter((c): c is ResponseCrew => c !== null);
  const landed = mission ? mission.workUnits + mission.repairUnits : 0;
  return sceneFromCrews(incident, mission, crews, landed, nowMs, false);
};

/** Shortest and longest drive in the preview, so it starts quickly but still reads as a drive. */
const DEMO_TRAVEL_MIN_MS = 6000;
const DEMO_TRAVEL_MAX_MS = 14000;
const DEMO_SECOND_UNIT_DELAY_MS = 2500;
/** How long the preview holds the fixed scene before replaying. */
export const DEMO_RESOLVED_HOLD_MS = 10000;

export type DemoResponse = {
  readonly scene: ResponseScene;
  /** Synthetic vehicles for the renderer; never sent to the server. */
  readonly vehicles: readonly Vehicle[];
  /** Length of one full preview loop. */
  readonly cycleMs: number;
};

/**
 * Local preview: two real fleet vehicles drive the real road graph to the
 * incident and together carry its full demand, so the fix takes the same two
 * minutes as in the live game. Loops after a short hold on the fixed scene.
 */
export const demoResponseFor = (
  incident: ResponseIncident,
  startedAtMs: number,
  nowMs: number,
  graph: RoadGraph = CITY_GRAPH,
): DemoResponse => {
  const demand = Math.max(1, incident.demand);
  const type = missionUnitType(incident.category);
  const fleet = createFleet(graph).filter((v) => v.type === type).slice(0, 2);
  const target = nearestRoadNode(graph, incident.tile);
  const shares = [Math.ceil(demand / 2), Math.floor(demand / 2)].filter((u) => u > 0);

  const planned = fleet.slice(0, shares.length).map((vehicle, index) => {
    const path = target && vehicle.currentNodeId ? findPath(graph, vehicle.currentNodeId, target.id) : null;
    const route = path && path.ok ? path.nodeIds : target ? [target.id] : [];
    const distance = path && path.ok ? path.distance : 0;
    const travelDurationMs = Math.min(
      DEMO_TRAVEL_MAX_MS,
      Math.max(DEMO_TRAVEL_MIN_MS, Math.round((distance / vehicle.speed) * 1000)),
    );
    const units = shares[index] ?? 1;
    return {
      vehicle,
      route,
      units,
      delay: index * DEMO_SECOND_UNIT_DELAY_MS,
      travelDurationMs,
      workDurationMs: FULL_FIX_MS,
    };
  });

  const finish = planned.reduce((max, p) => Math.max(max, p.delay + p.travelDurationMs + p.workDurationMs), 0);
  const cycleMs = Math.max(FULL_FIX_MS, finish) + DEMO_RESOLVED_HOLD_MS;
  const elapsed = ((nowMs - startedAtMs) % cycleMs + cycleMs) % cycleMs;
  const loopStart = nowMs - elapsed;

  const vehicles: Vehicle[] = planned.map((p) => ({
    ...p.vehicle,
    phase: 'outbound',
    status: 'dispatched',
    available: false,
    incidentId: incident.id,
    route: p.route,
    destinationNodeId: target?.id ?? null,
    destination: incident.tile,
    departedAt: new Date(loopStart + p.delay).toISOString(),
    travelDurationMs: p.travelDurationMs,
    workDurationMs: p.workDurationMs,
    units: p.units,
  }));

  const crews = vehicles
    .map((v) => crewFor(v, nowMs, graph))
    .filter((c): c is ResponseCrew => c !== null);
  const scene = sceneFromCrews(incident, undefined, crews, 0, nowMs, true);
  return { scene, vehicles, cycleMs };
};

const clock = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

/** One-line status for labels and the HUD, e.g. "Crews fixing · 45% · 1:05 left". */
export const responseStatusText = (scene: ResponseScene): string | null => {
  const percent = `${Math.round(scene.fix * 100)}%`;
  switch (scene.phase) {
    case 'idle':
    case 'inspect':
      return null;
    case 'resolved':
      return 'Fixed · crews standing down';
    case 'enroute':
      return scene.etaMs === null ? 'Crew en route' : `Crew en route · arriving ${clock(scene.etaMs)}`;
    case 'staged':
      return 'Crew on scene · setting up';
    default: {
      if (scene.remainingMs !== null) return `Crews fixing · ${percent} · ${clock(scene.remainingMs)} left`;
      const missing = Math.max(0, scene.demand - scene.committedUnits);
      return missing > 0
        ? `Crews fixing · ${percent} · send ${missing} more unit${missing === 1 ? '' : 's'}`
        : `Crews fixing · ${percent}`;
    }
  }
};
