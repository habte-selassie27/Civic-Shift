/**
 * Multiplayer synchronization (Phase F). Server-authoritative shared state +
 * optimistic concurrency + idempotency + contribution attribution. The client
 * renders smoothly (see render-interpolation) but never decides shared results.
 */
export { applyDispatch, applyOperation, resolveCycle, advanceCycle } from '../engine';
export type { GameRepository, VersionedSnapshot } from '../repository';
export { SCHEMA_VERSION, SIMULATION_VERSION, MAX_CONTRIBUTION_HISTORY } from '../types';

/** Stable idempotency key contract: a retried action cannot double-apply. */
export const isDuplicateAction = (knownKeys: readonly string[], key: string): boolean => knownKeys.includes(key);
