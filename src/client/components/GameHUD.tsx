import { useEffect, useState } from 'react';
import type { GameView, ViewIncident } from '../../shared/api';
import { DISTRICT_LABELS, RESOURCE_LABELS, RESOURCE_SHORT, SEVERITY_LABEL } from '../../shared/constants';
import { CITY, DISTRICTS } from '../../shared/city';
import { crewOnScene } from '../../shared/engine';
import { checkPoolSpend, maxFairAmount, type PoolSpend } from '../../shared/poolRules';
import { LIVE_POINTS } from '../../shared/liveScore';
import { crewById } from '../../shared/crews';
import { formatRushTime } from '../../shared/rush';
import { divisionById } from '../../shared/season';
import { DAILY_ACTION_POINTS, DOCTRINE_LABELS, ROLE_TOOL_LABELS, missionUnitType, supportUnitType } from '../../shared/types';
import type { DispatchDoctrine, Mission } from '../../shared/types';

const STAGE_LABELS = {
  locate: 'Inspect the problem',
  deploy: 'Send a response unit',
  stabilize: 'Finish the response',
  repair: 'Repair the damage',
} as const;

/** Index of the current step, 0–3; a fixed incident has completed all four (4). */
const stageIndex = (mission: Mission): number =>
  mission.completed ? 4 : mission.stage === 'locate' ? 0 : mission.stage === 'deploy' ? 1 : mission.stage === 'stabilize' ? 2 : 3;

const formatClock = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};

const ShiftClock = ({ startedAt, closesAt }: {
  readonly startedAt: string | null | undefined;
  readonly closesAt: string | undefined;
}) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const elapsed = startedAt ? Math.max(0, now - Date.parse(startedAt)) : 0;
  const remaining = closesAt ? Math.max(0, Date.parse(closesAt) - now) : 0;
  return (
    <span className="hud-stat hud-stat--timer" title="Server-authoritative shift timer and UTC daily reset">
      ⏱ <b>{formatClock(elapsed)}</b> · reset {formatClock(remaining)}
    </span>
  );
};

