/**
 * Vehicle dispatch + consequence simulation (Phases D & E).
 *
 * Pure, deterministic. `dispatchVehicle` validates + creates a dispatch
 * operation on authoritative state; `settleVehicles` advances the timeline
 * (travel → arriving → working → returning → available) and applies world
 * consequences exactly once, in event-time order.
 */

import type { IncidentCategory, Mission, ScenarioDefinition, Severity, TownState, UnitType, Vehicle } from '../types';
import { missionUnitType } from '../types';
import { CITY } from '../city';
import { findPath, nearestRoadNode, nodeIdFor, type RoadGraph, type GridPoint } from './road-graph';
import { CITY_GRAPH } from './road-graph';
import { effectiveBlockedRoadKeys } from './environment';
import { WORK_DURATION_MS, vehiclePoseAt } from './vehicles';
import { scoreArrival, scoreWork } from '../liveScore';

/**
 * Response pacing. Every crew sent to an incident works FULL_FIX_MS on scene
 * and fixes as many units of the demand as it carries. Send enough units
 * together and the incident is fully fixed two minutes after they arrive;
 * send too few and it waits for the next crew.
 */
export const FULL_FIX_MS = 120_000;

/** Required unit type for an incident. */
export const requiredUnitFor = (category: IncidentCategory): UnitType => missionUnitType(category);

/** Friendly name for a vehicle type. */
export const vehicleTypeLabel = (type: UnitType): string =>
  type === 'engineer' ? 'Engineering unit'
    : type === 'medical' ? 'Medical unit'
      : type === 'supply' ? 'Supply unit'
        : 'Rescue unit';

export type DispatchError =
  | 'UNIT_NOT_FOUND'
  | 'UNIT_UNAVAILABLE'
  | 'UNIT_INCOMPATIBLE'
  | 'NO_ROUTE'
  | 'INVALID_TARGET'
  | 'MISSION_NOT_FOUND';

export type DispatchValidation =
  | { readonly ok: true; readonly vehicle: Vehicle; readonly route: readonly string[]; readonly targetNodeId: string; readonly routeDistance: number }
  | { readonly ok: false; readonly error: DispatchError; readonly message: string };

export const DISPATCH_ERROR_MESSAGES: Record<DispatchError, string> = {
  UNIT_NOT_FOUND: 'That unit does not exist.',
  UNIT_UNAVAILABLE: 'No available unit of that type. The selected unit is already dispatched, returning, or disabled.',
  UNIT_INCOMPATIBLE: 'That unit is not compatible with this incident.',
  NO_ROUTE: 'No valid road route exists — a road or bridge is blocked. Clear the closure or choose another target.',
  INVALID_TARGET: 'That destination is not a valid reachable location.',
  MISSION_NOT_FOUND: 'That mission does not exist.',
};

export type DispatchRequest = {
  readonly vehicleId: string;
  readonly missionId: string | null;
  readonly incidentId: string | null;
  readonly targetNodeId?: string | undefined;
  readonly targetKey?: string | undefined;
  readonly destination?: GridPoint | undefined;
  readonly requiredType?: UnitType | undefined;
  readonly action?: string | undefined;
  readonly doctrine?: string | undefined;
  readonly operationId: string;
  readonly ownerKey: string;
  readonly nowMs: number;
  /** Work units this vehicle carries; sets its share of the on-scene work. */
  readonly units?: number | undefined;
};

/** Closures, damage AND flood water that is actually above road level. */
const blockedSet = (town: TownState, nowMs: number): Set<string> =>
  effectiveBlockedRoadKeys(town, nowMs);

const incidentTile = (town: TownState, scenario: ScenarioDefinition, incidentId: string | null): GridPoint | null => {
  if (!incidentId) return null;
  const incident =
    scenario.incidents.find((i) => i.id === incidentId) ??
    town.extraIncidents.find((i) => i.id === incidentId);
  return incident ? { x: incident.tile.x, y: incident.tile.y } : null;
};

