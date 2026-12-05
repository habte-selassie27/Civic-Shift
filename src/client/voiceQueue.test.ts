import { describe, expect, it } from 'vitest';
import type { IncidentAudioPhase } from '../shared/audio';
import { dropVoicesFor, enqueueVoice, MAX_QUEUE, readingTimeMs, ROUTINE_STALE_MS, takeVoice, type VoiceItem } from './voiceQueue';

const line = (id: string, phase: IncidentAudioPhase, queuedAt = 0): VoiceItem =>
  ({ id, phase, text: `${id} ${phase}`, path: `/audio/voice/${id}-${phase}.mp3`, level: 1, queuedAt });

const fill = (items: readonly VoiceItem[]): VoiceItem[] =>
  items.reduce<VoiceItem[]>((queue, item) => enqueueVoice(queue, item), []);

describe('dispatcher voice queue', () => {
  it('says a whole shift of activations one after another, in arrival order', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `incident-${i}`);
    let queue = fill(ids.map((id, i) => line(id, 'activation', i)));
    const spoken: string[] = [];
    for (;;) {
      const { item, rest } = takeVoice(queue, 10);
      if (!item) break;
      spoken.push(item.id);
      queue = rest;
    }
    expect(spoken).toEqual(ids);
  });

  it('puts urgent lines ahead of routine ones', () => {
    const queue = fill([line('a', 'activation', 0), line('b', 'work', 1), line('c', 'failure', 2), line('d', 'arrival', 3)]);
    expect(queue.map((item) => item.phase)).toEqual(['failure', 'arrival', 'work', 'activation']);
  });

  it('keeps only the newest unspoken line for each incident', () => {
    const queue = fill([line('a', 'activation', 0), line('b', 'activation', 1), line('a', 'dispatch', 2)]);
    expect(queue.filter((item) => item.id === 'a').map((item) => item.phase)).toEqual(['dispatch']);
    expect(queue).toHaveLength(2);
  });

  it('drops stale routine lines but always says urgent ones', () => {
    const queue = fill([line('a', 'work', 0), line('b', 'failure', 0)]);
    const later = ROUTINE_STALE_MS + 1;
    const first = takeVoice(queue, later);
    expect(first.item?.id).toBe('b');
    expect(takeVoice(first.rest, later).item).toBeNull();
  });

  it('caps the backlog', () => {
    const queue = fill(Array.from({ length: MAX_QUEUE + 5 }, (_, i) => line(`x${i}`, 'activation', i)));
    expect(queue).toHaveLength(MAX_QUEUE);
  });

  it('can clear an incident and estimates caption reading time', () => {
    const queue = fill([line('a', 'work', 0), line('b', 'work', 1)]);
    expect(dropVoicesFor(queue, 'a').map((item) => item.id)).toEqual(['b']);
    expect(readingTimeMs('one two')).toBe(2500);
    expect(readingTimeMs(Array.from({ length: 26 }, () => 'w').join(' '))).toBe(10000);
  });
});
