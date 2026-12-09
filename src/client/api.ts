import type { CrewId } from '../shared/crews';
import type {
  ApiResult,
  GameView,
  OperationRequest,
  VoteRequest,
} from '../shared/api';

const readResult = async (response: Response): Promise<ApiResult<GameView>> => {
  try {
    const body = (await response.json()) as ApiResult<GameView>;
    if (body && typeof body === 'object' && 'ok' in body) return body;
  } catch {
    // fall through to the structured error below
  }
  return {
    ok: false,
    error: 'INTERNAL_ERROR',
    message: 'The city did not respond. Please try again.',
  };
};

export const fetchState = async (path = '/api/state'): Promise<ApiResult<GameView>> => {
  try {
    const response = await fetch(path, { headers: { Accept: 'application/json' } });
    return await readResult(response);
  } catch {
    return {
      ok: false,
      error: 'INTERNAL_ERROR',
      message: 'Could not reach the city. Check your connection and retry.',
    };
  }
};

const post = async (path: string, payload: unknown): Promise<ApiResult<GameView>> => {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    return await readResult(response);
  } catch {
    return {
      ok: false,
      error: 'INTERNAL_ERROR',
      message: 'Your action did not reach the city. Try again.',
    };
  }
};

export const postVote = (request: VoteRequest): Promise<ApiResult<GameView>> =>
  post('/api/vote', request);

export const postCrew = (crew: CrewId): Promise<ApiResult<GameView>> =>
  post('/api/crew', { crew });

export const postCrewFlair = (enabled: boolean): Promise<ApiResult<GameView>> =>
  post('/api/crew-flair', { enabled });

/** Daily Rush: your private, timed copy of today's incidents. */
export const fetchRush = (): Promise<ApiResult<GameView>> => fetchState('/api/rush/state');
export const postRushStart = (): Promise<ApiResult<GameView>> => post('/api/rush/start', {});
export const postRushOperation = (request: OperationRequest): Promise<ApiResult<GameView>> =>
  post('/api/rush/operation', request);

export const postOperation = (request: OperationRequest): Promise<ApiResult<GameView>> =>
  post('/api/operation', request);

export const postHeartbeat = (missionId: string | null): Promise<ApiResult<GameView>> =>
  post('/api/heartbeat', { missionId });

/** QA-only: add (or remove) a library incident as a repairable town target. */
export const postQaPinIncident = (number: number, remove = false): Promise<ApiResult<GameView>> =>
  post('/api/qa-pin-incident', { number, remove });

/** Moderator/direct QA reset. Returns true when the shared state was cleared. */
export const postQaReset = async (): Promise<boolean> => {
  try {
    const response = await fetch('/api/qa-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: '{}',
    });
    return response.ok;
  } catch {
    return false;
  }
};

/** End-of-shift actions that return no game state, only success or a message. */
const postSimple = async (path: string): Promise<{ readonly ok: boolean; readonly message: string }> => {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: '{}',
    });
    const body = (await response.json()) as { ok?: boolean; message?: string };
    return { ok: body.ok === true, message: body.message ?? '' };
  } catch {
    return { ok: false, message: 'Could not reach Reddit. Try again.' };
  }
};

/** Post today's result as your own comment on the game post (once a day). */
export const postShareResult = () => postSimple('/api/share-result');
/** Join the subreddit so tomorrow's crisis shows up in your feed. */
export const postSubscribe = () => postSimple('/api/subscribe');
