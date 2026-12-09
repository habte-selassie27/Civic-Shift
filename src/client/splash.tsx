import './index.css';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { context, requestExpandedMode } from '@devvit/web/client';
import type { GameView } from '../shared/api';
import { fetchState } from './api';
import { IsoMap } from './components/IsoMap';

export const Splash = () => {
  const [view, setView] = useState<GameView | null>(null);

  useEffect(() => {
    let active = true;
    void fetchState().then((result) => {
      if (active && result.ok) setView(result.value);
    });
    return () => {
      active = false;
    };
  }, []);

  const date = new Date(view?.serverNow ?? Date.now()).toLocaleDateString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
  });
  const fixed = view ? view.missions.filter((mission) => mission.completed).length : 0;

  return (
    <main className="splash">
      <p className="splash__date">{date}{view ? ` · Day ${view.dayNumber}` : ''}</p>
      <h1 className="splash__title">CIVIC SHIFT</h1>
      <p className="splash__tagline">A new city crisis every day. Send crews, fix incidents, climb the board with your community.</p>

      {view ? (
        <>
          <div className="splash__crisis">
            <p className="splash__crisis-title">{view.scenario.title}</p>
            <p className="splash__crisis-meta">
              {fixed}/{view.missions.length} incidents fixed · {view.community.participants} responder
              {view.community.participants === 1 ? '' : 's'} today
            </p>
          </div>
          <div className="splash__city">
            <IsoMap
              incidents={view.incidents}
              selectedId={null}
              onSelect={() => undefined}
              weather={view.scenario.weather}
              environment={view.environment}
              hour={new Date(view.serverNow).getUTCHours()}
              cycleId={view.cycleId}
              compact
              interactive={false}
            />
          </div>
          {view.player.signedIn && (
            <div className="splash__stats" aria-label="Your stats">
              <span><b>{view.player.dailyScore ?? 0}</b> pts today</span>
              <span><b>{view.myRank != null ? `#${view.myRank}` : '–'}</b> rank</span>
              <span><b>🔥 {view.player.streak}</b> streak</span>
            </div>
          )}
        </>
      ) : (
        <p className="splash__tagline">Loading today’s crisis…</p>
      )}

      <button
        className="btn btn--primary splash__button"
        onClick={(event) => requestExpandedMode(event.nativeEvent, 'game')}
      >
        {view && (view.player.dailyScore ?? 0) > 0 ? 'Continue your shift' : 'Start today’s shift'}
      </button>
      <p className="splash__credit">
        {context.subredditName ? `Daily crisis for r/${context.subredditName}` : 'Daily city crisis'}
        {context.username ? '' : ' · sign in to play'}
      </p>
    </main>
  );
};

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(<Splash />);
}
