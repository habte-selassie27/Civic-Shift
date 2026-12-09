/**
 * The end-of-shift summary: one spoiler-free line per fact, plus a grid of
 * today's incidents. The client shows it on the result card and the server
 * posts the same text as the player's comment, built from server state so a
 * client can never post a score it did not earn.
 */
import type { GameView } from './api';
import { crewById } from './crews';
import { divisionById } from './season';
import { DAILY_ACTION_POINTS } from './types';

/** Full shift budget, used to tell "out of actions" from "never played". */
/** True when every unfinished incident needs a resource you have no share (or pool) left of. */
const shareUsedUp = (view: GameView): boolean => {
  const pool = view.pool;
  if (!pool) return false;
  const open = view.missions.filter((mission) => !mission.completed);
  if (open.length === 0) return false;
  return open.every((mission) => {
    const resource = view.incidents.find((incident) => incident.id === mission.incidentId)?.resource;
    if (!resource) return false;
    return pool.spentByMe[resource] >= pool.share[resource] || view.resources[resource] <= 0;
  });
};

export const shiftDone = (view: GameView): boolean => {
  if (view.rush || view.unlimitedActions || !view.player.signedIn) return false;
  if (view.status !== 'open') return false;
  const allFixed = view.missions.length > 0 && view.missions.every((mission) => mission.completed);
  if (view.player.actionPoints <= 0) return true;
  if (shareUsedUp(view)) return true;
  // Everything fixed also ends the shift, but only for someone who took part.
  const played = (view.player.dailyScore ?? 0) > 0 || view.player.actionPoints < DAILY_ACTION_POINTS;
  return allFixed && played;
};

/** One square per incident: fixed, worked on, or still waiting. */
export const cityGrid = (view: GameView): string =>
  view.missions
    .map((mission) => (mission.completed ? '🟩' : mission.workUnits + mission.repairUnits > 0 || mission.stage !== 'locate' ? '🟨' : '⬛'))
    .join('');

export type ShiftSummary = {
  readonly fixed: number;
  readonly total: number;
  readonly points: number;
  readonly rank: number | null;
  readonly streak: number;
  readonly crew: string | null;
  readonly division: string | null;
  readonly grid: string;
};

export const shiftSummaryFor = (view: GameView): ShiftSummary => {
  const crew = view.crews?.mine ? crewById(view.crews.mine) : null;
  const division = view.season ? divisionById(view.season.division) : null;
  return {
    fixed: view.missions.filter((mission) => mission.completed).length,
    total: view.missions.length,
    points: view.player.dailyScore ?? 0,
    rank: view.myRank ?? null,
    streak: view.player.streak,
    crew: crew ? `${crew.emoji} ${crew.name}` : null,
    division: division ? `${division.emoji} ${division.name}` : null,
    grid: cityGrid(view),
  };
};

/** Markdown for a Reddit comment (also used for the share sheet). */
export const shareTextFor = (view: GameView): string => {
  const s = shiftSummaryFor(view);
  const me = [
    `${s.points} pts`,
    s.rank !== null ? `rank #${s.rank}` : null,
    s.streak > 0 ? `🔥 ${s.streak}-day streak` : null,
  ].filter(Boolean).join(' · ');
  const team = [s.crew, s.division].filter(Boolean).join(' · ');
  return [
    `**CIVIC SHIFT · Day ${view.dayNumber} · ${view.scenario.title}**`,
    '',
    `${s.grid}  ${s.fixed}/${s.total} fixed citywide`,
    '',
    `My shift: ${me}${team ? `  \n${team}` : ''}`,
  ].join('\n');
};
