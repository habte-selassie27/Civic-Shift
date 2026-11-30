import type { GameView } from '../../shared/api';

export type TabId = 'play' | 'report' | 'city' | 'history' | 'standings' | 'help';

const TABS: readonly { id: TabId; label: string }[] = [
  { id: 'play', label: 'Dispatch' },
  { id: 'report', label: 'Daily report' },
  { id: 'city', label: 'City' },
  { id: 'history', label: 'History' },
  { id: 'standings', label: 'Standings' },
  { id: 'help', label: 'How to play' },
];

type Props = {
  readonly view: GameView;
  readonly tab: TabId;
  readonly onTab: (tab: TabId) => void;
  readonly onRefresh: () => void;
  readonly busy: boolean;
};

export const GameHeader = ({ view, tab, onTab, onRefresh, busy }: Props) => (
  <header className="game-header">
    <div className="brand">
      <span className="brand__mark">CIVIC SHIFT</span>
      <span className="brand__day">Day {view.dayNumber} · {view.cycleId}</span>
      <span className={`pill ${view.status === 'open' ? 'pill--open' : 'pill--closed'}`}>
        {view.status === 'open' ? '● Shift open' : '◆ Shift closed'}
      </span>
    </div>
    <div className="header-actions">
      <button className="btn btn--small" onClick={onRefresh} disabled={busy} aria-label="Refresh city state">
        Refresh
      </button>
    </div>
    <nav className="tabs" aria-label="Game sections">
      {TABS.map((item) => (
        <button
          key={item.id}
          className="tab"
          role="tab"
          aria-selected={tab === item.id}
          onClick={() => onTab(item.id)}
        >
          {item.label}
          {item.id === 'report' && view.report ? ' •' : ''}
        </button>
      ))}
    </nav>
  </header>
);
