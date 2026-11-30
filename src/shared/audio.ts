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

/** Each layer is a separate voice in the city mix. They are all synthesized
 * from noise or oscillators, so there are no assets and no fake "players". */
export type AmbientLayer = 'traffic' | 'crowd' | 'sirens' | 'radio' | 'rain' | 'water' | 'wind' | 'birds';

export type AmbientLayerSettings = {
  readonly gain: number;
  readonly cutoff: number;
  readonly filter: 'lowpass' | 'bandpass' | 'highpass';
  readonly q?: number;
  readonly source: 'noise' | 'siren';
};

export const AMBIENT_LAYERS: Record<AmbientLayer, AmbientLayerSettings> = {
  traffic: { gain: 0.048, cutoff: 420, filter: 'lowpass', source: 'noise' },
  crowd: { gain: 0.034, cutoff: 780, filter: 'bandpass', q: 0.7, source: 'noise' },
  sirens: { gain: 0.026, cutoff: 950, filter: 'bandpass', q: 2.4, source: 'siren' },
  radio: { gain: 0.018, cutoff: 1900, filter: 'bandpass', q: 1.1, source: 'noise' },
  rain: { gain: 0.052, cutoff: 1800, filter: 'lowpass', source: 'noise' },
  water: { gain: 0.042, cutoff: 900, filter: 'lowpass', source: 'noise' },
  wind: { gain: 0.032, cutoff: 520, filter: 'lowpass', source: 'noise' },
  birds: { gain: 0.022, cutoff: 2400, filter: 'highpass', source: 'noise' },
};

/** Legacy single-bed selector, kept for callers that only need the dominant voice. */
export type AmbientKind = 'traffic' | 'rain' | 'water' | 'wind' | 'birds';

export const AMBIENT_SETTINGS: Record<AmbientKind, { gain: number; cutoff: number }> = {
  traffic: { gain: AMBIENT_LAYERS.traffic.gain, cutoff: AMBIENT_LAYERS.traffic.cutoff },
  rain: { gain: AMBIENT_LAYERS.rain.gain, cutoff: AMBIENT_LAYERS.rain.cutoff },
  water: { gain: AMBIENT_LAYERS.water.gain, cutoff: AMBIENT_LAYERS.water.cutoff },
  wind: { gain: AMBIENT_LAYERS.wind.gain, cutoff: AMBIENT_LAYERS.wind.cutoff },
  birds: { gain: AMBIENT_LAYERS.birds.gain, cutoff: AMBIENT_LAYERS.birds.cutoff },
};

export const ambientKindFor = (weather: string, night: boolean, waterLevel: number): AmbientKind => {
  if (weather === 'storm') return 'rain';
  if (weather === 'rain') return waterLevel >= 68 ? 'rain' : 'water';
  if (weather === 'heat') return 'wind';
  return !night && waterLevel < 40 ? 'birds' : 'traffic';
};

/** Derived mix of all city voices, each in the 0–1 range. `activity` comes from
 * live, unresolved incidents; everything else comes from the derived world. */
export type AmbientState = {
  readonly weather: string;
  readonly night: boolean;
  readonly waterLevel: number;
  readonly activity: number;
};

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

export const ambientMixFor = ({ weather, night, waterLevel, activity }: AmbientState): Record<AmbientLayer, number> => {
  const pressure = clamp01(activity);
  const storm = weather === 'storm';
  const rain = weather === 'rain';
  const heat = weather === 'heat';
  return {
    traffic: night ? 0.45 : 0.85,
    crowd: clamp01((night ? 0.12 : 0.35) + pressure * 0.5 + (heat ? 0.2 : 0)),
    sirens: clamp01(pressure * 1.2),
    radio: clamp01(0.12 + (storm ? 0.25 : 0) + pressure * 0.18),
    rain: storm ? 1 : rain ? 0.75 : 0,
    water: clamp01(Math.max(0, waterLevel - 58) / 38 + (rain ? 0.2 : 0)),
    wind: storm ? 0.7 : heat ? 0.55 : night ? 0.18 : 0.12,
    birds: !night && weather === 'clear' ? 0.5 : 0,
  };
};

export const VOLUME_STEPS = [0, 0.7, 1] as const;

export const nextVolume = (current: number): number => {
  const index = VOLUME_STEPS.findIndex((step) => step === current);
  return VOLUME_STEPS[(index + 1) % VOLUME_STEPS.length]!;
};
