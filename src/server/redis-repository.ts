import { redis } from '@devvit/web/server';
import { keyBuilder, type GameRepository, type VersionedSnapshot } from '../shared/repository';
import type { GameSnapshot, PlayerRecord, PresenceEntry } from '../shared/types';
import { parsePlayerRecord, parseSnapshot, safeParseJson } from '../shared/validate';

/**
 * Devvit Redis implementation. All mutations happen in a WATCH/MULTI/EXEC
 * transaction so concurrent dispatches cannot overspend the shared pool or
 * produce duplicate contributions.
 */
export const redisRepository: GameRepository = {
  async read(scope: string): Promise<VersionedSnapshot> {
    const keys = keyBuilder(scope);
    const [rawTown, rawPlayers, leaderboardRows, rawVersion] = await Promise.all([
      redis.get(keys.town),
      redis.hGetAll(keys.players),
      redis.zRange(keys.leaderboard, 0, -1),
      redis.get(keys.version),
    ]);

    const leaderboard: Record<string, number> = {};
    for (const row of leaderboardRows) leaderboard[row.member] = row.score;

    const players: Record<string, PlayerRecord> = {};
    for (const [key, value] of Object.entries(rawPlayers)) {
      const player = parsePlayerRecord(safeParseJson(value));
      if (player) players[key] = player;
    }

    const townValue = safeParseJson(rawTown);
    const parsed = parseSnapshot({ town: townValue, players, leaderboard });
    const version = Number.parseInt(rawVersion ?? '0', 10);
    return { version: Number.isFinite(version) ? version : 0, snapshot: parsed };
  },

  async readPresence(scope: string): Promise<Record<string, PresenceEntry>> {
    const raw = await redis.hGetAll(keyBuilder(scope).presence);
    const entries: Record<string, PresenceEntry> = {};
    for (const [key, value] of Object.entries(raw)) {
      const parsed = safeParseJson(value);
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        typeof (parsed as PresenceEntry).username !== 'string' ||
        typeof (parsed as PresenceEntry).lastSeen !== 'string'
      ) continue;
      entries[key] = {
        username: (parsed as PresenceEntry).username,
        role: (parsed as PresenceEntry).role ?? 'Responder',
        lastSeen: (parsed as PresenceEntry).lastSeen,
        missionId: (parsed as PresenceEntry).missionId ?? null,
      };
    }
    return entries;
  },

  async expire(scope: string, seconds: number): Promise<void> {
    const keys = keyBuilder(scope);
    await Promise.all([keys.town, keys.players, keys.leaderboard, keys.version, keys.presence]
      .map((key) => redis.expire(key, seconds).catch(() => undefined)));
  },

  async writePresence(scope: string, playerKey: string, entry: PresenceEntry): Promise<void> {
    await redis.hSet(keyBuilder(scope).presence, { [playerKey]: JSON.stringify(entry) });
  },

  async commit(scope: string, expectedVersion: number, snapshot: GameSnapshot): Promise<boolean> {
    const keys = keyBuilder(scope);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const txn = await redis.watch(keys.town, keys.players, keys.leaderboard, keys.version);
      // TxClientLike.get() returns the transaction handle rather than a value,
      // so read through the standard client after WATCH. WATCH still aborts
      // EXEC if another request changes any watched key before commit.
      const rawVersion = await redis.get(keys.version);
      const current = Number.parseInt(rawVersion ?? '0', 10);
      if ((Number.isFinite(current) ? current : 0) !== expectedVersion) {
        await txn.unwatch();
        return false;
      }

      await txn.multi();
      await txn.set(keys.town, JSON.stringify(snapshot.town));
      const playerFields: Record<string, string> = {};
      for (const [playerKey, player] of Object.entries(snapshot.players)) {
        playerFields[playerKey] = JSON.stringify(player);
      }
      if (Object.keys(playerFields).length > 0) {
        await txn.hSet(keys.players, playerFields);
      }
      await txn.del(keys.leaderboard);
      const members = Object.entries(snapshot.leaderboard).map(([member, score]) => ({
        member,
        score,
      }));
      if (members.length > 0) await txn.zAdd(keys.leaderboard, ...members);
      await txn.set(keys.version, String(expectedVersion + 1));

      const result = await txn.exec();
      if (result !== null) return true;
    }
    return false;
  },
};
