import { Hono } from 'hono';
import { context, realtime, reddit } from '@devvit/web/server';
import { isUnlimitedTestingScope } from '../../shared/testing';
import { performQaReset } from './internal';
import { installationScope, serverNow, trustedIdentity } from '../context';
import { redisRepository } from '../redis-repository';
import {
  heartbeat,
  joinCrew,
  loadRush,
  submitRushOperation,
  setCrewFlair,
  loadGame,
  markFlairAwarded,
  pinQaIncident,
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
import { isCrewId } from '../../shared/crews';
import { syncCrewFlair } from '../flair';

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
  readonly crewFlair?: boolean | undefined;
}): Promise<void> => {
  // Crew flair, when the player opted in, replaces the role flair.
  if (!player.signedIn || player.flairAwarded || player.xp < 80 || player.crewFlair) return;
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
    const ctx = serviceContext();
    const result = await loadGame(redisRepository, ctx);
    // Opted-in players pick up a new champion trophy (or lose an old one) on load.
    if (result.ok && result.value.player.crewFlair && ctx.identity) {
      await syncCrewFlair(redisRepository, ctx, ctx.identity.playerKey);
    }
    return c.json(result, result.ok ? 200 : 400);
  } catch (error) {
    console.error('[civic] state failed', error);
    return c.json({ ok: false, error: 'INTERNAL_ERROR', message: 'Could not load the city.' }, 500);
  }
});

/** QA-only reset, reachable from the webview at /api/qa-reset. */
api.post('/qa-reset', async (c) => {
  const scope = installationScope();
  if (!isUnlimitedTestingScope(scope)) {
    return c.json({ ok: false, error: 'FORBIDDEN', message: 'QA reset is unavailable here.' }, 403);
  }
  try {
    await performQaReset(scope);
    return c.json({ ok: true });
  } catch (error) {
    console.error('[civic] QA reset failed', error);
    return c.json({ ok: false, error: 'INTERNAL_ERROR', message: 'QA reset failed.' }, 500);
  }
});

/** QA-only: make a previewed incident a real, repairable target in the town. */
api.post('/qa-pin-incident', async (c) => {
  const scope = installationScope();
  if (!isUnlimitedTestingScope(scope)) {
    return c.json({ ok: false, error: 'FORBIDDEN', message: 'QA targets are unavailable here.' }, 403);
  }
  const body = await c.req.json<{ number?: unknown; remove?: unknown }>().catch(() => ({}) as { number?: unknown; remove?: unknown });
  const number = Number(body?.number);
  if (!Number.isInteger(number) || number < 1 || number > 70) {
    return c.json({ ok: false, error: 'INVALID_PAYLOAD', message: 'Unknown QA incident.' }, 400);
  }
  try {
    const result = await pinQaIncident(redisRepository, serviceContext(), number, body?.remove === true);
    if (result.ok) await broadcast(scope);
    return c.json(result, result.ok ? 200 : 400);
  } catch (error) {
    console.error('[civic] QA pin failed', error);
    return c.json({ ok: false, error: 'INTERNAL_ERROR', message: 'Could not pin that QA incident.' }, 500);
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

api.post('/crew', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'INVALID_PAYLOAD', message: 'Could not read that crew choice.' }, 400);
  }
  const crew = typeof body === 'object' && body !== null ? (body as Record<string, unknown>)['crew'] : undefined;
  if (!isCrewId(crew)) {
    return c.json({ ok: false, error: 'INVALID_PAYLOAD', message: 'That crew does not exist.' }, 400);
  }
  try {
    const ctx = serviceContext();
    const result = await joinCrew(redisRepository, ctx, crew);
    if (result.ok) {
      await broadcast(installationScope());
      if (ctx.identity) await syncCrewFlair(redisRepository, ctx, ctx.identity.playerKey);
    }
    return c.json(result, result.ok ? 200 : 400);
  } catch (error) {
    console.error('[civic] crew join failed', error);
    return c.json({ ok: false, error: 'INTERNAL_ERROR', message: 'Could not join that crew.' }, 500);
  }
});

/** Daily Rush: resume today's private run (404-style error if not started). */
api.get('/rush/state', async (c) => {
  try {
    const result = await loadRush(redisRepository, serviceContext(), false);
    return c.json(result, result.ok ? 200 : 400);
  } catch (error) {
    console.error('[civic] rush state failed', error);
    return c.json({ ok: false, error: 'INTERNAL_ERROR', message: 'Could not load your Daily Rush.' }, 500);
  }
});

/** Daily Rush: start (or resume) today's private run. */
api.post('/rush/start', async (c) => {
  try {
    const result = await loadRush(redisRepository, serviceContext(), true);
    return c.json(result, result.ok ? 200 : 400);
  } catch (error) {
    console.error('[civic] rush start failed', error);
    return c.json({ ok: false, error: 'INTERNAL_ERROR', message: 'Could not start your Daily Rush.' }, 500);
  }
});

/** Daily Rush: an operation in your private town (same validation as the city). */
api.post('/rush/operation', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'INVALID_PAYLOAD', message: 'Could not read that action.' }, 400);
  }
  const parsed = parseOperationInput(body);
  if (!parsed.ok) {
    return c.json({ ok: false, error: parsed.error, message: 'That action is not valid.' }, 400);
  }
  try {
    const result = await submitRushOperation(redisRepository, serviceContext(), parsed.value);
    return c.json(result, result.ok ? 200 : 400);
  } catch (error) {
    console.error('[civic] rush operation failed', error);
    return c.json({ ok: false, error: 'INTERNAL_ERROR', message: 'Could not perform that action.' }, 500);
  }
});

api.post('/crew-flair', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'INVALID_PAYLOAD', message: 'Could not read that setting.' }, 400);
  }
  const enabled = typeof body === 'object' && body !== null ? (body as Record<string, unknown>)['enabled'] : undefined;
  if (typeof enabled !== 'boolean') {
    return c.json({ ok: false, error: 'INVALID_PAYLOAD', message: 'That setting is not valid.' }, 400);
  }
  try {
    const ctx = serviceContext();
    const result = await setCrewFlair(redisRepository, ctx, enabled);
    if (result.ok && ctx.identity) await syncCrewFlair(redisRepository, ctx, ctx.identity.playerKey);
    return c.json(result, result.ok ? 200 : 400);
  } catch (error) {
    console.error('[civic] crew flair setting failed', error);
    return c.json({ ok: false, error: 'INTERNAL_ERROR', message: 'Could not change your flair setting.' }, 500);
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
