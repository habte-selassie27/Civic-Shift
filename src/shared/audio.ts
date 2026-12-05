import { DISTRICT_LABELS } from './constants';
import { INCIDENT_VISUAL_SPECS } from './world/incidentVisuals';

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

/** Off, then 10% steps up to full volume. */
export const VOLUME_STEPS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] as const;

/** Index of the step closest to a volume (tolerates values between steps). */
const nearestStep = (current: number): number =>
  VOLUME_STEPS.reduce<number>((best, step, index) =>
    Math.abs(step - current) < Math.abs(VOLUME_STEPS[best]! - current) ? index : best, 0);

/** One step louder (+1) or quieter (−1), clamped to Off and 100%. */
export const stepVolume = (current: number, direction: 1 | -1): number =>
  VOLUME_STEPS[Math.max(0, Math.min(VOLUME_STEPS.length - 1, nearestStep(current) + direction))]!;

export const nextVolume = (current: number): number => {
  const index = nearestStep(current);
  return VOLUME_STEPS[(index + 1) % VOLUME_STEPS.length]!;
};

/* ------------------------------------------------------------------------- */
/* Incident-specific audio registry                                           */
/* ------------------------------------------------------------------------- */

/** Lifecycle events that produce a sound and/or a voice line. */
export type IncidentAudioPhase =
  | 'activation'
  | 'escalation'
  | 'dispatch'
  | 'arrival'
  | 'work'
  | 'containment'
  | 'resolution'
  | 'failure';

/** Original synthesis primitives. Every asset is generated at runtime, so no
 * external files, licences or network fetches are needed inside Devvit. */
export type SoundEffectKind =
  | 'waterRush' | 'spray' | 'drip' | 'fireCrackle' | 'explosion' | 'sparks'
  | 'siren' | 'radio' | 'alarm' | 'machinery' | 'pump' | 'collapse'
  | 'thunder' | 'wind' | 'rain' | 'hail' | 'crowd' | 'evacuation'
  | 'engine' | 'glass' | 'steam' | 'beacon' | 'silence';

export type EffectSpec = {
  readonly kind: SoundEffectKind;
  readonly gain: number;
  readonly seconds: number;
};

export type IncidentAudioProfile = {
  readonly id: string;
  readonly effects: readonly EffectSpec[];
  readonly ambient: AmbientLayer;
  /** Short unique hazard phrase used inside dispatcher voice lines. */
  readonly hazard: string;
};

const effect = (kind: SoundEffectKind, gain: number, seconds: number): EffectSpec => ({ kind, gain, seconds });

/**
 * One profile per incident. Every entry has a distinct combination of effects
 * and its own hazard phrase, so sounds and voice lines are incident-specific
 * rather than a generic alert reused across all 70.
 */
