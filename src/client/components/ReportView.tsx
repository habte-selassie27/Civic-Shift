import type { GameView } from '../../shared/api';
import { gradeLabel } from '../../shared/api';
import { ResultCard } from './ResultCard';
import { RESOURCE_LABELS, RESOURCE_TYPES } from '../../shared/constants';

export const ReportView = ({ view }: { readonly view: GameView }) => {
  const report = view.report;
  if (!report) {
    return (
      <section className="card">
        <p className="empty">No resolved report yet. Today&apos;s shift is still open — make your dispatch, then the daily report appears here.</p>
      </section>
    );
  }

  return (
    <div className="column">
      <ResultCard view={view} />
      <section className="report-hero" aria-labelledby="report-title">
        <span className="pill pill--closed">Daily report · {report.cycleId}</span>
        <h2 id="report-title" style={{ marginTop: 8 }}>{report.scenarioTitle} — outcome</h2>
        <p className="briefing__body">
          {report.outcomes.filter((o) => o.grade === 'full').length} of {report.outcomes.length} incidents stabilized.
          Community directive: <strong>{report.directiveLabel}</strong>. {report.participantCount} contributor
          {report.participantCount === 1 ? '' : 's'} today.
        </p>
      </section>

      <section className="card">
        <div className="card__head"><h2>Incident outcomes</h2></div>
        <div className="outcome-list">
          {report.outcomes.map((outcome) => (
            <div className="outcome" key={outcome.incidentId}>
              <span className={`incident__icon grade-${outcome.grade}`} aria-hidden="true">
                {outcome.grade === 'full' ? '✓' : outcome.grade === 'partial' ? '~' : '!'}
              </span>
              <span>
                <strong>{outcome.title}</strong>
                <div className="card__hint">{outcome.reason} Effective {outcome.effective}/{outcome.demand}.</div>
              </span>
              <span className={`outcome__grade grade-${outcome.grade}`}>{gradeLabel[outcome.grade]}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card__head"><h2>What changed</h2><span className="card__hint">Verified cause and effect</span></div>
        <ul className="chain-list">
          {report.chains.map((chain, index) => <li key={`${index}-${chain}`}>{chain}</li>)}
        </ul>
        <div className="stat-row" style={{ marginTop: 12 }}>
          <span>Resources committed</span>
          <span>{RESOURCE_TYPES.map((r) => `${RESOURCE_LABELS[r]}: ${report.committed[r]}`).join(' · ')}</span>
        </div>
        <div className="stat-row">
          <span>Resources remaining</span>
          <span>{RESOURCE_TYPES.map((r) => `${RESOURCE_LABELS[r]}: ${report.remaining[r]}`).join(' · ')}</span>
        </div>
        <div className="stat-row">
          <span>Wellbeing change</span>
          <span className="tabular">{report.metricsBefore.wellbeing} → {report.metricsAfter.wellbeing}</span>
        </div>
      </section>

      <section className="discussion" aria-label="Discussion prompt">
        <strong>Discuss today’s shift</strong>
        <p>{report.discussionPrompt}</p>
        <p className="card__hint">Next challenge: {report.nextScenarioTitle}</p>
      </section>
    </div>
  );
};
