import { Hono } from 'hono';
import {
  context,
  reddit,
  redis,
  type TaskRequest,
  type TaskResponse,
} from '@devvit/web/server';
import type { MenuItemRequest, UiResponse } from '@devvit/web/shared';
import { installationScope, serverNow, trustedIdentity } from '../context';
import { redisRepository } from '../redis-repository';
import { resolveDailyCycle } from '../service';
import { syncCrewFlair } from '../flair';

/** After a day is decided: crown the new champions, retire old trophies. */
const syncAllCrewFlair = async (ctx: Parameters<typeof syncCrewFlair>[1]): Promise<void> => {
  // 25 per batch, at most 4 batches per run; anyone left updates on their next load.
  for (let batch = 0; batch < 4; batch += 1) {
    const applied = await syncCrewFlair(redisRepository, ctx);
    if (applied < 25) return;
  }
};
import { keyBuilder } from '../../shared/repository';
import { createDailyTown } from '../../shared/engine';

export const internal = new Hono();

internal.post('/menu/create-post', async (c) => {
  await c.req.json<MenuItemRequest>().catch(() => undefined);
  const subredditName = context.subredditName;
  if (!subredditName) {
    return c.json<UiResponse>({
      showToast: { text: 'Open this menu from a subreddit.', appearance: 'neutral' },
    });
  }
  try {
    const post = await reddit.submitCustomPost({
      subredditName,
      title: 'CIVIC SHIFT — today’s city crisis',
      entry: 'default',
      postData: {
        game: 'civic-shift',
        version: 1,
        tagline: 'One city. One crisis. One community deciding its future.',
      },
    });
    return c.json<UiResponse>({
      navigateTo: post,
      showToast: { text: 'Today’s CIVIC SHIFT post is live.', appearance: 'success' },
    });
  } catch (error) {
    console.error('[civic] post creation failed', error);
    return c.json<UiResponse>({
      showToast: { text: 'Could not create the post. Check the server logs.', appearance: 'neutral' },
    });
  }
});

/**
 * Moderator-only QA tool. It calls the same pure resolution engine with a
 * forced server timestamp so a judge can inspect a completed cycle without
 * waiting for the UTC boundary. It is never exposed to ordinary players.
 */
internal.post('/menu/qa-resolve', async (c) => {
  await c.req.json<MenuItemRequest>().catch(() => undefined);
  try {
    const forcedNow = new Date(serverNow().getTime() + 86_400_000);
    const ctx = { scope: installationScope(), now: forcedNow, identity: trustedIdentity() };
    const result = await resolveDailyCycle(redisRepository, ctx);
    if (result.ok) await syncAllCrewFlair(ctx);
    if (!result.ok) {
      console.error('[civic] QA resolution failed', result.error);
      return c.json<UiResponse>({
        showToast: { text: `QA resolution failed: ${result.error}`, appearance: 'neutral' },
      });
    }
    return c.json<UiResponse>({
      showToast: {
        text: `QA: daily cycle resolved. Fresh shift ${result.value.cycleId} is open.`,
        appearance: 'success',
      },
    });
  } catch (error) {
    console.error('[civic] QA resolution crashed', error);
    return c.json<UiResponse>({
      showToast: { text: 'QA resolution failed. Check server logs.', appearance: 'neutral' },
    });
  }
});

/**
 * Moderator-only QA reset: wipes today's shared town so the next load creates
 * a fresh daily challenge. Never exposed to ordinary players.
 */
export const performQaReset = async (scope: string) => {
  const keys = keyBuilder(scope);
  await Promise.all([
    redis.del(keys.town),
    redis.del(keys.players),
    redis.del(keys.leaderboard),
    redis.del(keys.version),
    redis.del(keys.presence),
  ]);
  await redisRepository.commit(scope, 0, {
    town: createDailyTown(scope, serverNow()).town,
    players: {},
    leaderboard: {},
  });
};

internal.post('/menu/qa-reset', async (c) => {
  await c.req.json<MenuItemRequest>().catch(() => undefined);
  try {
    const scope = installationScope();
    await performQaReset(scope);
    return c.json<UiResponse>({
      showToast: {
        text: 'QA: today’s game reset. Reload the post for a fresh 10-incident shift.',
        appearance: 'success',
      },
    });
  } catch (error) {
    console.error('[civic] QA reset crashed', error);
    return c.json<UiResponse>({
      showToast: { text: 'QA reset failed. Check server logs.', appearance: 'neutral' },
    });
  }
});

/** Direct QA reset for a playtest that cannot use the moderator menu. */
internal.post('/qa-reset', async (c) => {
  try {
    const body = await c.req.json<{ scope?: string }>().catch(() => ({ scope: undefined }));
    const scope = body?.scope || installationScope();
    await performQaReset(scope);
    return c.json<UiResponse>({
      showToast: {
        text: 'QA: today’s game reset. Reload the post for a fresh 10-incident shift.',
        appearance: 'success',
      },
    });
  } catch (error) {
    console.error('[civic] direct QA reset crashed', error);
    return c.json<UiResponse>({
      showToast: { text: 'QA reset failed. Check server logs.', appearance: 'neutral' },
    });
  }
});

internal.post('/triggers/app-install', async (c) => {
  // Installation is tracked lazily on the first state read. Keep this endpoint
  // idempotent so reinstalls and retries cannot reset a shared town.
  return c.json<UiResponse>({});
});

internal.post('/scheduler/daily-resolution', async (c) => {
  await c.req.json<TaskRequest>().catch(() => undefined);
  try {
    const ctx = { scope: installationScope(), now: serverNow(), identity: trustedIdentity() };
    const result = await resolveDailyCycle(redisRepository, ctx);
    if (result.ok) await syncAllCrewFlair(ctx);
    if (!result.ok) {
      console.error('[civic] scheduled resolution failed', result.error);
      return c.json<TaskResponse>({ status: 'error', message: result.error }, 500);
    }
    return c.json<TaskResponse>({
      status: 'ok',
      alreadyResolved: result.value.alreadyResolved,
      cycleId: result.value.cycleId,
    });
  } catch (error) {
    console.error('[civic] scheduled resolution crashed', error);
    return c.json<TaskResponse>({ status: 'error' }, 500);
  }
});