export const INCIDENT_AUDIO: Readonly<Record<string, IncidentAudioProfile>> = {
  'riverside-flood': { id: 'riverside-flood', effects: [effect('waterRush', 0.5, 3.4), effect('pump', 0.3, 2.6), effect('crowd', 0.14, 2)], ambient: 'water', hazard: 'Low road submerged beside the river' },
  'bridge-pier-scour': { id: 'bridge-pier-scour', effects: [effect('waterRush', 0.55, 3.6), effect('collapse', 0.22, 1.8), effect('machinery', 0.2, 2.4)], ambient: 'water', hazard: 'Fast water eroding the bridge supports' },
  'storm-drain-blockage': { id: 'storm-drain-blockage', effects: [effect('waterRush', 0.42, 2.8), effect('drip', 0.22, 2.2), effect('rain', 0.2, 3)], ambient: 'rain', hazard: 'Blocked grate overflowing into the junction' },
  'basement-flooding': { id: 'basement-flooding', effects: [effect('waterRush', 0.42, 3), effect('pump', 0.28, 2.6), effect('drip', 0.2, 1.8)], ambient: 'water', hazard: 'Water pouring down a cellar stairwell' },
  'reservoir-overflow': { id: 'reservoir-overflow', effects: [effect('waterRush', 0.62, 4), effect('spray', 0.3, 2.4), effect('alarm', 0.18, 1.2)], ambient: 'water', hazard: 'Water spilling over the containment wall' },
  'transit-tunnel-seepage': { id: 'transit-tunnel-seepage', effects: [effect('drip', 0.3, 3), effect('waterRush', 0.24, 2), effect('crowd', 0.18, 2.4)], ambient: 'water', hazard: 'Water trickling into the station entrance' },
  'flood-barrier-buckle': { id: 'flood-barrier-buckle', effects: [effect('waterRush', 0.55, 3.6), effect('collapse', 0.26, 1.6), effect('alarm', 0.2, 1.4)], ambient: 'water', hazard: 'Flood barrier bending under water pressure' },
  'warehouse-fire': { id: 'warehouse-fire', effects: [effect('fireCrackle', 0.56, 4), effect('machinery', 0.16, 2), effect('siren', 0.26, 3)], ambient: 'sirens', hazard: 'Flames inside the warehouse loading bay' },
  'apartment-fire': { id: 'apartment-fire', effects: [effect('fireCrackle', 0.5, 4), effect('glass', 0.2, 1.2), effect('evacuation', 0.26, 3), effect('siren', 0.24, 3)], ambient: 'sirens', hazard: 'Fire and smoke from upper-floor windows' },
  'factory-chimney-fire': { id: 'factory-chimney-fire', effects: [effect('fireCrackle', 0.46, 4), effect('explosion', 0.3, 1), effect('sparks', 0.26, 2), effect('machinery', 0.2, 3)], ambient: 'sirens', hazard: 'Chimney glowing with sparks and heavy smoke' },
  'substation-fire': { id: 'substation-fire', effects: [effect('sparks', 0.44, 3), effect('fireCrackle', 0.4, 3.4), effect('explosion', 0.24, 1), effect('alarm', 0.2, 1.6)], ambient: 'radio', hazard: 'Transformers burning with blue-white arcs' },
  'market-stall-fire': { id: 'market-stall-fire', effects: [effect('fireCrackle', 0.48, 3.6), effect('crowd', 0.3, 3), effect('siren', 0.2, 2.6)], ambient: 'crowd', hazard: 'Burning awnings and crates in the market' },
  'parkland-wildfire': { id: 'parkland-wildfire', effects: [effect('fireCrackle', 0.56, 4.4), effect('wind', 0.3, 3.6), effect('evacuation', 0.2, 3)], ambient: 'wind', hazard: 'Wildfire spreading through the green corridor' },
  'hospital-wing-fire': { id: 'hospital-wing-fire', effects: [effect('fireCrackle', 0.44, 3.8), effect('evacuation', 0.3, 3.4), effect('alarm', 0.26, 1.8), effect('siren', 0.24, 3)], ambient: 'sirens', hazard: 'Smoke at the critical-care entrance' },
  'ambulance-backlog': { id: 'ambulance-backlog', effects: [effect('siren', 0.46, 4), effect('radio', 0.24, 2.6), effect('crowd', 0.2, 2.4)], ambient: 'sirens', hazard: 'Ambulances queued outside the emergency entrance' },
  'clinic-blackout': { id: 'clinic-blackout', effects: [effect('alarm', 0.24, 1.6), effect('radio', 0.22, 2.6), effect('silence', 0.12, 2)], ambient: 'radio', hazard: 'Clinic dark with only emergency lighting' },
  'heatstroke-cluster': { id: 'heatstroke-cluster', effects: [effect('crowd', 0.26, 3), effect('siren', 0.2, 2.4), effect('radio', 0.2, 2.2)], ambient: 'crowd', hazard: 'Citizens needing aid in the heat' },
  'market-food-contamination': { id: 'market-food-contamination', effects: [effect('crowd', 0.3, 3), effect('radio', 0.22, 2.4), effect('alarm', 0.16, 1.2)], ambient: 'crowd', hazard: 'Contaminated stall and affected shoppers' },
  'school-flu-outbreak': { id: 'school-flu-outbreak', effects: [effect('crowd', 0.18, 3), effect('radio', 0.24, 2.6), effect('beacon', 0.14, 1.4)], ambient: 'crowd', hazard: 'Empty classrooms during the outbreak' },
  'intersection-crash': { id: 'intersection-crash', effects: [effect('explosion', 0.34, 1), effect('glass', 0.28, 1.2), effect('siren', 0.34, 3.4), effect('crowd', 0.2, 2.4)], ambient: 'sirens', hazard: 'Collision blocking the junction' },
  'plaza-distress-call': { id: 'plaza-distress-call', effects: [effect('crowd', 0.3, 3.2), effect('radio', 0.28, 2.6), effect('siren', 0.16, 2)], ambient: 'crowd', hazard: 'Citizen in distress with a concerned crowd' },
  'bridge-deck-crack': { id: 'bridge-deck-crack', effects: [effect('collapse', 0.3, 1.8), effect('machinery', 0.22, 2.8), effect('alarm', 0.18, 1.2)], ambient: 'traffic', hazard: 'Fissure splitting the bridge deck' },
  'road-collapse': { id: 'road-collapse', effects: [effect('collapse', 0.44, 2), effect('machinery', 0.26, 3), effect('siren', 0.2, 2.6)], ambient: 'traffic', hazard: 'Sinkhole swallowing a road lane' },
  'broken-water-main': { id: 'broken-water-main', effects: [effect('waterRush', 0.6, 3.6), effect('spray', 0.34, 2.4), effect('machinery', 0.18, 2.4)], ambient: 'water', hazard: 'Water geyser erupting from the asphalt' },
  'fallen-streetlight': { id: 'fallen-streetlight', effects: [effect('glass', 0.3, 1.2), effect('sparks', 0.24, 1.8), effect('machinery', 0.2, 2.4)], ambient: 'traffic', hazard: 'Streetlight pole across the pavement' },
  'fire-hydrant-burst': { id: 'fire-hydrant-burst', effects: [effect('spray', 0.46, 3.2), effect('waterRush', 0.4, 3), effect('steam', 0.18, 2)], ambient: 'water', hazard: 'Hydrant spraying water across the road' },
  'sewer-backup': { id: 'sewer-backup', effects: [effect('waterRush', 0.4, 3), effect('drip', 0.3, 2.4), effect('alarm', 0.16, 1.2)], ambient: 'water', hazard: 'Dark water overflowing the manhole' },
  'retaining-wall-failure': { id: 'retaining-wall-failure', effects: [effect('collapse', 0.4, 2.2), effect('machinery', 0.24, 3), effect('alarm', 0.2, 1.4)], ambient: 'traffic', hazard: 'Tilted wall shedding debris onto the road' },
  'substation-failure': { id: 'substation-failure', effects: [effect('sparks', 0.28, 2.2), effect('radio', 0.26, 2.6), effect('alarm', 0.2, 1.6)], ambient: 'radio', hazard: 'Silent substation and a dim district' },
  'downed-power-lines': { id: 'downed-power-lines', effects: [effect('sparks', 0.48, 3.2), effect('thunder', 0.2, 2), effect('alarm', 0.22, 1.6)], ambient: 'radio', hazard: 'Cables across the street sparking' },
  'grid-cascade': { id: 'grid-cascade', effects: [effect('alarm', 0.26, 2), effect('sparks', 0.24, 2.4), effect('radio', 0.3, 3)], ambient: 'radio', hazard: 'Outage cascading block by block' },
  'transformer-explosion': { id: 'transformer-explosion', effects: [effect('explosion', 0.52, 1.2), effect('fireCrackle', 0.36, 3), effect('sparks', 0.32, 2.6)], ambient: 'sirens', hazard: 'Blackened transformer and residual sparks' },
  'hospital-generator-failure': { id: 'hospital-generator-failure', effects: [effect('engine', 0.3, 2.8), effect('alarm', 0.3, 1.8), effect('radio', 0.24, 2.6)], ambient: 'radio', hazard: 'Backup lights flickering and failing' },
  'avenue-blackout': { id: 'avenue-blackout', effects: [effect('silence', 0.24, 3), effect('radio', 0.24, 2.6), effect('engine', 0.2, 2.4)], ambient: 'traffic', hazard: 'Avenue streetlights and windows dark' },
  'solar-array-damage': { id: 'solar-array-damage', effects: [effect('glass', 0.3, 1.4), effect('machinery', 0.26, 3), effect('sparks', 0.18, 1.6)], ambient: 'radio', hazard: 'Shattered panels at the solar array' },
  'treatment-contamination': { id: 'treatment-contamination', effects: [effect('waterRush', 0.4, 3.2), effect('steam', 0.22, 2.6), effect('alarm', 0.2, 1.4)], ambient: 'water', hazard: 'Discoloured water in the treatment channels' },
  'pump-station-failure': { id: 'pump-station-failure', effects: [effect('engine', 0.36, 3), effect('silence', 0.2, 2.4), effect('alarm', 0.2, 1.4)], ambient: 'water', hazard: 'Stopped pumps and a falling reservoir level' },
  'reservoir-valve-burst': { id: 'reservoir-valve-burst', effects: [effect('waterRush', 0.58, 3.8), effect('machinery', 0.28, 3), effect('spray', 0.24, 2.4)], ambient: 'water', hazard: 'Burst valve flooding the plant interior' },
  'turbid-tap-water': { id: 'turbid-tap-water', effects: [effect('drip', 0.34, 3), effect('waterRush', 0.22, 2.4), effect('radio', 0.2, 2.2)], ambient: 'water', hazard: 'Murky water reaching affected homes' },
  'dry-fire-hydrant': { id: 'dry-fire-hydrant', effects: [effect('drip', 0.28, 2.8), effect('radio', 0.24, 2.4), effect('silence', 0.16, 2)], ambient: 'radio', hazard: 'Hydrant producing only a weak trickle' },
  'brown-water-main': { id: 'brown-water-main', effects: [effect('spray', 0.4, 3), effect('waterRush', 0.4, 3), effect('machinery', 0.2, 2.4)], ambient: 'water', hazard: 'Rust-coloured water from a street valve' },
  'filtration-bed-damage': { id: 'filtration-bed-damage', effects: [effect('waterRush', 0.36, 3), effect('machinery', 0.28, 3), effect('alarm', 0.16, 1.2)], ambient: 'water', hazard: 'Sludge leaking from the filter tanks' },
  'thunderstorm-front': { id: 'thunderstorm-front', effects: [effect('thunder', 0.5, 2.6), effect('rain', 0.42, 4), effect('wind', 0.3, 3.6)], ambient: 'rain', hazard: 'Dark clouds and lightning over the city' },
  'heavy-rain-warning': { id: 'heavy-rain-warning', effects: [effect('rain', 0.56, 4.4), effect('waterRush', 0.3, 3), effect('wind', 0.2, 3)], ambient: 'rain', hazard: 'Sheets of rain and overflowing gutters' },
  heatwave: { id: 'heatwave', effects: [effect('wind', 0.34, 4), effect('crowd', 0.22, 3), effect('silence', 0.16, 3)], ambient: 'wind', hazard: 'Heat shimmer and sun-baked pavement' },
  'high-wind-event': { id: 'high-wind-event', effects: [effect('wind', 0.56, 4.4), effect('collapse', 0.22, 1.8), effect('rain', 0.16, 3)], ambient: 'wind', hazard: 'Bent trees and flying debris' },
  'dense-fog-bank': { id: 'dense-fog-bank', effects: [effect('silence', 0.3, 4), effect('radio', 0.26, 3), effect('beacon', 0.18, 1.6)], ambient: 'traffic', hazard: 'Fog reducing visibility at intersections' },
  hailstorm: { id: 'hailstorm', effects: [effect('hail', 0.5, 3.6), effect('rain', 0.3, 3.4), effect('thunder', 0.2, 2)], ambient: 'rain', hazard: 'Hail striking roofs and awnings' },
  'ice-storm': { id: 'ice-storm', effects: [effect('wind', 0.34, 3.6), effect('sparks', 0.24, 2.4), effect('glass', 0.18, 1.4)], ambient: 'wind', hazard: 'Iced lines, frozen branches and slippery roads' },
  'shelter-overflow': { id: 'shelter-overflow', effects: [effect('crowd', 0.5, 4), effect('radio', 0.26, 2.8), effect('alarm', 0.16, 1.2)], ambient: 'crowd', hazard: 'Crowds queuing outside a full shelter' },
  'temporary-shelter-collapse': { id: 'temporary-shelter-collapse', effects: [effect('collapse', 0.42, 2.2), effect('crowd', 0.34, 3.4), effect('wind', 0.22, 3)], ambient: 'wind', hazard: 'Torn canvas and fallen shelter supports' },
  'evacuation-route-blocked': { id: 'evacuation-route-blocked', effects: [effect('engine', 0.34, 3), effect('crowd', 0.3, 3.2), effect('alarm', 0.22, 1.6)], ambient: 'traffic', hazard: 'Buses stopped behind a road closure' },
  'school-lockdown': { id: 'school-lockdown', effects: [effect('alarm', 0.34, 2), effect('radio', 0.28, 3), effect('silence', 0.2, 2.6)], ambient: 'radio', hazard: 'School locked down with citizens sheltering inside' },
  'nursing-home-evacuation': { id: 'nursing-home-evacuation', effects: [effect('evacuation', 0.36, 3.6), effect('engine', 0.28, 3), effect('radio', 0.24, 2.6)], ambient: 'sirens', hazard: 'Assisted evacuation of frail residents' },
  'displaced-families-arrival': { id: 'displaced-families-arrival', effects: [effect('crowd', 0.44, 3.8), effect('radio', 0.26, 2.8), effect('engine', 0.18, 2.4)], ambient: 'crowd', hazard: 'Families gathering at the civic hall' },
  'night-cold-exposure': { id: 'night-cold-exposure', effects: [effect('wind', 0.38, 4), effect('crowd', 0.26, 3.2), effect('radio', 0.24, 2.6)], ambient: 'wind', hazard: 'Citizens huddled in sheltered areas at night' },
  'cell-tower-down': { id: 'cell-tower-down', effects: [effect('radio', 0.42, 3), effect('sparks', 0.24, 2), effect('silence', 0.2, 2.4)], ambient: 'radio', hazard: 'Tower down and the network area offline' },
  'emergency-radio-failure': { id: 'emergency-radio-failure', effects: [effect('radio', 0.48, 3.4), effect('alarm', 0.22, 1.6), effect('silence', 0.2, 2)], ambient: 'radio', hazard: 'Dispatch radio links failing' },
  'fiber-cut': { id: 'fiber-cut', effects: [effect('machinery', 0.34, 3.2), effect('silence', 0.26, 3), effect('radio', 0.2, 2.4)], ambient: 'traffic', hazard: 'Severed fiber at a roadside excavation' },
  'call-centre-overload': { id: 'call-centre-overload', effects: [effect('radio', 0.46, 3.6), effect('crowd', 0.26, 3), effect('alarm', 0.18, 1.4)], ambient: 'radio', hazard: 'Dispatch call queues overloading' },
  'public-alert-failure': { id: 'public-alert-failure', effects: [effect('silence', 0.34, 3), effect('alarm', 0.24, 1.6), effect('radio', 0.22, 2.6)], ambient: 'radio', hazard: 'Warning sirens silent across the alert network' },
  'weather-radar-offline': { id: 'weather-radar-offline', effects: [effect('silence', 0.28, 3), effect('radio', 0.3, 3), effect('machinery', 0.2, 2.6)], ambient: 'radio', hazard: 'Radar displays dark and storm tracking missing' },
  'digital-signage-jamming': { id: 'digital-signage-jamming', effects: [effect('radio', 0.32, 3), effect('sparks', 0.2, 2), effect('beacon', 0.2, 1.6)], ambient: 'radio', hazard: 'Corrupted billboards and flickering signs' },
  'stranded-delivery-van': { id: 'stranded-delivery-van', effects: [effect('engine', 0.38, 3.2), effect('waterRush', 0.24, 2.6), effect('radio', 0.24, 2.4)], ambient: 'traffic', hazard: 'Delivery van trapped behind the road closure' },
  'warehouse-roof-collapse': { id: 'warehouse-roof-collapse', effects: [effect('collapse', 0.52, 2.4), effect('machinery', 0.28, 3), effect('crowd', 0.2, 2.6)], ambient: 'traffic', hazard: 'Collapsed roof with buried pallets' },
  'cargo-spill-at-depot': { id: 'cargo-spill-at-depot', effects: [effect('collapse', 0.32, 2), effect('machinery', 0.3, 3), effect('crowd', 0.18, 2.4)], ambient: 'traffic', hazard: 'Toppled containers and scattered cargo' },
  'fuel-tanker-leak': { id: 'fuel-tanker-leak', effects: [effect('engine', 0.3, 3), effect('spray', 0.28, 2.8), effect('alarm', 0.26, 1.8)], ambient: 'sirens', hazard: 'Fuel spill around the tanker' },
  'medical-supply-shortage': { id: 'medical-supply-shortage', effects: [effect('radio', 0.3, 3), effect('silence', 0.22, 2.8), effect('crowd', 0.18, 2.4)], ambient: 'radio', hazard: 'Empty clinic medical shelves' },
  'grocery-stockout': { id: 'grocery-stockout', effects: [effect('crowd', 0.3, 3), effect('radio', 0.24, 2.6), effect('silence', 0.18, 2.4)], ambient: 'crowd', hazard: 'Bare shelves at the market stalls' },
  'rail-freight-derailment': { id: 'rail-freight-derailment', effects: [effect('collapse', 0.48, 2.4), effect('explosion', 0.24, 1), effect('machinery', 0.3, 3.4), effect('siren', 0.24, 3)], ambient: 'sirens', hazard: 'Derailed wagons blocking the railway' },
  'evolved-smoke': { id: 'evolved-smoke', effects: [effect('fireCrackle', 0.38, 3.4), effect('wind', 0.28, 3), effect('siren', 0.2, 2.6)], ambient: 'sirens', hazard: 'Secondary smoke spreading through the district' },
  'evolved-outage': { id: 'evolved-outage', effects: [effect('sparks', 0.32, 2.4), effect('radio', 0.26, 2.8), effect('alarm', 0.2, 1.6)], ambient: 'radio', hazard: 'Secondary power outage affecting nearby blocks' },
  'evolved-roadblock': { id: 'evolved-roadblock', effects: [effect('collapse', 0.34, 2), effect('machinery', 0.26, 3), effect('siren', 0.22, 2.6)], ambient: 'traffic', hazard: 'New road blockage diverting emergency traffic' },
};

