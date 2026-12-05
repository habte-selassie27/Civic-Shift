import { SEVERITY_WEIGHT } from './constants';
import { DAILY_ACTION_POINTS } from './types';
import { UTC_DAY_MS, startOfUtcDay } from './daily';
import { seasonIdFor } from './season';
import { MAX_PLAYER_HISTORY } from './types';
import type {
  OutcomeGrade,
  PlayerHistoryEntry,
  PlayerRecord,
  Severity,
} from './types';

/** Transparent, integer-only scoring. Failed and rejected actions earn nothing. */
export const pointsForOutcome = (
  grade: OutcomeGrade,
  severity: Severity,
  directiveMatched: boolean,
): number => {
  if (grade === 'unresolved') return 0;
  const severityBonus = SEVERITY_WEIGHT[severity] * (grade === 'full' ? 2 : 1);
  const directiveBonus = directiveMatched ? (grade === 'full' ? 3 : 2) : 0;
  return (grade === 'full' ? 14 : 8) + severityBonus + directiveBonus;
};

export const computeStreak = (
  lastCompletedCycle: string | null,
  cycleId: string,
  currentStreak = 0,
): { readonly streak: number; readonly completed: number } => {
  if (lastCompletedCycle === null) return { streak: 1, completed: 1 };
  const previous = startOfUtcDay(lastCompletedCycle);
  const current = startOfUtcDay(cycleId);
  if (!Number.isFinite(previous) || !Number.isFinite(current)) {
    return { streak: 1, completed: 1 };
  }
  const delta = current - previous;
  if (delta === 0) return { streak: currentStreak, completed: 0 };
  if (delta === UTC_DAY_MS) return { streak: currentStreak + 1, completed: 1 };
  return { streak: 1, completed: 1 };
};

export const advanceStreak = (
  player: PlayerRecord,
  cycleId: string,
): PlayerRecord => {
  if (player.lastCompletedCycle === cycleId) return player;
  const computed = computeStreak(player.lastCompletedCycle, cycleId, player.streak);
  let streak = computed.streak;
  const completed = computed.completed;
  // Streak shield: once per season, missing exactly one day does not break the streak.
  const season = seasonIdFor(cycleId);
  let shieldUsedSeason = player.shieldUsedSeason ?? null;
  const gap = player.lastCompletedCycle ? startOfUtcDay(cycleId) - startOfUtcDay(player.lastCompletedCycle) : 0;
  if (gap === 2 * UTC_DAY_MS && player.streak > 0 && shieldUsedSeason !== season) {
    streak = player.streak + 1;
    shieldUsedSeason = season;
  }
  const next: PlayerRecord = {
    ...player,
    shieldUsedSeason,
    streak,
    bestStreak: Math.max(player.bestStreak, streak),
    completed: player.completed + completed,
    lastCompletedCycle: cycleId,
  };
  const achievements = new Set(next.achievements);
  if (next.completed >= 1) achievements.add('first-shift');
  if (next.streak >= 7) achievements.add('week-guardian');
  next.achievements = [...achievements].sort();
  return next;
};

export const awardPlayer = (
  player: PlayerRecord,
  points: number,
  cycleId: string,
  entry: PlayerHistoryEntry,
): PlayerRecord => {
  const advanced = advanceStreak(player, cycleId);
  const next: PlayerRecord = {
    ...advanced,
    score: advanced.score + points,
    history: [entry, ...advanced.history].slice(0, MAX_PLAYER_HISTORY),
  };
  if (next.score >= 50) {
    next.achievements = [...new Set([...next.achievements, 'responder'])].sort();
  }
  return next;
};

export const newPlayer = (playerKey: string, username: string): PlayerRecord => ({
  playerKey,
  username,
  score: 0,
  dailyScore: 0,
  dailyResolved: 0,
  dailyResponseMs: 0,
  cycleIdForShift: null,
  shiftStartedAt: null,
  streak: 0,
  bestStreak: 0,
  completed: 0,
  lastCompletedCycle: null,
  actionPoints: DAILY_ACTION_POINTS,
  lastActionCycle: null,
  roleToolCycle: null,
  flairAwarded: false,
  xp: 0,
  role: 'Responder',
  history: [],
  achievements: [],
});
