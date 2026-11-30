import { context } from '@devvit/web/server';
import { hashString } from '../shared/daily';
import type { TrustedIdentity } from '../shared/types';

/** One town per installation; never share state across subreddits by accident. */
export const installationScope = (): string => {
  const name = context.subredditName;
  if (name && name.length > 0) return `sub:${name.toLowerCase()}`;
  return `install:${context.subredditId ?? 'local'}`;
};

/**
 * Player identity is derived exclusively from trusted Devvit server context.
 * Client-supplied user IDs are never accepted.
 */
export const trustedIdentity = (): TrustedIdentity | null => {
  const raw = context.userId;
  if (!raw) return null;
  const id = String(raw);
  const playerKey =
    hashString(id).toString(16).padStart(8, '0') +
    hashString(`civic-shift:${id}`).toString(16).padStart(8, '0');
  return { playerKey, username: context.username ?? 'redditor' };
};

export const serverNow = (): Date => new Date();