export const audioProfileFor = (id: string): IncidentAudioProfile =>
  INCIDENT_AUDIO[id] ?? {
    id,
    effects: [effect('radio', 0.2, 2), effect('beacon', 0.14, 1.2)],
    ambient: 'radio',
    hazard: 'Unclassified city emergency',
  };

export type VoiceContext = {
  readonly title: string;
  readonly district: string;
  readonly tile: { readonly x: number; readonly y: number };
  readonly severity: string;
};

/** Professional dispatcher-style lines. The incident name, exact grid location,
 * severity and phase-specific instruction are always spoken, never generic. */
export const voiceLineFor = (id: string, phase: IncidentAudioPhase, context: VoiceContext): string => {
  const profile = audioProfileFor(id);
  const where = `${context.district} grid ${context.tile.x},${context.tile.y}`;
  const severity = `Severity ${context.severity}.`;
  const header = `Civic Shift dispatch. ${context.title}, ${where}. ${severity} ${profile.hazard}.`;
  switch (phase) {
    case 'activation': return `${header} All units, acknowledge and stand by.`;
    case 'escalation': return `Escalation at ${where}. ${context.title}. ${severity} Upgrade response and protect residents.`;
    case 'dispatch': return `Dispatch to unit: ${context.title}, ${where}. ${severity} Proceed via the open route. Confirm arrival.`;
    case 'arrival': return `Unit on scene at ${where}. ${context.title} located. ${severity} Begin assigned work.`;
    case 'work': return `Crews working ${context.title} at ${where}. ${severity} Maintain the perimeter and report progress.`;
    case 'containment': return `${context.title} at ${where} is contained. ${severity} Continue mitigation and verify safety.`;
    case 'resolution': return `${context.title} at ${where} resolved. ${severity} Sector clear. Units may return to service.`;
    case 'failure': return `Warning. ${context.title} at ${where} has deteriorated. ${severity} Immediate reassessment required.`;
  }
};

