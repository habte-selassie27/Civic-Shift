import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Briefing } from './Briefing';
import { CommunityPanel } from './CommunityPanel';
import { DispatchPanel } from './DispatchPanel';
import { IncidentList } from './IncidentList';
import { IsoMap } from './IsoMap';
import { ActivityFeed, CityVerdict, Countdown } from './LiveCity';
import { ActionBar, InspectorPanel, MissionBoard, RushBanner, TopBar } from './GameHUD';
import { ReportView } from './ReportView';
import { FirstRunTutorial, TUTORIAL_STEPS } from './Tutorial';
import { ShiftComplete } from './ShiftComplete';
import { shareTextFor, shiftDone } from '../../shared/shareText';
import { CrewsPanel, HelpView, SeasonPanel } from './InfoViews';
import { committedFor, createTown, resolveCycle } from '../../shared/engine';
import { SCENARIO_BY_ID } from '../../shared/scenarios';
import type { GameView, ViewIncident } from '../../shared/api';
import type { DailyReport } from '../../shared/types';
import { townEnvironmentAt } from '../../shared/world/environment';
import { buildIncidentDemo, incidentsForDisplay, pinnedIncidentFor } from '../incidentDemo';

const NOW = new Date('2026-11-27T12:00:00.000Z');

const makeView = (report: DailyReport | null = null): GameView => {
  const town = createTown('r/render', NOW).town;
  const scenario = SCENARIO_BY_ID.get(town.cycle.scenarioId);
  if (!scenario) throw new Error('fixture scenario missing');
  const incidents: ViewIncident[] = scenario.incidents.map((incident) => ({
    ...incident,
    requires: incident.requires ?? null,
    committed: committedFor(town, incident.id),
    landedCapacity: 0,
    enRouteCapacity: committedFor(town, incident.id),
    remainingCapacity: incident.demand + 2,
  }));
  return {
    cycleId: town.cycle.id,
    dayNumber: town.cycle.dayNumber,
    status: town.cycle.status,
    serverNow: NOW.toISOString(),
    scenario: {
      id: scenario.id,
      title: scenario.title,
      tagline: scenario.tagline,
      briefing: scenario.briefing,
      severity: scenario.severity,
      focusDistrict: scenario.focusDistrict,
      weather: scenario.weather,
    },
    resources: { ...town.resources },
    metrics: { ...town.metrics },
    incidents,
    missions: scenario.incidents.map((incident) => ({
      id: `mission-${incident.id}`,
      incidentId: incident.id,
      title: `${incident.title} Response`,
      stage: 'locate' as const,
      condition: 'damaged' as const,
      workUnits: 0,
      repairUnits: 0,
      evolution: 0,
      constructionStage: 'planning' as const,
      objectives: [],
      contributors: [],
      completed: false,
    })),
    units: [],
    vehicles: [],
    buildingStates: {},
    civilianState: {},
    roadStates: {},
    directives: {
      options: scenario.directives,
      votes: {},
      myVote: null,
      totalVotes: 0,
    },
    myDispatch: null,
    player: {
      username: 'judge',
      signedIn: true,
      score: 0,
      xp: 0,
      level: 1,
      role: 'Responder',
      actionPoints: 3,
      roleToolCycle: null,
      flairAwarded: false,
      streak: 0,
      bestStreak: 0,
      completed: 0,
      achievements: [],
      history: [],
    },
    report,
    milestones: [],
    history: [],
    leaderboard: [],
    community: {
      participants: 0,
      dispatches: 0,
      committed: { team: 0, kit: 0, generator: 0 },
      activity: [],
    },
    presence: [],
    viewerKey: null,
    escalationLevel: 0,
    evolutionLevel: 0,
    evolutionLog: [],
    resolutionAt: new Date(NOW.getTime() + 86_400_000).toISOString(),
    unlimitedActions: false,
    environment: townEnvironmentAt(town, NOW.getTime()),
    simulationVersion: 'live',
  };
};

