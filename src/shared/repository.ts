import type { GameSnapshot, PresenceEntry } from './types';

/**
 * Platform-agnostic persistence boundary. Devvit Redis and in-memory test
 * stores implement the same compare-and-swap contract so service-level tests
 * exercise the exact code the server runs.
 */
export type VersionedSnapshot = {
  readonly version: number;
  readonly snapshot: GameSnapshot | null;
};

export interface GameRepository {
  read(scope: string): Promise<VersionedSnapshot>;
  /**
   * Atomically replace the snapshot only when `expectedVersion` still matches.
   * Returns false when another request committed first.
   */
  commit(scope: string, expectedVersion: number, snapshot: GameSnapshot): Promise<boolean>;
  readPresence(scope: string): Promise<Record<string, PresenceEntry>>;
  writePresence(scope: string, playerKey: string, entry: PresenceEntry): Promise<void>;
  /** Optional: let a scope's keys expire (private Daily Rush towns). */
  expire?(scope: string, seconds: number): Promise<void>;
}

export const keyBuilder = (scope: string) => ({
  town: `civic:town:${scope}`,
  players: `civic:players:${scope}`,
  leaderboard: `civic:leaderboard:${scope}`,
  version: `civic:version:${scope}`,
  presence: `civic:presence:${scope}`,
});
