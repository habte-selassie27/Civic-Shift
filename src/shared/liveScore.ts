/**
 * Live, server-authoritative scoring. Points are awarded the moment a crew
 * does something real on the server (arrives, lands work, finishes a fix),
 * never for clicking. Every event id is derived from what happened, so a
 * replayed request or a second settle pass can never pay twice.
 */
import type { IncidentDefinition, Mission, ScoreEventKind, TownState } from './types';

export const LIVE_POINTS = {
  /** The first crew that actually reaches an open incident. */
  firstOnScene: 5,
  /** Per unit of work that counted toward the fix (overflow earns nothing). */
  perWorkUnit: 3,
  /** The crew whose work completes the fix. */
  fixed: 5,
  /** A High or Critical incident fixed before it hardened. */
  beforeEscalation: 10,
} as const;

/** Keeps a busy day's events bounded; old ones are already in the totals. */
export const MAX_SCORE_EVENTS = 600;

const award = (
  town: TownState,
  playerKey: string,
  incident: IncidentDefinition,
  kind: ScoreEventKind,
  key: string,
  points: number,
  atMs: number,
): void => {
  if (!playerKey || points <= 0) return;
  const id = `${town.cycle.id}:${incident.id}:${key}`;
  if (town.scoreEvents.some((event) => event.id === id)) return;
  town.scoreEvents.push({
    id,
    cycleId: town.cycle.id,
    playerKey,
    incidentId: incident.id,
    incidentTitle: incident.title,
    kind,
    points,
    at: new Date(atMs).toISOString(),
  });
  if (town.scoreEvents.length > MAX_SCORE_EVENTS) town.scoreEvents = town.scoreEvents.slice(-MAX_SCORE_EVENTS);
};

/** A crew reached an incident. Only the first crew at an open incident scores. */
export const scoreArrival = (
  town: TownState,
  playerKey: string,
  incident: IncidentDefinition,
  mission: Mission | undefined,
  atMs: number,
): void => {
  if (town.cycle.status !== 'open' || !mission || mission.completed) return;
  award(town, playerKey, incident, 'first-on-scene', 'first', LIVE_POINTS.firstOnScene, atMs);
};

/**
 * Work landed. Call with the mission's progress before and after the work:
 * only units that moved the incident toward its demand score, and the crew
 * that crosses the line gets the fix (and the early-fix bonus).
 */
export const scoreWork = (
  town: TownState,
  playerKey: string,
  incident: IncidentDefinition,
  mission: Mission,
  progressBefore: number,
  wasCompleted: boolean,
  workKey: string,
  atMs: number,
): void => {
  if (town.cycle.status !== 'open' || wasCompleted) return;
  const progressAfter = mission.workUnits + mission.repairUnits;
  const counted = Math.max(0, Math.min(progressAfter, incident.demand) - Math.min(progressBefore, incident.demand));
  award(town, playerKey, incident, 'work', `work:${workKey}`, counted * LIVE_POINTS.perWorkUnit, atMs);
  if (!mission.completed) return;
  award(town, playerKey, incident, 'fixed', 'fixed', LIVE_POINTS.fixed, atMs);
  if ((incident.severity === 'high' || incident.severity === 'critical') && (mission.evolution ?? 0) === 0) {
    award(town, playerKey, incident, 'before-escalation', 'early', LIVE_POINTS.beforeEscalation, atMs);
  }
};

/** Today's live total per player. */
export const liveScoresFor = (town: TownState): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const event of town.scoreEvents) {
    if (event.cycleId !== town.cycle.id) continue;
    totals.set(event.playerKey, (totals.get(event.playerKey) ?? 0) + event.points);
  }
  return totals;
};

/** Incidents a player has fixed today (crossed the line on). */
export const liveFixesFor = (town: TownState): Map<string, number> => {
  const fixes = new Map<string, number>();
  for (const event of town.scoreEvents) {
    if (event.cycleId !== town.cycle.id || event.kind !== 'fixed') continue;
    fixes.set(event.playerKey, (fixes.get(event.playerKey) ?? 0) + 1);
  }
  return fixes;
};

/** Feed text for a score event, e.g. "First crew at Warehouse Fire". */
export const scoreEventLabel = (kind: ScoreEventKind, incidentTitle: string): string => {
  switch (kind) {
    case 'first-on-scene': return `First crew at ${incidentTitle}`;
    case 'work': return `Crew work at ${incidentTitle}`;
    case 'fixed': return `Fixed ${incidentTitle}`;
    case 'before-escalation': return `Fixed ${incidentTitle} before it escalated`;
  }
};
