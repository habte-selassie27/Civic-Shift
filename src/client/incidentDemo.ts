/** In-memory visual state for the first ten incidents, applied to the active renderer only. */

import type { GameView, ViewIncident } from '../shared/api';
import type { EnvironmentView } from '../shared/world/environment';
import { CITY } from '../shared/city';
import { roadKeyFor } from '../shared/world/road-graph';
import {
  visualSpecByNumber,
  type IncidentVisualSpec,
} from '../shared/world/incidentVisuals';

export type IncidentDemo = {
  readonly incident: ViewIncident;
  readonly environment: EnvironmentView;
  readonly roadStates: Record<string, { health: number; blocked: boolean }>;
  readonly cycleId: string;
  readonly weather: string;
  readonly hour: number;
  readonly focus: { readonly x: number; readonly y: number };
  readonly spec: IncidentVisualSpec;
};

const syntheticIncident = (spec: IncidentVisualSpec): ViewIncident => ({
  id: spec.id,
  title: spec.title,
  summary: spec.summary,
  description: spec.description,
  severity: spec.severity,
  category: spec.category,
  district: spec.district,
  tile: spec.tile,
  resource: spec.resource,
  demand: spec.demand,
  partialThreshold: spec.partialThreshold,
  consequence: spec.consequence,
  accessibleLabel: spec.title,
  requires: null,
  committed: 0,
  landedCapacity: 0,
  enRouteCapacity: 0,
  remainingCapacity: spec.demand,
});

/** Low roads near Riverside Lane get a concentrated flood footprint. */
const floodedLaneKeys = (): string[] => {
  const protectedKeys = new Set(['1,3', '1,2', '1,4', '0,3', '2,3']);
  return CITY.roads
    .filter((road) => road.terrain !== 'bridge')
    .filter((road) => Math.abs(road.x - 1) + Math.abs(road.y - 3) <= 4)
    .filter((road) => !protectedKeys.has(roadKeyFor(road.x, road.y)))
    .sort((a, b) => Math.abs(a.x - 1) - Math.abs(b.x - 1) || Math.abs(a.y - 3) - Math.abs(b.y - 3))
    .slice(0, 10)
    .map((road) => roadKeyFor(road.x, road.y));
};

/** Build a local incident state without touching server-authoritative state. */
export const buildIncidentDemo = (
  view: GameView,
  previewNumber: number | null,
): IncidentDemo | null => {
  if (previewNumber === null) return null;
  const spec = visualSpecByNumber(previewNumber);
  if (!spec) return null;

  const existing = view.incidents.find((incident) => incident.id === spec.id);
  const incident: ViewIncident = existing
    ? {
        ...existing,
        tile: spec.tile,
        category: spec.category,
        district: spec.district,
        severity: spec.severity,
        committed: 0,
        landedCapacity: 0,
        enRouteCapacity: 0,
        remainingCapacity: existing.demand,
      }
    : syntheticIncident(spec);

  // Keep the city's real weather and time of day. A preview adds the incident,
  // it does not turn a daylight city into a dark storm night.
  const isFloodLane = spec.kind === 'flood-lane';
  const floodedRoadKeys = isFloodLane ? floodedLaneKeys() : [];
  const environment: EnvironmentView = {
    ...view.environment,
    ...(isFloodLane
      ? { waterLevel: 84, waterStage: 'flooding' as const, floodedRoadKeys }
      : {}),
  };

  const roadStates: Record<string, { health: number; blocked: boolean }> = { ...view.roadStates };
  for (const key of [...spec.blockedRoadKeys, ...floodedRoadKeys]) {
    roadStates[key] = { ...(roadStates[key] ?? { health: 100, blocked: false }), blocked: true };
  }

  return {
    incident,
    environment,
    roadStates,
    cycleId: `${view.cycleId}-incident-${previewNumber}-demo`,
    weather: view.environment.weather,
    hour: view.environment.hour,
    focus: spec.focus,
    spec,
  };
};

/**
 * QA-only: a previewed incident stays in the live world after the preview is
 * closed. It is never added to production state — this is a display projection
 * derived from the shared visual model, cleared on QA reset.
 */
export const pinnedIncidentFor = (
  view: GameView | null,
  previewNumber: number | null,
  qa: boolean,
): ViewIncident | null =>
  qa && view && previewNumber !== null
    ? buildIncidentDemo(view, previewNumber)?.incident ?? null
    : null;

/** One incident list shared by the renderer and the incident audio lifecycle. */
export const incidentsForDisplay = (
  view: GameView | null,
  demo: IncidentDemo | null,
  pinned: ViewIncident | null,
): readonly ViewIncident[] => {
  if (!view) return [];
  if (demo) return [demo.incident];
  if (!pinned || view.incidents.some((incident) => incident.id === pinned.id)) {
    return view.incidents;
  }
  return [...view.incidents, pinned];
};

/** The map's incidents: fixed ones leave the map once the server marks them complete. */
export const unfixedIncidents = (
  view: GameView,
  incidents: readonly ViewIncident[],
): readonly ViewIncident[] => {
  const fixed = new Set(view.missions.filter((mission) => mission.completed).map((mission) => mission.incidentId));
  return incidents.filter((incident) => !fixed.has(incident.id));
};
