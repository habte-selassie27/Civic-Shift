import type { GameView } from '../../shared/api';
import { RESOURCE_LABELS, RESOURCE_TYPES, RESOURCE_DESCRIPTIONS } from '../../shared/constants';

export const ResourceBar = ({ view }: { readonly view: GameView }) => (
  <section className="card" aria-labelledby="resources-title">
    <div className="card__head">
      <h2 id="resources-title">Shared response pool</h2>
      <span className="card__hint">Server-authoritative</span>
    </div>
    <div className="resource-grid">
      {RESOURCE_TYPES.map((resource) => (
        <div
          key={resource}
          className={`resource${view.resources[resource] === 0 ? ' is-empty' : ''}`}
          title={RESOURCE_DESCRIPTIONS[resource]}
        >
          <div className="resource__count tabular">{view.resources[resource]}</div>
          <div className="resource__label">{RESOURCE_LABELS[resource]}</div>
        </div>
      ))}
    </div>
    <p className="card__hint" style={{ marginTop: 8 }}>
      Your one dispatch commits one unit from this shared pool.
    </p>
  </section>
);
