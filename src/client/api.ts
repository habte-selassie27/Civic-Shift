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

export const fetchState = async (): Promise<ApiResult<GameView>> => {
  try {
    const response = await fetch('/api/state', { headers: { Accept: 'application/json' } });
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

export const postOperation = (request: OperationRequest): Promise<ApiResult<GameView>> =>
  post('/api/operation', request);

export const postHeartbeat = (missionId: string | null): Promise<ApiResult<GameView>> =>
  post('/api/heartbeat', { missionId });

/** Moderator/direct QA reset. Returns true when the shared state was cleared. */
export const postQaReset = async (): Promise<boolean> => {
  try {
    const response = await fetch('/internal/qa-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: '{}',
    });
    return response.ok;
  } catch {
    return false;
  }
};
