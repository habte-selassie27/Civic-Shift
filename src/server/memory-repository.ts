import type { GameRepository, VersionedSnapshot } from '../shared/repository';
import type { GameSnapshot, PresenceEntry } from '../shared/types';

/** Deterministic in-memory store for integration and concurrency tests. */
export class MemoryRepository implements GameRepository {
  private readonly stores = new Map<string, { version: number; snapshot: GameSnapshot }>();
  private readonly presence = new Map<string, Record<string, PresenceEntry>>();

  async read(scope: string): Promise<VersionedSnapshot> {
    const entry = this.stores.get(scope);
    if (!entry) return { version: 0, snapshot: null };
    return { version: entry.version, snapshot: structuredClone(entry.snapshot) };
  }

  async commit(scope: string, expectedVersion: number, snapshot: GameSnapshot): Promise<boolean> {
    const current = this.stores.get(scope);
    const version = current?.version ?? 0;
    if (version !== expectedVersion) return false;
    this.stores.set(scope, { version: version + 1, snapshot: structuredClone(snapshot) });
    return true;
  }

  async readPresence(scope: string): Promise<Record<string, PresenceEntry>> {
    return structuredClone(this.presence.get(scope) ?? {});
  }

  async writePresence(scope: string, playerKey: string, entry: PresenceEntry): Promise<void> {
    const current = this.presence.get(scope) ?? {};
    current[playerKey] = entry;
    this.presence.set(scope, current);
  }

  /** Test helper: simulate a concurrent write that is not aware of our read. */
  forceWrite(scope: string, snapshot: GameSnapshot): void {
    const current = this.stores.get(scope);
    this.stores.set(scope, {
      version: (current?.version ?? 0) + 1,
      snapshot: structuredClone(snapshot),
    });
  }
}
