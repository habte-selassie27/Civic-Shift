import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AMBIENT_LAYERS,
  SOUND_MOTIFS,
  VOLUME_STEPS,
  ambientMixFor,
  nextVolume,
  type AmbientLayer,
  type AmbientState,
  type Sound,
} from '../shared/audio';

export type { Sound } from '../shared/audio';

type LayerNodes = {
  readonly source: AudioBufferSourceNode | OscillatorNode;
  readonly filter: BiquadFilterNode;
  readonly gain: GainNode;
  readonly modulators: readonly OscillatorNode[];
};

const DEFAULT_VOLUME = 0.7;

/** Deterministic noise buffer so ambient beds are reproducible, not Math.random. */
const noiseBuffer = (ctx: AudioContext): AudioBuffer => {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let state = 0x9e3779b9;
  let smoothed = 0;
  for (let index = 0; index < data.length; index += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const white = (state / 4294967296) * 2 - 1;
    smoothed = (smoothed + 0.02 * white) / 1.02;
    data[index] = smoothed * 3.2;
  }
  return buffer;
};

/** Build one independent city voice. Sirens use a swept oscillator; everything
 * else is filtered deterministic noise. Radio gets a slow amplitude flutter. */
const createLayer = (
  ctx: AudioContext,
  layer: AmbientLayer,
  buffer: AudioBuffer,
): LayerNodes => {
  const settings = AMBIENT_LAYERS[layer];
  const modulators: OscillatorNode[] = [];

  let source: AudioBufferSourceNode | OscillatorNode;
  let modulatorTarget: AudioParam | null = null;
  if (settings.source === 'siren') {
    const oscillator = ctx.createOscillator();
    oscillator.type = 'sawtooth';
    oscillator.frequency.value = 640;
    source = oscillator;
    modulatorTarget = oscillator.frequency;
  } else {
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    source = noise;
  }

  const filter = ctx.createBiquadFilter();
  filter.type = settings.filter;
  filter.frequency.value = settings.cutoff;
  if (settings.q !== undefined) filter.Q.value = settings.q;

  const gain = ctx.createGain();
  gain.gain.value = 0;

  if (layer === 'radio' && !modulatorTarget) modulatorTarget = gain.gain;
  if (modulatorTarget) {
    const lfo = ctx.createOscillator();
    lfo.type = layer === 'radio' ? 'square' : 'sine';
    lfo.frequency.value = layer === 'radio' ? 7.3 : 0.75;
    const depth = ctx.createGain();
    depth.gain.value = layer === 'radio' ? 0.3 : 130;
    lfo.connect(depth);
    depth.connect(modulatorTarget);
    modulators.push(lfo);
  }

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start();
  for (const modulator of modulators) modulator.start();
  return { source, filter, gain, modulators };
};