/** Validate unit + route WITHOUT mutating. Used by engine + UI preview. */
export const validateDispatchVehicle = (
  town: TownState,
  scenario: ScenarioDefinition,
  request: DispatchRequest,
  graph: RoadGraph = CITY_GRAPH,
): DispatchValidation => {
  const vehicle = town.vehicles.find((v) => v.id === request.vehicleId);
  if (!vehicle) return { ok: false, error: 'UNIT_NOT_FOUND', message: DISPATCH_ERROR_MESSAGES.UNIT_NOT_FOUND };
  if (vehicle.health <= 0 || vehicle.status === 'disabled') {
    return { ok: false, error: 'UNIT_UNAVAILABLE', message: `${vehicle.name} is disabled and cannot be dispatched.` };
  }
  if (!vehicle.available || vehicle.status !== 'available' && vehicle.status !== 'idle') {
    return { ok: false, error: 'UNIT_UNAVAILABLE', message: `${vehicle.name} is not available (status: ${vehicle.status}). Choose another unit.` };
  }
  if (request.requiredType !== undefined && vehicle.type !== request.requiredType) {
    return {
      ok: false,
      error: 'UNIT_INCOMPATIBLE',
      message: `${vehicle.name} is a ${vehicleTypeLabel(vehicle.type)}; this incident requires a ${vehicleTypeLabel(request.requiredType)}.`,
    };
  }

  const blocked = blockedSet(town, request.nowMs);

  // Resolve target node.
  let targetNodeId: string | undefined = request.targetNodeId;
  if (targetNodeId === undefined) {
    const tile =
      request.destination ??
      incidentTile(town, scenario, request.incidentId) ??
      null;
    if (tile) {
      // Infrastructure repair can target a blocked tile; route to nearest reachable node.
      const exact = nodeIdFor(tile.x, tile.y);
      const exactNode = graph.nodes.find((n) => n.id === exact);
      if (exactNode && (!blocked.has(exactNode.roadKey) || request.action === 'repair-road' || request.action === 'repair')) {
        targetNodeId = exactNode.id;
      } else {
        targetNodeId = nearestRoadNode(graph, tile, blocked)?.id;
      }
    }
  }
  if (targetNodeId === undefined || !graph.nodes.find((n) => n.id === targetNodeId)) {
    return { ok: false, error: 'INVALID_TARGET', message: DISPATCH_ERROR_MESSAGES.INVALID_TARGET };
  }

  const startNodeId = vehicle.currentNodeId;
  if (startNodeId === null || !graph.nodes.find((n) => n.id === startNodeId)) {
    return { ok: false, error: 'INVALID_TARGET', message: `${vehicle.name} is not on a valid road.` };
  }

  // Route: honour closures + blocked bridges; allow final leg onto a damaged target for repair.
  const allowBlockedGoal = request.action === 'repair-road' || request.action === 'repair';
  const path = findPath(graph, startNodeId, targetNodeId, blocked, { allowBlockedGoal });
  if (!path.ok) {
    return { ok: false, error: 'NO_ROUTE', message: DISPATCH_ERROR_MESSAGES.NO_ROUTE };
  }

  return { ok: true, vehicle, route: path.nodeIds, targetNodeId, routeDistance: path.distance };
};

