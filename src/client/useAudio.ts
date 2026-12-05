import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AMBIENT_LAYERS,
  AUDIO_ASSETS,
  SOUND_MOTIFS,
  VOLUME_STEPS,
  ambientMixFor,
  audioProfileFor,
  nextVolume,
  voiceLineFor,
  type AmbientLayer,
  type AmbientState,
  type IncidentAudioPhase,
  type Sound,
  type SoundEffectKind,
  type VoiceContext,
} from '../shared/audio';

export type { Sound } from '../shared/audio';

export type AudioChannels = { ambient: number; effects: number; voice: number; music: number };
export type Caption = { readonly id: string; readonly text: string; readonly phase: IncidentAudioPhase };
export type IncidentAudioEvent = {
  readonly id: string;
  readonly phase: IncidentAudioPhase;
  readonly tile: { readonly x: number; readonly y: number };
  readonly context: VoiceContext;
};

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

/** Build one original, incident-specific effect. Every sound is synthesized
 * from oscillators/noise at runtime — no downloaded assets or licences. */
const createEffect = (
  ctx: AudioContext,
  kind: SoundEffectKind,
  peak: number,
  seconds: number,
  buffer: AudioBuffer,
): (() => void) => {
  const start = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + Math.min(0.12, seconds * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);

  const sources: (AudioBufferSourceNode | OscillatorNode)[] = [];
  const modulators: OscillatorNode[] = [];
  const connectNoise = (filterType: BiquadFilterType, cutoff: number, q?: number) => {
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = cutoff;
    if (q !== undefined) filter.Q.value = q;
    noise.connect(filter);
    filter.connect(gain);
    noise.start(start);
    noise.stop(start + seconds + 0.05);
    sources.push(noise);
  };
  const tone = (type: OscillatorType, frequency: number, target?: AudioParam, depth?: number) => {
    const oscillator = ctx.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.connect(gain);
    oscillator.start(start);
    oscillator.stop(start + seconds + 0.05);
    sources.push(oscillator);
    if (target && depth !== undefined) {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 7;
      const amount = ctx.createGain();
      amount.gain.value = depth;
      lfo.connect(amount);
      amount.connect(target);
      lfo.start(start);
      lfo.stop(start + seconds + 0.05);
      modulators.push(lfo);
    }
    return oscillator;
  };

  switch (kind) {
    case 'waterRush': connectNoise('lowpass', 1200); break;
    case 'spray': connectNoise('highpass', 2200); break;
    case 'steam': connectNoise('highpass', 1500); break;
    case 'rain': connectNoise('bandpass', 3000, 0.6); break;
    case 'wind': connectNoise('lowpass', 480); break;
    case 'hail': connectNoise('highpass', 4200); break;
    case 'fireCrackle': {
      connectNoise('bandpass', 1800, 1.2);
      const flutter = ctx.createOscillator();
      flutter.type = 'square';
      flutter.frequency.value = 14;
      const amount = ctx.createGain();
      amount.gain.value = peak * 0.4;
      flutter.connect(amount);
      amount.connect(gain.gain);
      flutter.start(start);
      flutter.stop(start + seconds + 0.05);
      modulators.push(flutter);
      break;
    }
    case 'collapse': connectNoise('lowpass', 280); break;
    case 'explosion': connectNoise('lowpass', 180); break;
    case 'crowd': connectNoise('bandpass', 780, 0.8); break;
    case 'evacuation': {
      connectNoise('bandpass', 920, 0.8);
      tone('sine', 620, gain.gain, peak * 0.25);
      break;
    }
    case 'machinery': case 'pump': case 'engine': {
      connectNoise('lowpass', 700);
      tone('sawtooth', kind === 'engine' ? 90 : 130);
      break;
    }
    case 'glass': {
      tone('sine', 2200);
      tone('triangle', 3100);
      break;
    }
    case 'sparks': {
      tone('square', 3200);
      tone('sawtooth', 2400, gain.gain, peak * 0.3);
      break;
    }
    case 'siren': {
      const siren = tone('sawtooth', 640);
      siren.frequency.linearRampToValueAtTime(920, start + seconds * 0.5);
      siren.frequency.linearRampToValueAtTime(640, start + seconds);
      break;
    }
    case 'radio': {
      connectNoise('bandpass', 1900, 1.1);
      tone('square', 7.3, gain.gain, peak * 0.45);
      break;
    }
    case 'alarm': {
      tone('square', 880);
      tone('square', 660, gain.gain, peak * 0.3);
      break;
    }
    case 'beacon': tone('sine', 1200, gain.gain, peak * 0.5); break;
    case 'drip': tone('sine', 880, gain.gain, peak * 0.7); break;
    case 'thunder': connectNoise('lowpass', 160); break;
    case 'silence': break;
  }

  return () => {
    for (const source of sources) { try { source.stop(); } catch { /* stopped */ } }
    for (const modulator of modulators) { try { modulator.stop(); } catch { /* stopped */ } }
    try { gain.disconnect(); } catch { /* disconnected */ }
  };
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
  const channelsRef = useRef<AudioChannels>({ ambient: 1, effects: 1, voice: 1, music: 1 });
  const [channels, setChannelsState] = useState<AudioChannels>(channelsRef.current);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const focusRef = useRef<{ x: number; y: number } | null>(null);
  const effectsBusRef = useRef<GainNode | null>(null);
  const voiceBusRef = useRef<GainNode | null>(null);
  const musicGainRef = useRef<GainNode | null>(null);
  const bufferCacheRef = useRef<Map<string, AudioBuffer | null>>(new Map());
  const incidentAmbientRef = useRef<{ id: string; stop: () => void; gain: GainNode; level: number } | null>(null);
  const activeEffectsRef = useRef<Map<string, Set<() => void>>>(new Map());
  const utterancesRef = useRef<Map<string, SpeechSynthesisUtterance>>(new Map());
  const captionTimersRef = useRef<number[]>([]);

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
    if (!effectsBusRef.current) {
      const bus = ctx.createGain();
      bus.gain.value = channelsRef.current.effects * volumeRef.current;
      bus.connect(ctx.destination);
      effectsBusRef.current = bus;
    }
    if (!voiceBusRef.current) {
      const bus = ctx.createGain();
      bus.gain.value = channelsRef.current.voice * volumeRef.current;
      bus.connect(ctx.destination);
      voiceBusRef.current = bus;
    }
    if (!musicGainRef.current) {
      const gain = ctx.createGain();
      gain.gain.value = channelsRef.current.music * volumeRef.current * 0.07;
      gain.connect(ctx.destination);
      for (const frequency of [110, 164.81]) {
        const oscillator = ctx.createOscillator();
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        oscillator.connect(gain);
        oscillator.start();
      }
      musicGainRef.current = gain;
    }
    const currentVolume = volumeRef.current;
    const mix = ambientMixFor(desiredRef.current);
    const hidden = typeof document !== 'undefined' && document.hidden;
    for (const layer of Object.keys(AMBIENT_LAYERS) as AmbientLayer[]) {
      const nodes = layers.get(layer);
      if (!nodes) continue;
      const target = currentVolume === 0 || hidden
        ? 0
        : AMBIENT_LAYERS[layer].gain * mix[layer] * currentVolume * channelsRef.current.ambient;
      nodes.gain.gain.cancelScheduledValues(ctx.currentTime);
      nodes.gain.gain.setValueAtTime(nodes.gain.gain.value, ctx.currentTime);
      nodes.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
    }
    // The effects, voice, music and incident-ambience buses must follow the
    // master mute/volume too, not just the ambient layers.
    const now = ctx.currentTime;
    if (effectsBusRef.current) {
      effectsBusRef.current.gain.setTargetAtTime(channelsRef.current.effects * currentVolume, now, 0.05);
    }
    if (voiceBusRef.current) {
      voiceBusRef.current.gain.setTargetAtTime(channelsRef.current.voice * currentVolume, now, 0.05);
    }
    if (musicGainRef.current) {
      musicGainRef.current.gain.setTargetAtTime(channelsRef.current.music * currentVolume * 0.07, now, 0.05);
    }
    const incidentAmbient = incidentAmbientRef.current;
    if (incidentAmbient) {
      incidentAmbient.gain.gain.setTargetAtTime(
        channelsRef.current.ambient * currentVolume * incidentAmbient.level * 0.5, now, 0.05,
      );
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

  /** Independent channel controls: ambient beds, one-shot effects, voices, music. */
  const setChannels = useCallback((next: Partial<AudioChannels>) => {
    channelsRef.current = { ...channelsRef.current, ...next };
    setChannelsState(channelsRef.current);
    const ctx = contextRef.current;
    if (ctx) {
      applyAmbient(ctx);
      if (effectsBusRef.current) {
        effectsBusRef.current.gain.setTargetAtTime(
          channelsRef.current.effects * volumeRef.current, ctx.currentTime, 0.05,
        );
      }
      if (voiceBusRef.current) {
        voiceBusRef.current.gain.setTargetAtTime(
          channelsRef.current.voice * volumeRef.current, ctx.currentTime, 0.05,
        );
      }
      if (musicGainRef.current) {
        musicGainRef.current.gain.setTargetAtTime(
          channelsRef.current.music * volumeRef.current * 0.07, ctx.currentTime, 0.05,
        );
      }
    }
  }, [applyAmbient]);

  /** Spatial attenuation: the selected incident is the loudest point in the mix. */
  const setIncidentFocus = useCallback((tile: { x: number; y: number } | null) => {
    focusRef.current = tile;
  }, []);

  const spatialGain = useCallback((tile: { x: number; y: number }): number => {
    const focus = focusRef.current;
    if (!focus) return 0.65;
    const distance = Math.abs(focus.x - tile.x) + Math.abs(focus.y - tile.y);
    return Math.max(0.12, 1 / (1 + distance * 0.22));
  }, []);

  const loadBuffer = useCallback(async (path: string): Promise<AudioBuffer | null> => {
    const cached = bufferCacheRef.current.get(path);
    if (cached !== undefined) return cached;
    try {
      const response = await fetch(path);
      if (!response.ok) throw new Error(`audio ${response.status}`);
      const bytes = await response.arrayBuffer();
      const ctx = contextRef.current;
      if (!ctx) return null;
      const buffer = await ctx.decodeAudioData(bytes);
      bufferCacheRef.current.set(path, buffer);
      return buffer;
    } catch {
      bufferCacheRef.current.set(path, null);
      return null;
    }
  }, []);

  const playRecorded = useCallback(async (
    path: string,
    bus: GainNode,
    level: number,
    loop = false,
    onStop?: () => void,
  ): Promise<(() => void) | null> => {
    const buffer = await loadBuffer(path);
    const ctx = contextRef.current;
    if (!buffer || !ctx) return null;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    const gain = ctx.createGain();
    gain.gain.value = level;
    source.connect(gain);
    gain.connect(bus);
    source.start();
    const stop = () => {
      try { source.stop(); } catch { /* already stopped */ }
      try { source.disconnect(); } catch { /* disconnected */ }
      try { gain.disconnect(); } catch { /* disconnected */ }
      onStop?.();
    };
    return stop;
  }, [loadBuffer]);

  const stopIncidentAudio = useCallback((id: string) => {
    const ambient = incidentAmbientRef.current;
    if (ambient && ambient.id === id) {
      ambient.stop();
      try { ambient.gain.disconnect(); } catch { /* disconnected */ }
      incidentAmbientRef.current = null;
    }
    const active = activeEffectsRef.current.get(id);
    if (active) {
      for (const stop of active) stop();
      active.clear();
      activeEffectsRef.current.delete(id);
    }
    const utterance = utterancesRef.current.get(id);
    if (utterance && typeof speechSynthesis !== 'undefined') {
      try { speechSynthesis.cancel(); } catch { /* unavailable */ }
      utterancesRef.current.delete(id);
    }
    setCaptions((current) => current.filter((caption) => caption.id !== id));
  }, []);

  const speak = useCallback((id: string, text: string, phase: IncidentAudioPhase, level = 1) => {
    if (!voiceEnabled || volumeRef.current === 0 || channelsRef.current.voice === 0) return;
    const ctx = ensureContext();
    if (ctx && voiceBusRef.current && AUDIO_ASSETS.enabled) {
      void playRecorded(AUDIO_ASSETS.voice(id, phase), voiceBusRef.current, level).then((stop) => {
        if (!stop) return;
        const set = activeEffectsRef.current.get(id) ?? new Set<() => void>();
        set.add(stop);
        activeEffectsRef.current.set(id, set);
        window.setTimeout(() => {
          set.delete(stop);
          if (set.size === 0) activeEffectsRef.current.delete(id);
        }, 12000);
      });
    } else if (typeof speechSynthesis !== 'undefined') {
      try {
        speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'en-US';
        utterance.rate = 1;
        utterance.pitch = 1;
        utterance.volume = channelsRef.current.voice * volumeRef.current;
        utterance.onend = () => utterancesRef.current.delete(id);
        utterance.onerror = () => utterancesRef.current.delete(id);
        utterancesRef.current.set(id, utterance);
        speechSynthesis.speak(utterance);
      } catch {
        // TTS is decorative; captions still deliver the message.
      }
    }
    if (captionsEnabled) {
      const entry: Caption = { id, text, phase };
      const timer = window.setTimeout(() => {
        setCaptions((current) => current.filter((caption) => caption !== entry));
      }, 7000);
      captionTimersRef.current.push(timer);
      setCaptions((current) => [...current.filter((caption) => caption.id !== id), entry].slice(-3));
    }
  }, [voiceEnabled, captionsEnabled, ensureContext, playRecorded]);

  /** Main event entry point: sound effects + voice + caption for one incident phase. */
  const playIncidentAudio = useCallback((event: IncidentAudioEvent) => {
    const { id, phase, tile, context } = event;
    if (phase === 'resolution' || phase === 'failure') stopIncidentAudio(id);
    if (volumeRef.current === 0 || document.hidden) {
      if (phase === 'resolution' || phase === 'failure') return;
    }
    const profile = audioProfileFor(id);
    const ctx = ensureContext();
    const level = spatialGain(tile);
    if (ctx && !document.hidden) {
      if (!noiseRef.current) noiseRef.current = noiseBuffer(ctx);
      const set = activeEffectsRef.current.get(id) ?? new Set<() => void>();
      // Cap concurrent layers so a busy city never becomes chaotic.
      const top = [...profile.effects].sort((a, b) => b.gain - a.gain).slice(0, 3);
      for (const spec of top) {
        if (set.size >= 6) break;
        if (AUDIO_ASSETS.enabled && effectsBusRef.current) {
          void playRecorded(AUDIO_ASSETS.sfx(spec.kind), effectsBusRef.current, spec.gain * level).then((stop) => {
            if (!stop) return;
            set.add(stop);
            activeEffectsRef.current.set(id, set);
            window.setTimeout(() => {
              set.delete(stop);
              if (set.size === 0) activeEffectsRef.current.delete(id);
            }, 12000);
          });
        } else {
          const stop = createEffect(
            ctx, spec.kind, spec.gain * level, spec.seconds, noiseRef.current,
          );
          set.add(stop);
          window.setTimeout(() => { set.delete(stop); if (set.size === 0) activeEffectsRef.current.delete(id); }, spec.seconds * 1000 + 80);
        }
      }
      activeEffectsRef.current.set(id, set);

      // A distinct recorded ambient bed follows the incident while it is active.
      if (AUDIO_ASSETS.enabled && (phase === 'activation' || phase === 'dispatch' || phase === 'arrival')) {
        const ambient = incidentAmbientRef.current;
        if (ambient && ambient.id !== id) {
          ambient.stop();
          try { ambient.gain.disconnect(); } catch { /* disconnected */ }
          incidentAmbientRef.current = null;
        }
        if (!incidentAmbientRef.current) {
          const ambientGain = ctx.createGain();
          ambientGain.gain.value = channelsRef.current.ambient * volumeRef.current * level * 0.5;
          ambientGain.connect(ctx.destination);
          void playRecorded(AUDIO_ASSETS.ambient(id), ambientGain, 1, true).then((stop) => {
            if (!stop) {
              try { ambientGain.disconnect(); } catch { /* disconnected */ }
              return;
            }
            incidentAmbientRef.current = { id, stop, gain: ambientGain, level };
            // Keep a stop handle even when the source is not exposed.
            const set = activeEffectsRef.current.get(id) ?? new Set<() => void>();
            set.add(stop);
            activeEffectsRef.current.set(id, set);
          });
        }
      }
    }
    const line = voiceLineFor(id, phase, context);
    speak(id, line, phase, level);
  }, [ensureContext, spatialGain, speak, stopIncidentAudio, playRecorded]);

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
    for (const timer of captionTimersRef.current) window.clearTimeout(timer);
    captionTimersRef.current = [];
    for (const active of activeEffectsRef.current.values()) {
      for (const stop of active) stop();
    }
    activeEffectsRef.current.clear();
    const ambient = incidentAmbientRef.current;
    if (ambient) {
      ambient.stop();
      try { ambient.gain.disconnect(); } catch { /* disconnected */ }
      incidentAmbientRef.current = null;
    }
    if (typeof speechSynthesis !== 'undefined') {
      try { speechSynthesis.cancel(); } catch { /* unavailable */ }
    }
    utterancesRef.current.clear();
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
    channels,
    setChannels,
    captions,
    voiceEnabled,
    setVoiceEnabled,
    captionsEnabled,
    setCaptionsEnabled,
    setIncidentFocus,
    playIncidentAudio,
    stopIncidentAudio,
  };
};
