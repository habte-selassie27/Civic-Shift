import type { GameView } from '../../shared/api';
import { DISTRICT_LABELS, SEVERITY_LABEL } from '../../shared/constants';

export const Briefing = ({ view }: { readonly view: GameView }) => (
  <section className="briefing" aria-labelledby="briefing-title">
    <div className="briefing__meta">
      <span className="pill pill--critical">{SEVERITY_LABEL[view.scenario.severity]} crisis</span>
      <span className="pill">{DISTRICT_LABELS[view.scenario.focusDistrict]} focus</span>
      <span className="pill">{view.scenario.weather} conditions</span>
    </div>
    <h2 id="briefing-title" className="briefing__title">{view.scenario.title}</h2>
    <p className="briefing__tagline">{view.scenario.tagline}</p>
    <p className="briefing__body">{view.scenario.briefing}</p>
  </section>
);
