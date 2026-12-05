/**
 * Daily Rush: every player gets a private copy of today's ten incidents (same
 * incidents, fleet, pool and rules as the shared city) and a fixed time
 * window. The server times everything, from its own vehicle timeline, so a
 * faster connection gives no advantage. Results count only what landed
 * inside the window.
 *
 * Ranking: score, then incidents fixed, then time to fix all ten, then
 * fewer pool units used.
 */
import type { RushInfo, RushResult, TownState } from './types';

export const RUSH_DURATION_MS = 30 * 60_000;
/** Private rush towns are kept this long in storage, then expire. */
export const RUSH_TTL_SECONDS = 2 * 24 * 60 * 60;

/** Storage scope of a player's private rush town for a day. */
export const rushScopeFor = (scope: string, cycleId: string, playerKey: string): string =>
  `${scope}|rush|${cycleId}|${playerKey}`;

export const rushInfoFor = (playerKey: string, startMs: number): RushInfo => ({
  playerKey,
  startedAt: new Date(startMs).toISOString(),
  endsAt: new Date(startMs + RUSH_DURATION_MS).toISOString(),
});

/** The player's result so far, from the rush town's server-confirmed events. */
export const rushResultFor = (town: TownState, username: string, nowMs: number): RushResult | null => {
  const rush = town.rush;
  if (!rush) return null;
  const start = Date.parse(rush.startedAt);
  const end = Date.parse(rush.endsAt);
  const inWindow = town.scoreEvents.filter((event) => Date.parse(event.at) <= end);
  const fixes = inWindow.filter((event) => event.kind === 'fixed');
  const total = town.missions.length;
  const allFixed = total > 0 && fixes.length >= total;
  const lastFix = fixes.reduce((latest, event) => Math.max(latest, Date.parse(event.at)), start);
  const used = town.contributions.reduce((sum, item) => sum + (item.poolSpend ?? item.units ?? 1), 0);
  const finished = allFixed || nowMs >= end;
  return {
    playerKey: rush.playerKey,
    username,
    cycleId: town.cycle.id,
    score: inWindow.reduce((sum, event) => sum + event.points, 0),
    fixed: fixes.length,
    used,
    timeMs: allFixed ? lastFix - start : Math.min(nowMs, end) - start,
    finished,
    allFixed,
  };
};

/** Best first: score, incidents fixed, faster clear, fewer units used. */
export const compareRush = (a: RushResult, b: RushResult): number =>
  b.score - a.score
  || b.fixed - a.fixed
  || (a.allFixed && b.allFixed ? a.timeMs - b.timeMs : 0)
  || a.used - b.used
  || a.username.localeCompare(b.username);

export const rankRush = (results: Readonly<Record<string, RushResult>>, cycleId: string): RushResult[] =>
  Object.values(results).filter((result) => result.cycleId === cycleId).sort(compareRush);

export const formatRushTime = (ms: number): string => {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, '0')}s`;
};
