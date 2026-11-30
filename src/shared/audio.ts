export type Sound = 'deploy' | 'objective' | 'milestone' | 'alert' | 'vote' | 'road' | 'build' | 'bird';

export type SoundMotif = {
  readonly notes: readonly number[];
  readonly waveform: 'sine' | 'square' | 'triangle' | 'sawtooth';
  readonly interval: number;
  readonly duration: number;
  readonly gain: number;
  readonly filter?: number | undefined;
};

/** Curated, short cues. No assets, no autoplay, all visually mirrored. */
export const SOUND_MOTIFS: Record<Sound, SoundMotif> = {
  deploy: { notes: [392, 523, 659], waveform: 'triangle', interval: 0.08, duration: 0.18, gain: 0.075, filter: 2200 },
  objective: { notes: [523, 784], waveform: 'sine', interval: 0.1, duration: 0.2, gain: 0.08 },
  milestone: { notes: [440, 554, 659, 880], waveform: 'sine', interval: 0.09, duration: 0.24, gain: 0.09 },
  alert: { notes: [311, 262], waveform: 'square', interval: 0.12, duration: 0.14, gain: 0.05, filter: 900 },
  vote: { notes: [660, 880], waveform: 'triangle', interval: 0.06, duration: 0.12, gain: 0.06 },
  road: { notes: [220, 277], waveform: 'sawtooth', interval: 0.1, duration: 0.16, gain: 0.045, filter: 700 },
  build: { notes: [330, 440, 554], waveform: 'triangle', interval: 0.07, duration: 0.16, gain: 0.07, filter: 1800 },
  bird: { notes: [1760, 2217], waveform: 'sine', interval: 0.09, duration: 0.07, gain: 0.012, filter: 3200 },
};

/** Ambient beds use filtered noise; all are optional and never essential. */
export type AmbientKind = 'traffic' | 'rain' | 'water' | 'wind' | 'birds';

export const AMBIENT_SETTINGS: Record<AmbientKind, { gain: number; cutoff: number }> = {
  traffic: { gain: 0.014, cutoff: 420 },
  rain: { gain: 0.026, cutoff: 1800 },
  water: { gain: 0.02, cutoff: 900 },
  wind: { gain: 0.012, cutoff: 520 },
  birds: { gain: 0.011, cutoff: 2400 },
};

/** Pick the ambient bed from the same derived world state the renderer uses. */
export const ambientKindFor = (weather: string, night: boolean, waterLevel: number): AmbientKind => {
  if (weather === 'storm') return 'rain';
  if (weather === 'rain') return waterLevel >= 68 ? 'rain' : 'water';
  if (weather === 'heat') return 'wind';
  return !night && waterLevel < 40 ? 'birds' : 'traffic';
};

export const VOLUME_STEPS = [0, 0.45, 0.85] as const;

export const nextVolume = (current: number): number => {
  const index = VOLUME_STEPS.findIndex((step) => step === current);
  return VOLUME_STEPS[(index + 1) % VOLUME_STEPS.length]!;
};