/** Create a dispatch operation on authoritative state (mutates a cloned town). */
export const applyDispatchVehicle = (
  town: TownState,
  scenario: ScenarioDefinition,
  request: DispatchRequest,
  graph: RoadGraph = CITY_GRAPH,
): DispatchValidation => {
  const validation = validateDispatchVehicle(town, scenario, request, graph);
  if (!validation.ok) return validation;
  const { vehicle, route, targetNodeId, routeDistance } = validation;

  const speed = vehicle.speed > 0 ? vehicle.speed : 3;
  const travelDurationMs = Math.max(600, Math.round((routeDistance / speed) * 1000));
  const units = Math.max(1, request.units ?? vehicle.units);
  // Incident work is paced to the two-minute full fix; standalone road and
  // building jobs keep their short fixed durations.
  const workDurationMs = incidentTile(town, scenario, request.incidentId) !== null
    ? FULL_FIX_MS
    : WORK_DURATION_MS[vehicle.type];
  const startedAtIso = new Date(request.nowMs).toISOString();
  const targetTile = incidentTile(town, scenario, request.incidentId);
  const destNode = graph.nodes.find((n) => n.id === targetNodeId);
  const destination: GridPoint | null = request.destination ?? targetTile ?? (destNode ? { x: destNode.x, y: destNode.y } : null);

  const idx = town.vehicles.findIndex((v) => v.id === vehicle.id);
  const updated: Vehicle = {
    ...vehicle,
    units,
    status: 'dispatched',
    available: false,
    phase: 'outbound',
    assignedMission: request.missionId,
    incidentId: request.incidentId,
    operationId: request.operationId,
    doctrine: request.doctrine ?? null,
    action: request.action ?? null,
    targetKey: request.targetKey ?? null,
    route,
    destinationNodeId: targetNodeId,
    destination,
    departedAt: startedAtIso,
    travelDurationMs,
    workStartedAt: null,
    workDurationMs,
    completedAt: null,
    currentNodeId: vehicle.currentNodeId,
    ownerKey: vehicle.ownerKey === 'municipal' ? request.ownerKey : vehicle.ownerKey,
  };
  town.vehicles[idx] = updated;

  // Mark mission in-progress + objective "deploy" when a real unit is assigned.
  if (request.missionId) {
    const mission = town.missions.find((m) => m.id === request.missionId);
    if (mission) {
      mission.operationId = request.operationId;
      if (mission.stage === 'locate') mission.stage = 'deploy';
      if (mission.stage === 'deploy') mission.stage = 'stabilize';
      if (mission.condition === 'damaged') mission.condition = 'worksite';
      mission.inProgress = true;
      completeObjective(mission, 0);
      completeObjective(mission, 1);
      addContributor(mission, request.ownerKey);
    }
  }
  return validation;
};

/** Cancel an assignment while travelling (returns toward home). */
export const cancelDispatchVehicle = (
  town: TownState,
  vehicleId: string,
  nowMs: number,
  graph: RoadGraph = CITY_GRAPH,
): { readonly ok: boolean; readonly message: string } => {
  const idx = town.vehicles.findIndex((v) => v.id === vehicleId);
  const vehicle = town.vehicles[idx];
  if (!vehicle) return { ok: false, message: DISPATCH_ERROR_MESSAGES.UNIT_NOT_FOUND };
  if (vehicle.status === 'working') return { ok: false, message: `${vehicle.name} has already started work and cannot be cancelled.` };
  if (vehicle.phase === 'none' && vehicle.available) return { ok: false, message: `${vehicle.name} is not on assignment.` };

  // Route back home from current node; if no route, become available in place.
  const currentNode = vehicle.currentNodeId;
  const home = vehicle.homeNodeId;
  const blocked = blockedSet(town, nowMs);
  let route: readonly string[] = [];
  let travelMs = 0;
  if (currentNode && home && currentNode !== home) {
    const path = findPath(graph, currentNode, home, blocked);
    if (path.ok) {
      route = path.nodeIds;
      travelMs = Math.max(400, Math.round((path.distance / vehicle.speed) * 1000));
    }
  }
  town.vehicles[idx] = {
    ...vehicle,
    status: 'returning',
    phase: 'returning',
    available: false,
    assignedMission: null,
    incidentId: null,
    operationId: null,
    action: null,
    targetKey: null,
    destinationNodeId: home,
    route,
    departedAt: new Date(nowMs).toISOString(),
    travelDurationMs: travelMs,
    workStartedAt: null,
    workDurationMs: 0,
  };
  return { ok: true, message: `${vehicle.name} cancelled; returning to station.` };
};

// ---------- Consequences ----------

const SEVERITY_ORDER: readonly Severity[] = ['critical', 'high', 'moderate', 'low'];
const reduceSeverity = (sev: Severity | undefined): Severity => {
  if (!sev) return 'low';
  const idx = SEVERITY_ORDER.indexOf(sev);
  if (idx === -1) return 'low';
  return SEVERITY_ORDER[Math.min(SEVERITY_ORDER.length - 1, idx + 1)]!;
};

