/**
 * Reddit flair for crews. Opt-in: a player's flair is their own, so the game
 * only sets it after they switch "crew flair" on, and only removes flair it
 * set itself. Champions (members of the last finished day's winning crew
 * who scored that day) get a trophy until the next day is decided.
 */
import { crewById } from './crews';
import { divisionById } from './season';
import type { PlayerRecord, TownState } from './types';

export type CrewFlairSpec = {
  readonly text: string;
  readonly backgroundColor: `#${string}`;
  readonly textColor: 'light' | 'dark';
};

/** Reddit caps flair text at 64 characters. */
export const FLAIR_MAX = 64;

/** Is this player a champion of the last finished day? */
export const isCrewChampion = (player: Pick<PlayerRecord, 'playerKey' | 'crew'>, town: Pick<TownState, 'crewHistory'>): boolean => {
  const last = town.crewHistory?.[0];
  return !!last && !!player.crew && last.winner === player.crew && (last.champions ?? []).includes(player.playerKey);
};

/** The flair this player should have, or null for none from the game. */
export const crewFlairFor = (
  player: Pick<PlayerRecord, 'playerKey' | 'crew' | 'crewFlair' | 'division'>,
  town: Pick<TownState, 'crewHistory'>,
): CrewFlairSpec | null => {
  if (!player.crewFlair || !player.crew) return null;
  const crew = crewById(player.crew);
  const champion = isCrewChampion(player, town);
  // The season division shows too, once a player has climbed out of Bronze.
  const division = player.division && player.division !== 'bronze' ? ` · ${divisionById(player.division).emoji} ${divisionById(player.division).name}` : '';
  const text = (champion ? `🏆 ${crew.emoji} ${crew.name} · Champion${division}` : `${crew.emoji} ${crew.name}${division}`).slice(0, FLAIR_MAX);
  return { text, backgroundColor: crew.color as `#${string}`, textColor: 'dark' };
};

export type FlairChange = {
  readonly playerKey: string;
  readonly username: string;
  /** New flair, or null to remove the flair the game set earlier. */
  readonly flair: CrewFlairSpec | null;
};

/** Players whose Reddit flair is out of date with the game (bounded per call). */
export const flairChanges = (
  players: readonly PlayerRecord[],
  town: Pick<TownState, 'crewHistory'>,
  limit = 100,
): FlairChange[] => {
  const changes: FlairChange[] = [];
  for (const player of players) {
    const flair = crewFlairFor(player, town);
    const current = player.crewFlairText ?? null;
    if ((flair?.text ?? null) === current) continue;
    // Never touch flair the game did not set: with nothing to show and
    // nothing set by us, leave the player's own flair alone.
    if (!flair && current === null) continue;
    changes.push({ playerKey: player.playerKey, username: player.username, flair });
    if (changes.length >= limit) break;
  }
  return changes;
};