/** Captions mirror every spoken line for accessibility. */
export const captionFor = voiceLineFor;

/** Bundled audio assets. Every library incident has a recorded ambient bed and
 * its own spoken announcement; each lifecycle step has one shared dispatcher
 * line. The synthesized system above remains a fallback if a file is missing. */
export const AUDIO_ASSETS = {
  enabled: true,
  ambient: (id: string): string => `/audio/ambient/${encodeURIComponent(id)}.ogg`,
  /** The incident's own full announcement, played when it appears. */
  incidentVoice: (id: string): string => `/audio/voice/incidents/${encodeURIComponent(id)}.mp3`,
  sfx: (kind: SoundEffectKind): string => `/audio/sfx/${encodeURIComponent(kind)}.ogg`,
  /** Shared dispatcher line for a phase: no incident name, district or severity. */
  genericVoice: (phase: IncidentAudioPhase): string => `/audio/voice/generic/${encodeURIComponent(phase)}.mp3`,
} as const;

/**
 * Shared dispatcher bank: one line per phase that is true for any incident.
 * Played whenever an incident has no recording whose every spoken detail is
 * correct right now; the caption still carries the live name, place and severity.
 */
export const GENERIC_VOICE_LINES: Readonly<Record<IncidentAudioPhase, string>> = {
  activation: 'Civic Shift dispatch. New incident reported. All units, acknowledge and stand by.',
  escalation: 'Warning. The situation is escalating. Upgrade the response and protect residents.',
  dispatch: 'Response unit dispatched. Proceed via the open route and confirm arrival.',
  arrival: 'Responders on scene. Beginning assigned work.',
  work: 'Crews are working the incident. Maintain the perimeter and report progress.',
  containment: 'Incident contained. Continue mitigation and verify safety.',
  resolution: 'Incident resolved. Sector clear. Units may return to service.',
  failure: 'Warning. Conditions have deteriorated. Immediate reassessment required.',
};

