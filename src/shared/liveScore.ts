/**
 * Live, server-authoritative scoring. Points are awarded the moment a crew
 * does something real on the server (arrives, lands work, finishes a fix),
 * never for clicking. Every event id is derived from what happened, so a
 * replayed request or a second settle pass can never pay twice.
 */
import type { IncidentDefinition, Mission, PlayerHistoryEntry, ResourceType, ScoreEventKind, TownState } from './types';

export const LIVE_POINTS = {
  /** The first crew that actually reaches an open incident. */
  firstOnScene: 5,
  /** Per unit of work that counted toward the fix (overflow earns nothing). */
  perWorkUnit: 3,
  /** The crew whose work completes the fix. */
  fixed: 5,
  /** A High or Critical incident fixed before it hardened. */
  beforeEscalation: 10,
  /** Deducted per unit a player sends beyond what the incident still needs. */
  overcommitPerUnit: 3,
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

/**
 * A player sent crews an incident no longer needed. Only the units beyond
 * the incident's outstanding need are charged, only to the player who sent
 * them, and only once per action (the key is the action's idempotency key).
 * The solo Daily Rush is exempt: there the waste only costs your own pool.
 */
export const scoreOvercommit = (
  town: TownState,
  playerKey: string,
  incident: IncidentDefinition,
  excessUnits: number,
  actionKey: string,
  atMs: number,
): void => {
  if (!playerKey || excessUnits <= 0 || town.cycle.status !== 'open' || town.rush) return;
  const id = `${town.cycle.id}:${incident.id}:overcommit:${actionKey}`;
  if (town.scoreEvents.some((event) => event.id === id)) return;
  town.scoreEvents.push({
    id,
    cycleId: town.cycle.id,
    playerKey,
    incidentId: incident.id,
    incidentTitle: incident.title,
    kind: 'overcommit',
    points: -excessUnits * LIVE_POINTS.overcommitPerUnit,
    at: new Date(atMs).toISOString(),
  });
  if (town.scoreEvents.length > MAX_SCORE_EVENTS) town.scoreEvents = town.scoreEvents.slice(-MAX_SCORE_EVENTS);
};

/** Today's live total per player. */
export const liveScoresFor = (town: TownState): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const event of town.scoreEvents) {
    if (event.cycleId !== town.cycle.id) continue;
    totals.set(event.playerKey, (totals.get(event.playerKey) ?? 0) + event.points);
  }
  // Penalties can wipe out a day's credit but never push it below zero.
  for (const [key, total] of totals) if (total < 0) totals.set(key, 0);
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

/**
 * Today's accepted actions for one player, one row per incident, built from
 * the server's live score events and contributions. The finalized rows are
 * only written at the daily rollover, so without these the History panel
 * would show nothing for the shift in progress.
 */
export const liveHistoryFor = (
  town: TownState,
  playerKey: string,
  titleFor: (incidentId: string) => string = (id) => id,
): PlayerHistoryEntry[] => {
  if (!playerKey || town.cycle.status !== 'open') return [];
  const cycleId = town.cycle.id;
  const rows = new Map<string, { title: string; resource: ResourceType; points: number; fixed: boolean; at: string }>();
  const row = (incidentId: string, title: string, at: string) => {
    const existing = rows.get(incidentId);
    if (existing) {
      if (at > existing.at) existing.at = at;
      return existing;
    }
    const created = { title, resource: 'team' as ResourceType, points: 0, fixed: false, at };
    rows.set(incidentId, created);
    return created;
  };
  for (const c of town.contributions) {
    if (c.playerKey !== playerKey || c.cycleId !== cycleId) continue;
    row(c.incidentId, titleFor(c.incidentId), c.createdAt).resource = c.resource;
  }
  for (const event of town.scoreEvents) {
    if (event.playerKey !== playerKey || event.cycleId !== cycleId) continue;
    const entry = row(event.incidentId, event.incidentTitle, event.at);
    entry.title = event.incidentTitle;
    entry.points += event.points;
    if (event.kind === 'fixed') entry.fixed = true;
  }
  const missionDone = (incidentId: string) =>
    town.missions.some((m) => m.incidentId === incidentId && m.completed);
  return [...rows.entries()]
    .sort((a, b) => b[1].at.localeCompare(a[1].at))
    .map(([incidentId, entry]) => ({
      cycleId,
      incidentId,
      incidentTitle: entry.title,
      resource: entry.resource,
      grade: entry.fixed || missionDone(incidentId) ? 'full' : 'pending',
      points: entry.points,
    }));
};

/** Feed text for a score event, e.g. "First crew at Warehouse Fire". */
export const scoreEventLabel = (kind: ScoreEventKind, incidentTitle: string): string => {
  switch (kind) {
    case 'first-on-scene': return `First crew at ${incidentTitle}`;
    case 'work': return `Crew work at ${incidentTitle}`;
    case 'fixed': return `Fixed ${incidentTitle}`;
    case 'before-escalation': return `Fixed ${incidentTitle} before it escalated`;
    case 'overcommit': return `Over capacity at ${incidentTitle}`;
  }
};