export const TopBar = ({
  view,
  onPanel,
  muted,
  onToggleMute,
  onEnableSound,
  volume = 0.7,
  onIncreaseVolume,
  onDecreaseVolume,
  onQaReset,
  resetting = false,
  compact = false,
  onRush,
  onLeaveRush,
}: {
  readonly onRush?: () => void;
  readonly onLeaveRush?: () => void;
  readonly view: GameView;
  readonly onPanel: (panel: 'report' | 'history' | 'standings' | 'crews' | 'season' | 'help' | null) => void;
  readonly muted: boolean;
  readonly onToggleMute: () => void;
  readonly onEnableSound?: () => void;
  readonly volume?: number;
  readonly onIncreaseVolume?: () => void;
  readonly onDecreaseVolume?: () => void;
  readonly onQaReset?: () => void;
  readonly resetting?: boolean;
  readonly compact?: boolean;
}) => (
  <header className="hud-top">
    <div className="hud-top__brand">
      <strong>CIVIC SHIFT</strong>
      <span>Day {view.dayNumber} · {view.cycleId}</span>
      <span className={`pill ${view.status === 'open' ? 'pill--open' : 'pill--closed'}`}>
        {view.status === 'open' ? '● Shift live' : '◆ Resolved'}
      </span>
    </div>
    {!compact && <div className="hud-top__stats" data-tutorial="status">
      <ShiftClock startedAt={view.player.shiftStartedAt} closesAt={view.challenge?.closesAt} />
      <span className="hud-stat" title="Incidents resolved or contained today">Shift <b>{view.missions.filter((mission) => mission.completed).length}/{view.missions.length}</b></span>
      <span className="hud-stat">Daily <b>{view.player.dailyScore ?? 0}</b> pts</span>
      {view.myRank != null && <span className="hud-stat" title="Your position on today's validated leaderboard">Rank <b>#{view.myRank}</b></span>}
      {view.season && (
        <span className="hud-stat" title={`Weekly season: ${view.season.points} banked + ${view.season.today} today`}>
          {divisionById(view.season.division).emoji} <b>{divisionById(view.season.division).name}</b> {view.season.points + view.season.today} pts
        </span>
      )}
      {view.crews?.mine && (() => {
        const crew = crewById(view.crews.mine);
        const place = view.crews.standings.findIndex((item) => item.id === crew.id) + 1;
        return (
          <span className="hud-stat hud-stat--crew" style={{ borderColor: crew.color }} title={`${crew.name}: your points also count for your crew`}>
            {crew.emoji} <b>{crew.name}</b> #{place}
          </span>
        );
      })()}
      <span className="hud-stat">AP <b>{view.player.actionPoints >= 99 ? '∞' : `${view.player.actionPoints}/${DAILY_ACTION_POINTS + (view.player.role === 'Emergency Commander' ? 1 : 0)}`}</b></span>
      {view.unlimitedActions && <span className="pill pill--open" title="QA installation: daily quotas are disabled for testing">QA · unlimited</span>}
      <span className="hud-stat" title={`Level ${view.player.level} · ${view.player.xp} XP`}>{view.player.role}</span>
      {view.escalationLevel > 0 && (
        <span
          className="pill pill--critical"
          title={`Incidents nobody has engaged lose ${view.escalationLevel} effective unit${view.escalationLevel === 1 ? '' : 's'}.${view.evolutionLevel > 0 ? ` ${view.evolutionLevel} incident${view.evolutionLevel === 1 ? ' has' : 's have'} hardened.` : ''}`}
        >
          ⚠ Escalation {view.escalationLevel}/3
        </span>
      )}
    </div>}
    <div className="hud-top__actions" data-tutorial="toolbar">
      {!compact && view.presence.length > 0 && (
        <span className="presence-strip" aria-label="Active responders">
          {view.presence.slice(0, 5).map((entry) => (
            <span className="presence-chip" key={entry.username} title={`u/${entry.username} · ${entry.role}`}>
              <span className="presence-dot" />{entry.username.slice(0, 10)}
            </span>
          ))}
        </span>
      )}
      <div className="hud-audio" role="group" aria-label="Sound controls">
        <button
          className="btn btn--small"
          onClick={muted && onEnableSound ? onEnableSound : onToggleMute}
          aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
          title={muted ? 'Turn city sound on' : 'Mute city sounds'}
        >
          {muted ? '🔇' : '🔊'}
        </button>
        <button
          className="btn btn--small"
          onClick={onDecreaseVolume}
          aria-label="Decrease volume"
          title="Decrease volume"
          disabled={muted || volume <= 0}
        >
          −
        </button>
        <button
          className="btn btn--small"
          onClick={onIncreaseVolume}
          aria-label="Increase volume"
          title="Increase volume"
          disabled={volume >= 1}
        >
          +
        </button>
        <span className="hud-stat hud-stat--volume" title="City sound volume">
          {muted ? 'Off' : `${Math.round(volume * 100)}%`}
        </span>
      </div>
      {!compact && (
        <>
          {view.unlimitedActions && onQaReset && (
            <button
              className="btn btn--small btn--primary"
              title="Clear today's shared state and load a fresh 10-incident shift"
              disabled={resetting}
              onClick={onQaReset}
            >
              {resetting ? 'Resetting…' : 'QA reset'}
            </button>
          )}
          <button className="btn btn--small" onClick={() => onPanel('report')}>Report</button>
          <button className="btn btn--small" onClick={() => onPanel('history')}>History</button>
          <button className="btn btn--small" onClick={() => onPanel('standings')}>Standings</button>
          {view.season && (
            <button className="btn btn--small" onClick={() => onPanel('season')} title="Weekly season and divisions">
              {divisionById(view.season.division).emoji} Season
            </button>
          )}
          {view.rush ? (
            onLeaveRush && <button className="btn btn--small" onClick={onLeaveRush}>← Back to city</button>
          ) : (
            <>
              <button className={`btn btn--small${view.crews && !view.crews.mine ? ' btn--primary' : ''}`} onClick={() => onPanel('crews')}>
                {view.crews?.mine ? `${crewById(view.crews.mine).emoji} Crews` : 'Join a crew'}
              </button>
              {onRush && (
                <button
                  className="btn btn--small btn--rush"
                  title="Your own copy of today's 10 incidents, 30 minutes, ranked against everyone"
                  onClick={onRush}
                >
                  ⏱ Daily Rush{view.rushSummary?.rank ? ` · #${view.rushSummary.rank}` : ''}
                </button>
              )}
            </>
          )}
          <button className="btn btn--small" onClick={() => onPanel('help')}>Help</button>
        </>
      )}
    </div>
  </header>
);

export const MissionBoard = ({
  view,
  selectedId,
  onSelect,
  onVote,
  onFocusDistrict,
  focusedDistrict,
  busy,
}: {
  readonly view: GameView;
  readonly selectedId: string | null;
  readonly onSelect: (missionId: string, incidentId: string) => void;
  readonly onVote: (directiveId: string) => void;
  readonly onFocusDistrict: (districtId: string) => void;
  readonly focusedDistrict: string | null;
  readonly busy: boolean;
}) => (
  <aside className="hud-panel hud-panel--left" aria-label="Mission board">
    <div className="card__head">
      <h2>Active operations</h2>
      <span className="card__hint">{view.missions.filter((mission) => mission.completed).length}/{view.missions.length} resolved</span>
    </div>
    <p className="hud-brief">{view.scenario.tagline}</p>
    <details className="district-details">
    <summary>Jump to a district</summary>
    <div className="district-strip" role="group" aria-label="District navigation">
      {DISTRICTS.map((district) => (
        <button
          key={district.id}
          className={`district-chip${focusedDistrict === district.id ? ' is-selected' : ''}`}
          title={district.description}
          onClick={() => onFocusDistrict(district.id)}
        >
          <span className="district-chip__dot" style={{ background: district.color }} />
          {district.name}
        </button>
      ))}
    </div>
    </details>
    <div className="mission-list" data-tutorial="missions">
      {view.missions.map((mission) => {
        const incident = view.incidents.find((item) => item.id === mission.incidentId);
        if (!incident) return null;
        const index = stageIndex(mission);
        return (
          <button
            key={mission.id}
            className={`mission-card${mission.id === selectedId ? ' is-selected' : ''}`}
            onClick={() => onSelect(mission.id, incident.id)}
            aria-pressed={mission.id === selectedId}
          >
            <span className="mission-card__top">
              <span className="mission-card__title">
                <strong>{mission.title}</strong>
                {incident.enRouteCapacity > 0 && (
                  <span
                    className="mission-card__enroute"
                    title={`${incident.enRouteCapacity} unit${incident.enRouteCapacity === 1 ? '' : 's'} en route`}
                    aria-hidden="true"
                  >
                    🚚 {incident.enRouteCapacity}
                  </span>
                )}
              </span>
              <span className={`sev-${incident.severity}`}>{SEVERITY_LABEL[incident.severity]}</span>
            </span>
            {mission.completed ? (
              <>
                <span className="mission-card__stage mission-card__stage--fixed">✓ Fixed</span>
                <span className="mission-card__objective">Crews have fixed this incident</span>
              </>
            ) : (
              <>
                <span className="mission-card__stage">{STAGE_LABELS[mission.stage]}</span>
                <span className="mission-card__objective">
                  {mission.objectives.find((objective) => !objective.completed)?.label ??
                    'All objectives complete'}
                </span>
              </>
            )}
            <span className="mission-steps" aria-hidden="true">
              {[0, 1, 2, 3].map((step) => (
                <span key={step} className={step <= index ? 'is-done' : ''} />
              ))}
            </span>
            <span className="mission-card__meta">
              {mission.workUnits} work · {mission.contributors.length} people · {incident.committed}/{incident.demand} capacity
              {incident.enRouteCapacity > 0 ? ` · +${incident.enRouteCapacity} en route` : ''}
              {incident.committed > incident.demand && (
                <strong className="over-capacity"> · OVER CAPACITY +{incident.committed - incident.demand}</strong>
              )}
            </span>
          </button>
        );
      })}
    </div>
    <div className="hud-directive" data-tutorial="directive">
      <strong>Community directive</strong>
      <p className="card__hint">The winner adds +2 effective units at resolution. Change your vote any time.</p>
      <div className="directive-mini">
        {view.directives.options.map((option) => (
          <button
            key={option.id}
            className={`choice${view.directives.myVote === option.id ? ' is-selected' : ''}`}
            disabled={
              busy ||
              view.status !== 'open' ||
              !view.player.signedIn
            }
            onClick={() => onVote(option.id)}
            title={option.description}
          >
            {option.label} ({view.directives.votes[option.id] ?? 0})
          </button>
        ))}
      </div>
    </div>
  </aside>
);

export const InspectorPanel = ({
  view,
  incidentId,
  previewIncident,
  buildingId,
  onBuildingAction,
  roadKey,
  onRoadAction,
  unitId,
  busy,
  onVehicleCancel,
}: {
  readonly view: GameView;
  readonly incidentId: string | null;
  readonly previewIncident?: ViewIncident | null;
  readonly buildingId: string | null;
  readonly onBuildingAction: (
    action: 'survey' | 'repair-building' | 'evacuate',
  ) => void;
  readonly roadKey: string | null;
  readonly onRoadAction: (action: 'close-road' | 'open-road' | 'repair-road') => void;
  readonly unitId: string | null;
  readonly busy: boolean;
  readonly onVehicleCancel?: ((vehicleId: string) => void) | undefined;
}) => {
  const incident = previewIncident ?? view.incidents.find((item) => item.id === incidentId);
  const building = buildingId
    ? CITY.buildings.find((item) => item.id === buildingId)
    : undefined;
  const unit = unitId ? view.units.find((item) => item.id === unitId) : undefined;
  const vehicle = unitId ? view.vehicles.find((item) => item.id === unitId) : undefined;
  return (
    <aside className="hud-panel hud-panel--right" aria-label="Inspector" data-tutorial="inspector">
      <div className="card__head">
        <h2>{incident ? 'Incident' : vehicle ? 'Response unit' : unit ? 'Response unit' : building ? 'Building' : roadKey ? 'Road segment' : 'City inspector'}</h2>
        <span className="card__hint">live state</span>
      </div>
      {incident ? (
        <div className="inspector">
          <h3>{incident.title}</h3>
          <p className="card__hint">{incident.description}</p>
          <div className="stat-row"><span>Severity</span><strong>{SEVERITY_LABEL[incident.severity]}</strong></div>
          <div className="stat-row"><span>District</span><strong>{DISTRICT_LABELS[incident.district]}</strong></div>
          <div className="stat-row"><span>Required unit</span><strong>{RESOURCE_SHORT[incident.resource]}</strong></div>
          <div className="stat-row">
            <span>Capacity</span>
            <strong className={incident.committed > incident.demand ? 'over-capacity' : undefined}>
              {incident.committed}/{incident.demand}
              {incident.committed > incident.demand ? ` · over by ${incident.committed - incident.demand}` : ''}
            </strong>
          </div>
          <div className="stat-row"><span>Landed capacity</span><strong>{incident.landedCapacity}</strong></div>
          <div className="stat-row"><span>En-route crews</span><strong>{incident.enRouteCapacity > 0 ? `+${incident.enRouteCapacity}` : '0'}</strong></div>
          {incident.enRouteCapacity > 0 && (
            <p className="card__hint">
              Resolution counts both landed work and crews still en route.
            </p>
          )}
          <div className="stat-row"><span>Work units</span><strong>{view.missions.find((m) => m.incidentId === incident.id)?.workUnits ?? 0}</strong></div>
          {incident.requires && <p className="card__hint">Requires a prerequisite mission stabilized first.</p>}
        </div>
      ) : building ? (
        <div className="inspector">
          <h3>{building.name}</h3>
          <div className="stat-row"><span>District</span><strong>{DISTRICT_LABELS[building.district]}</strong></div>
          <div className="stat-row"><span>Type</span><strong>{building.kind.replace(/_/g, ' ')}</strong></div>
          <div className="stat-row"><span>Grid</span><strong>{building.x}, {building.y}</strong></div>
          <div className="stat-row"><span>Population</span><strong>{building.population}</strong></div>
          <div className="stat-row"><span>Structure health</span><strong>{building.health}</strong></div>
          <div className="stat-row"><span>Importance</span><strong>{building.importance}/3</strong></div>
          <div className="stat-row"><span>Vulnerability</span><strong>{building.vulnerability}/3</strong></div>
          {(() => {
            const state = view.buildingStates[building.id];
            const linked = view.missions.find((item) => {
              const related = view.incidents.find((incident) => incident.id === item.incidentId);
              return related?.tile.x === building.x && related?.tile.y === building.y;
            });
            return (
              <>
                {state && (
                  <>
                    <div className="stat-row"><span>Surveyed</span><strong>{state.surveyed ? 'Yes' : 'No'}</strong></div>
                    <div className="stat-row"><span>Live health</span><strong>{state.health}</strong></div>
                  </>
                )}
                {linked && <div className="stat-row"><span>Worksite state</span><strong>{linked.condition}</strong></div>}
              </>
            );
          })()}
          <div className="dispatch-row" style={{ marginTop: 8 }}>
            <button
              className="btn btn--small"
              disabled={busy || view.buildingStates[building.id]?.surveyed === true}
              onClick={() => onBuildingAction('survey')}
            >
              Survey structure
            </button>
            <button
              className="btn btn--small"
              disabled={busy || view.buildingStates[building.id]?.surveyed !== true || view.resources.kit < 1}
              onClick={() => onBuildingAction('repair-building')}
            >
              Repair with kit
            </button>
            <button className="btn btn--small" disabled={busy} onClick={() => onBuildingAction('evacuate')}>
              Evacuate residents
            </button>
          </div>
          {(() => {
            const civilians = view.civilianState[building.district];
            return civilians ? (
              <div className="stat-row"><span>District at risk</span><strong>{civilians.atRisk} · evacuated {civilians.evacuated}</strong></div>
            ) : null;
          })()}
        </div>
      ) : vehicle ? (
        <div className="inspector">
          <h3>{vehicle.name}</h3>
          <div className="stat-row"><span>Type</span><strong>{vehicle.type}</strong></div>
          <div className="stat-row"><span>Status</span><strong>{vehicle.status}</strong></div>
          <div className="stat-row"><span>Available</span><strong>{vehicle.available ? 'Yes' : 'No'}</strong></div>
          <div className="stat-row"><span>Health</span><strong>{vehicle.health}</strong></div>
          <div className="stat-row"><span>Position</span><strong>{vehicle.position.x.toFixed(1)}, {vehicle.position.y.toFixed(1)}</strong></div>
          <div className="stat-row"><span>Road node</span><strong>{vehicle.currentNodeId ?? '—'}</strong></div>
          <div className="stat-row"><span>Speed</span><strong>{vehicle.speed} t/s</strong></div>
          <div className="stat-row"><span>Owner</span><strong>{vehicle.ownerKey}</strong></div>
          <div className="stat-row"><span>Mission</span><strong>{vehicle.assignedMission ? (view.missions.find((m) => m.id === vehicle.assignedMission)?.title ?? vehicle.assignedMission) : 'None'}</strong></div>
          <div className="stat-row"><span>Destination</span><strong>{vehicle.destination ? `${vehicle.destination.x.toFixed(1)}, ${vehicle.destination.y.toFixed(1)}` : '—'}</strong></div>
          <div className="stat-row"><span>Route</span><strong>{vehicle.route.length} nodes</strong></div>
          <div className="stat-row"><span>Phase</span><strong>{vehicle.phase}</strong></div>
          {vehicle.route.length > 0 && <p className="card__hint">{vehicle.route.join(' → ')}</p>}
          <button className="btn btn--small" disabled={busy || !vehicle.assignedMission} onClick={() => onVehicleCancel?.(vehicle.id)}>Cancel assignment</button>
        </div>
      ) : unit ? (
        <div className="inspector">
          <h3>{unit.type} unit</h3>
          <div className="stat-row"><span>Status</span><strong>{unit.status}</strong></div>
          <div className="stat-row"><span>Capacity</span><strong>{unit.units} units</strong></div>
          <div className="stat-row"><span>Doctrine</span><strong>{unit.doctrine}</strong></div>
          <div className="stat-row"><span>Route length</span><strong>{unit.route.length} tiles</strong></div>
          <div className="stat-row"><span>ETA</span><strong>{new Date(unit.etaAt).toISOString().slice(11, 16)} UTC</strong></div>
          <div className="stat-row"><span>Mission</span><strong>{view.missions.find((item) => item.id === unit.missionId)?.title ?? 'Assigned'}</strong></div>
        </div>
      ) : roadKey ? (
        <div className="inspector">
          <h3>Road {roadKey}</h3>
          <div className="stat-row"><span>Status</span><strong>{view.roadStates[roadKey]?.blocked ? 'Closed' : 'Open'}</strong></div>
          <div className="stat-row"><span>Health</span><strong>{view.roadStates[roadKey]?.health ?? 70}</strong></div>
          <div className="dispatch-row" style={{ marginTop: 8 }}>
            <button className="btn btn--small" disabled={busy || view.roadStates[roadKey]?.blocked} onClick={() => onRoadAction('close-road')}>Close</button>
            <button className="btn btn--small" disabled={busy || !view.roadStates[roadKey]?.blocked} onClick={() => onRoadAction('open-road')}>Reopen</button>
            <button className="btn btn--small" disabled={busy || view.resources.kit < 1} onClick={() => onRoadAction('repair-road')}>Repair (1 kit)</button>
          </div>
          <p className="card__hint">Closures immediately change vehicle routing.</p>
        </div>
      ) : (
        <p className="empty">Click a building, road or incident beacon in the city to inspect it.</p>
      )}
      <div className="inspector__units">
        <strong>Fleet readiness</strong>
        {view.vehicles.length === 0 && view.units.length === 0 ? (
          <p className="card__hint">No units deployed yet.</p>
        ) : (
          (() => {
            const grouped = new Map<string, { total: number; ready: number }>();
            for (const vehicle of view.vehicles) {
              const entry = grouped.get(vehicle.type) ?? { total: 0, ready: 0 };
              entry.total += 1;
              if (vehicle.available && vehicle.status === 'available') entry.ready += 1;
              grouped.set(vehicle.type, entry);
            }
            for (const unit of view.units) {
              const entry = grouped.get(unit.type) ?? { total: 0, ready: 0 };
              entry.total += 1;
              grouped.set(unit.type, entry);
            }
            return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([type, entry]) => (
              <div className="stat-row" key={type}>
                <span>{type} · {entry.ready} ready</span>
                <strong>×{entry.total}</strong>
              </div>
            ));
          })()
        )}
      </div>
    </aside>
  );
};

