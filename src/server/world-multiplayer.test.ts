import { describe, expect, it } from 'vitest';
import { MemoryRepository } from './memory-repository';
import { loadGame, submitOperation } from './service';
import { missionUnitType } from '../shared/types';
import type { TrustedIdentity } from '../shared/types';

const NOW = new Date('2026-11-27T12:00:00.000Z');
const SCOPE = 'r/multi';

const ALICE: TrustedIdentity = { playerKey: 't2_alice', username: 'alice' };
const BOB: TrustedIdentity = { playerKey: 't2_bob', username: 'bob' };

const ctx = (identity: TrustedIdentity, now = NOW) => ({ scope: SCOPE, now, identity });

const key = (p: string) => `${p}-${Math.random().toString(36).slice(2)}`;

async function dispatchViaService(repo: MemoryRepository, identity: TrustedIdentity, k: string) {
  // load current view
  const loaded = await loadGame(repo, ctx(identity));
  if (!loaded.ok) throw new Error(loaded.message);
  const view = loaded.value;
  const mission = view.missions.find((m) => !m.completed)!;
  const incident = view.incidents.find((i) => i.id === mission.incidentId)!;
  const required = missionUnitType(incident.category);
  const vehicle = view.vehicles.find((v) => v.available && v.type === required);
  if (!vehicle) return { ok: false as const, error: 'no vehicle', message: 'none' };

  // inspect first
  await submitOperation(repo, ctx(identity), {
    cycleId: view.cycleId, missionId: mission.id, action: 'inspect', effort: 1, doctrine: 'rescue', idempotencyKey: key('insp'),
  });
  const afterInspect = await loadGame(repo, ctx(identity));
  if (!afterInspect.ok) throw new Error(afterInspect.message);

  return submitOperation(repo, ctx(identity), {
    cycleId: view.cycleId, missionId: mission.id, action: 'deploy', effort: 1, doctrine: 'rescue',
    vehicleId: vehicle.id, idempotencyKey: k,
  });
}

