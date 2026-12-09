/** Player preference for city lighting. Visual only: never sent to the server. */
export type Lighting = 'auto' | 'day' | 'night';

export const LIGHTING_LABELS: Record<Lighting, string> = { auto: 'Auto', day: 'Day', night: 'Night' };

const KEY = 'civic-shift:lighting';
const ORDER: readonly Lighting[] = ['auto', 'day', 'night'];

export const nextLighting = (current: Lighting): Lighting => ORDER[(ORDER.indexOf(current) + 1) % ORDER.length]!;

export const readLighting = (): Lighting => {
  try {
    const stored = window.localStorage.getItem(KEY);
    return stored === 'day' || stored === 'night' ? stored : 'auto';
  } catch {
    return 'auto';
  }
};

export const saveLighting = (value: Lighting): void => {
  try {
    window.localStorage.setItem(KEY, value);
  } catch {
    // Storage can be blocked inside the Reddit iframe; the choice still lasts this session.
  }
};
