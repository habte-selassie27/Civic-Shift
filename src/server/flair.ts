/**
 * Pushes crew flair to Reddit. Only opted-in players are changed, only flair
 * the game set is ever removed, and what was set is recorded so the same call
 * is never repeated. Failures are logged and never block gameplay.
 */
import { context, reddit } from '@devvit/web/server';
import type { GameRepository } from '../shared/repository';
import { pendingFlairChanges, recordFlairSynced } from './service';
import type { ServiceContext } from './service';

export const syncCrewFlair = async (
  repository: GameRepository,
  ctx: ServiceContext,
  onlyPlayerKey?: string,
): Promise<number> => {
  const subredditName = context.subredditName;
  if (!subredditName) return 0;
  let changes;
  try {
    changes = await pendingFlairChanges(repository, ctx.scope, onlyPlayerKey);
  } catch (error) {
    console.error('[civic] flair sync could not read state', error);
    return 0;
  }
  const applied: { playerKey: string; text: string | null }[] = [];
  for (const change of changes) {
    try {
      if (change.flair) {
        await reddit.setUserFlair({
          subredditName,
          username: change.username,
          text: change.flair.text,
          backgroundColor: change.flair.backgroundColor,
          textColor: change.flair.textColor,
        });
      } else {
        await reddit.removeUserFlair(subredditName, change.username);
      }
      applied.push({ playerKey: change.playerKey, text: change.flair?.text ?? null });
    } catch (error) {
      console.error('[civic] crew flair update failed', change.username, error);
    }
  }
  try {
    await recordFlairSynced(repository, ctx, applied);
  } catch (error) {
    console.error('[civic] flair sync could not record', error);
  }
  return applied.length;
};