export const ActionBar = ({
  view,
  mission,
  preview = null,
  doctrine,
  effort,
  onDoctrine,
  onEffort,
  onAction,
  busy,
  selectedVehicleId = null,
}: {
  readonly view: GameView;
  readonly mission: Mission | null;
  readonly preview?: { readonly title: string } | null;
  readonly doctrine: DispatchDoctrine;
  readonly effort: number;
  readonly onDoctrine: (value: DispatchDoctrine) => void;
  readonly onEffort: (value: number) => void;
  readonly onAction: (
    action: 'inspect' | 'deploy' | 'work' | 'repair' | 'role-tool' | 'rescue' | 'fortify' | 'restore' | 'cancel-assignment',
  ) => void;
  readonly selectedVehicleId?: string | null;
  readonly busy: boolean;
}) => {
  const [advanced, setAdvanced] = useState(false);
  useEffect(() => { setAdvanced(false); }, [mission?.id]);
  const ap = view.player.actionPoints;
  const incident = mission ? view.incidents.find((i) => i.id === mission.incidentId) : null;
  // The same fair-use rules the server enforces (shared/poolRules.ts), so the
  // bar only offers sends that will be accepted and says why others are not.
  // QA installs skip the shared pool, as the server does.
  const spendFor = (amount: number): PoolSpend | null => incident && view.pool ? {
    resource: incident.resource,
    amount,
    available: view.resources[incident.resource],
    start: view.pool.start,
    spentByPlayer: view.pool.spentByMe[incident.resource],
    outstanding: incident.outstanding ?? null,
    priority: incident.priority ?? false,
    responders: view.pool.responders,
  } : null;
  const fairMax = (() => {
    if (!incident) return 0;
    if (view.unlimitedActions) return 3;
    const base = spendFor(1);
    return base ? maxFairAmount(base) : Math.min(3, view.resources[incident.resource]);
  })();
  const available = fairMax;
  const poolReason = ((): string => {
    if (!incident) return 'Not enough capacity in the shared pool.';
    const label = RESOURCE_LABELS[incident.resource].toLowerCase();
    const units = (n: number) => `${n} ${label}${n === 1 ? '' : 's'}`;
    const pick = fairMax > 0 ? ` Pick ${fairMax}u.` : '';
    const spend = spendFor(effort);
    const error = spend ? checkPoolSpend(spend) : 'INSUFFICIENT_RESOURCES';
    switch (error) {
      case 'INCIDENT_FULLY_COMMITTED': return 'Crews on the way already cover this incident. Pick another one.';
      case 'NEED_EXCEEDED': return `This incident only needs ${incident.outstanding ?? 0} more unit${incident.outstanding === 1 ? '' : 's'}: sending more would be wasted.${pick}`;
      case 'POOL_SHARE_USED': {
        const others = Math.max(0, (view.pool!.responders ?? 3) - 1);
        const who = others === 1 ? '1 other responder is' : `${others} other responders are`;
        return `You have used ${view.pool!.spentByMe[incident.resource]} of your ${units(view.pool!.share[incident.resource])} for today: ${who} playing, so the pool is shared. Want to fix the whole city yourself? Try today's Daily Rush.${pick}`;
      }
      case 'RESERVE_PROTECTED': return `The last ${units(view.pool!.reserve[incident.resource])} are held for High and Critical incidents.${pick}`;
      default: return view.resources[incident.resource] > 0
        ? `Only ${units(view.resources[incident.resource])} left in the shared pool.${pick}`
        : `No ${label}s left in the shared pool. They come back with tomorrow's shift.`;
    }
  })();
  const poolShort = poolReason;
  // Units this send would add beyond the incident's outstanding need (QA installs allow it; it costs points).
  const [overArmed, setOverArmed] = useState(false);
  const arrivedUnit = mission
    ? crewOnScene(view, mission.id, mission.incidentId, Date.parse(view.serverNow))
    : false;
  const requiredType = incident ? missionUnitType(incident.category) : null;
  const compatibleUnit = requiredType
    ? view.vehicles.some(
        (vehicle) =>
          vehicle.available && vehicle.status === 'available' && vehicle.type === requiredType,
      )
    : false;
  const supportAction: DispatchDoctrine =
    incident && ['medical', 'shelter', 'flood', 'fire'].includes(incident.category)
      ? 'rescue'
      : incident && ['infrastructure', 'weather'].includes(incident.category)
        ? 'fortify'
        : 'restore';
  // Support operations send a real crew of the type that action needs.
  const supportType = incident && (supportAction === 'rescue' || supportAction === 'fortify' || supportAction === 'restore')
    ? supportUnitType(supportAction, incident.category)
    : requiredType;
  const supportUnit = supportType
    ? view.vehicles.some((vehicle) => vehicle.available && vehicle.status === 'available' && vehicle.type === supportType)
    : false;

  const next: {
    readonly action:
      | 'inspect'
      | 'deploy'
      | 'work'
      | 'repair'
      | 'rescue'
      | 'fortify'
      | 'restore';
    readonly label: string;
    readonly disabled: boolean;
    readonly reason: string;
  } | null =
    preview || !mission || mission.completed
      ? null
      : mission.stage === 'locate'
        ? { action: 'inspect' as const, label: '1. Inspect the problem', disabled: ap < 1 || busy, reason: 'No action points left today.' }
        : mission.stage === 'deploy'
          ? {
              action: 'deploy' as const,
              label: '2. Send a response unit',
              disabled: ap < 1 || effort > available || !compatibleUnit || busy,
              reason: !compatibleUnit ? 'No matching unit is available right now.' : effort > available ? poolShort : 'No action points left today.',
            }
          : mission.stage === 'stabilize'
            ? arrivedUnit
              ? { action: 'work' as const, label: '3. Finish the objective', disabled: ap < 1 || busy, reason: 'No action points left today.' }
              : {
                  action: supportAction,
                  label: '3. Reinforce the response',
                  disabled: ap < 1 || effort > available || !supportUnit || busy,
                  reason: !supportUnit ? 'No matching unit is available right now.' : effort > available ? poolShort : 'No action points left today.',
                }
            : arrivedUnit
              ? {
                  action: 'repair' as const,
                  label: '4. Repair the damage',
                  // QA installs skip the kit cost, as the server does.
                  disabled: ap < 1 || (view.resources.kit < 1 && !view.unlimitedActions) || busy,
                  reason: view.resources.kit < 1 && !view.unlimitedActions ? 'No repair kits left.' : 'No action points left today.',
                }
              : {
                  // Repairs need responders on scene: send a crew first.
                  action: supportAction,
                  label: '4. Send a repair crew',
                  disabled: ap < 1 || effort > available || !supportUnit || busy,
                  reason: !supportUnit ? 'No matching unit is available right now.' : effort > available ? poolShort : 'No action points left today.',
                };

  const sendsCrew = next !== null && !next.disabled && next.action !== 'inspect' && next.action !== 'work' && next.action !== 'repair';
  const overExcess = sendsCrew && incident?.outstanding !== undefined ? Math.max(0, effort - incident.outstanding) : 0;
  const overPenalty = overExcess * LIVE_POINTS.overcommitPerUnit;
  // A changed target or amount needs a fresh confirmation.
  useEffect(() => { setOverArmed(false); }, [mission?.id, effort, overExcess]);
  return (
    <footer className="hud-actionbar" aria-label="Action bar" data-tutorial="actionbar">
      <div className="hud-actionbar__context">
        <strong>{preview ? preview.title : mission ? mission.title : 'Pick one operation on the left'}</strong>
        <span>
          {preview
            ? 'Preview mode · exit preview to take action'
            : mission?.completed
              ? 'Fixed · all 4 steps complete'
              : mission
              ? `Step ${stageIndex(mission) + 1} of 4 · ${STAGE_LABELS[mission.stage]}`
              : 'You only need to help with one incident.'}
        </span>
      </div>

      <div className="hud-guidance">
        <span className="hud-guidance__label">YOUR NEXT STEP</span>
        <button
          className={`btn btn--primary btn--guided${overArmed ? ' btn--danger' : ''}`}
          disabled={preview !== null || !next || next.disabled}
          onClick={() => {
            if (!next) return;
            // Over capacity: the first click warns, the second sends.
            if (overExcess > 0 && !overArmed) { setOverArmed(true); return; }
            setOverArmed(false);
            onAction(next.action);
          }}
        >
          {preview ? 'Preview only' : mission?.completed ? '✓ Incident fixed' : busy ? 'Working…'
            : next ? (overArmed ? `Send anyway (−${overPenalty} pts)` : next.label) : 'Select an operation'}
        </button>
        {!preview && !busy && overExcess > 0 && (
          <span className="hud-guidance__reason over-capacity">
            Over capacity: this incident needs only {incident?.outstanding ?? 0} more unit{incident?.outstanding === 1 ? '' : 's'}.
            Sending {effort}u costs you −{overPenalty} points (only you).{overArmed ? ' Click again to confirm.' : ''}
          </span>
        )}
        {!preview && mission?.completed && <span className="hud-guidance__reason">Pick another incident on the left.</span>}
        {!preview && next?.disabled && !busy && <span className="hud-guidance__reason">{next.reason}</span>}
        <div className="mission-steps hud-guidance__steps" aria-hidden="true">
          {[0, 1, 2, 3].map((step) => (
            <span key={step} className={!preview && mission && step <= stageIndex(mission) ? 'is-done' : ''} />
          ))}
        </div>
      </div>

      {!preview && (
      <div className="hud-actionbar__controls" data-tutorial="options">
        <button className="btn btn--small" onClick={() => setAdvanced((value) => !value)}>
          {advanced ? 'Hide options' : 'More options'}
        </button>
        {advanced && (
          <>
            <div className="choice-group" role="group" aria-label="Doctrine">
              {(['rescue', 'fortify', 'restore'] as const).map((option) => (
                <button
                  key={option}
                  className={`choice${doctrine === option ? ' is-selected' : ''}`}
                  onClick={() => onDoctrine(option)}
                >
                  {DOCTRINE_LABELS[option]}
                </button>
              ))}
            </div>
            <div className="choice-group" role="group" aria-label="Units to send">
              {[1, 2, 3].map((value) => (
                <button
                  key={value}
                  className={`choice${effort === value ? ' is-selected' : ''}`}
                  disabled={value > available}
                  onClick={() => onEffort(value)}
                >
                  {value}u
                </button>
              ))}
            </div>
            {incident && view.pool && !view.unlimitedActions && (
              <span className="hud-actionbar__share" title="Fair use of the shared pool: each responder's share, and a reserve for High and Critical incidents.">
                Your {RESOURCE_SHORT[incident.resource]} today {view.pool.spentByMe[incident.resource]}/{view.pool.share[incident.resource]}
                {' · '}needs {incident.outstanding ?? incident.demand} more
                {view.pool.reserve[incident.resource] > 0 && ` · reserve ${view.pool.reserve[incident.resource]}${incident.priority ? ' (usable)' : ''}`}
              </span>
            )}
            <button
              className="btn btn--small"
              disabled={busy || !selectedVehicleId}
              onClick={() => onAction('cancel-assignment')}
            >
              Cancel assignment
            </button>
            <button
              className="btn btn--small"
              disabled={busy || ap < 1 || (!view.unlimitedActions && view.player.roleToolCycle === view.cycleId)}
              title={ROLE_TOOL_LABELS[view.player.role as keyof typeof ROLE_TOOL_LABELS] ?? ''}
              onClick={() => onAction('role-tool')}
            >
              {view.player.role} tool
            </button>
          </>
        )}
      </div>
      )}
    </footer>
  );
};