/** Incidents with their own spoken announcement: the 70-incident library. */
export type AnnouncedIncident = {
  readonly id: string;
  readonly title: string;
  readonly district: string;
  readonly summary: string;
  readonly description: string;
};

export const ANNOUNCED_INCIDENTS: readonly AnnouncedIncident[] = INCIDENT_VISUAL_SPECS;
const ANNOUNCED = new Map(ANNOUNCED_INCIDENTS.map((incident) => [incident.id, incident]));

/**
 * The incident's full spoken announcement: name, district, what is happening
 * and what is needed. Severity is left out because it changes during play;
 * the caption shows it live.
 */
export const incidentAnnouncementFor = (incident: AnnouncedIncident): string => {
  const district = DISTRICT_LABELS[incident.district as keyof typeof DISTRICT_LABELS] ?? incident.district;
  const summary = incident.summary.trim();
  const description = incident.description.trim();
  const body = description.startsWith(summary) ? description : `${summary} ${description}`;
  return `Civic Shift dispatch. ${incident.title}, ${district} district. ${body} All units, acknowledge and respond.`;
};

export type VoiceClip = {
  /** Recording to play. */
  readonly path: string;
  /** What that recording says. */
  readonly spoken: string;
  /** Caption shown while it plays. */
  readonly caption: string;
  readonly kind: 'incident' | 'generic';
};

/**
 * Pick the recording for an incident event. When an incident appears, its own
 * full announcement plays. Every later step (dispatch, arrival, work, …) uses
 * the one shared line for that step; the caption then carries the incident's
 * live name, place and severity.
 */
export const voiceClipFor = (id: string, phase: IncidentAudioPhase, context: VoiceContext): VoiceClip => {
  const incident = ANNOUNCED.get(id);
  if (phase === 'activation' && incident) {
    const spoken = incidentAnnouncementFor(incident);
    return { path: AUDIO_ASSETS.incidentVoice(id), spoken, caption: spoken, kind: 'incident' };
  }
  return {
    path: AUDIO_ASSETS.genericVoice(phase),
    spoken: GENERIC_VOICE_LINES[phase],
    caption: voiceLineFor(id, phase, context),
    kind: 'generic',
  };
};
