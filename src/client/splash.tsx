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

  return (
    <main className="splash">
      <h1 className="splash__title">CIVIC SHIFT</h1>
      <p className="splash__tagline">One city. One crisis. One community deciding its future.</p>

      {view ? (
        <>
          <div className="splash__crisis">
            <div className="splash__crisis-meta">
              Day {view.dayNumber} · {view.cycleId} · {view.community.participants} contributor
              {view.community.participants === 1 ? '' : 's'} today
            </div>
            <p className="splash__crisis-title">{view.scenario.title}</p>
            <p className="splash__tagline">{view.scenario.tagline}</p>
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
        </>
      ) : (
        <p className="splash__tagline">Loading today’s crisis…</p>
      )}

      <button
        className="btn btn--primary splash__button"
        onClick={(event) => requestExpandedMode(event.nativeEvent, 'game')}
      >
        {view ? 'Open today’s shift' : 'Play CIVIC SHIFT'}
      </button>
      <p className="splash__crisis-meta">
        {context.username ? `Signed in as ${context.username}` : 'Guest view · sign in to contribute'}
      </p>
    </main>
  );
};

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(<Splash />);
}
