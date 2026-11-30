import { useEffect, useState } from 'react';
import type { ActivityEntry, GameView } from '../../shared/api';
import { DOCTRINE_LABELS, DOCTRINE_DESCRIPTIONS } from '../../shared/types';
import { RESOURCE_SHORT } from '../../shared/constants';

export const Countdown = ({
  resolutionAt,
  serverNow,
}: {
  readonly resolutionAt: string;
  readonly serverNow: string;
}) => {
  const [now, setNow] = useState(() => Date.parse(serverNow));
  useEffect(() => {
    const timer = window.setInterval(() => setNow((value) => value + 1000), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const end = Date.parse(resolutionAt);
  const remaining = Math.max(0, end - now);
  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1000);
  const dayStart = end - 86_400_000;
  const progress = Math.min(100, Math.max(0, ((now - dayStart) / 86_400_000) * 100));

  return (
    <section className="card countdown-card" aria-label="Time until daily resolution">
      <div className="card__head">
        <h2>Shift clock</h2>
        <span className="card__hint">UTC · server time</span>
      </div>
      <div className="countdown tabular">
        {String(hours).padStart(2, '0')}:{String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
      </div>
      <div className="countdown__label">until the city resolves today</div>
      <div className="meter meter--large">
        <span className="meter__fill" style={{ width: `${progress}%` }} />
      </div>
    </section>
  );
};

const relativeTime = (at: string, now: number): string => {
  const seconds = Math.max(0, Math.floor((now - Date.parse(at)) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  return `${Math.floor(seconds / 3600)}h ago`;
};

export const ActivityFeed = ({
  activity,
  serverNow,
}: {
  readonly activity: readonly ActivityEntry[];
  readonly serverNow: string;
}) => (
  <section className="card activity-card" aria-labelledby="activity-title">
    <div className="card__head">
      <h2 id="activity-title">Live city feed</h2>
      <span className="live-dot" aria-label="Live">LIVE</span>
    </div>
    {activity.length === 0 ? (
      <p className="empty">No dispatches yet today. Be the first to move the city.</p>
    ) : (
      <ul className="activity-list">
        {activity.map((entry, index) => (
          <li className="activity-item" key={`${entry.at}-${index}`} style={{ animationDelay: `${index * 60}ms` }}>
            <span className="activity-item__pulse" aria-hidden="true" />
            <span className="activity-item__body">
              <strong>u/{entry.username}</strong> sent {entry.units} {RESOURCE_SHORT[entry.resource]}
              <span className="activity-item__detail"> · {entry.incidentTitle}</span>
              <span className="activity-item__meta" title={DOCTRINE_DESCRIPTIONS[entry.doctrine]}>
                {DOCTRINE_LABELS[entry.doctrine]} doctrine · {relativeTime(entry.at, Date.parse(serverNow))}
              </span>
            </span>
          </li>
        ))}
      </ul>
    )}
  </section>
);

export const CityVerdict = ({ view }: { readonly view: GameView }) => {
  const total = view.incidents.reduce((sum, incident) => sum + incident.demand, 0);
  const committed = view.incidents.reduce((sum, incident) => sum + incident.committed, 0);
  const percent = total === 0 ? 0 : Math.min(100, Math.round((committed / total) * 100));
  return (
    <section className="card verdict-card" aria-label="Community response progress">
      <div className="card__head">
        <h2>Community response</h2>
        <span className="card__hint">citywide</span>
      </div>
      <div className="verdict-ring" style={{ ['--pct' as string]: `${percent}%` }}>
        <div className="verdict-ring__inner">
          <strong className="tabular">{percent}%</strong>
          <span>of demand met</span>
        </div>
      </div>
      <p className="card__hint">
        {committed} units committed toward {total} required across {view.incidents.length} incidents.
      </p>
    </section>
  );
};
