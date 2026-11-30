import type { GameView, ViewIncident } from '../../shared/api';
import { DOCTRINE_DESCRIPTIONS, DOCTRINE_LABELS } from '../../shared/types';
import type { DispatchDoctrine, ResourceType } from '../../shared/types';
import { MUNICIPAL_STANDBY_UNITS, RESOURCE_LABELS, RESOURCE_SHORT } from '../../shared/constants';

const DOCTRINES: readonly DispatchDoctrine[] = ['rescue', 'fortify', 'restore'];

type Props = {
  readonly view: GameView;
  readonly incident: ViewIncident | null;
  readonly resource: ResourceType;
  readonly doctrine: DispatchDoctrine;
  readonly effort: number;
  readonly onResource: (resource: ResourceType) => void;
  readonly onDoctrine: (doctrine: DispatchDoctrine) => void;
  readonly onEffort: (effort: number) => void;
  readonly onSubmit: () => void;
  readonly busy: boolean;
};

export const DispatchPanel = ({
  view,
  incident,
  resource,
  doctrine,
  effort,
  onResource,
  onDoctrine,
  onEffort,
  onSubmit,
  busy,
}: Props) => {
  const myDispatch = view.myDispatch;
  const alreadyActed = myDispatch !== null;
  const available = view.resources[resource];
  const effective = incident
    ? effort + MUNICIPAL_STANDBY_UNITS + incident.committed
    : 0;
  const expected =
    incident === null
      ? 'Select an incident'
      : effective >= incident.demand
        ? 'Expected: fully stabilized'
        : effective >= incident.partialThreshold
          ? 'Expected: contained'
          : 'Expected: unresolved — add more units';

  const canSubmit =
    incident !== null &&
    view.status === 'open' &&
    available >= effort &&
    view.player.signedIn &&
    !alreadyActed &&
    !busy;

  return (
    <section className="card dispatch-card" aria-labelledby="dispatch-title">
      <div className="card__head">
        <h2 id="dispatch-title">Plan your shift</h2>
        <span className="card__hint">1 action per day · 1–3 units</span>
      </div>
      {alreadyActed ? (
        <div className="accepted" role="status">
          ✓ Your {myDispatch ? RESOURCE_LABELS[myDispatch.resource].toLowerCase() : 'response'} is committed to{' '}
          {view.incidents.find((i) => i.id === myDispatch?.incidentId)?.title ?? 'an incident'}.
          You can still vote below.
        </div>
      ) : (
        <div className="dispatch-panel">
          <p className="preview">
            {incident
              ? incident.description
              : 'Select an incident on the map or in the list to plan your response.'}
          </p>

          <div className="dispatch-section">
            <span className="dispatch-section__label">Response type</span>
            <div className="dispatch-row" role="group" aria-label="Response resource">
              {(['team', 'kit', 'generator'] as const).map((option) => (
                <button
                  key={option}
                  className={`choice${resource === option ? ' is-selected' : ''}`}
                  aria-pressed={resource === option}
                  disabled={view.resources[option] < 1}
                  onClick={() => onResource(option)}
                >
                  {RESOURCE_SHORT[option]} ({view.resources[option]})
                </button>
              ))}
            </div>
          </div>

          <div className="dispatch-section">
            <span className="dispatch-section__label">Commit units</span>
            <div className="dispatch-row" role="group" aria-label="Units to commit">
              {[1, 2, 3].map((amount) => (
                <button
                  key={amount}
                  className={`choice${effort === amount ? ' is-selected' : ''}`}
                  aria-pressed={effort === amount}
                  disabled={amount > available}
                  onClick={() => onEffort(amount)}
                >
                  {amount} unit{amount > 1 ? 's' : ''}
                </button>
              ))}
            </div>
            <p className="card__hint">The pool is shared. Leftover units stay available to your neighbours.</p>
          </div>

          <div className="dispatch-section">
            <span className="dispatch-section__label">Operating doctrine</span>
            <div className="doctrine-grid" role="group" aria-label="Operating doctrine">
              {DOCTRINES.map((option) => (
                <button
                  key={option}
                  className={`doctrine-choice${doctrine === option ? ' is-selected' : ''}`}
                  aria-pressed={doctrine === option}
                  onClick={() => onDoctrine(option)}
                >
                  <strong>{DOCTRINE_LABELS[option]}</strong>
                  <span>{DOCTRINE_DESCRIPTIONS[option]}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="dispatch-preview">
            <strong>{expected}</strong>
            <span>
              {incident ? `${effective} effective / ${incident.demand} needed` : ''}
              {incident?.requires ? ' · prerequisite route bonus applies if stabilized' : ''}
            </span>
          </div>

          <button className="btn btn--primary btn--wide" disabled={!canSubmit} onClick={onSubmit}>
            {busy ? 'Dispatching…' : `Dispatch ${effort} ${RESOURCE_SHORT[resource].toLowerCase()} · ${DOCTRINE_LABELS[doctrine]}`}
          </button>
        </div>
      )}
    </section>
  );
};
