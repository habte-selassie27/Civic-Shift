import { showShareSheet, showToast } from '@devvit/web/client';
import type { GameView } from '../../shared/api';

const METRIC_LABELS: Record<string, string> = {
  wellbeing: 'Wellbeing',
  infrastructure: 'Infrastructure',
  power: 'Power',
  water: 'Water',
  supply: 'Supply',
};

export const ResultCard = ({ view }: { readonly view: GameView }) => {
  const report = view.report;
  if (!report) return null;

  const full = report.outcomes.filter((outcome) => outcome.grade === 'full').length;
  const summary = [
    `CIVIC SHIFT — Day ${view.dayNumber}`,
    `${report.scenarioTitle}: ${full}/${report.outcomes.length} incidents stabilized.`,
    `Personal score ${view.player.score} · streak ${view.player.streak} · ${view.player.role}`,
    `Community: ${report.participantCount} responders · ${report.directiveLabel} directive`,
    report.discussionPrompt,
  ].join('\n');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summary);
      showToast('Result copied to clipboard.');
    } catch {
      showToast('Could not copy the result.');
    }
  };

  const share = async () => {
    await showShareSheet({
      title: 'CIVIC SHIFT — daily city result',
      text: summary,
    });
  };

  return (
    <section className="result-card" aria-label="Shareable daily result card">
      <div className="result-card__top">
        <span className="result-card__brand">CIVIC SHIFT</span>
        <span className="result-card__day">DAY {view.dayNumber} · {report.cycleId}</span>
      </div>
      <h3>{report.scenarioTitle}</h3>
      <p className="result-card__headline">
        {full} of {report.outcomes.length} incidents stabilized
      </p>
      <div className="result-card__stats">
        <div><strong>{view.player.score}</strong><span>score</span></div>
        <div><strong>{view.player.streak}</strong><span>streak</span></div>
        <div><strong>{report.participantCount}</strong><span>responders</span></div>
        <div><strong>{view.player.role}</strong><span>role</span></div>
      </div>
      <div className="result-card__metrics">
        {Object.entries(report.metricsAfter).map(([key, value]) => (
          <div className="result-card__metric" key={key}>
            <span>{METRIC_LABELS[key] ?? key}</span>
            <span className="result-card__meter">
              <span style={{ width: `${value}%` }} />
            </span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      {view.milestones.length > 0 && (
        <p className="result-card__badges">★ {view.milestones.slice(-3).join(' · ★ ')}</p>
      )}
      <div className="result-card__actions">
        <button className="btn btn--small btn--primary" onClick={() => void share()}>Share result</button>
        <button className="btn btn--small" onClick={() => void copy()}>Copy summary</button>
      </div>
    </section>
  );
};
