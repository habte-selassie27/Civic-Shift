/**
 * Weekly seasons and divisions. A season is one UTC week (Monday to Sunday).
 * Season points = each day's final city score + that day's Daily Rush score.
 *
 * Divisions move on fixed, published point targets rather than percentiles,
 * so the rules are the same in a small or a huge community and every player
 * can see exactly what they need. A player's season is closed lazily, the
 * next time they score: nobody misses a result for being away on Monday,
 * and an inactive player drops at most one division.
 */
import { startOfUtcDay, UTC_DAY_MS } from './daily';
import type { PlayerRecord } from './types';

export type DivisionId = 'bronze' | 'silver' | 'gold' | 'commander';
export type SeasonOutcome = 'promoted' | 'stayed' | 'demoted';

export type SeasonRecord = {
  readonly seasonId: string;
  readonly points: number;
  readonly division: DivisionId;
  readonly outcome: SeasonOutcome;
  readonly next: DivisionId;
};

export const DIVISIONS: readonly {
  readonly id: DivisionId;
  readonly name: string;
  readonly emoji: string;
  /** Season points to move up (null: top division). */
  readonly promoteAt: number | null;
  /** Season points needed to stay (null: cannot drop). */
  readonly keepAt: number | null;
}[] = [
  { id: 'bronze', name: 'Bronze', emoji: '🥉', promoteAt: 100, keepAt: null },
  { id: 'silver', name: 'Silver', emoji: '🥈', promoteAt: 250, keepAt: 40 },
  { id: 'gold', name: 'Gold', emoji: '🥇', promoteAt: 500, keepAt: 120 },
  { id: 'commander', name: 'Commander', emoji: '🎖️', promoteAt: null, keepAt: 250 },
];

const ORDER: readonly DivisionId[] = DIVISIONS.map((division) => division.id);
export const divisionById = (id: DivisionId) => DIVISIONS.find((division) => division.id === id)!;
export const isDivisionId = (value: unknown): value is DivisionId => ORDER.includes(value as DivisionId);

/** The season (the Monday that starts the UTC week) a day belongs to. */
export const seasonIdFor = (cycleId: string): string => {
  const day = startOfUtcDay(cycleId);
  const weekday = (new Date(day).getUTCDay() + 6) % 7; // Monday = 0
  return new Date(day - weekday * UTC_DAY_MS).toISOString().slice(0, 10);
};

/** When a season ends (the next Monday, 00:00 UTC). */
export const seasonEndsAt = (seasonId: string): string =>
  new Date(startOfUtcDay(seasonId) + 7 * UTC_DAY_MS).toISOString();

/** Promotion, demotion or staying, from a finished season's points. */
export const seasonOutcome = (division: DivisionId, points: number): { readonly outcome: SeasonOutcome; readonly next: DivisionId } => {
  const info = divisionById(division);
  const index = ORDER.indexOf(division);
  if (info.promoteAt !== null && points >= info.promoteAt) return { outcome: 'promoted', next: ORDER[index + 1]! };
  if (info.keepAt !== null && points < info.keepAt) return { outcome: 'demoted', next: ORDER[index - 1]! };
  return { outcome: 'stayed', next: division };
};

/** A player's division and points as of a season, closing any finished one (read-only). */
export const seasonStateFor = (
  player: Pick<PlayerRecord, 'division' | 'seasonId' | 'seasonPoints'>,
  seasonId: string,
): { readonly division: DivisionId; readonly points: number; readonly pending: SeasonRecord | null } => {
  const division = player.division ?? 'bronze';
  if (!player.seasonId || player.seasonId === seasonId) {
    return { division, points: player.seasonId === seasonId ? (player.seasonPoints ?? 0) : 0, pending: null };
  }
  const points = player.seasonPoints ?? 0;
  const { outcome, next } = seasonOutcome(division, points);
  return { division: next, points: 0, pending: { seasonId: player.seasonId, points, division, outcome, next } };
};

/** Close the player's finished season (if any) and move them into `seasonId`. */
export const rollSeason = (player: PlayerRecord, seasonId: string): PlayerRecord => {
  const state = seasonStateFor(player, seasonId);
  if (player.seasonId === seasonId) return player;
  const achievements = new Set(player.achievements);
  if (state.pending?.outcome === 'promoted') achievements.add('season-promoted');
  if (state.division === 'commander') achievements.add('season-commander');
  return {
    ...player,
    division: state.division,
    seasonId,
    seasonPoints: 0,
    seasonHistory: state.pending ? [state.pending, ...(player.seasonHistory ?? [])].slice(0, 12) : (player.seasonHistory ?? []),
    achievements: [...achievements].sort(),
  };
};

/** Add a day's points to the player's season. */
export const addSeasonPoints = (player: PlayerRecord, cycleId: string, points: number): PlayerRecord => {
  const rolled = rollSeason(player, seasonIdFor(cycleId));
  return { ...rolled, seasonPoints: (rolled.seasonPoints ?? 0) + Math.max(0, points) };
};
