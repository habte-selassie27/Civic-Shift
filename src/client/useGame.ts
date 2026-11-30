import { useCallback, useEffect, useState } from 'react';
import { connectRealtime, context } from '@devvit/web/client';
import type { Connection } from '@devvit/web/client';
import { fetchState, postHeartbeat, postOperation, postVote } from './api';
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

  const load = useCallback(async () => {
    setLoading(true);
    const result = await fetchState();
    if (result.ok) {
      setView(result.value);
    } else {
      setNotice({ kind: 'error', text: result.message });
    }
    setLoading(false);
  }, []);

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
            data.type === 'city-update'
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
      void postHeartbeat(null).then((result) => {
        if (result.ok) setView(result.value);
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
      const result = await postOperation({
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

  return { view, loading, busy, notice, load, vote, operate, setNotice };
};
