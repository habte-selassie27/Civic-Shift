import { crewById, type CrewId } from '../shared/crews';
import { useCallback, useEffect, useRef, useState } from 'react';
import { connectRealtime, context } from '@devvit/web/client';
import type { Connection } from '@devvit/web/client';
import { fetchRush, fetchState, postHeartbeat, postOperation, postQaPinIncident, postVote, postCrew, postCrewFlair, postRushOperation, postRushStart } from './api';
import type { GameView, OperationRequest } from '../shared/api';
import type { DispatchDoctrine } from '../shared/types';

export type Notice = { readonly kind: 'success' | 'error'; readonly text: string } | null;

export const uniqueKey = (prefix: string): string =>
  `${prefix}-${typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Date.now()}`;

export const useGame = () => {
  const [view, setView] = useState<GameView | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  // 'city' plays the shared town; 'rush' plays your private Daily Rush town.
  const [mode, setMode] = useState<'city' | 'rush'>('city');
  const modeRef = useRef<'city' | 'rush'>('city');

  const load = useCallback(async () => {
    const rush = modeRef.current === 'rush';
    if (!rush) setLoading(true);
    const result = rush ? await fetchRush() : await fetchState();
    // Ignore a reply for the mode the player has already left.
    if ((modeRef.current === 'rush') !== rush) return;
    if (result.ok) {
      setView(result.value);
    } else {
      setNotice({ kind: 'error', text: result.message });
    }
    setLoading(false);
  }, []);

  /** Start (or resume) today's Daily Rush and switch to it. */
  const startRush = useCallback(async (): Promise<boolean> => {
    setBusy(true);
    setNotice(null);
    const result = await postRushStart();
    if (result.ok) {
      modeRef.current = 'rush';
      setMode('rush');
      setView(result.value);
    } else {
      setNotice({ kind: 'error', text: result.message });
    }
    setBusy(false);
    return result.ok;
  }, []);

  /** Back to the shared city (your rush keeps its clock and result). */
  const leaveRush = useCallback(() => {
    modeRef.current = 'city';
    setMode('city');
    void load();
  }, [load]);

  // The rush town is private: no realtime pushes, so poll it while racing.
  useEffect(() => {
    if (mode !== 'rush') return undefined;
    const timer = window.setInterval(() => { void load(); }, 4000);
    return () => window.clearInterval(timer);
  }, [mode, load]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const name = (context.subredditName ?? 'civic').replace(/[^a-zA-Z0-9_]/g, '_');
    try {
      const connection: Connection = connectRealtime({
        channel: `civic_shift_${name}`,
        onMessage: (data) => {
          if (
            typeof data === 'object' &&
            data !== null &&
            'type' in data &&
            data.type === 'city-update' &&
            modeRef.current === 'city'
          ) {
            void load();
          }
        },
      });
      return () => {
        try {
          void connection.disconnect();
        } catch {
          // Realtime is optional; cleanup failure must not break the app.
        }
      };
    } catch (error) {
      console.warn('[civic] realtime unavailable; polling only', error);
      return undefined;
    }
  }, [load]);

  useEffect(() => {
    const beat = () => {
      if (modeRef.current !== 'city') return;
      void postHeartbeat(null).then((result) => {
        if (result.ok && modeRef.current === 'city') setView(result.value);
      });
    };
    beat();
    const timer = window.setInterval(beat, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const vote = useCallback(
    async (directiveId: string): Promise<boolean> => {
      if (!view) return false;
      setBusy(true);
      setNotice(null);
      const result = await postVote({
        cycleId: view.cycleId,
        directiveId,
        idempotencyKey: uniqueKey('directive'),
      });
      if (result.ok) {
        setView(result.value);
        setNotice({ kind: 'success', text: 'Directive recorded. It shapes resolution.' });
      } else {
        setNotice({ kind: 'error', text: result.message });
      }
      setBusy(false);
      return result.ok;
    },
    [view],
  );

  const operate = useCallback(
    async (
      missionId: string,
      action: OperationRequest['action'],
      effort: number,
      doctrine: DispatchDoctrine,
      buildingId?: string,
      roadKey?: string,
      vehicleId?: string,
    ): Promise<boolean> => {
      if (!view) return false;
      setBusy(true);
      setNotice(null);
      const send = modeRef.current === 'rush' ? postRushOperation : postOperation;
      const result = await send({
        cycleId: view.cycleId,
        missionId,
        action,
        effort,
        doctrine,
        ...(buildingId === undefined ? {} : { buildingId }),
        ...(roadKey === undefined ? {} : { roadKey }),
        ...(vehicleId === undefined ? {} : { vehicleId }),
        idempotencyKey: uniqueKey('op'),
      });
      if (result.ok) {
        setView(result.value);
        setNotice({
          kind: 'success',
          text:
            action === 'inspect'
              ? 'Blockage located. Your team can now deploy.'
              : action === 'deploy'
                ? 'Unit deployed. Watch it travel the roads to the incident, work, and return.'
                : action === 'rescue'
                  ? 'Rescue unit dispatched. Watch rescue progress.'
                  : action === 'fortify'
                    ? 'Fortification crew dispatched.'
                    : action === 'restore'
                      ? 'Utility crew dispatched to restore service.'
                      : action === 'cancel-assignment'
                        ? 'Assignment cancelled. Unit returning to station.'
                        : 'Objective complete. Mission capacity increased.',
        });
      } else {
        setNotice({ kind: 'error', text: result.message });
      }
      setBusy(false);
      return result.ok;
    },
    [view],
  );

  /** QA-only: persist a previewed incident as a real target in the shared town. */
  const qaPin = useCallback(
    async (number: number, remove = false): Promise<GameView | null> => {
      setNotice(null);
      const result = await postQaPinIncident(number, remove);
      if (result.ok) {
        setView(result.value);
        return result.value;
      }
      setNotice({ kind: 'error', text: result.message });
      return null;
    },
    [],
  );

  const joinCrew = useCallback(
    async (crew: CrewId): Promise<boolean> => {
      setBusy(true);
      setNotice(null);
      const result = await postCrew(crew);
      if (result.ok) {
        setView(result.value);
        setNotice({ kind: 'success', text: `You joined the ${crewById(crew).name}. Your points now count for your crew too.` });
      } else {
        setNotice({ kind: 'error', text: result.message });
      }
      setBusy(false);
      return result.ok;
    },
    [],
  );

  const setCrewFlair = useCallback(async (enabled: boolean): Promise<boolean> => {
    setBusy(true);
    setNotice(null);
    const result = await postCrewFlair(enabled);
    if (result.ok) {
      setView(result.value);
      setNotice({
        kind: 'success',
        text: enabled ? 'Crew flair on. Your Reddit flair now shows your crew.' : 'Crew flair off. The game removed the flair it set.',
      });
    } else {
      setNotice({ kind: 'error', text: result.message });
    }
    setBusy(false);
    return result.ok;
  }, []);

  return { view, loading, busy, notice, load, vote, operate, qaPin, joinCrew, setCrewFlair, setNotice, mode, startRush, leaveRush };
};
