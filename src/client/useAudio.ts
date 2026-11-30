import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AMBIENT_SETTINGS,
  SOUND_MOTIFS,
  VOLUME_STEPS,
  ambientKindFor,
  nextVolume,
  type Sound,
} from '../shared/audio';

export type { Sound } from '../shared/audio';

type AmbientNodes = {
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
  readonly filter: BiquadFilterNode;
};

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

/** Synthesized cues + an optional ambient bed. No assets, no autoplay. */
export const useAudio = () => {
  const [volume, setVolume] = useState(() => {
    try {
      const stored = window.sessionStorage.getItem('civic-shift:volume');
      const parsed = stored === null ? 0.45 : Number(stored);
      return VOLUME_STEPS.includes(parsed as (typeof VOLUME_STEPS)[number]) ? parsed : 0.45;
    } catch {
      return 0.45;
    }
  });
  const [ambientTick, setAmbientTick] = useState(0);
  const contextRef = useRef<AudioContext | null>(null);
  const ambientRef = useRef<AmbientNodes | null>(null);
  const desiredRef = useRef({ weather: 'clear', night: false, waterLevel: 16 });

  useEffect(() => {
    try {
      window.sessionStorage.setItem('civic-shift:volume', String(volume));
    } catch {
      // Storage may be unavailable; audio still works for this session.
    }
  }, [volume]);

  const applyAmbient = useCallback((ctx: AudioContext) => {
    let nodes = ambientRef.current;
    if (!nodes) {
      const source = ctx.createBufferSource();
      source.buffer = noiseBuffer(ctx);
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();
      nodes = { source, gain, filter };
      ambientRef.current = nodes;
    }
    const { weather, night, waterLevel } = desiredRef.current;
    const kind = ambientKindFor(weather, night, waterLevel);
    const settings = AMBIENT_SETTINGS[kind];
    const hidden = typeof document !== 'undefined' && document.hidden;
    const target = volume === 0 || hidden ? 0 : settings.gain * volume;
    nodes.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.5);
    nodes.filter.frequency.setTargetAtTime(settings.cutoff, ctx.currentTime, 0.6);
  }, [volume]);

  const ensureContext = useCallback((): AudioContext | null => {
    if (volume === 0) return null;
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

  /** Feed the derived world state into the ambient bed. */
  const setAmbient = useCallback((input: { weather: string; night: boolean; waterLevel: number }) => {
    desiredRef.current = input;
    setAmbientTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    const ctx = contextRef.current;
    if (ctx) applyAmbient(ctx);
  }, [applyAmbient, ambientTick]);

  // Browsers only allow audio after a user gesture. Arm the context on the
  // player's first click/key press anywhere in the post, not just the mute
  // button, so the ambient bed starts as soon as interaction is allowed.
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
      const { weather, night, waterLevel } = desiredRef.current;
      if (ambientKindFor(weather, night, waterLevel) === 'birds' && !document.hidden) play('bird');
    }, 14_000);
    return () => window.clearInterval(timer);
  }, [play, ambientTick]);

  useEffect(() => () => {
    const nodes = ambientRef.current;
    if (nodes) {
      try { nodes.source.stop(); } catch { /* already stopped */ }
      ambientRef.current = null;
    }
    const ctx = contextRef.current;
    if (ctx) void ctx.close().catch(() => undefined);
  }, []);

  return {
    volume,
    muted: volume === 0,
    cycleVolume: () => {
      ensureContext();
      setVolume((current) => nextVolume(current));
    },
    play,
    setAmbient,
  };
};
