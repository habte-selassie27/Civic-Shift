import { describe, expect, it } from 'vitest';
import { SOUND_MOTIFS, VOLUME_STEPS, ambientKindFor, nextVolume } from './audio';

describe('curated audio cues', () => {
  it('defines a distinct motif for every gameplay cue', () => {
    const motifs = Object.values(SOUND_MOTIFS);
    expect(motifs.length).toBeGreaterThanOrEqual(7);
    for (const motif of motifs) {
      expect(motif.notes.length).toBeGreaterThan(0);
      expect(motif.duration).toBeGreaterThan(0);
      expect(motif.gain).toBeGreaterThan(0);
    }
  });

  it('selects an ambient bed from weather, night and river state', () => {
    expect(ambientKindFor('storm', false, 20)).toBe('rain');
    expect(ambientKindFor('rain', false, 80)).toBe('rain');
    expect(ambientKindFor('rain', false, 20)).toBe('water');
    expect(ambientKindFor('heat', false, 20)).toBe('wind');
    expect(ambientKindFor('clear', false, 20)).toBe('birds');
    expect(ambientKindFor('clear', true, 20)).toBe('traffic');
  });

  it('cycles through mute and two audible levels', () => {
    expect(nextVolume(0)).toBe(VOLUME_STEPS[1]);
    expect(nextVolume(VOLUME_STEPS[1]!)).toBe(VOLUME_STEPS[2]);
    expect(nextVolume(VOLUME_STEPS[2]!)).toBe(0);
  });
});
