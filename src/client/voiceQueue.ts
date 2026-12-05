/**
 * Dispatcher radio queue: one voice line at a time, like a real dispatch
 * channel. Pure functions so the ordering rules can be tested without audio.
 *
 * - Urgent lines jump ahead: failure, escalation, resolution, arrival.
 * - One pending line per incident: a newer update replaces an older one that
 *   has not been spoken yet, so the radio never reports stale progress.
 * - Routine lines that waited too long are dropped; urgent ones are always said.
 * - The queue is capped so a busy city cannot build an endless backlog.
 */
import type { IncidentAudioPhase } from '../shared/audio';

export type VoiceItem = {
  readonly id: string;
  readonly phase: IncidentAudioPhase;
  /** Caption: the live line with name, place and severity. */
  readonly text: string;
  /** Recording to play for this line (the incident's own, or the shared phase line). */
  readonly path: string;
  readonly level: number;
  readonly queuedAt: number;
};

/** Lower is said sooner. */
export const VOICE_PRIORITY: Readonly<Record<IncidentAudioPhase, number>> = {
  failure: 0,
  escalation: 1,
  resolution: 2,
  arrival: 3,
  dispatch: 4,
  containment: 5,
  work: 6,
  activation: 7,
};

const URGENT: ReadonlySet<IncidentAudioPhase> = new Set(['failure', 'escalation', 'resolution', 'arrival']);

/** A whole shift's activations (10–13 incidents) fit, plus a few updates. */
export const MAX_QUEUE = 14;
/** Routine lines older than this are no longer news. */
export const ROUTINE_STALE_MS = 90_000;
/** Silence between two lines, so each one is heard on its own. */
export const VOICE_GAP_MS = 1200;

const order = (a: VoiceItem, b: VoiceItem): number =>
  VOICE_PRIORITY[a.phase] - VOICE_PRIORITY[b.phase] || a.queuedAt - b.queuedAt;

/** Add a line: replaces that incident's unspoken line, keeps priority order, caps length. */
export const enqueueVoice = (queue: readonly VoiceItem[], item: VoiceItem): VoiceItem[] => {
  const next = [...queue.filter((queued) => queued.id !== item.id), item].sort(order);
  // Over the cap, drop from the back: the least urgent, most recent routine line.
  return next.slice(0, MAX_QUEUE);
};

/** Take the next line to say, dropping routine lines that went stale. */
export const takeVoice = (
  queue: readonly VoiceItem[],
  nowMs: number,
): { readonly item: VoiceItem | null; readonly rest: VoiceItem[] } => {
  const fresh = queue.filter((queued) => URGENT.has(queued.phase) || nowMs - queued.queuedAt <= ROUTINE_STALE_MS);
  const [item, ...rest] = fresh;
  return { item: item ?? null, rest };
};

/** Remove an incident's unspoken lines (e.g. it was just resolved or cleared). */
export const dropVoicesFor = (queue: readonly VoiceItem[], id: string): VoiceItem[] =>
  queue.filter((queued) => queued.id !== id);

/** Reading time for a caption when no recording plays (muted, voice off, or missing clip). */
export const readingTimeMs = (text: string): number =>
  Math.max(2500, Math.round((text.split(/\s+/).filter(Boolean).length / 2.6) * 1000));