const completeObjective = (mission: Mission, index: number): void => {
  const objective = mission.objectives[index];
  if (objective) objective.completed = true;
};

const addContributor = (mission: Mission, playerKey: string): void => {
  if (!mission.contributors.includes(playerKey)) mission.contributors.push(playerKey);
};

const restoreRoad = (town: TownState, roadKey: string): void => {
  const state = town.roadStates[roadKey] ?? { health: 70, blocked: false };
  state.health = 100;
  state.blocked = false;
  town.roadStates[roadKey] = state;
  town.roadClosures = town.roadClosures.filter((key) => key !== roadKey);
};

const clampMetric = (value: number): number => Math.max(0, Math.min(100, value));

const reduceCivilians = (town: TownState, district: string, amount: number): void => {
  const civilians = town.civilianState[district];
  if (!civilians) return;
  const moved = Math.min(civilians.atRisk, amount);
  town.civilianState[district] = {
    ...civilians,
    atRisk: civilians.atRisk - moved,
    safety: clampMetric(civilians.safety + 3),
  };
};

const RESCUE_CATEGORIES: readonly IncidentCategory[] = ['flood', 'fire', 'medical', 'shelter'];

/** Apply consequences of a vehicle finishing its work. Applied exactly once. */
export const applyVehicleWork = (
  town: TownState,
  scenario: ScenarioDefinition,
  vehicle: Vehicle,
  atMs: number,
): void => {
  // Road repair operation (targets a road key, not necessarily an incident).
  if (vehicle.action === 'repair-road' && vehicle.targetKey) {
    restoreRoad(town, vehicle.targetKey);
  }

  // Building repair / fortification.
  if ((vehicle.action === 'repair-building' || vehicle.action === 'fortify') && vehicle.targetKey) {
    const buildingId = vehicle.targetKey;
    const current = town.buildingStates[buildingId] ?? { health: 70, condition: 'damaged' as const, surveyed: false };
    town.buildingStates[buildingId] = {
      ...current,
      health: clampMetric(current.health + 25),
      condition: 'restored',
      surveyed: true,
    };
  }

  const incidentId = vehicle.incidentId;
  if (!incidentId) return;
  const incident =
    scenario.incidents.find((i) => i.id === incidentId) ??
    town.extraIncidents.find((i) => i.id === incidentId);
  const mission = town.missions.find((m) => m.id === vehicle.assignedMission) ?? town.missions.find((m) => m.incidentId === incidentId);
  if (!mission) return;

  const effort = Math.max(1, vehicle.units);
  const action = vehicle.action ?? 'rescue';
  const progressBefore = mission.workUnits + mission.repairUnits;
  const wasCompleted = mission.completed;

  // Mission progression.
  mission.workUnits += effort;
  if (mission.stage === 'stabilize' || mission.stage === 'deploy') mission.stage = 'stabilize';
  completeObjective(mission, 2);
  addContributor(mission, vehicle.ownerKey);
  mission.operationId = vehicle.operationId ?? mission.operationId ?? null;

  const required = incident ? incident.demand : mission.workUnits + mission.repairUnits;

  // Visible repair work for infrastructure incidents (objective, not extra capacity).
  if (incident && (incident.category === 'infrastructure' || action === 'repair' || action === 'repair-road')) {
    completeObjective(mission, 3);
  }

  // World consequences.
  if (incident) {
    if (RESCUE_CATEGORIES.includes(incident.category)) {
      reduceCivilians(town, incident.district, effort * 2);
      town.metrics.wellbeing = clampMetric(town.metrics.wellbeing + 1);
    }
    if (incident.category === 'infrastructure') {
      town.metrics.infrastructure = clampMetric(town.metrics.infrastructure + 1);
      // A damaged road / bridge at the incident tile becomes repaired + connected.
      const key = `${incident.tile.x},${incident.tile.y}`;
      if (town.roadClosures.includes(key) || town.roadStates[key] !== undefined || incidentOnRoad(incident.tile.x, incident.tile.y)) {
        restoreRoad(town, key);
      }
    }
    if (incident.category === 'power') {
      town.metrics.power = clampMetric(town.metrics.power + 1);
      restoreUtilityBuildings(town, incident.tile.x, incident.tile.y, 'power');
    }
    if (incident.category === 'water') {
      town.metrics.water = clampMetric(town.metrics.water + 1);
      restoreUtilityBuildings(town, incident.tile.x, incident.tile.y, 'water');
    }
    if (action === 'restore') {
      town.metrics.power = clampMetric(town.metrics.power + 1);
      town.metrics.water = clampMetric(town.metrics.water + 1);
      restoreUtilityBuildings(town, incident.tile.x, incident.tile.y, 'power');
    }
    if (action === 'fortify') {
      const key = `${incident.tile.x},${incident.tile.y}`;
      const current = town.buildingStates[`b-${incident.tile.x}-${incident.tile.y}`];
      if (current) town.buildingStates[`b-${incident.tile.x}-${incident.tile.y}`] = { ...current, condition: 'restored' };
      void key;
    }
  }

  // Fortification reduces future incident vulnerability (tracked via building health).
  // (Rendering reflects `condition`.)

  // Completion check.
  if (mission.workUnits + mission.repairUnits >= required) {
    mission.completed = true;
    mission.condition = 'restored';
    mission.inProgress = false;
    if (mission.stage !== 'repair') mission.stage = 'stabilize';
    completeObjective(mission, mission.objectives.length - 1);
  } else {
    mission.condition = 'worksite';
  }

  // Incident severity reduces as real work lands.
  const runtime = mission.runtimeSeverity ?? incident?.severity;
  mission.runtimeSeverity = reduceSeverity(runtime);

  // Live credit for the crew's owner, confirmed here on the server timeline.
  if (incident) {
    scoreWork(town, vehicle.ownerKey, incident, mission, progressBefore, wasCompleted, vehicle.operationId ?? `${vehicle.id}@${atMs}`, atMs);
  }

};

