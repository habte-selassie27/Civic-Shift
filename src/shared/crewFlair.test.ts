import { describe, expect, it } from 'vitest';
import { crewFlairFor, flairChanges, FLAIR_MAX, isCrewChampion } from './crewFlair';
import { newPlayer } from './scoring';
import type { CrewDayResult, PlayerRecord } from './types';

const player = (key: string, over: Partial<PlayerRecord> = {}): PlayerRecord => ({
  ...newPlayer(key, key), crew: 'grid', crewFlair: true, crewFlairText: null, ...over,
});
const day = (winner: CrewDayResult['winner'], champions: string[]): { crewHistory: CrewDayResult[] } => ({
  crewHistory: [{ cycleId: '2026-12-04', totals: { fire: 1, grid: 9, water: 0, rescue: 0 }, winner, champions }],
});

describe('crew flair', () => {
  it('is opt-in: nothing without the switch or a crew', () => {
    expect(crewFlairFor(player('a', { crewFlair: false }), day(null, []))).toBeNull();
    expect(crewFlairFor(player('a', { crew: null }), day(null, []))).toBeNull();
    expect(crewFlairFor(player('a'), day(null, []))?.text).toBe('⚡ Grid Crew');
  });

  it('crowns members of the winning crew who scored that day', () => {
    const town = day('grid', ['a']);
    expect(isCrewChampion(player('a'), town)).toBe(true);
    expect(crewFlairFor(player('a'), town)?.text).toBe('🏆 ⚡ Grid Crew · Champion');
    // On the winning crew but did not score: no trophy.
    expect(crewFlairFor(player('b'), town)?.text).toBe('⚡ Grid Crew');
    // A champion who switched crew loses the trophy.
    expect(isCrewChampion(player('a', { crew: 'fire' }), town)).toBe(false);
    expect(crewFlairFor(player('a'), town)!.text.length).toBeLessThanOrEqual(FLAIR_MAX);
    // Season division joins the flair once out of Bronze.
    expect(crewFlairFor(player('a', { division: 'gold' }), town)?.text).toBe('🏆 ⚡ Grid Crew · Champion · 🥇 Gold');
    expect(crewFlairFor(player('b', { division: 'bronze' }), town)?.text).toBe('⚡ Grid Crew');
  });

  it('only changes flair that is out of date, and never removes flair the game did not set', () => {
    const town = day('grid', ['a']);
    const changes = flairChanges([
      player('a'), // needs the trophy
      player('b', { crewFlairText: '⚡ Grid Crew' }), // already right
      player('c', { crewFlair: false, crewFlairText: null }), // own flair: never touched
      player('d', { crewFlair: false, crewFlairText: '⚡ Grid Crew' }), // opted out: remove ours
      player('e', { crewFlairText: '🏆 ⚡ Grid Crew · Champion' }), // trophy expired
    ], town);
    expect(changes.map((c) => [c.playerKey, c.flair?.text ?? null])).toEqual([
      ['a', '🏆 ⚡ Grid Crew · Champion'],
      ['d', null],
      ['e', '⚡ Grid Crew'],
    ]);
    expect(flairChanges([player('a'), player('x')], day(null, []), 1)).toHaveLength(1);
  });
});
