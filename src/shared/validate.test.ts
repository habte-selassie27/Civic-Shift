import { describe, expect, it } from 'vitest';
import { createTown } from './engine';
import { parseDispatchInput, parseSnapshot, parseTownState, parseVoteInput, safeParseJson } from './validate';

const NOW = new Date('2026-11-27T12:00:00.000Z');

describe('runtime validation at trust boundaries', () => {
  it('rejects malformed JSON without throwing', () => {
    expect(safeParseJson('{not json')).toBeNull();
    expect(safeParseJson(undefined)).toBeNull();
    expect(safeParseJson('{"ok":true}')).toEqual({ ok: true });
  });

  it('rejects truncated or wrong-version town state', () => {
    const { town } = createTown('r/test', NOW);
    expect(parseTownState(town)).not.toBeNull();
    expect(parseTownState({ ...town, schemaVersion: 999 })).toBeNull();
    expect(parseTownState(safeParseJson(JSON.stringify(town).slice(0, 40)))).toBeNull();
    expect(parseTownState({ ...town, resources: { team: -1, kit: 0, generator: 0 } })).toBeNull();
  });

  it('rejects malformed snapshots instead of crashing', () => {
    expect(parseSnapshot({ town: {}, players: {}, leaderboard: {} })).toBeNull();
    expect(
      parseSnapshot({
        town: createTown('r/test', NOW).town,
        players: { bad: { playerKey: 5 } },
        leaderboard: {},
      }),
    ).toBeNull();
    expect(
      parseSnapshot({
        town: createTown('r/test', NOW).town,
        players: {},
        leaderboard: { a: -3 },
      }),
    ).toBeNull();
  });

  it('rejects hostile dispatch payloads', () => {
    expect(parseDispatchInput(null).ok).toBe(false);
    expect(
      parseDispatchInput({
        cycleId: '2026-11-27',
        incidentId: 'riverside-flood',
        resource: 'team',
        effort: 1,
        doctrine: 'rescue',
        idempotencyKey: 'ok',
      }).ok,
    ).toBe(true);
    expect(
      parseDispatchInput({
        cycleId: '2026-11-27',
        incidentId: 'riverside-flood',
        resource: 'team',
        effort: 1,
        doctrine: 'rescue',
        idempotencyKey: '<script>alert(1)</script>',
      }).ok,
    ).toBe(false);
    expect(
      parseDispatchInput({
        cycleId: '2026-11-27',
        incidentId: 'riverside-flood',
        resource: 'nuclear',
        effort: 1,
        doctrine: 'rescue',
        idempotencyKey: 'ok',
      }).ok,
    ).toBe(false);
  });

  it('rejects hostile vote payloads', () => {
    expect(parseVoteInput({ cycleId: 'x', directiveId: 'protect-people', idempotencyKey: 'v' }).ok).toBe(false);
    expect(
      parseVoteInput({
        cycleId: '2026-11-27',
        directiveId: 'protect-people',
        idempotencyKey: 'v',
      }).ok,
    ).toBe(true);
  });
});
