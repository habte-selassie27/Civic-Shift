import type { GameView } from '../../shared/api';
import { MILESTONE_LABELS } from '../../shared/constants';

type Props = {
  readonly view: GameView;
  readonly onVote: (directiveId: string) => void;
  readonly busy: boolean;
};

const METRIC_LABELS: Record<string, string> = {
  wellbeing: 'Wellbeing',
  infrastructure: 'Infrastructure',
  power: 'Power',
  water: 'Water',
  supply: 'Supply',
};

export const CommunityPanel = ({ view, onVote, busy }: Props) => {
  const canVote =
    view.status === 'open' && view.player.signedIn && view.directives.myVote === null && !busy;
  const maxVotes = Math.max(1, ...Object.values(view.directives.votes));

  return (
    <>
      <section className="card" aria-labelledby="directive-title">
        <div className="card__head">
          <h2 id="directive-title">Community directive</h2>
          <span className="card__hint">{view.directives.totalVotes} votes</span>
        </div>
        <p className="card__hint">
          One vote per player. The winner grants +2 effective units to matching incidents at resolution.
        </p>
        <div className="directive-list">
          {view.directives.options.map((option) => {
            const votes = view.directives.votes[option.id] ?? 0;
            const mine = view.directives.myVote === option.id;
            return (
              <button
                key={option.id}
                className={`directive${mine ? ' is-selected' : ''}`}
                onClick={() => onVote(option.id)}
                disabled={!canVote}
                aria-pressed={mine}
              >
                <span className="directive__label">
                  <span>{mine ? '✓ ' : ''}{option.label}</span>
                  <span className="tabular">{votes}</span>
                </span>
                <span className="directive__desc">{option.description}</span>
                <span className="meter" aria-hidden="true">
                  <span className="meter__fill" style={{ width: `${(votes / maxVotes) * 100}%` }} />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="card" aria-labelledby="community-title">
        <div className="card__head">
          <h2 id="community-title">Shared city</h2>
          <span className="card__hint">Day {view.dayNumber}</span>
        </div>
        <div className="stat-row"><span>Contributors today</span><strong className="tabular">{view.community.participants}</strong></div>
        <div className="stat-row"><span>Dispatches accepted</span><strong className="tabular">{view.community.dispatches}</strong></div>
        <div className="stat-row"><span>Your streak</span><strong className="tabular">{view.player.streak} days (best {view.player.bestStreak})</strong></div>
        <div className="metrics" style={{ marginTop: 12 }}>
          {Object.entries(view.metrics).map(([key, value]) => (
            <div className="metric" key={key}>
              <span>{METRIC_LABELS[key] ?? key}</span>
              <span className="metric__bar"><span className="metric__fill" style={{ width: `${value}%` }} /></span>
              <span className="metric__value">{value}</span>
            </div>
          ))}
        </div>
        {view.milestones.length > 0 && (
          <div className="badges" style={{ marginTop: 12 }}>
            {view.milestones.map((milestone) => (
              <span className="badge" key={milestone}>★ {MILESTONE_LABELS[milestone] ?? milestone}</span>
            ))}
          </div>
        )}
      </section>
    </>
  );
};
