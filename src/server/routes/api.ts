import { Hono } from 'hono';
import { context, realtime, reddit } from '@devvit/web/server';
import { installationScope, serverNow, trustedIdentity } from '../context';
import { redisRepository } from '../redis-repository';
import {
  heartbeat,
  loadGame,
  markFlairAwarded,
  submitDispatch,
  submitOperation,
  submitVote,
} from '../service';
import {
  parseDispatchInput,
  parseOperationInput,
  parseVoteInput,
} from '../../shared/validate';
import type { DispatchRequest, OperationRequest, VoteRequest } from '../../shared/api';

export const api = new Hono();

const channelFor = (scope: string): string =>
  `civic_shift_${scope.replace(/[^a-zA-Z0-9_]/g, '_')}`;

/** Moderator-only community recognition; failure never blocks gameplay. */
const maybeAwardFlair = async (player: {
  readonly signedIn: boolean;
  readonly flairAwarded: boolean;
  readonly xp: number;
  readonly username: string;
  readonly role: string;
}): Promise<void> => {
  if (!player.signedIn || player.flairAwarded || player.xp < 80) return;
  const subredditName = context.subredditName;
  if (!subredditName) return;
  try {
    await reddit.setUserFlair({
      subredditName,
      username: player.username,
      text: `CIVIC · ${player.role}`,
      backgroundColor: '#2d4052',
      textColor: 'light',
    });
    await markFlairAwarded(redisRepository, serviceContext());
  } catch (error) {
    console.error('[civic] flair award failed', error);
  }
};

const broadcast = async (scope: string): Promise<void> => {
  try {
    await realtime.send(channelFor(scope), { type: 'city-update', at: Date.now() });
  } catch (error) {
    console.error('[civic] realtime broadcast failed', error);
  }
};

const serviceContext = () => ({
  scope: installationScope(),
  now: serverNow(),
  identity: trustedIdentity(),
});

api.get('/state', async (c) => {
  try {
    const result = await loadGame(redisRepository, serviceContext());
    return c.json(result, result.ok ? 200 : 400);
  } catch (error) {
    console.error('[civic] state failed', error);
    return c.json({ ok: false, error: 'INTERNAL_ERROR', message: 'Could not load the city.' }, 500);
  }
});

api.post('/dispatch', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json(
      { ok: false, error: 'INVALID_PAYLOAD', message: 'Could not read that dispatch.' },
      400,
    );
  }
  const parsed = parseDispatchInput(body);
  if (!parsed.ok) {
    return c.json({ ok: false, error: parsed.error, message: 'That dispatch is not valid.' }, 400);
  }
  try {
    const request: DispatchRequest = parsed.value;
    const result = await submitDispatch(redisRepository, serviceContext(), request);
    if (result.ok) await broadcast(installationScope());
    return c.json(result, result.ok ? 200 : 400);
  } catch (error) {
    console.error('[civic] dispatch failed', error);
    return c.json(
      { ok: false, error: 'INTERNAL_ERROR', message: 'Could not record that dispatch.' },
      500,
    );
  }
});

api.post('/heartbeat', async (c) => {
  let body: { missionId?: string | null } = {};
  try {
    body = (await c.req.json()) as { missionId?: string | null };
  } catch {
    // An empty heartbeat is valid.
  }
  try {
    const result = await heartbeat(redisRepository, serviceContext(), body.missionId ?? null);
    return c.json(result, result.ok ? 200 : 400);
  } catch (error) {
    console.error('[civic] heartbeat failed', error);
    return c.json(
      { ok: false, error: 'INTERNAL_ERROR', message: 'Could not update presence.' },
      500,
    );
  }
});

api.post('/operation', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json(
      { ok: false, error: 'INVALID_PAYLOAD', message: 'Could not read that action.' },
      400,
    );
  }
  const parsed = parseOperationInput(body);
  if (!parsed.ok) {
    return c.json({ ok: false, error: parsed.error, message: 'That action is not valid.' }, 400);
  }
  try {
    const request: OperationRequest = parsed.value;
    const result = await submitOperation(redisRepository, serviceContext(), request);
    if (result.ok) {
      await broadcast(installationScope());
      await maybeAwardFlair(result.value.player);
    }
    return c.json(result, result.ok ? 200 : 400);
  } catch (error) {
    console.error('[civic] operation failed', error);
    return c.json(
      { ok: false, error: 'INTERNAL_ERROR', message: 'Could not perform that action.' },
      500,
    );
  }
});

api.post('/vote', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json(
      { ok: false, error: 'INVALID_PAYLOAD', message: 'Could not read that vote.' },
      400,
    );
  }
  const parsed = parseVoteInput(body);
  if (!parsed.ok) {
    return c.json({ ok: false, error: parsed.error, message: 'That vote is not valid.' }, 400);
  }
  try {
    const request: VoteRequest = parsed.value;
    const result = await submitVote(redisRepository, serviceContext(), request);
    if (result.ok) await broadcast(installationScope());
    return c.json(result, result.ok ? 200 : 400);
  } catch (error) {
    console.error('[civic] vote failed', error);
    return c.json(
      { ok: false, error: 'INTERNAL_ERROR', message: 'Could not record that vote.' },
      500,
    );
  }
});
