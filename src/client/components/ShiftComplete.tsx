import { useEffect, useState } from 'react';
import { showToast } from '@devvit/web/client';
import type { GameView } from '../../shared/api';
import { shiftSummaryFor } from '../../shared/shareText';
import { postShareResult, postSubscribe } from '../api';

const untilText = (target: string, nowMs: number): string => {
  const ms = Math.max(0, Date.parse(target) - nowMs);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
};

/**
 * The one end screen: shown when a player has spent today's actions (or the
 * city is fully fixed). Your result, the city's result, and one clear next
 * step each: talk about it, follow the community, or race the Daily Rush.
 */
export const ShiftComplete = ({
  view,
  onClose,
  onRush,
}: {
  readonly view: GameView;
  readonly onClose: () => void;
  readonly onRush?: (() => void) | undefined;
}) => {
  const s = shiftSummaryFor(view);
  const [posted, setPosted] = useState(false);
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState<'share' | 'join' | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const share = async () => {
    setBusy('share');
    const result = await postShareResult();
    setBusy(null);
    if (result.ok || /already/i.test(result.message)) setPosted(true);
    showToast(result.ok ? 'Posted to the comments. See how others did!' : result.message);
  };
  const join = async () => {
    setBusy('join');
    const result = await postSubscribe();
    setBusy(null);
    if (result.ok) setJoined(true);
    showToast(result.ok ? 'Joined. Tomorrow’s crisis will be in your feed.' : result.message);
  };
  const rushDone = view.rushSummary?.mine != null;

  return (
    <div className="shift-done__scrim" role="dialog" aria-modal="true" aria-labelledby="shift-done-title">
      <section className="shift-done">
        <p className="shift-done__eyebrow">Day {view.dayNumber} · {view.scenario.title}</p>
        <h2 id="shift-done-title">Shift complete</h2>
        <p className="shift-done__grid" aria-label={`${s.fixed} of ${s.total} incidents fixed citywide`}>{s.grid}</p>
        <p className="shift-done__city">{s.fixed}/{s.total} incidents fixed citywide so far</p>
        <div className="shift-done__stats">
          <div><strong>{s.points}</strong><span>points</span></div>
          <div><strong>{s.rank !== null ? `#${s.rank}` : '–'}</strong><span>rank</span></div>
          <div><strong>{s.streak}</strong><span>day streak</span></div>
        </div>
        {(s.crew || s.division) && (
          <p className="shift-done__team">{[s.crew, s.division].filter(Boolean).join(' · ')}</p>
        )}
        <div className="shift-done__actions">
          <button className="btn btn--primary" disabled={posted || busy !== null} onClick={() => void share()}>
            {posted ? '✓ Posted to comments' : busy === 'share' ? 'Posting…' : '💬 Post my result'}
          </button>
          <button className="btn" disabled={joined || busy !== null} onClick={() => void join()}>
            {joined ? '✓ Joined' : busy === 'join' ? 'Joining…' : '➕ Join for tomorrow’s crisis'}
          </button>
          {onRush && !rushDone && (
            <button className="btn" onClick={onRush}>⏱ Try today’s Daily Rush</button>
          )}
        </div>
        <p className="shift-done__next">
          The city keeps working on what you sent. Results lock in {untilText(view.resolutionAt, now)}.
        </p>
        <button className="btn btn--small shift-done__close" onClick={onClose}>Keep watching the city</button>
      </section>
    </div>
  );
};

const seenKey = (cycleId: string) => `civic-shift:shift-done:${cycleId}`;

export const shiftCardSeen = (cycleId: string): boolean => {
  try {
    return window.localStorage.getItem(seenKey(cycleId)) !== null;
  } catch {
    return false;
  }
};

export const markShiftCardSeen = (cycleId: string): void => {
  try {
    window.localStorage.setItem(seenKey(cycleId), '1');
  } catch {
    // Storage may be blocked in the iframe; the card just shows again next load.
  }
};
