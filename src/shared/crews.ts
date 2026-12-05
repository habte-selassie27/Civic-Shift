/**
 * Crews: four departments competing on the same city. Pure rules shared by
 * the server (which enforces them) and the client (which explains them).
 *
 * - Players pick a crew; balancing keeps any crew from running away with the
 *   community: a crew is closed while it has CREW_BALANCE_SLACK or more
 *   active members than the smallest crew.
 * - A player may switch once per day, and only before scoring that day, so
 *   points can never be carried to the winning side.
 * - A crew's score is the sum of its members' points for the day.
 */
import { startOfUtcDay, UTC_DAY_MS } from './daily';
import type { PlayerRecord } from './types';

export type CrewId = 'fire' | 'grid' | 'water' | 'rescue';

export const CREWS: readonly { readonly id: CrewId; readonly name: string; readonly emoji: string; readonly color: string; readonly motto: string }[] = [
  { id: 'fire', name: 'Fire Crew', emoji: '🔥', color: '#f07850', motto: 'First in, last out.' },
  { id: 'grid', name: 'Grid Crew', emoji: '⚡', color: '#f2c94c', motto: 'Keep the lights on.' },
  { id: 'water', name: 'Water Crew', emoji: '💧', color: '#5ab4f0', motto: 'Hold back the river.' },
  { id: 'rescue', name: 'Rescue Crew', emoji: '🚑', color: '#69c99a', motto: 'Nobody left behind.' },
];

export const CREW_IDS: readonly CrewId[] = CREWS.map((crew) => crew.id);
export const crewById = (id: CrewId) => CREWS.find((crew) => crew.id === id)!;
export const isCrewId = (value: unknown): value is CrewId => CREW_IDS.includes(value as CrewId);

/** A crew closes while it leads the smallest crew by this many active members. */
export const CREW_BALANCE_SLACK = 3;
/** Members who played (or joined) within this many days count for balancing. */
export const ACTIVE_DAYS = 7;

export type CrewMember = Pick<PlayerRecord, 'playerKey' | 'crew' | 'crewJoinedCycle' | 'lastActionCycle'>;

const isActive = (member: CrewMember, cycleId: string): boolean => {
  const today = startOfUtcDay(cycleId);
  const last = Math.max(
    member.lastActionCycle ? startOfUtcDay(member.lastActionCycle) : -Infinity,
    member.crewJoinedCycle ? startOfUtcDay(member.crewJoinedCycle) : -Infinity,
  );
  return Number.isFinite(last) && today - last < ACTIVE_DAYS * UTC_DAY_MS;
};

/** Active members per crew (the player asking is left out, so switching is fair). */
export const activeCrewSizes = (
  members: readonly CrewMember[],
  cycleId: string,
  exceptKey?: string,
): Record<CrewId, number> => {
  const sizes: Record<CrewId, number> = { fire: 0, grid: 0, water: 0, rescue: 0 };
  for (const member of members) {
    if (!member.crew || member.playerKey === exceptKey || !isActive(member, cycleId)) continue;
    sizes[member.crew] += 1;
  }
  return sizes;
};

/** Crews a new member may join right now. */
export const openCrews = (sizes: Record<CrewId, number>): Record<CrewId, boolean> => {
  const smallest = Math.min(...CREW_IDS.map((id) => sizes[id]));
  const open = {} as Record<CrewId, boolean>;
  for (const id of CREW_IDS) open[id] = sizes[id] - smallest < CREW_BALANCE_SLACK;
  return open;
};

/** The crew "Join the crew that needs you" picks: smallest, ties broken by a stable hash. */
export const suggestedCrew = (sizes: Record<CrewId, number>, playerKey: string): CrewId => {
  const smallest = Math.min(...CREW_IDS.map((id) => sizes[id]));
  const candidates = CREW_IDS.filter((id) => sizes[id] === smallest);
  let hash = 0;
  for (const char of playerKey) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return candidates[hash % candidates.length]!;
};

export type CrewJoinError = 'CREW_FULL' | 'CREW_LOCKED';

/** Why this player may not join that crew now, or null. */
export const checkCrewJoin = (input: {
  readonly crew: CrewId;
  readonly current: CrewId | null;
  readonly changedToday: boolean;
  readonly scoredToday: boolean;
  readonly sizes: Record<CrewId, number>;
}): CrewJoinError | null => {
  if (input.current === input.crew) return null;
  if (input.current !== null && (input.changedToday || input.scoredToday)) return 'CREW_LOCKED';
  if (!openCrews(input.sizes)[input.crew]) return 'CREW_FULL';
  return null;
};

/** Sum of points per crew from a points-by-player map. */
export const crewTotals = (
  points: ReadonlyMap<string, number>,
  crewOf: (playerKey: string) => CrewId | null,
): Record<CrewId, number> => {
  const totals: Record<CrewId, number> = { fire: 0, grid: 0, water: 0, rescue: 0 };
  for (const [playerKey, value] of points) {
    const crew = crewOf(playerKey);
    if (crew) totals[crew] += value;
  }
  return totals;
};

/** The day's winning crew: highest total, ties go to nobody. */
export const crewWinner = (totals: Record<CrewId, number>): CrewId | null => {
  const best = Math.max(...CREW_IDS.map((id) => totals[id]));
  if (best <= 0) return null;
  const leaders = CREW_IDS.filter((id) => totals[id] === best);
  return leaders.length === 1 ? leaders[0]! : null;
};