describe('client component rendering', () => {
  it('keeps the city clock and weather while previewing every incident visual', () => {
    const view = makeView();
    for (let number = 1; number <= 70; number += 1) {
      const demo = buildIncidentDemo(view, number);
      expect(demo).not.toBeNull();
      expect(demo?.spec.number).toBe(number);
      expect(demo?.incident.title).toBe(demo?.spec.title);
      expect(demo?.environment.hour).toBe(view.environment.hour);
      expect(demo?.environment.timeOfDay).toBe(view.environment.timeOfDay);
      expect(demo?.environment.weather).toBe(view.environment.weather);
      expect(demo?.focus).toEqual(demo?.spec.focus);
    }
    const flood = buildIncidentDemo(view, 1);
    expect(flood?.environment.waterStage).toBe('flooding');
    expect(flood?.environment.floodedRoadKeys.length).toBeGreaterThan(0);
  });

  it('renders a distinct world visual for all seventy incidents', () => {
    const view = makeView();
    const expected: Record<number, string> = {
      1: 'incident-depth',
      3: 'incident-drip',
      4: 'FLOOD',
      5: 'incident-drip',
      6: 'incident-drip',
      8: 'fire-glow',
      9: 'incident-crowd',
      10: 'incident-spark',
    };
    for (let number = 1; number <= 70; number += 1) {
      const demo = buildIncidentDemo(view, number);
      expect(demo).not.toBeNull();
      const html = renderToStaticMarkup(
        <IsoMap
          incidents={[demo!.incident]}
          selectedId={demo!.incident.id}
          onSelect={() => undefined}
          weather={demo!.weather}
          hour={demo!.hour}
          environment={demo!.environment}
          roadStates={demo!.roadStates}
        />,
      );
      expect(html).toContain('incident-visuals');
      expect(html).toContain('incident-label');
      expect(html).toContain(demo!.spec.title);
      const marker = expected[number];
      if (marker) expect(html).toContain(marker);
    }
  }, 30000);

  it('keeps a QA-pinned incident on the map after exiting preview', () => {
    const view = makeView();
    const pinned = pinnedIncidentFor(view, 1, true);
    expect(pinned).not.toBeNull();
    const html = renderToStaticMarkup(
      <IsoMap
        incidents={incidentsForDisplay(view, null, pinned)}
        selectedId={pinned!.id}
        onSelect={() => undefined}
        weather={view.scenario.weather}
        environment={view.environment}
      />,
    );
    expect(html).toContain('data-incident-id="riverside-flood"');
    expect(html).toContain('Riverside Lane Flooding');
    expect(html).toContain('flood-overlay');
  });

  it('renders the briefing with the crisis and clear next action', () => {
    const html = renderToStaticMarkup(<Briefing view={makeView()} />);
    expect(html).toContain('First Response');
    expect(html).toContain('Water is rising');
  });

  it('renders an accessible isometric map with interactive incident markers', () => {
    const view = makeView();
    const html = renderToStaticMarkup(
      <IsoMap
        incidents={view.incidents}
        selectedId={view.incidents[0]?.id ?? null}
        onSelect={() => undefined}
        weather={view.scenario.weather}
      />,
    );
    expect(html).toContain('<svg');
    expect(html).toContain('role="button"');
    expect(html).toContain(view.incidents[0]?.title ?? '');
    expect(html).toContain('tabindex="0"');
  });

  it('renders the incident list and dispatch panel', () => {
    const view = makeView();
    const list = renderToStaticMarkup(
      <IncidentList incidents={view.incidents} selectedId={null} onSelect={() => undefined} disabled={false} />,
    );
    const panel = renderToStaticMarkup(
      <DispatchPanel
        view={view}
        incident={view.incidents[0] ?? null}
        resource={view.incidents[0]?.resource ?? 'team'}
        doctrine="rescue"
        effort={1}
        onResource={() => undefined}
        onDoctrine={() => undefined}
        onEffort={() => undefined}
        onSubmit={() => undefined}
        busy={false}
      />,
    );
    expect(list).toContain('Riverside Lane Flooding');
    expect(panel).toContain('Plan your shift');
    expect(panel).toContain('Operating doctrine');
    expect(panel).toContain('Rescue');
  });

  it('renders community directives and milestones', () => {
    const html = renderToStaticMarkup(
      <CommunityPanel view={makeView()} onVote={() => undefined} busy={false} />,
    );
    expect(html).toContain('Community directive');
    expect(html).toContain('Protect People');
    expect(html).toContain('Shared city');
  });

  it('renders the live city feed, clock and community progress', () => {
    const view = makeView();
    const clock = renderToStaticMarkup(
      <Countdown resolutionAt={view.resolutionAt} serverNow={view.serverNow} />,
    );
    const feed = renderToStaticMarkup(
      <ActivityFeed activity={view.community.activity} serverNow={view.serverNow} />,
    );
    const verdict = renderToStaticMarkup(<CityVerdict view={view} />);
    expect(clock).toContain('Shift clock');
    expect(feed).toContain('Live city feed');
    expect(verdict).toContain('Community response');
  });

  it('renders working mute, volume-down and volume-up controls', () => {
    const view = makeView();
    const audible = renderToStaticMarkup(
      <TopBar
        view={view}
        onPanel={() => undefined}
        muted={false}
        volume={0.7}
        onToggleMute={() => undefined}
        onIncreaseVolume={() => undefined}
        onDecreaseVolume={() => undefined}
      />,
    );
    expect(audible).toContain('aria-label="Mute sounds"');
    expect(audible).toContain('aria-label="Decrease volume"');
    expect(audible).toContain('aria-label="Increase volume"');
    expect(audible).toContain('70%');

    const muted = renderToStaticMarkup(
      <TopBar
        view={view}
        onPanel={() => undefined}
        muted
        volume={0}
        onToggleMute={() => undefined}
        onIncreaseVolume={() => undefined}
        onDecreaseVolume={() => undefined}
      />,
    );
    expect(muted).toContain('aria-label="Unmute sounds"');
    expect(muted).toContain('>Off<');
    expect(muted).toContain('disabled=""');
  });

  it('renders the unified operations HUD', () => {
    const view = makeView();
    const top = renderToStaticMarkup(
      <TopBar view={view} onPanel={() => undefined} muted={false} onToggleMute={() => undefined} />,
    );
    const board = renderToStaticMarkup(
      <MissionBoard view={view} selectedId={null} onSelect={() => undefined} onVote={() => undefined} onFocusDistrict={() => undefined} focusedDistrict={null} busy={false} />,
    );
    const inspector = renderToStaticMarkup(
      <InspectorPanel view={view} incidentId={view.incidents[0]?.id ?? null} buildingId={null} onBuildingAction={() => undefined} roadKey={null} onRoadAction={() => undefined} unitId={null} busy={false} />,
    );
    const actions = renderToStaticMarkup(
      <ActionBar
        view={view}
        mission={view.missions[0] ?? null}
        doctrine="rescue"
        effort={1}
        onDoctrine={() => undefined}
        onEffort={() => undefined}
        onAction={() => undefined}
        busy={false}
      />,
    );
    expect(top).toContain('CIVIC SHIFT');
    expect(board).toContain('Active operations');
    expect(board).toContain('Inspect the problem');
    expect(inspector).toContain('Riverside Lane Flooding');
    expect(actions).toContain('Inspect');
    // Targets for the first-run walkthrough must exist in the real HUD markup.
    expect(board).toContain('data-tutorial="missions"');
    expect(board).toContain('data-tutorial="directive"');
    expect(actions).toContain('data-tutorial="actionbar"');
  });

  it('lets QA send a unit with an empty shared pool, and names the empty resource otherwise', () => {
    const base = makeView();
    const mission = { ...base.missions[0]!, stage: 'deploy' as const };
    const incident = base.incidents.find((item) => item.id === mission.incidentId)!;
    const empty = { ...base.resources, [incident.resource]: 0 };
    // A real fleet, so the only thing missing is the shared pool.
    const vehicles = createTown('r/qa', new Date('2026-11-27T12:00:00.000Z')).town.vehicles;
    const bar = (view: GameView) => renderToStaticMarkup(
      <ActionBar view={view} mission={mission} doctrine="rescue" effort={1} onDoctrine={() => undefined} onEffort={() => undefined} onAction={() => undefined} busy={false} />,
    );
    const qa = bar({ ...base, missions: [mission], resources: empty, vehicles, unlimitedActions: true });
    expect(qa).toContain('2. Send a response unit');
    expect(qa).not.toContain('shared pool');
    const daily = bar({ ...base, missions: [mission], resources: empty, vehicles, unlimitedActions: false });
    expect(daily).toMatch(/No [a-z ]+s left in the shared pool/);

    // Fair use: the bar explains a used-up personal share before the server refuses it.
    const full = { ...base.resources, [incident.resource]: 20 };
    const zero = { team: 0, kit: 0, generator: 0 };
    const pool = {
      // Consistent with poolRules: a start of 9 gives a share of 3 and a reserve of 2.
      start: { team: 9, kit: 9, generator: 9 },
      reserve: { team: 2, kit: 2, generator: 2 },
      share: { team: 3, kit: 3, generator: 3 },
      spentByMe: { ...zero, [incident.resource]: 3 },
    };
    const shareUsed = bar({
      ...base, missions: [mission], resources: full, vehicles, unlimitedActions: false, pool,
      incidents: base.incidents.map((item) => item.id === incident.id ? { ...item, outstanding: 3, priority: true } : item),
    });
    expect(shareUsed).toContain('You have used 3 of your 3');
  });

  it('renders crew standings, a join suggestion, and full crews', () => {
    const view: GameView = {
      ...makeView(),
      crews: {
        live: true,
        mine: null,
        canJoin: { fire: false, grid: true, water: true, rescue: true },
        suggested: 'grid',
        switchLocked: false,
        standings: [
          { id: 'fire', score: 40, members: 4, wins: 2, open: false },
          { id: 'water', score: 25, members: 2, wins: 1, open: true },
          { id: 'rescue', score: 10, members: 2, wins: 0, open: true },
          { id: 'grid', score: 0, members: 1, wins: 0, open: true },
        ],
        lastWinner: { cycleId: '2026-11-26', crew: 'fire' },
      },
    };
    const html = renderToStaticMarkup(<CrewsPanel view={view} busy={false} onJoin={() => undefined} />);
    expect(html).toContain('Join the crew that needs you');
    expect(html).toContain('Grid Crew');
    expect(html).toContain('40 pts');
    expect(html).toContain('>Full<');
    expect(html).toContain('LIVE');
  });

  it('renders the Daily Rush banner while racing and when finished', () => {
    const base = makeView();
    const now = Date.parse(base.serverNow);
    const result = {
      playerKey: 'me', username: 'me', cycleId: base.cycleId, score: 42, fixed: 4, used: 9,
      timeMs: 600_000, finished: false, allFixed: false,
    };
    const rush = {
      playerKey: 'me', startedAt: new Date(now - 600_000).toISOString(), endsAt: new Date(now + 1_200_000).toISOString(),
      result, rank: 2, entrants: 7,
    };
    const live = renderToStaticMarkup(<RushBanner view={{ ...base, rush }} />);
    expect(live).toContain('DAILY RUSH');
    expect(live).toContain('left');
    expect(live).toContain('#2');
    const done = renderToStaticMarkup(<RushBanner view={{ ...base, rush: { ...rush, result: { ...result, finished: true, allFixed: true, fixed: 10, timeMs: 1_290_000 } } }} />);
    expect(done).toContain('in 21m 30s');
    expect(done).toContain('Copy result');
    const top = renderToStaticMarkup(<TopBar view={{ ...base, rush }} onPanel={() => undefined} muted={false} onToggleMute={() => undefined} onLeaveRush={() => undefined} />);
    expect(top).toContain('Back to city');
  });

  it('renders the season panel with progress, shield and history', () => {
    const base = makeView();
    const html = renderToStaticMarkup(<SeasonPanel view={{
      ...base,
      season: {
        id: '2026-11-23', endsAt: '2026-11-30T00:00:00.000Z', division: 'silver', points: 120, today: 15,
        promoteAt: 250, keepAt: 40, rank: 3,
        standings: [{ username: 'alex', points: 300, crew: 'grid' }],
        divisionSizes: { bronze: 10, silver: 4, gold: 1, commander: 0 },
        shieldAvailable: true,
        history: [{ seasonId: '2026-11-16', points: 130, division: 'bronze', outcome: 'promoted', next: 'silver' }],
      },
    }} />);
    expect(html).toContain('Silver division');
    expect(html).toContain('135');
    expect(html).toContain('115 more to reach Gold');
    expect(html).toContain('Streak shield ready');
    expect(html).toContain('Promoted');
  });

  it('lets an incident preview drive the inspector and action bar', () => {
    const view = makeView();
    const demo = buildIncidentDemo(view, 1);
    expect(demo).not.toBeNull();
    const other = view.incidents[1] ?? null;
    const inspector = renderToStaticMarkup(
      <InspectorPanel
        view={view}
        incidentId={other?.id ?? null}
        previewIncident={demo!.incident}
        buildingId={null}
        onBuildingAction={() => undefined}
        roadKey={null}
        onRoadAction={() => undefined}
        unitId={null}
        busy={false}
      />,
    );
    expect(inspector).toContain(demo!.incident.title);
    if (other && other.title !== demo!.incident.title) {
      expect(inspector).not.toContain(other.title);
    }
    const actions = renderToStaticMarkup(
      <ActionBar
        view={view}
        mission={view.missions[0] ?? null}
        preview={{ title: demo!.incident.title }}
        doctrine="rescue"
        effort={1}
        onDoctrine={() => undefined}
        onEffort={() => undefined}
        onAction={() => undefined}
        busy={false}
      />,
    );
    expect(actions).toContain(demo!.incident.title);
    expect(actions).toContain('Preview mode');
    expect(actions).toContain('Preview only');
    expect(actions).not.toContain('More options');
  });

  it('shows a fixed incident as fixed instead of offering another step', () => {
    const base = makeView();
    const fixed = { ...base.missions[0]!, completed: true, stage: 'repair' as const };
    const view = { ...base, missions: [fixed, ...base.missions.slice(1)] };
    const actions = renderToStaticMarkup(
      <ActionBar
        view={view}
        mission={fixed}
        doctrine="rescue"
        effort={1}
        onDoctrine={() => undefined}
        onEffort={() => undefined}
        onAction={() => undefined}
        busy={false}
      />,
    );
    expect(actions).toContain('Incident fixed');
    expect(actions).toContain('all 4 steps complete');
    expect(actions).not.toContain('Repair the damage');
    const board = renderToStaticMarkup(
      <MissionBoard view={view} selectedId={null} onSelect={() => undefined} onVote={() => undefined} onFocusDistrict={() => undefined} focusedDistrict={null} busy={false} />,
    );
    expect(board).toContain('✓ Fixed');
  });

  it('renders the first-run tutorial as a full guided tour of the screen', () => {
    const html = renderToStaticMarkup(<FirstRunTutorial onDone={() => undefined} />);
    expect(TUTORIAL_STEPS.length).toBeGreaterThanOrEqual(10);
    expect(html).toContain(`Step 1 of ${TUTORIAL_STEPS.length}`);
    expect(html).toContain('Welcome to Civic Shift');
    expect(html).toContain('Skip tutorial');
    expect(html).toContain('Next');
    // The loop is still taught in order: pick, act, vote.
    const order = ['missions', 'actionbar', 'directive'].map((target) => TUTORIAL_STEPS.findIndex((step) => step.target === target));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('gives every tour target a matching hook in the HUD', () => {
    const view = makeView();
    const html = [
      renderToStaticMarkup(<TopBar view={view} onPanel={() => undefined} muted={false} onToggleMute={() => undefined} />),
      renderToStaticMarkup(<MissionBoard view={view} selectedId={null} onSelect={() => undefined} onVote={() => undefined} onFocusDistrict={() => undefined} focusedDistrict={null} busy={false} />),
    ].join('');
    for (const target of ['status', 'toolbar', 'missions', 'directive']) {
      expect(html).toContain(`data-tutorial="${target}"`);
    }
  });

  it('explains the toolbar and action buttons in the tour', () => {
    const labels = TUTORIAL_STEPS.flatMap((step) => step.items ?? []).map((item) => item.label).join(' | ');
    for (const label of ['Report', 'History', 'Standings', 'Daily Rush', 'Join a crew', 'Help', 'Focus city', 'View options', 'Cancel assignment', '1u 2u 3u']) {
      expect(labels).toContain(label);
    }
  });

  it('offers a tutorial replay from the help drawer', () => {
    const html = renderToStaticMarkup(<HelpView onReplayTutorial={() => undefined} />);
    expect(html).toContain('Replay tutorial');
    expect(html).toContain('How to play');
    expect(html).toContain('What each button does');
  });

  it('keeps the top bar compact in focus mode', () => {
    const view = makeView();
    const html = renderToStaticMarkup(
      <TopBar view={view} onPanel={() => undefined} muted={false} onToggleMute={() => undefined} compact />,
    );
    expect(html).toContain('CIVIC SHIFT');
    expect(html).not.toContain('responders online');
    expect(html).not.toContain('>Report<');
  });

  it('groups fleet readiness instead of listing every unit', () => {
    const view = makeView();
    const town = createTown('r/fleet', NOW).town;
    const html = renderToStaticMarkup(
      <InspectorPanel
        view={{ ...view, vehicles: town.vehicles }}
        incidentId={null}
        buildingId={null}
        onBuildingAction={() => undefined}
        roadKey={null}
        onRoadAction={() => undefined}
        unitId={null}
        busy={false}
      />,
    );
    expect(html).toContain('Fleet readiness');
    expect(html).toContain('rescue · 3 ready');
    expect(html).toContain('×3');
    expect(html).not.toContain('rescue · available');
  });

  it('keeps directives and role tools usable in QA unlimited mode', () => {
    const view = makeView();
    const qa = {
      ...view,
      unlimitedActions: true,
      directives: { ...view.directives, myVote: view.directives.options[0]!.id },
      player: { ...view.player, actionPoints: 99, roleToolCycle: view.cycleId },
    };
    const board = renderToStaticMarkup(
      <MissionBoard view={qa} selectedId={null} onSelect={() => undefined} onVote={() => undefined} onFocusDistrict={() => undefined} focusedDistrict={null} busy={false} />,
    );
    const actions = renderToStaticMarkup(
      <ActionBar view={qa} mission={view.missions[0] ?? null} doctrine="rescue" effort={1} onDoctrine={() => undefined} onEffort={() => undefined} onAction={() => undefined} busy={false} />,
    );
    const top = renderToStaticMarkup(
      <TopBar view={qa} onPanel={() => undefined} muted={false} onToggleMute={() => undefined} />,
    );
    expect(board).not.toContain('disabled');
    expect(actions).toContain('More options');
    expect(top).toContain('QA · unlimited');
    expect(top).toContain('∞');
  });

  it('marks mission cards whose crews are still en route', () => {
    const view = makeView();
    const first = view.incidents[0]!;
    const board = (incidents: ViewIncident[]) =>
      renderToStaticMarkup(
        <MissionBoard
          view={{ ...view, incidents }}
          selectedId={null}
          onSelect={() => undefined}
          onVote={() => undefined}
          onFocusDistrict={() => undefined}
          focusedDistrict={null}
          busy={false}
        />,
      );
    expect(board([...view.incidents])).not.toContain('mission-card__enroute');
    const withCrews = view.incidents.map((incident) =>
      incident.id === first.id ? { ...incident, enRouteCapacity: 2 } : incident,
    );
    const html = board(withCrews);
    expect(html).toContain('mission-card__enroute');
    expect(html).toContain('2 units en route');
  });

  it('renders the persisted daily report after resolution', () => {
    const town = createTown('r/render', NOW).town;
    const resolved = resolveCycle({ town, players: {}, leaderboard: {} }, NOW);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const html = renderToStaticMarkup(<ReportView view={makeView(resolved.value.report)} />);
    expect(html).toContain('Daily report');
    expect(html).toContain('What changed');
    expect(html).toContain('Discuss today’s shift');
  });
});

it('renders real moving vehicles with route + selection and fitted camera', () => {
  const town = createTown('r/render', NOW).town;
  const vehicle = town.vehicles[0]!;
  const html = renderToStaticMarkup(
    <IsoMap
      incidents={[]}
      selectedId={null}
      onSelect={() => undefined}
      weather="clear"
      vehicles={[vehicle]}
      selectedVehicleId={vehicle.id}
      onSelectVehicle={() => undefined}
    />,
  );
  expect(html).toContain(`data-vehicle-id="${vehicle.id}"`);
  expect(html).toContain('Camera controls');
  expect(html).toContain('Fit entire city');
  expect(html).toContain('preserveAspectRatio="xMidYMid meet"');
  expect(html).toContain('transform="translate(');
  // no hardcoded static-car decorations
  expect(html).not.toContain('car-');
});

it('renders the living city layers driven by the shared simulation', () => {
  const view = makeView();
  const html = renderToStaticMarkup(
    <IsoMap
      incidents={view.incidents}
      selectedId={null}
      onSelect={() => undefined}
      weather="rain"
      environment={{ ...view.environment, weather: 'rain', wind: 0.5 }}
      cycleId={view.cycleId}
      hour={21}
    />,
  );
  expect(html).toContain('water-flow__streak');
  expect(html).toContain('river-details');
  expect(html).toContain('road-details');
  expect(html).toContain('data-traffic-kind=');
  expect(html).toContain('data-citizen-kind=');
  expect(html).toContain('window-lit');
  expect(html).toContain('headlights');
  expect(html).toContain('smoke-puff');
  expect(html).toContain('rain-streak');
  expect(html).toContain('vegetation');
  expect(html).toContain('grass-tuft');
  expect(html).toContain('park-lamp');
  // Fine detail now appears at normal zoom on the default medium tier.
  expect(html).toContain('drifting-leaf');
  expect(html).toContain('data-street-planter=');
  expect(html).toContain('data-rooftop-garden=');
  expect(html).toContain('data-bus-lane=');
  // Ambient motion never masquerades as an authoritative vehicle.
  expect(html).not.toContain('car-');
});

describe('end of shift', () => {
  const spent = (): GameView => {
    const view = makeView();
    return {
      ...view,
      myRank: 2,
      player: { ...view.player, signedIn: true, actionPoints: 0, dailyScore: 18, streak: 4 },
      missions: view.missions.map((mission, index) => ({ ...mission, completed: index === 0 })),
    };
  };

  it('is done only once a signed-in player has spent today\'s actions', () => {
    const view = spent();
    expect(shiftDone(view)).toBe(true);
    expect(shiftDone({ ...view, player: { ...view.player, actionPoints: 2 } })).toBe(false);
    expect(shiftDone({ ...view, unlimitedActions: true })).toBe(false);
    expect(shiftDone({ ...view, player: { ...view.player, signedIn: false } })).toBe(false);
  });

  it('shows one result card with the city grid, stats and next steps', () => {
    const view = spent();
    const html = renderToStaticMarkup(<ShiftComplete view={view} onClose={() => undefined} onRush={() => undefined} />);
    expect(html).toContain('Shift complete');
    expect(html).toContain('🟩');
    expect(html).toContain('#2');
    expect(html).toContain('Post my result');
    expect(html).toContain('Join for tomorrow');
    expect(html).toContain('Daily Rush');
  });

  it('builds a spoiler-free comment from the view', () => {
    const text = shareTextFor(spent());
    expect(text).toContain('CIVIC SHIFT · Day');
    expect(text).toContain('18 pts · rank #2 · 🔥 4-day streak');
    expect(text).toMatch(/^\*\*CIVIC SHIFT/);
    expect(text).toContain(`1/${spent().missions.length} fixed citywide`);
  });
});
