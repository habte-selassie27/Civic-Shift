import { TUTORIAL_STEPS } from './Tutorial';
import { LIVE_POINTS } from '../../shared/liveScore';
import { CREW_BALANCE_SLACK, crewById, type CrewId } from '../../shared/crews';
import { DIVISIONS, divisionById } from '../../shared/season';
import type { GameView } from '../../shared/api';
import { gradeLabel } from '../../shared/api';
import { RESOURCE_LABELS } from '../../shared/constants';

/** The shift in progress shows as "Today"; finalized days keep their date. */
const isToday = (view: GameView, cycleId: string): boolean =>
  view.status === 'open' && cycleId === view.cycleId;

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
                <td className="tabular">{isToday(view, entry.cycleId) ? 'Today' : entry.cycleId}</td>
                <td>{entry.incidentTitle}</td>
                <td>{RESOURCE_LABELS[entry.resource]}</td>
                <td>{entry.grade === 'pending' ? (isToday(view, entry.cycleId) ? 'In progress' : 'Pending') : gradeLabel[entry.grade]}</td>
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
                <td className="tabular">{isToday(view, entry.cycleId) ? 'Today' : entry.cycleId}</td>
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
    <div className="card__head">
      <h2>{view.rush ? 'Daily Rush leaderboard' : 'Daily leaderboard'}</h2>
      {view.leaderboardLive
        ? <span className="live-dot" aria-label="Live">LIVE</span>
        : <span className="card__hint">{view.leaderboard.length > 0 ? 'Last final standings · top 10' : 'Top 10'}</span>}
    </div>
    {view.leaderboard.length === 0 ? (
      <p className="empty">No points yet today. Get a crew on scene first to score.</p>
    ) : (
      <table className="table">
        <thead><tr><th>#</th><th>Responder</th><th>Score</th><th>Resolved</th><th>Time</th></tr></thead>
        <tbody>
          {view.leaderboard.map((entry, index) => (
            <tr key={`${entry.username}-${index}`}>
              <td className="tabular">{index + 1}</td>
              <td>{crewTag(entry.crew)}{entry.username}{entry.username === view.player.username ? ' (you)' : ''}</td>
              <td className="tabular">{entry.score}</td>
              <td className="tabular">{entry.resolved ?? 0}/10</td>
              <td className="tabular">{Math.round((entry.responseMs ?? 0) / 60000)}m</td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
    {(view.community.scoreFeed?.length ?? 0) > 0 && (
      <>
        <h3 className="standings__feed-title">Recent points</h3>
        <ul className="activity-list">
          {view.community.scoreFeed!.map((entry) => (
            <li className="activity-item" key={entry.id}>
              <span className="activity-item__pulse" aria-hidden="true" />
              <span className="activity-item__body">
                <strong>{entry.points < 0 ? `−${-entry.points}` : `+${entry.points}`}</strong> {crewTag(entry.crew)}u/{entry.username}{entry.username === view.player.username ? ' (you)' : ''}
                <span className="activity-item__detail"> · {entry.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </>
    )}
    <p className="card__hint" style={{ marginTop: 12 }}>
      Points are confirmed by the server as crews work: first crew on scene +{LIVE_POINTS.firstOnScene},
      each work unit that counts +{LIVE_POINTS.perWorkUnit}, finishing the fix +{LIVE_POINTS.fixed},
      High or Critical fixed before it escalates +{LIVE_POINTS.beforeEscalation}. Sending crews beyond what an
      incident still needs costs you −{LIVE_POINTS.overcommitPerUnit} per extra unit (only you, never your crew or other players). At the UTC rollover each incident's outcome adds its final points.
      Ties break on incidents fixed, then time.
    </p>
  </section>
);

export const HelpView = ({ onReplayTutorial }: { readonly onReplayTutorial: () => void }) => (
  <section className="card">
    <div className="card__head"><h2>How to play</h2><span className="card__hint">About 2 minutes a day</span></div>
    <ol className="chain-list">
      <li>Read today’s crisis. The map shows every active incident with severity and committed units.</li>
      <li>Pick an incident and follow its one action per stage: inspect, deploy a matching unit, then reinforce if it still falls short. Each responder has 40 action points a day, enough to fix all ten incidents, and the unit pool is shared.</li>
      <li>Cast one community directive vote. The winner adds +2 units to matching incidents at resolution.</li>
      <li>Watch the report: outcomes, cause-and-effect chains, city changes and tomorrow’s challenge.</li>
    </ol>
    <div style={{ marginTop: 12 }}>
      <button className="btn btn--small" onClick={onReplayTutorial}>
        Replay tutorial
      </button>
    </div>
    <div className="button-guide" style={{ marginTop: 12 }}>
      <strong>What each button does</strong>
      {TUTORIAL_STEPS.filter((step) => step.items && step.items.length > 0).map((step) => (
        <details key={step.id} className="button-guide__group">
          <summary>{step.title}</summary>
          <dl className="tutorial__legend">
            {step.items!.map((item) => (
              <div key={item.label} className="tutorial__legend-row">
                <dt>{item.label}</dt>
                <dd>{item.text}</dd>
              </div>
            ))}
          </dl>
        </details>
      ))}
    </div>
    <p className="card__hint" style={{ marginTop: 12 }}>
      Incidents have thresholds: partial containment and full stabilization. Dependencies reward fixing a route first.
      There is no free municipal capacity: an incident only stabilizes if responders commit units. Incidents nobody engages harden every 20 minutes (up to −3 capacity), but taking part stops that clock, so a long shift is never punished for taking time.
      This is a fictional simulation. Scores, streaks and resources are computed on Reddit’s servers.
    </p>
  </section>
);

const crewTag = (crew: CrewId | null | undefined) => (crew ? `${crewById(crew).emoji} ` : '');

/** Crew competition: standings, your crew, and joining with balancing explained. */
export const CrewsPanel = ({
  view,
  busy,
  onJoin,
  onFlair,
}: {
  readonly view: GameView;
  readonly busy: boolean;
  readonly onJoin: (crew: CrewId) => void;
  readonly onFlair?: (enabled: boolean) => void;
}) => {
  const crews = view.crews;
  if (!crews) return <section className="card"><p className="empty">Crews are loading.</p></section>;
  const mine = crews.mine ? crewById(crews.mine) : null;
  const suggested = crewById(crews.suggested);
  const last = crews.lastWinner;
  return (
    <section className="card crews-card">
      <div className="card__head">
        <h2>Crew standings</h2>
        {crews.live
          ? <span className="live-dot" aria-label="Live">LIVE</span>
          : <span className="card__hint">{last ? `Final for ${last.cycleId}` : 'No points yet today'}</span>}
      </div>
      {mine ? (
        <p className="crews-card__mine" style={{ borderColor: mine.color }}>
          You are in the <b>{mine.emoji} {mine.name}</b>. Every point you earn also counts for your crew.
          {crews.switchLocked ? ' You can switch crew tomorrow, before you score.' : ' You can switch once today, before you score.'}
        </p>
      ) : (
        <div className="crews-card__join">
          <p>Pick a crew. Your points count for you and for your crew; the top crew wins the day.</p>
          {crews.canJoin[suggested.id] && (
            <button className="btn btn--primary" disabled={busy} onClick={() => onJoin(suggested.id)}>
              Join the crew that needs you: {suggested.emoji} {suggested.name}
            </button>
          )}
        </div>
      )}
      <ol className="crews-list">
        {crews.standings.map((standing, index) => {
          const crew = crewById(standing.id);
          const isMine = crews.mine === standing.id;
          const top = crews.standings[0]!.score;
          return (
            <li key={crew.id} className={`crews-list__item${isMine ? ' is-mine' : ''}`} style={{ borderLeftColor: crew.color }}>
              <span className="crews-list__place">#{index + 1}</span>
              <span className="crews-list__name">
                <b>{crew.emoji} {crew.name}</b>
                <small>{crew.motto} · {standing.members} active · {standing.wins} day{standing.wins === 1 ? '' : 's'} won</small>
                <span className="crews-list__bar" aria-hidden="true">
                  <span style={{ width: `${top > 0 ? Math.round((standing.score / top) * 100) : 0}%`, background: crew.color }} />
                </span>
              </span>
              <span className="crews-list__score tabular">{standing.score} pts</span>
              {!isMine && (
                <button
                  className="btn btn--small"
                  disabled={busy || !crews.canJoin[crew.id]}
                  title={crews.canJoin[crew.id] ? `Join the ${crew.name}` : !standing.open ? `Full for now: it has ${CREW_BALANCE_SLACK} or more members than the smallest crew.` : 'You can change crew once a day, and only before you score.'}
                  onClick={() => onJoin(crew.id)}
                >
                  {!standing.open && crews.canJoin[crew.id] === false ? 'Full' : mine ? 'Switch' : 'Join'}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {last?.crew && (
        <p className="card__hint">Last finished day: <b>{crewById(last.crew).emoji} {crewById(last.crew).name}</b> won.</p>
      )}
      {mine && onFlair && view.player.signedIn && (
        <div className="crews-card__flair">
          <div>
            <b>Crew flair on Reddit</b>
            <small>
              {view.player.crewFlair ? 'Showing' : 'Would show'}: <span className="crews-card__flair-chip" style={{ background: mine.color }}>{view.player.crewFlairPreview ?? `${mine.emoji} ${mine.name}`}</span>
              <br />When your crew wins a day and you scored, it gets a 🏆 until the next day is decided.
              {' '}It replaces your current flair in this subreddit; turning it off removes only what the game set.
            </small>
          </div>
          <button className={`btn btn--small${view.player.crewFlair ? '' : ' btn--primary'}`} aria-pressed={view.player.crewFlair ?? false} disabled={busy} onClick={() => onFlair(!view.player.crewFlair)}>
            {view.player.crewFlair ? 'Turn off' : 'Show my crew'}
          </button>
        </div>
      )}
      <p className="card__hint" style={{ marginTop: 10 }}>
        Fair play: a crew closes to new members while it has {CREW_BALANCE_SLACK} or more active members than the smallest crew.
        You may change crew once a day and only before you score, so points never move sides. Ties win nothing.
      </p>
    </section>
  );
};

const OUTCOME_LABEL = { promoted: '▲ Promoted', stayed: '● Stayed', demoted: '▼ Dropped' } as const;

/** Weekly season: division, progress to the next target, standings and history. */
export const SeasonPanel = ({ view }: { readonly view: GameView }) => {
  const season = view.season;
  if (!season) return <section className="card"><p className="empty">The season is loading.</p></section>;
  const division = divisionById(season.division);
  const total = season.points + season.today;
  const target = season.promoteAt;
  const progress = target ? Math.min(100, Math.round((total / target) * 100)) : 100;
  const keepMark = target && season.keepAt ? Math.round((season.keepAt / target) * 100) : null;
  const msLeft = Math.max(0, Date.parse(season.endsAt) - Date.parse(view.serverNow));
  const daysLeft = Math.ceil(msLeft / 86_400_000);
  return (
    <section className="card season-card">
      <div className="card__head">
        <h2>{division.emoji} {division.name} division</h2>
        <span className="card__hint">Season ends in {daysLeft} day{daysLeft === 1 ? '' : 's'} · Monday 00:00 UTC</span>
      </div>
      <p className="season-card__points">
        <b>{total}</b> season points
        {season.today > 0 && <small> ({season.points} banked + {season.today} today, added when the day is decided)</small>}
        {season.rank && <small> · #{season.rank} in {division.name}</small>}
      </p>
      <div className="season-progress" aria-label="Progress to promotion">
        <span className="season-progress__fill" style={{ width: `${progress}%` }} />
        {keepMark !== null && <span className="season-progress__keep" style={{ left: `${keepMark}%` }} title={`Stay in ${division.name}: ${season.keepAt} pts`} />}
      </div>
      <p className="card__hint">
        {target ? `${Math.max(0, target - total)} more to reach ${DIVISIONS[DIVISIONS.findIndex((d) => d.id === division.id) + 1]!.name} (${target}).` : 'Top division: hold your place.'}
        {season.keepAt ? ` Score at least ${season.keepAt} to stay in ${division.name}.` : ' You cannot drop from Bronze.'}
      </p>
      <p className="season-card__shield">
        {season.shieldAvailable
          ? '🛡 Streak shield ready: the first single missed day this season will not break your streak.'
          : '🛡 Streak shield used this season.'}
      </p>
      {season.standings.length > 0 && (
        <table className="table">
          <thead><tr><th>#</th><th>{division.name} responder</th><th>Points</th></tr></thead>
          <tbody>
            {season.standings.map((entry, index) => (
              <tr key={`${entry.username}-${index}`}>
                <td className="tabular">{index + 1}</td>
                <td>{entry.crew ? `${crewById(entry.crew).emoji} ` : ''}{entry.username}{entry.username === view.player.username ? ' (you)' : ''}</td>
                <td className="tabular">{entry.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ul className="season-divisions">
        {DIVISIONS.map((item) => (
          <li key={item.id} className={item.id === division.id ? 'is-mine' : ''}>
            {item.emoji} {item.name} <small>{season.divisionSizes[item.id]} active</small>
            <small>{item.promoteAt ? `up at ${item.promoteAt}` : 'top'}{item.keepAt ? ` · stay ${item.keepAt}` : ''}</small>
          </li>
        ))}
      </ul>
      {season.history.length > 0 && (
        <>
          <h3 className="standings__feed-title">Past seasons</h3>
          <ul className="activity-list">
            {season.history.map((record) => (
              <li className="activity-item" key={record.seasonId}>
                <span className="activity-item__body">
                  Week of {record.seasonId}: <b>{record.points} pts</b> in {divisionById(record.division).name}
                  <span className="activity-item__detail"> · {OUTCOME_LABEL[record.outcome]}{record.outcome !== 'stayed' ? ` to ${divisionById(record.next).name}` : ''}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="card__hint" style={{ marginTop: 10 }}>
        A season is one UTC week. Each day's final city score and your Daily Rush score count. Targets are fixed, so
        everyone can see what they need; if you were away, your result is settled when you next play, and you drop at most one division.
      </p>
    </section>
  );
};