describe('multiplayer: shared authoritative operations', () => {
  it('records a shared operation visible to other players; unit moving for all; progress consistent', async () => {
    const repo = new MemoryRepository();
    // ensure created
    await loadGame(repo, ctx(ALICE));

    const result = await dispatchViaService(repo, ALICE, 'shared-op-1');
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // find dispatched vehicle id
    const aliceView = await loadGame(repo, ctx(ALICE));
    expect(aliceView.ok).toBe(true);
    if (!aliceView.ok) return;
    const dispatched = aliceView.value.vehicles.find((v) => v.phase !== 'none' || v.status === 'dispatched' || v.status === 'traveling');
    expect(dispatched).toBeDefined();
    const opVehicleId = dispatched!.id;

    // Bob (a different player) sees the SAME shared operation + unit
    const bobView = await loadGame(repo, ctx(BOB));
    expect(bobView.ok).toBe(true);
    if (!bobView.ok) return;
    const bobSees = bobView.value.vehicles.find((v) => v.id === opVehicleId);
    expect(bobSees).toBeDefined();
    expect(bobSees!.operationId).toBe(dispatched!.operationId);

    // attribution: contributor recorded as alice
    const missionId = dispatched!.assignedMission;
    const mission = bobView.value.missions.find((m) => m.id === missionId)!;
    expect(mission.contributors).toContain(ALICE.playerKey);

    // HUD capacity reflects the deployed crew while it is still en route.
    const incident = bobView.value.incidents.find((i) => i.id === mission.incidentId)!;
    expect(incident.committed).toBeGreaterThanOrEqual(1);
    expect(mission.workUnits).toBe(0);
    // The inspector split attributes it to travelling crews, not landed work.
    expect(incident.landedCapacity).toBe(0);
    expect(incident.enRouteCapacity).toBeGreaterThanOrEqual(1);
    expect(incident.committed).toBe(incident.landedCapacity + incident.enRouteCapacity);
  });

  it('shared mission progress updates consistently across players', async () => {
    const repo = new MemoryRepository();
    await loadGame(repo, ctx(ALICE));
    const result = await dispatchViaService(repo, ALICE, 'shared-op-progress');
    expect(result.ok).toBe(true);

    // advance server time so vehicle work completes + settles for everyone
    const later = new Date(NOW.getTime() + 120_000);
    const alice = await loadGame(repo, ctx(ALICE, later));
    const bob = await loadGame(repo, ctx(BOB, later));
    expect(alice.ok && bob.ok).toBe(true);
    if (!alice.ok || !bob.ok) return;
    // both see identical shared mission state
    const aMissions = JSON.stringify(alice.value.missions);
    const bMissions = JSON.stringify(bob.value.missions);
    expect(aMissions).toBe(bMissions);
    // and identical vehicle state
    expect(JSON.stringify(alice.value.vehicles)).toBe(JSON.stringify(bob.value.vehicles));
  });

  it('prevents duplicate / conflicting actions with idempotency keys', async () => {
    const repo = new MemoryRepository();
    await loadGame(repo, ctx(ALICE));
    const first = await dispatchViaService(repo, ALICE, 'dup-key');
    expect(first.ok).toBe(true);
    // replay same idempotency key
    const loaded = await loadGame(repo, ctx(ALICE));
    if (!loaded.ok) throw new Error('load');
    const mission = loaded.value.missions.find((m) => !m.completed)!;
    const replay = await submitOperation(repo, ctx(ALICE), {
      cycleId: loaded.value.cycleId, missionId: mission.id, action: 'deploy', effort: 1, doctrine: 'rescue', idempotencyKey: 'dup-key',
    });
    expect(replay.ok).toBe(false);
    if (!replay.ok) expect(replay.error).toBe('DUPLICATE_ACTION');
  });

  it('validates consequential actions server-side (no arbitrary scores / completion)', async () => {
    const repo = new MemoryRepository();
    const loaded = await loadGame(repo, ctx(ALICE));
    if (!loaded.ok) throw new Error('load');
    // cannot deploy an unknown vehicle
    const mission = loaded.value.missions.find((m) => !m.completed)!;
    await submitOperation(repo, ctx(ALICE), { cycleId: loaded.value.cycleId, missionId: mission.id, action: 'inspect', effort: 1, doctrine: 'rescue', idempotencyKey: key('i') });
    const after = await loadGame(repo, ctx(ALICE));
    if (!after.ok) throw new Error('load');
    const result = await submitOperation(repo, ctx(ALICE), {
      cycleId: after.value.cycleId, missionId: mission.id, action: 'deploy', effort: 1, doctrine: 'rescue', vehicleId: 'fake-vehicle', idempotencyKey: key('fake'),
    });
    expect(result.ok).toBe(false);
  });

  it('handles concurrent actions safely (compare-and-swap retry)', async () => {
    const repo = new MemoryRepository();
    const loaded = await loadGame(repo, ctx(ALICE));
    if (!loaded.ok) throw new Error('load');
    const mission = loaded.value.missions.find((m) => !m.completed)!;
    // two players inspect concurrently on the same mission
    const [a, b] = await Promise.all([
      submitOperation(repo, ctx(ALICE), { cycleId: loaded.value.cycleId, missionId: mission.id, action: 'inspect', effort: 1, doctrine: 'rescue', idempotencyKey: key('a') }),
      submitOperation(repo, ctx(BOB), { cycleId: loaded.value.cycleId, missionId: mission.id, action: 'inspect', effort: 1, doctrine: 'rescue', idempotencyKey: key('b') }),
    ]);
    // at least one succeeds; no corruption; state consistent afterward
    expect(a.ok || b.ok).toBe(true);
    const final = await loadGame(repo, ctx(ALICE));
    expect(final.ok).toBe(true);
  });
});