/** Synthesized cues + a layered city ambience. No assets, no autoplay. */
export const useAudio = () => {
  const [volume, setVolume] = useState(() => {
    try {
      const stored = window.sessionStorage.getItem('civic-shift:volume');
      const parsed = stored === null ? DEFAULT_VOLUME : Number(stored);
      return VOLUME_STEPS.includes(parsed as (typeof VOLUME_STEPS)[number]) ? parsed : DEFAULT_VOLUME;
    } catch {
      return DEFAULT_VOLUME;
    }
  });
  const [ambientTick, setAmbientTick] = useState(0);
  const lastAudibleRef = useRef(DEFAULT_VOLUME);
  const volumeRef = useRef(volume);
  const contextRef = useRef<AudioContext | null>(null);
  const noiseRef = useRef<AudioBuffer | null>(null);
  const layersRef = useRef<Map<AmbientLayer, LayerNodes> | null>(null);
  const desiredRef = useRef<AmbientState>({
    weather: 'clear',
    night: false,
    waterLevel: 16,
    activity: 0,
  });

  useEffect(() => {
    volumeRef.current = volume;
    try {
      window.sessionStorage.setItem('civic-shift:volume', String(volume));
    } catch {
      // Storage may be unavailable; audio still works for this session.
    }
  }, [volume]);

  // Remember the last audible level so mute can restore exactly what was lost.
  useEffect(() => {
    if (volume > 0) lastAudibleRef.current = volume;
  }, [volume]);

  const applyAmbient = useCallback((ctx: AudioContext) => {
    if (!noiseRef.current) noiseRef.current = noiseBuffer(ctx);
    let layers = layersRef.current;
    if (!layers) {
      layers = new Map<AmbientLayer, LayerNodes>();
      for (const layer of Object.keys(AMBIENT_LAYERS) as AmbientLayer[]) {
        layers.set(layer, createLayer(ctx, layer, noiseRef.current));
      }
      layersRef.current = layers;
    }
    const currentVolume = volumeRef.current;
    const mix = ambientMixFor(desiredRef.current);
    const hidden = typeof document !== 'undefined' && document.hidden;
    for (const layer of Object.keys(AMBIENT_LAYERS) as AmbientLayer[]) {
      const nodes = layers.get(layer);
      if (!nodes) continue;
      const target = currentVolume === 0 || hidden ? 0 : AMBIENT_LAYERS[layer].gain * mix[layer] * currentVolume;
      nodes.gain.gain.cancelScheduledValues(ctx.currentTime);
      nodes.gain.gain.setValueAtTime(nodes.gain.gain.value, ctx.currentTime);
      nodes.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
    }
  }, []);

  // Keep the live mix in sync whenever the volume changes.
  useEffect(() => {
    const ctx = contextRef.current;
    if (ctx) applyAmbient(ctx);
  }, [volume, applyAmbient]);

  const ensureContext = useCallback((force = false): AudioContext | null => {
    if (volume === 0 && !force) return null;
    try {
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      const ctx = contextRef.current ?? new AudioCtor();
      contextRef.current = ctx;
      if (ctx.state === 'suspended') void ctx.resume();
      applyAmbient(ctx);
      return ctx;
    } catch {
      return null;
    }
  }, [applyAmbient, volume]);

  const play = useCallback(
    (sound: Sound) => {
      if (volume === 0) return;
      const ctx = ensureContext();
      if (!ctx) return;
      try {
        const motif = SOUND_MOTIFS[sound];
        motif.notes.forEach((frequency, index) => {
          const start = ctx.currentTime + index * motif.interval;
          const oscillator = ctx.createOscillator();
          const gain = ctx.createGain();
          oscillator.type = motif.waveform;
          oscillator.frequency.setValueAtTime(frequency, start);
          const peak = motif.gain * volume;
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + motif.duration);

          let node: AudioNode = gain;
          if (motif.filter !== undefined) {
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(motif.filter, start);
            gain.connect(filter);
            node = filter;
          }
          oscillator.connect(gain);
          node.connect(ctx.destination);
          oscillator.start(start);
          oscillator.stop(start + motif.duration + 0.02);
        });
      } catch {
        // Audio is decorative; never block gameplay.
      }
    },
    [ensureContext, volume],
  );

  /** Feed the derived world state into the city mix. */
  const setAmbient = useCallback((input: {
    weather: string;
    night: boolean;
    waterLevel: number;
    activity?: number;
  }) => {
    desiredRef.current = { ...desiredRef.current, ...input };
    setAmbientTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    const ctx = contextRef.current;
    if (ctx) applyAmbient(ctx);
  }, [applyAmbient, ambientTick]);

  // Browsers only allow audio after a user gesture. Arm the context on the
  // player's first click/key press anywhere in the post, not just the mute
  // button, so the city ambience starts as soon as interaction is allowed.
  useEffect(() => {
    const arm = () => { ensureContext(); };
    const options = { once: true, capture: true } as const;
    document.addEventListener('pointerdown', arm, options);
    document.addEventListener('keydown', arm, options);
    return () => {
      document.removeEventListener('pointerdown', arm, true);
      document.removeEventListener('keydown', arm, true);
    };
  }, [ensureContext]);

  useEffect(() => {
    const onVisibility = () => {
      const ctx = contextRef.current;
      if (!ctx) return;
      if (!document.hidden && ctx.state === 'suspended') void ctx.resume();
      applyAmbient(ctx);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [applyAmbient]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (ambientMixFor(desiredRef.current).birds > 0 && !document.hidden) play('bird');
    }, 14_000);
    return () => window.clearInterval(timer);
  }, [play, ambientTick]);

  useEffect(() => () => {
    const layers = layersRef.current;
    if (layers) {
      for (const nodes of layers.values()) {
        try { nodes.source.stop(); } catch { /* already stopped */ }
        for (const modulator of nodes.modulators) {
          try { modulator.stop(); } catch { /* already stopped */ }
        }
      }
      layersRef.current = null;
    }
    const ctx = contextRef.current;
    if (ctx) void ctx.close().catch(() => undefined);
  }, []);

  const toggleMute = useCallback(() => {
    if (volume === 0) {
      const next = lastAudibleRef.current > 0 ? lastAudibleRef.current : DEFAULT_VOLUME;
      ensureContext(true);
      setVolume(next);
    } else {
      lastAudibleRef.current = volume;
      setVolume(0);
    }
  }, [volume, ensureContext]);

  const increaseVolume = useCallback(() => {
    const found = VOLUME_STEPS.findIndex((step) => step === volume);
    const next = VOLUME_STEPS[Math.min((found === -1 ? 0 : found) + 1, VOLUME_STEPS.length - 1)]!;
    if (next === volume) return;
    lastAudibleRef.current = next;
    ensureContext(true);
    setVolume(next);
  }, [volume, ensureContext]);

  const decreaseVolume = useCallback(() => {
    const found = VOLUME_STEPS.findIndex((step) => step === volume);
    const next = VOLUME_STEPS[Math.max((found === -1 ? 0 : found) - 1, 0)]!;
    if (next === volume) return;
    if (next > 0) lastAudibleRef.current = next;
    ensureContext(true);
    setVolume(next);
  }, [volume, ensureContext]);

  const cycleVolume = useCallback(() => {
    const next = nextVolume(volume);
    if (next > 0) {
      lastAudibleRef.current = next;
      ensureContext(true);
    }
    setVolume(next);
  }, [volume, ensureContext]);

  return {
    volume,
    muted: volume === 0,
    toggleMute,
    increaseVolume,
    decreaseVolume,
    cycleVolume,
    play,
    setAmbient,
  };
};
