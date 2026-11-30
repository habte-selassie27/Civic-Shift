import type { ViewIncident } from '../../shared/api';
import {
  CATEGORY_LABELS,
  DISTRICT_LABELS,
  RESOURCE_SHORT,
  SEVERITY_LABEL,
} from '../../shared/constants';

type Props = {
  readonly incidents: readonly ViewIncident[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
  readonly disabled: boolean;
};

export const IncidentList = ({ incidents, selectedId, onSelect, disabled }: Props) => (
  <section className="card" aria-labelledby="incidents-title">
    <div className="card__head">
      <h2 id="incidents-title">Today’s incidents</h2>
      <span className="card__hint">Tap to inspect</span>
    </div>
    <div className="incident-list" role="list">
      {incidents.map((incident) => (
        <button
          key={incident.id}
          role="listitem"
          className={`incident${incident.id === selectedId ? ' is-selected' : ''}`}
          aria-pressed={incident.id === selectedId}
          onClick={() => onSelect(incident.id)}
          disabled={disabled}
        >
          <span className={`incident__icon sev-${incident.severity}`} aria-hidden="true">
            {incident.category.slice(0, 1).toUpperCase()}
          </span>
          <span className="incident__body">
            <span className="incident__title">{incident.title}</span>
            <span className="incident__meta">
              {SEVERITY_LABEL[incident.severity]} · {CATEGORY_LABELS[incident.category]} ·{' '}
              {DISTRICT_LABELS[incident.district]} · {RESOURCE_SHORT[incident.resource]}
              {incident.requires ? ' · has prerequisite' : ''}
            </span>
          </span>
          <span className="incident__progress tabular" aria-label={`${incident.committed} of ${incident.demand} units committed`}>
            {incident.committed}/{incident.demand}
          </span>
        </button>
      ))}
    </div>
  </section>
);
