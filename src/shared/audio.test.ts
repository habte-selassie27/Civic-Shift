import { describe, expect, it } from 'vitest';
import {
  AMBIENT_LAYERS,
  SOUND_MOTIFS,
  VOLUME_STEPS,
  ambientKindFor,
  ambientMixFor,
  nextVolume,
  stepVolume,
} from './audio';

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

  it('steps the volume up and down in 10% steps between Off and 100%', () => {
    expect(stepVolume(0.7, 1)).toBe(0.8);
    expect(stepVolume(0.7, -1)).toBe(0.6);
    expect(stepVolume(0.1, -1)).toBe(0);
    expect(stepVolume(0, -1)).toBe(0);
    expect(stepVolume(0, 1)).toBe(0.1);
    expect(stepVolume(1, 1)).toBe(1);
    // A volume between steps moves to the neighbouring step, never jumps to Off.
    expect(stepVolume(0.72, -1)).toBe(0.6);
    expect(nextVolume(1)).toBe(0);
    expect(nextVolume(0)).toBe(0.1);
  });

  it('defines eight independent, audible city voices', () => {
    expect(Object.keys(AMBIENT_LAYERS)).toHaveLength(8);
    for (const layer of Object.values(AMBIENT_LAYERS)) {
      expect(layer.gain).toBeGreaterThan(0);
      expect(layer.cutoff).toBeGreaterThan(0);
    }
    // Quiet original bed was 0.014; the new traffic voice is clearly louder.
    expect(AMBIENT_LAYERS.traffic.gain).toBeGreaterThan(0.03);
  });

  it('mixes every city voice from the derived world state', () => {
    const quiet = ambientMixFor({ weather: 'clear', night: false, waterLevel: 16, activity: 0 });
    const busy = ambientMixFor({ weather: 'storm', night: true, waterLevel: 90, activity: 1 });
    expect(Object.keys(quiet)).toHaveLength(8);
    for (const value of [...Object.values(quiet), ...Object.values(busy)]) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
    expect(busy.crowd).toBeGreaterThan(quiet.crowd);
    expect(busy.sirens).toBeGreaterThan(quiet.sirens);
    expect(busy.radio).toBeGreaterThan(quiet.radio);
    expect(busy.rain).toBeGreaterThan(quiet.rain);
    expect(busy.water).toBeGreaterThan(quiet.water);
    expect(quiet.traffic).toBeGreaterThan(busy.traffic);
    expect(quiet.birds).toBeGreaterThan(0);
    expect(busy.birds).toBe(0);
  });

  it('offers Off plus ten audible levels, including the 70% default', () => {
    expect(VOLUME_STEPS).toHaveLength(11);
    expect(VOLUME_STEPS[0]).toBe(0);
    expect(VOLUME_STEPS).toContain(0.7);
    expect(VOLUME_STEPS[VOLUME_STEPS.length - 1]).toBe(1);
  });
});
