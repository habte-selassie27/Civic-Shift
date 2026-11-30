import type { GameView } from '../../shared/api';
import { gradeLabel } from '../../shared/api';
import { RESOURCE_LABELS } from '../../shared/constants';

export const HistoryView = ({ view }: { readonly view: GameView }) => (
  <div className="column">
    <section className="card">
      <div className="card__head"><h2>Your contribution history</h2><span className="card__hint">Accepted actions only</span></div>
      {view.player.history.length === 0 ? (
        <p className="empty">You have no accepted dispatches yet. Your first contribution will appear here.</p>
      ) : (
        <table className="table">
          <thead><tr><th>Day</th><th>Incident</th><th>Resource</th><th>Outcome</th><th>Points</th></tr></thead>
          <tbody>
            {view.player.history.map((entry, index) => (
              <tr key={`${entry.cycleId}-${index}`}>
                <td className="tabular">{entry.cycleId}</td>
                <td>{entry.incidentTitle}</td>
                <td>{RESOURCE_LABELS[entry.resource]}</td>
                <td>{entry.grade === 'pending' ? 'Pending' : gradeLabel[entry.grade]}</td>
                <td className="tabular">{entry.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
    <section className="card">
      <div className="card__head"><h2>City history</h2></div>
      {view.history.length === 0 ? (
        <p className="empty">The first daily report will appear here.</p>
      ) : (
        <table className="table">
          <thead><tr><th>Day</th><th>Crisis</th><th>Stabilized</th><th>Contained</th><th>Open</th></tr></thead>
          <tbody>
            {view.history.map((entry) => (
              <tr key={entry.cycleId}>
                <td className="tabular">{entry.cycleId}</td>
                <td>{entry.scenarioTitle}</td>
                <td className="tabular">{entry.full}</td>
                <td className="tabular">{entry.partial}</td>
                <td className="tabular">{entry.unresolved}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  </div>
);

export const StandingsView = ({ view }: { readonly view: GameView }) => (
  <section className="card">
    <div className="card__head"><h2>Daily leaderboard</h2><span className="card__hint">UTC daily challenge · top 10</span></div>
    {view.leaderboard.length === 0 ? (
      <p className="empty">No validated daily scores yet. Resolve incidents to enter the standings.</p>
    ) : (
      <table className="table">
        <thead><tr><th>#</th><th>Responder</th><th>Score</th><th>Resolved</th><th>Time</th></tr></thead>
        <tbody>
          {view.leaderboard.map((entry, index) => (
            <tr key={`${entry.username}-${index}`}>
              <td className="tabular">{index + 1}</td>
              <td>{entry.username}{entry.username === view.player.username ? ' (you)' : ''}</td>
              <td className="tabular">{entry.score}</td>
              <td className="tabular">{entry.resolved ?? 0}/10</td>
              <td className="tabular">{Math.round((entry.responseMs ?? 0) / 60000)}m</td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
    <p className="card__hint" style={{ marginTop: 12 }}>
      Scores are calculated on the server at UTC rollover. Ties break on incidents resolved, then response time.
    </p>
  </section>
);

export const HelpView = ({ onReplayTutorial }: { readonly onReplayTutorial: () => void }) => (
  <section className="card">
    <div className="card__head"><h2>How to play</h2><span className="card__hint">About 2 minutes a day</span></div>
    <ol className="chain-list">
      <li>Read today’s crisis. The map shows every active incident with severity and committed units.</li>
      <li>Pick an incident and follow its one action per stage: inspect, deploy a matching unit, then reinforce if it still falls short. Each responder has three action points a day and the pool is shared.</li>
      <li>Cast one community directive vote. The winner adds +2 units to matching incidents at resolution.</li>
      <li>Watch the report: outcomes, cause-and-effect chains, city changes and tomorrow’s challenge.</li>
    </ol>
    <div style={{ marginTop: 12 }}>
      <button className="btn btn--small" onClick={onReplayTutorial}>
        Replay tutorial
      </button>
    </div>
    <p className="card__hint" style={{ marginTop: 12 }}>
      Incidents have thresholds: partial containment and full stabilization. Dependencies reward fixing a route first.
      There is no free municipal capacity: an incident only stabilizes if responders commit units. Incidents nobody engages harden every 20 minutes (up to −3 capacity), but taking part stops that clock, so a long shift is never punished for taking time.
      This is a fictional simulation. Scores, streaks and resources are computed on Reddit’s servers.
    </p>
  </section>
);
