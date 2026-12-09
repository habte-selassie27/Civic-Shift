/**
 * Fair use of the community's shared pool. Pure rules, shared by the server
 * (which enforces them) and the action bar (which explains them), so one
 * player can never drain the day for everyone:
 *
 * 1. Need cap: a dispatch may not send more units than the incident still
 *    needs once landed work and crews already on the way are counted.
 * 2. Fair share, adaptive: the cap only bites when other people are playing.
 *    Alone you may use the whole pool; with two active responders each may
 *    spend half; with three or more, a third (never less than 3 units).
 * 3. Emergency reserve: the last quarter of each resource is held for High
 *    and Critical (or hardened) incidents.
 *
 * Choosing and spending happen in one server transaction with a version
 * check, so there is no window where two players can claim the same unit.
 */
import type { ResourcePool, ResourceType } from './types';

export const RESERVE_FRACTION = 0.25;
export const SHARE_FRACTION = 1 / 3;
export const MIN_SHARE = 3;

export type PoolError = 'INCIDENT_FULLY_COMMITTED' | 'NEED_EXCEEDED' | 'INSUFFICIENT_RESOURCES' | 'POOL_SHARE_USED' | 'RESERVE_PROTECTED';

/** Units of each resource held back for High and Critical incidents. */
export const reserveFor = (start: ResourcePool): ResourcePool => ({
  team: Math.floor(start.team * RESERVE_FRACTION),
  kit: Math.floor(start.kit * RESERVE_FRACTION),
  generator: Math.floor(start.generator * RESERVE_FRACTION),
});

/** Fewest responders the share is split between: three or more get a third each. */
export const FULL_SPLIT = Math.round(1 / SHARE_FRACTION);

/**
 * The most of each resource one player may spend in a day, given how many
 * people (including them) are responding today. Defaults to a busy day.
 */
export const shareFor = (start: ResourcePool, responders: number = FULL_SPLIT): ResourcePool => {
  const fraction = 1 / Math.min(FULL_SPLIT, Math.max(1, Math.floor(responders)));
  const cap = (total: number) => Math.min(total, Math.max(MIN_SHARE, Math.ceil(total * fraction)));
  return { team: cap(start.team), kit: cap(start.kit), generator: cap(start.generator) };
};

export type PoolSpend = {
  readonly resource: ResourceType;
  readonly amount: number;
  /** Units left in the shared pool right now. */
  readonly available: number;
  /** The day's starting pool. */
  readonly start: ResourcePool;
  /** What this player has already spent of this resource today. */
  readonly spentByPlayer: number;
  /** Units the incident still needs, or null when the spend is not a dispatch. */
  readonly outstanding: number | null;
  /** High/Critical or hardened incidents may use the reserve. */
  readonly priority: boolean;
  /** People responding today, this player included (defaults to a busy day). */
  readonly responders?: number | undefined;
};

/** First rule the spend breaks, or null when it is fair. */
export const checkPoolSpend = (spend: PoolSpend): PoolError | null => {
  if (spend.outstanding !== null) {
    if (spend.outstanding <= 0) return 'INCIDENT_FULLY_COMMITTED';
    if (spend.amount > spend.outstanding) return 'NEED_EXCEEDED';
  }
  if (spend.available < spend.amount) return 'INSUFFICIENT_RESOURCES';
  if (spend.spentByPlayer + spend.amount > shareFor(spend.start, spend.responders)[spend.resource]) return 'POOL_SHARE_USED';
  if (!spend.priority && spend.available - spend.amount < reserveFor(spend.start)[spend.resource]) {
    return 'RESERVE_PROTECTED';
  }
  return null;
};

/** The most units this spend could be and still pass (0 when none can). */
export const maxFairAmount = (spend: Omit<PoolSpend, 'amount'>, ceiling = 3): number => {
  for (let amount = ceiling; amount >= 1; amount -= 1) {
    if (checkPoolSpend({ ...spend, amount }) === null) return amount;
  }
  return 0;
};
