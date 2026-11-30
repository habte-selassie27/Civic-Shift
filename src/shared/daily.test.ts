import { describe, expect, it } from 'vitest';
import {
  cycleIdFor,
  dayNumberFor,
  hashString,
  isCycleExpired,
  nextCycleId,
  selectScenario,
} from './daily';
import { CAMPAIGN_SCENARIOS } from './scenarios';

describe('daily content engine', () => {
  it('derives UTC cycle IDs from server time only', () => {
    expect(cycleIdFor(new Date('2026-11-27T23:59:59.000Z'))).toBe('2026-11-27');
    expect(cycleIdFor(new Date('2026-11-28T00:00:00.000Z'))).toBe('2026-11-28');
  });

  it('detects cycle expiry and computes the next cycle', () => {
    expect(isCycleExpired('2026-11-27', new Date('2026-11-27T23:59:59Z'))).toBe(false);
    expect(isCycleExpired('2026-11-27', new Date('2026-11-28T00:00:01Z'))).toBe(true);
    expect(nextCycleId('2026-11-27')).toBe('2026-11-28');
  });

  it('computes installation day numbers with grace for missed days', () => {
    const now = new Date('2026-11-30T12:00:00Z');
    expect(dayNumberFor('2026-11-30', now)).toBe(1);
    expect(dayNumberFor('2026-11-29', now)).toBe(2);
    expect(dayNumberFor('2026-11-01', now)).toBe(30);
  });

  it('hashes deterministically', () => {
    expect(hashString('2026-11-27:v1')).toBe(hashString('2026-11-27:v1'));
    expect(hashString('a')).not.toBe(hashString('b'));
  });

  it('uses the curated teaching arc for the first seven days', () => {
    for (let day = 1; day <= 7; day += 1) {
      const result = selectScenario({
        cycleId: `2026-12-0${day}`,
        dayNumber: day,
        previousScenarioId: null,
      });
      expect(result.selectionReason).toBe('campaign');
      expect(result.scenario.id).toBe(CAMPAIGN_SCENARIOS[day - 1]!.id);
    }
  });

  it('selects daily content deterministically for every player', () => {
    const a = selectScenario({
      cycleId: '2026-12-15',
      dayNumber: 20,
      previousScenarioId: 'recovery-day',
    });
    const b = selectScenario({
      cycleId: '2026-12-15',
      dayNumber: 20,
      previousScenarioId: 'recovery-day',
    });
    expect(a.scenario.id).toBe(b.scenario.id);
  });

  it('never repeats the previous scenario', () => {
    for (let day = 1; day <= 40; day += 1) {
      const date = new Date(Date.UTC(2026, 11, day));
      const cycleId = date.toISOString().slice(0, 10);
      const previous = day > 1
        ? selectScenario({
            cycleId: new Date(Date.UTC(2026, 11, day - 1)).toISOString().slice(0, 10),
            dayNumber: day - 1 + 10,
            previousScenarioId: null,
          }).scenario.id
        : null;
      const result = selectScenario({ cycleId, dayNumber: day + 10, previousScenarioId: previous });
      expect(result.scenario.id).not.toBe(previous);
    }
  });
});