const incidentOnRoad = (x: number, y: number): boolean =>
  CITY.roads.some((r) => r.x === x && r.y === y);

const restoreUtilityBuildings = (town: TownState, x: number, y: number, _kind: 'power' | 'water'): void => {
  const id = `b-${x}-${y}`;
  const current = town.buildingStates[id];
  if (current) town.buildingStates[id] = { ...current, condition: 'restored', health: clampMetric(current.health + 20) };
};

// ---------- Timeline settlement ----------

const routeHome = (
  town: TownState,
  graph: RoadGraph,
  vehicle: Vehicle,
  nowMs: number,
): { readonly route: readonly string[]; readonly ms: number } => {
  const home = vehicle.homeNodeId;
  const current = vehicle.currentNodeId;
  if (!current || !home || current === home) return { route: [], ms: 0 };
  const blocked = blockedSet(town, nowMs);
  const path = findPath(graph, current, home, blocked);
  if (!path.ok) return { route: [], ms: 0 };
  return { route: path.nodeIds, ms: Math.max(400, Math.round((path.distance / vehicle.speed) * 1000)) };
};

/**
 * Advance every vehicle to `nowMs`. Deterministic + idempotent. World
 * consequences are applied exactly once per vehicle work-completion (phase
 * transitions guarantee it); return routes are computed AFTER consequences so
 * a just-repaired road/bridge can be used on the way home. Safe on read + on
 * mutation; calling twice with the same `nowMs` is a no-op.
 */
const routeIsValid = (route: readonly string[], blocked: ReadonlySet<string>, graph: RoadGraph): boolean => {
  if (route.length === 0) return true;
  const nodes = route.map((id) => graph.nodes.find((n) => n.id === id));
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (!node) return false;
    // blocked nodes: only allowed as final goal (e.g. damaged target for repair)
    if (blocked.has(node.roadKey) && i !== nodes.length - 1) return false;
    if (i > 0) {
      const prev = nodes[i - 1]!;
      if (!prev.edges.includes(node.id)) return false;
    }
  }
  return true;
};

const roadClosureKeys = (town: TownState, nowMs: number): Set<string> => blockedSet(town, nowMs);