/** Daily Rush race banner: time left, score, fixes and place, then the result. */
export const RushBanner = ({ view }: { readonly view: GameView }) => {
  const rush = view.rush;
  const [, setTick] = useState(0);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (!rush) return null;
  // Server time, kept in step with the client clock since the last refresh.
  const offset = Date.parse(view.serverNow) - Date.now();
  const left = Math.max(0, Date.parse(rush.endsAt) - (Date.now() + offset));
  const result = rush.result;
  const total = view.missions.length;
  const finished = result.finished || left === 0;
  const share = `CIVIC SHIFT Daily Rush ${result.cycleId}: ${result.fixed}/${total} fixed${result.allFixed ? ` in ${formatRushTime(result.timeMs)}` : ''} · ${result.score} pts${rush.rank ? ` · #${rush.rank} of ${rush.entrants}` : ''} 🚒`;
  return (
    <section className={`rush-banner${finished ? ' is-finished' : ''}${left < 60_000 && !finished ? ' is-urgent' : ''}`} aria-live="polite">
      <b className="rush-banner__title">⏱ DAILY RUSH</b>
      {finished ? (
        <>
          <span className="rush-banner__result">
            {result.allFixed ? `All ${total} fixed in ${formatRushTime(result.timeMs)}` : `Time up · ${result.fixed}/${total} fixed`}
            {' · '}<b>{result.score} pts</b> · {result.used} units used
            {rush.rank ? <> · <b>#{rush.rank}</b> of {rush.entrants}</> : null}
          </span>
          <button
            className="btn btn--small"
            onClick={() => {
              void navigator.clipboard?.writeText(share).then(() => setCopied(true)).catch(() => undefined);
            }}
          >
            {copied ? 'Copied ✓' : 'Copy result'}
          </button>
        </>
      ) : (
        <span className="rush-banner__live">
          <span className="rush-banner__clock tabular">{formatRushTime(left)}</span> left
          {' · '}<b>{result.score}</b> pts · <b>{result.fixed}/{total}</b> fixed · {result.used} units
          {rush.rank ? <> · <b>#{rush.rank}</b> of {rush.entrants}</> : null}
        </span>
      )}
    </section>
  );
};