export const settleVehicles = (
  town: TownState,
  scenario: ScenarioDefinition,
  nowMs: number,
  graph: RoadGraph = CITY_GRAPH,
): void => {
  if (!town.vehicles || town.vehicles.length === 0) return;

  for (let i = 0; i < town.vehicles.length; i += 1) {
    const vehicle = town.vehicles[i]!;
    if (vehicle.phase === 'none') continue;

    const departedMs = vehicle.departedAt ? Date.parse(vehicle.departedAt) : nowMs;

    // ---- Returning home ----
    if (vehicle.phase === 'returning') {
      const travelEnd = departedMs + vehicle.travelDurationMs;
      if (nowMs >= travelEnd) {
        const home = vehicle.homeNodeId;
        const homeNode = graph.nodes.find((n) => n.id === home);
        town.vehicles[i] = {
          ...vehicle,
          phase: 'none',
          status: 'available',
          available: true,
          assignedMission: null,
          incidentId: null,
          operationId: null,
          action: null,
          targetKey: null,
          route: [],
          departedAt: null,
          travelDurationMs: 0,
          workStartedAt: null,
          workDurationMs: 0,
          currentNodeId: home ?? vehicle.currentNodeId,
          position: homeNode ? { x: homeNode.x, y: homeNode.y } : vehicle.position,
          completedAt: new Date(travelEnd).toISOString(),
        };
      }
      continue;
    }

    // ---- Working at destination ----
    if (vehicle.phase === 'working') {
      const workStartMs = vehicle.workStartedAt ? Date.parse(vehicle.workStartedAt) : departedMs;
      const workEndMs = workStartMs + vehicle.workDurationMs;
      if (nowMs < workEndMs) continue; // still working

      // Work completes exactly once; apply consequences, then start return.
      applyVehicleWork(town, scenario, vehicle, workEndMs);
      const back = routeHome(town, graph, vehicle, nowMs);
      const returnEnd = workEndMs + back.ms;
      const home = vehicle.homeNodeId;
      const returning: Vehicle = {
        ...vehicle,
        phase: 'returning',
        status: 'returning',
        route: back.route,
        destinationNodeId: home,
        departedAt: new Date(workEndMs).toISOString(),
        travelDurationMs: back.ms,
        workStartedAt: null,
        workDurationMs: 0,
      };
      if (nowMs >= returnEnd) {
        const homeNode = graph.nodes.find((n) => n.id === home);
        town.vehicles[i] = {
          ...returning,
          phase: 'none',
          status: 'available',
          available: true,
          assignedMission: null,
          incidentId: null,
          operationId: null,
          action: null,
          targetKey: null,
          route: [],
          departedAt: null,
          travelDurationMs: 0,
          currentNodeId: home ?? vehicle.currentNodeId,
          position: homeNode ? { x: homeNode.x, y: homeNode.y } : vehicle.position,
          completedAt: new Date(returnEnd).toISOString(),
        };
      } else {
        town.vehicles[i] = returning;
      }
      continue;
    }

    // ---- Outbound travel ----
    if (vehicle.phase === 'outbound') {
      const effectiveTravelMs = vehicle.travelDurationMs;
      const effectiveDepartedMs = departedMs;
      const blocked = roadClosureKeys(town, nowMs);

      // Redirect if a road/bridge on the remaining route was closed mid-travel;
      // if no route remains, hold position — never arrive on a blocked route.
      if (!routeIsValid(vehicle.route, blocked, graph)) {
        const poseNode = vehiclePoseAt(vehicle, nowMs, graph).currentNodeId;
        const currentNode = poseNode ?? vehicle.currentNodeId ?? '';
        const reroute = findPath(graph, currentNode, vehicle.destinationNodeId ?? '', blocked, { allowBlockedGoal: true });
        if (reroute.ok) {
          const newDuration = Math.max(400, Math.round((reroute.distance / vehicle.speed) * 1000));
          town.vehicles[i] = { ...vehicle, status: 'traveling', route: reroute.nodeIds, currentNodeId: currentNode, departedAt: new Date(nowMs).toISOString(), travelDurationMs: newDuration };
          continue;
        }
        // no route: hold; do not complete work on an invalid route
        town.vehicles[i] = { ...vehicle, status: 'traveling', currentNodeId: poseNode ?? vehicle.currentNodeId };
        continue;
      }

      const travelEnd = effectiveDepartedMs + effectiveTravelMs;
      if (nowMs < travelEnd) {
        const poseNode = vehiclePoseAt(vehicle, nowMs, graph).currentNodeId;
        town.vehicles[i] = { ...vehicle, status: 'traveling', currentNodeId: poseNode ?? vehicle.currentNodeId };
        continue;
      }
      // Arrived. Enter working phase; consequences fire when work ends.
      if (vehicle.incidentId) {
        const arrivedAt =
          scenario.incidents.find((item) => item.id === vehicle.incidentId)
          ?? town.extraIncidents.find((item) => item.id === vehicle.incidentId);
        if (arrivedAt) {
          const mission = town.missions.find((item) => item.incidentId === arrivedAt.id);
          scoreArrival(town, vehicle.ownerKey, arrivedAt, mission, travelEnd);
        }
      }
      const destNode = graph.nodes.find((n) => n.id === vehicle.destinationNodeId);
      const arrivedPosition: GridPoint = destNode ? { x: destNode.x, y: destNode.y } : (vehicle.destination ?? vehicle.position);
      const workStartMs = travelEnd;
      const workEndMs = workStartMs + vehicle.workDurationMs;
      const working: Vehicle = {
        ...vehicle,
        phase: 'working',
        status: 'working',
        currentNodeId: vehicle.destinationNodeId,
        position: arrivedPosition,
        workStartedAt: new Date(workStartMs).toISOString(),
        route: vehicle.route,
      };
      if (vehicle.workDurationMs <= 0) {
        // No work time: complete immediately at arrival.
        applyVehicleWork(town, scenario, working, workStartMs);
        const back = routeHome(town, graph, working, nowMs);
        const home = vehicle.homeNodeId;
        const returnEnd = workStartMs + back.ms;
        const returning: Vehicle = {
          ...working,
          phase: 'returning',
          status: 'returning',
          route: back.route,
          destinationNodeId: home,
          departedAt: new Date(workStartMs).toISOString(),
          travelDurationMs: back.ms,
          workStartedAt: null,
          workDurationMs: 0,
        };
        if (nowMs >= returnEnd) {
          const homeNode = graph.nodes.find((n) => n.id === home);
          town.vehicles[i] = { ...returning, phase: 'none', status: 'available', available: true, route: [], departedAt: null, travelDurationMs: 0, currentNodeId: home ?? working.currentNodeId, position: homeNode ? { x: homeNode.x, y: homeNode.y } : arrivedPosition, completedAt: new Date(returnEnd).toISOString() };
        } else {
          town.vehicles[i] = returning;
        }
      } else if (nowMs >= workEndMs) {
        // Big time jump: run working branch inline for correctness.
        applyVehicleWork(town, scenario, working, workEndMs);
        const back = routeHome(town, graph, working, nowMs);
        const home = vehicle.homeNodeId;
        const returnEnd = workEndMs + back.ms;
        const returning: Vehicle = { ...working, phase: 'returning', status: 'returning', route: back.route, destinationNodeId: home, departedAt: new Date(workEndMs).toISOString(), travelDurationMs: back.ms, workStartedAt: null, workDurationMs: 0 };
        if (nowMs >= returnEnd) {
          const homeNode = graph.nodes.find((n) => n.id === home);
          town.vehicles[i] = { ...returning, phase: 'none', status: 'available', available: true, route: [], departedAt: null, travelDurationMs: 0, currentNodeId: home ?? working.currentNodeId, position: homeNode ? { x: homeNode.x, y: homeNode.y } : arrivedPosition, completedAt: new Date(returnEnd).toISOString() };
        } else {
          town.vehicles[i] = returning;
        }
      } else {
        town.vehicles[i] = working;
      }
    }
  }
};
