import { useEffect, useMemo, useRef, useState } from 'react';
import type { DispatchDoctrine, StructureCondition } from '../shared/types';
import { missionUnitType } from '../shared/types';
import { DISTRICTS, districtCenter } from '../shared/city';
import { DISTRICT_LABELS } from '../shared/constants';
import { useGame } from './useGame';
import { postQaReset } from './api';
import { useAudio } from './useAudio';
import { useQuality } from './useQuality';
import type { PerfSample } from './components/City3D';
import type { CameraControls } from './components/IsoMap';
import { vehicleToCityUnit } from '../shared/world/vehicles';
import { ActionBar, InspectorPanel, MissionBoard, TopBar } from './components/GameHUD';
import { IsoMap } from './components/IsoMap';
import { City3D, supportsWebGL } from './components/City3D';
import { CityErrorBoundary } from './components/CityErrorBoundary';
import { buildIncidentDemo } from './incidentDemo';
import { INCIDENT_VISUAL_SPECS } from '../shared/world/incidentVisuals';
import { demoResponseSceneFor, responseSceneFor, type ResponseScene } from '../shared/world/response';
import { ReportView } from './components/ReportView';
import { HelpView, HistoryView, StandingsView } from './components/InfoViews';
import { FirstRunTutorial, shouldShowTutorial } from './components/Tutorial';

type Panel = 'report' | 'history' | 'standings' | 'help' | null;

export const App = () => {
  const { view, loading, busy, notice, load, operate, vote, setNotice } = useGame();
  const audio = useAudio();
  const [previewIncident, setPreviewIncident] = useState<number | null>(null);
  // Preview state is in-memory only: it never touches server-authoritative data.
  const demo = useMemo(() => (view ? buildIncidentDemo(view, previewIncident) : null), [view, previewIncident]);
  // Ambient sound follows the same derived world state as the renderer.
  const incidentPressure = view
    ? Math.min(1, view.incidents.filter((incident) => incident.committed < incident.demand).length / 6)
    : 0;
  useEffect(() => {
    if (!view) return;
    audio.setAmbient({
      weather: view.environment.weather,
      night: view.environment.timeOfDay === 'night',
      waterLevel: view.environment.waterLevel,
      activity: incidentPressure,
    });
  }, [view?.environment.weather, view?.environment.timeOfDay, view?.environment.waterLevel, incidentPressure, audio.setAmbient]);

  // Incident audio lifecycle: activation, escalation, dispatch, arrival, work,
  // containment, resolution and failure are all driven by authoritative state.
  const audioStateRef = useRef<Map<string, {
    stage: string;
    work: number;
    completed: boolean;
    escalation: number;
    arrived: boolean;
  }>>(new Map());

  useEffect(() => {
    if (!view) return;
    const seen = audioStateRef.current;
    const escalation = view.escalationLevel;
    // While a preview is active it stands in for any real incident with the
    // same id, so the map, the panel and the audio all describe one event.
    const displayedIncidents = demo
      ? [...view.incidents.filter((incident) => incident.id !== demo.incident.id), demo.incident]
      : view.incidents;
    for (const incident of displayedIncidents) {
      const mission = view.missions.find((item) => item.incidentId === incident.id);
      const arrived = incident.landedCapacity > 0;
      const work = (mission?.workUnits ?? 0) + (mission?.repairUnits ?? 0);
      const previous = seen.get(incident.id);
      const context = {
        title: incident.title,
        district: DISTRICT_LABELS[incident.district] ?? incident.district,
        tile: incident.tile,
        severity: incident.severity,
      };
      const emit = (phase: 'activation' | 'escalation' | 'dispatch' | 'arrival' | 'work' | 'containment' | 'resolution' | 'failure') => {
        audio.playIncidentAudio({ id: incident.id, phase, tile: incident.tile, context });
      };
      if (!previous) {
        emit('activation');
      } else {
        if (escalation > previous.escalation && !mission?.completed) emit('escalation');
        if (mission && mission.stage !== previous.stage) {
          if (mission.stage === 'deploy') emit('dispatch');
          else if (mission.stage === 'stabilize') emit('work');
          else if (mission.stage === 'repair') emit('containment');
        }
        if (arrived && !previous.arrived) emit('arrival');
        if (work > previous.work && mission?.stage === 'stabilize') emit('work');
        if (mission?.completed && !previous.completed) emit('resolution');
        else if (escalation >= 3 && !mission?.completed && !previous.completed) emit('failure');
      }
      seen.set(incident.id, {
        stage: mission?.stage ?? 'locate',
        work,
        completed: mission?.completed ?? false,
        escalation,
        arrived,
      });
    }
    for (const id of seen.keys()) {
      if (!displayedIncidents.some((incident) => incident.id === id)) {
        audio.stopIncidentAudio(id);
        seen.delete(id);
      }
    }
  }, [view, demo, audio.playIncidentAudio, audio.stopIncidentAudio]);

  const quality = useQuality();
  const [perf, setPerf] = useState<PerfSample | null>(null);
  const [showPerf, setShowPerf] = useState(false);
  const [wideMap, setWideMap] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [viewOptionsOpen, setViewOptionsOpen] = useState(false);
  const [responseDemoOn, setResponseDemoOn] = useState(false);
  const [responseTick, setResponseTick] = useState(() => Date.now());
  const [cameraLocked, setCameraLocked] = useState(false);
  const [missionId, setMissionId] = useState<string | null>(null);
  const [incidentId, setIncidentId] = useState<string | null>(null);
  const [audioPanelOpen, setAudioPanelOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    const incident = demo?.incident ?? view?.incidents.find((item) => item.id === incidentId);
    audio.setIncidentFocus(incident?.tile ?? null);
  }, [incidentId, view?.incidents, demo, audio.setIncidentFocus]);

  const [buildingId, setBuildingId] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ x: number; y: number } | null>(null);
  const [focusedDistrict, setFocusedDistrict] = useState<string | null>(null);
  const [roadKey, setRoadKey] = useState<string | null>(null);
  const [unitId, setUnitId] = useState<string | null>(null);
  const [doctrine, setDoctrine] = useState<DispatchDoctrine>('rescue');
  const [effort, setEffort] = useState(1);
  const [panel, setPanel] = useState<Panel>(null);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const webgl = useMemo(() => supportsWebGL(), []);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('2d');
  const initialized = useRef(false);
  const tutorialChecked = useRef(false);
  const districtTimer = useRef<number | null>(null);
  const cameraControls = useRef<CameraControls | null>(null);

  useEffect(() => {
    if (!previewIncident && !responseDemoOn) return;
    const timer = window.setInterval(() => setResponseTick(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [previewIncident, responseDemoOn]);

  useEffect(() => {
    if (!view || initialized.current) return;
    initialized.current = true;
    const first = view.missions[0];
    if (first) {
      setMissionId(first.id);
      setIncidentId(first.incidentId);
    }
  }, [view, initialized]);

  // First run only: new browser and no accepted actions yet. Returning players
  // with cleared storage are never interrupted by the walkthrough.
  useEffect(() => {
    if (!view || tutorialChecked.current) return;
    tutorialChecked.current = true;
    if (view.player.history.length === 0 && shouldShowTutorial()) setTutorialOpen(true);
  }, [view]);

  useEffect(() => {
    const incident = view?.incidents.find((item) => item.id === incidentId);
    if (!incident) return;
    const rescue = ['flood', 'fire', 'medical', 'shelter'];
    const fortify = ['power', 'water', 'infrastructure', 'weather'];
    setDoctrine(
      rescue.includes(incident.category)
        ? 'rescue'
        : fortify.includes(incident.category)
          ? 'fortify'
          : 'restore',
    );
  }, [incidentId, view]);

  if (loading && !view) {
    return <main className="game-shell"><p className="loading">Bringing the city online…</p></main>;
  }
  if (!view) {
    return (
      <main className="game-shell">
        <div className="error-box" role="alert">
          {notice?.text ?? 'The city could not be loaded.'}
          <div style={{ marginTop: 12 }}><button className="btn" onClick={() => void load()}>Retry</button></div>
        </div>
      </main>
    );
  }

  // ---- Phase D: full dispatch sequence ----
  const selectedIncident = view.incidents.find((item) => item.id === incidentId) ?? null;
  const requiredType = selectedIncident ? missionUnitType(selectedIncident.category) : null;
  const availableVehicles = view.vehicles.filter((v) => v.available && v.status === 'available' && v.health > 0);
  const compatibleVehicles = requiredType ? availableVehicles.filter((v) => v.type === requiredType) : availableVehicles;
  const chosenVehicle =
    (unitId ? availableVehicles.find((v) => v.id === unitId) : undefined) ??
    compatibleVehicles[0] ??
    null;

  const handleDeploy = async (): Promise<boolean> => {
    if (!view) return false;
    const targetMission = view.missions.find((m) => m.incidentId === incidentId);
    if (!targetMission || !selectedIncident) return false;
    // 1) explicit unit incompatible? explain.
    const explicit = unitId ? view.vehicles.find((v) => v.id === unitId) : undefined;
    if (explicit && requiredType && explicit.type !== requiredType) {
      setNotice({ kind: 'error', text: `${explicit.name} is a ${explicit.type} unit; this incident requires a ${requiredType} unit.` });
      return false;
    }
    // 2) no available unit? explain. Never report success when nothing was dispatched.
    if (!chosenVehicle) {
      const anyOfType = view.vehicles.some((v) => v.type === requiredType);
      const reason = !anyOfType
        ? `No ${requiredType ?? 'matching'} unit exists in the fleet for this incident.`
        : `No available ${requiredType ?? 'matching'} unit — all are dispatched, working, returning or disabled.`;
      setNotice({ kind: 'error', text: reason });
      return false;
    }
    const missionId = targetMission.id;
    // 3) inspect first when still in locate stage (inspection requirement)
    if (targetMission.stage === 'locate') {
      const inspected = await operate(missionId, 'inspect', effort, doctrine);
      if (!inspected) return false;
    }
    // 4) dispatch the real vehicle; server validates unit + route + creates operation
    return operate(missionId, 'deploy', effort, doctrine, undefined, undefined, chosenVehicle.id);
  };

  const mission = view.missions.find((item) => item.id === missionId) ?? null;
  const hour = new Date(view.serverNow).getUTCHours();
  // Incident previews replace the world state feeding whichever renderer is
  // active. Nothing is sent to the server, so the shared city is untouched.
  const displayIncidents = demo ? [demo.incident] : view.incidents;
  const responseScenes: ResponseScene[] = demo
    ? [demoResponseSceneFor(demo.incident.id, responseTick, demo.incident.tile)]
    : responseDemoOn
      ? [demoResponseSceneFor('riverside-flood', responseTick, { x: 1, y: 3 })]
      : displayIncidents.map((incident) => responseSceneFor(
        incident.id,
        view.missions.find((item) => item.incidentId === incident.id),
        responseTick,
        incident.tile,
      ));
  const displayEnvironment = demo?.environment ?? view.environment;
  const displayRoadStates = demo?.roadStates ?? view.roadStates;
  const displayWeather = demo?.weather ?? view.scenario.weather;
  const displayHour = demo?.hour ?? hour;
  const displayCycleId = demo?.cycleId ?? view.cycleId;
  // Previews never move the camera. Selecting an incident simply reveals it in
  // the map exactly where the player left the normal view.
  const displayFocus = focus;
  const displayScenario = demo
    ? {
        ...view.scenario,
        title: demo.spec.title,
        tagline: demo.spec.summary,
        briefing: `${demo.spec.description} ${demo.spec.consequence}`,
      }
    : view.scenario;
  // The city remembers: durable repairs persist, and yesterday's neglected
  // incidents are carried into today's briefing instead of being forgotten.
  const restoredCount = Object.values(view.buildingStates).filter((state) => state.condition === 'restored').length;
  const yesterdayUnresolved = view.report?.outcomes.filter((outcome) => outcome.grade === 'unresolved').length ?? 0;
  const cityMemory = `${restoredCount} repaired structure${restoredCount === 1 ? '' : 's'} · ${yesterdayUnresolved} unresolved yesterday`;
  const conditions: Record<string, StructureCondition> = {};
  for (const item of view.missions) {
    const incident = view.incidents.find((candidate) => candidate.id === item.incidentId);
    if (incident) conditions[`${incident.tile.x},${incident.tile.y}`] = item.condition;
  }
  const focusDistrict = (id: string) => {
    const district = DISTRICTS.find((item) => item.id === id);
    if (!district) return;
    setFocusedDistrict(id);
    setFocus(districtCenter(district.id));
    // highlight lasts ~10s, then clears automatically
    if (districtTimer.current !== null) window.clearTimeout(districtTimer.current);
    districtTimer.current = window.setTimeout(() => {
      setFocusedDistrict(null);
      districtTimer.current = null;
    }, 10000);
  };
  const overview = () => {
    if (districtTimer.current !== null) { window.clearTimeout(districtTimer.current); districtTimer.current = null; }
    setFocusedDistrict(null);
    setFocus({ x: 10, y: 10 });
  };

  const resetGame = async () => {
    setResetting(true);
    const ok = await postQaReset();
    if (!ok) {
      setNotice({ kind: 'error', text: 'QA reset failed. Check the server logs.' });
      setResetting(false);
      return;
    }
    setPreviewIncident(null);
    setResponseDemoOn(false);
    setMissionId(null);
    setIncidentId(null);
    setBuildingId(null);
    setRoadKey(null);
    setUnitId(null);
    audioStateRef.current.clear();
    await load();
    setNotice({ kind: 'success', text: 'QA: fresh shift loaded. Ten new incidents are ready.' });
    setResetting(false);
  };

  const isoMap = (
    <IsoMap
      incidents={displayIncidents}
      responseScenes={responseScenes}
      selectedId={demo ? demo.incident.id : incidentId}
      onSelect={(id) => {
        setIncidentId(id);
        const found = view.missions.find((item) => item.incidentId === id);
        if (found) setMissionId(found.id);
      }}
      weather={displayWeather}
      hour={displayHour}
      lastDispatch={null}
      conditions={demo ? {} : conditions}
      focusedDistrict={focusedDistrict}
      roadStates={displayRoadStates}
      environment={displayEnvironment}
      civilianState={view.civilianState}
      quality={quality}
      cycleId={displayCycleId}
      vehicles={view.vehicles}
      selectedVehicleId={unitId}
      onSelectVehicle={(id) => { setUnitId(id); setRoadKey(null); }}
      selectedBuildingId={buildingId}
      onSelectBuilding={(id) => { setBuildingId(id); }}
      selectedRoadKey={roadKey}
      onSelectRoad={(key) => { setRoadKey(key); }}
      onCameraReady={(controls) => { cameraControls.current = controls; }}
      viewMode={viewMode}
      onToggleViewMode={() => setViewMode((m) => (m === '3d' ? '2d' : '3d'))}
      onReset={overview}
    />
  );

  return (
    <main className={`game-shell${focusMode ? ' is-focus-mode' : ''}`}>
      <TopBar
        view={view}
        onPanel={setPanel}
        muted={audio.muted}
        volume={audio.volume}
        onToggleMute={audio.toggleMute}
        onIncreaseVolume={audio.increaseVolume}
        onDecreaseVolume={audio.decreaseVolume}
        onQaReset={() => { void resetGame(); }}
        resetting={resetting}
        compact={focusMode}
      />

      <div className={`game-layout${wideMap || focusMode ? ' is-wide' : ''}`}>
        {!focusMode && <MissionBoard
          view={view}
          selectedId={missionId}
          onSelect={(id, incident) => {
            setPreviewIncident(null);
            setResponseDemoOn(false);
            setMissionId(id);
            setIncidentId(incident);
            setBuildingId(null);
          }}
          onVote={(id) => {
            void vote(id).then((ok) => {
              if (ok) audio.play('vote');
            });
          }}
          onFocusDistrict={focusDistrict}
          focusedDistrict={focusedDistrict}
          busy={busy}
        />}

        <section className="world-panel" aria-label="City world">
          {viewMode === '3d' && webgl ? (
            <CityErrorBoundary fallback={isoMap} onError={() => setViewMode('2d')}>
              <City3D
                incidents={displayIncidents}
                responseScenes={responseScenes}
                missions={demo ? [] : view.missions}
                units={demo ? [] : [...view.units, ...(view.vehicles ?? []).filter((v) => v.phase !== 'none').map((v) => vehicleToCityUnit(v))]}
                selectedIncidentId={demo ? demo.incident.id : incidentId}
                selectedBuilding={buildingId}
                onSelectIncident={(id) => {
                  setIncidentId(id);
                  const found = view.missions.find((item) => item.incidentId === id);
                  if (found) setMissionId(found.id);
                  setBuildingId(null);
                }}
                onSelectBuilding={(id) => setBuildingId(id)}
                weather={displayWeather}
                hour={displayHour}
                conditions={demo ? {} : conditions}
                focus={displayFocus}
                roadStates={displayRoadStates}
                civilianState={view.civilianState}
                environment={displayEnvironment}
                cycleId={displayCycleId}
                onSelectRoad={(key) => {
                  setRoadKey(key);
                  setBuildingId(null);
                  setIncidentId(null);
                  setUnitId(null);
                }}
                onSelectUnit={(id) => {
                  setUnitId(id);
                  setBuildingId(null);
                  setIncidentId(null);
                  setRoadKey(null);
                }}
                focusedDistrict={focusedDistrict}
                onReset={overview}
                onWebGLFailure={() => setViewMode('2d')}
                qualityTier={quality}
                onPerfSample={(sample) => setPerf(sample)}
                onCameraReady={(controls) => {
                  cameraControls.current = controls;
                }}
                cameraLocked={cameraLocked}
              />
            </CityErrorBoundary>
          ) : (
            <CityErrorBoundary
              fallback={
                <div className="error-box">
                  The city view failed to load. Refresh the post, or open a fresh demo post from the subreddit menu.
                </div>
              }
            >
              {isoMap}
            </CityErrorBoundary>
          )}
          <div className="world-caption">
            <div className="world-caption__row">
              <strong>{displayScenario.title}</strong>
              <span className="world-caption__buttons">
                <button className="btn btn--primary btn--small" onClick={() => setViewMode((mode) => (mode === '3d' ? '2d' : '3d'))}>
                  {viewMode === '3d' ? 'Switch to 2D map' : 'Switch to 3D city'}
                </button>
                <button className="btn btn--small" onClick={() => { overview(); cameraControls.current?.resetCamera(); }}>Reset view</button>
                <button className="btn btn--small" onClick={() => { cameraControls.current?.fitCity(); }}>Fit city</button>
                <button className="btn btn--small" title="Fill the panel width" onClick={() => cameraControls.current?.fillWidth()}>Fill width</button>
                <button className="btn btn--small" aria-label="Rotate city left" title="Rotate left 45°" onClick={() => cameraControls.current?.rotateLeft()}>↺</button>
                <button className="btn btn--small" aria-label="Rotate city right" title="Rotate right 45°" onClick={() => cameraControls.current?.rotateRight()}>↻</button>
                <button className="btn btn--small" aria-label="Zoom in" title="Zoom in" onClick={() => cameraControls.current?.zoomIn()}>+</button>
                <button className="btn btn--small" aria-label="Zoom out" title="Zoom out" onClick={() => cameraControls.current?.zoomOut()}>−</button>
                <button className="btn btn--small" aria-pressed={audioPanelOpen} onClick={() => setAudioPanelOpen((value) => !value)}>Audio</button>
                <button
                  className="btn btn--small"
                  title="Clear today's shared state and load a fresh 10-incident shift"
                  disabled={resetting}
                  onClick={() => { void resetGame(); }}
                >
                  {resetting ? 'Resetting…' : 'QA reset'}
                </button>
                <button className="btn btn--small" onClick={() => { const id = demo?.incident.id ?? incidentId; if (id) cameraControls.current?.focusIncident(id); }}>Focus incident</button>
                <button className="btn btn--small" onClick={() => setFocusMode((value) => !value)} aria-pressed={focusMode}>
                  {focusMode ? 'Exit focus' : 'Focus city'}
                </button>
                <select
                  className="incident-preview"
                  aria-label="Preview incident in the active city"
                  value={previewIncident ?? ''}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === 'response') {
                      setResponseDemoOn(true);
                      setPreviewIncident(null);
                    } else {
                      setResponseDemoOn(false);
                      setPreviewIncident(value === '' ? null : Number(value));
                    }
                  }}
                >
                  <option value="">Preview incident</option>
                  <option value="response">Watch response (#1)</option>
                  {INCIDENT_VISUAL_SPECS.map((spec) => (
                    <option key={spec.number} value={spec.number}>
                      {spec.number}. {spec.title}
                    </option>
                  ))}
                </select>
                <button
                  className="btn btn--small"
                  aria-expanded={viewOptionsOpen}
                  onClick={() => setViewOptionsOpen((value) => !value)}
                >
                  {viewOptionsOpen ? 'Less' : 'View options'}
                </button>
                {viewOptionsOpen && (
                  <span className="world-caption__more">
                    <button className="btn btn--small" onClick={() => { if (unitId) cameraControls.current?.focusVehicle(unitId); }}>Focus unit</button>
                    <button className="btn btn--small" onClick={() => setShowPerf((value) => !value)}>Perf</button>
                    <button className="btn btn--small" onClick={() => setWideMap((value) => !value)}>
                      {wideMap ? 'Show panels' : 'Wide map'}
                    </button>
                    <button className="btn btn--small" onClick={() => setCameraLocked((value) => !value)}>
                      {cameraLocked ? 'Unlock camera' : 'Lock camera'}
                    </button>
                  </span>
                )}
              </span>
            </div>
            <span>
              {displayScenario.briefing}
              <span className="city-memory">City memory: {cityMemory}</span>
              {view.escalationLevel > 0
                ? ` Escalation ${view.escalationLevel}/3: incidents nobody has engaged lose ${view.escalationLevel} effective units.`
                : ''}
              {view.evolutionLog.length > 0 ? ` ${view.evolutionLog[view.evolutionLog.length - 1]}` : ''}
            </span>
          </div>
          {showPerf && (
            <div className="perf-panel" role="status">
              <strong>{quality.toUpperCase()} quality</strong>
              <span>{perf ? `${perf.fps} FPS` : 'sampling…'}</span>
              <span>{perf ? `${perf.calls} draw calls` : ''}</span>
              <span>{perf ? `${perf.triangles.toLocaleString()} tris` : ''}</span>
            </div>
          )}
        </section>

        {!focusMode && <InspectorPanel
          view={view}
          incidentId={incidentId}
          previewIncident={demo?.incident ?? null}
          buildingId={buildingId}
          busy={busy}
          unitId={unitId}
          roadKey={roadKey}
          onVehicleCancel={(vid) => { void operate(mission?.id ?? '', 'cancel-assignment', effort, doctrine, undefined, undefined, vid); }}
          onRoadAction={(action) => {
            void operate('', action, effort, doctrine, undefined, roadKey ?? '').then((ok) => {
              if (ok) audio.play('road');
            });
          }}
          onBuildingAction={(action) => {
            void operate('', action, effort, doctrine, buildingId ?? '').then((ok) => {
              if (ok) audio.play(action === 'survey' ? 'alert' : action.startsWith('repair') ? 'build' : 'road');
            });
          }}
        />}
      </div>

      <ActionBar
        view={view}
        mission={mission}
        preview={demo ? { title: demo.incident.title } : null}
        doctrine={doctrine}
        effort={effort}
        selectedVehicleId={unitId}
        onDoctrine={setDoctrine}
        onEffort={setEffort}
        onAction={(action) => {
          if (action === 'deploy') {
            void handleDeploy().then((ok) => { if (ok) audio.play('deploy'); });
            return;
          }
          if (action === 'cancel-assignment') {
            void operate(mission?.id ?? '', 'cancel-assignment', effort, doctrine, undefined, undefined, unitId ?? undefined).then((ok) => { if (ok) audio.play('road'); });
            return;
          }
          void operate(mission?.id ?? '', action, effort, doctrine, undefined, undefined, unitId ?? undefined).then((ok) => {
            if (ok) audio.play(action === 'inspect' ? 'alert' : action === 'repair' ? 'build' : action === 'role-tool' ? 'milestone' : 'objective');
          });
        }}
        busy={busy}
      />

      {panel && (
        <div className="drawer-scrim" onClick={() => setPanel(null)}>
          <section className="drawer" onClick={(event) => event.stopPropagation()} aria-label="Secondary information">
            <div className="drawer__head">
              <h2>{panel === 'report' ? 'Daily report' : panel === 'history' ? 'History' : panel === 'standings' ? 'Standings' : 'How to play'}</h2>
              <button className="btn btn--small" onClick={() => setPanel(null)}>Close</button>
            </div>
            {panel === 'report' && <ReportView view={view} />}
            {panel === 'history' && <HistoryView view={view} />}
            {panel === 'standings' && <StandingsView view={view} />}
            {panel === 'help' && (
              <HelpView
                onReplayTutorial={() => {
                  setPanel(null);
                  setTutorialOpen(true);
                }}
              />
            )}
          </section>
        </div>
      )}

      {tutorialOpen && <FirstRunTutorial onDone={() => setTutorialOpen(false)} />}

      {audioPanelOpen && (
        <section className="audio-panel" aria-label="Audio settings">
          <div className="card__head"><h2>Audio</h2><button className="btn btn--small" onClick={() => setAudioPanelOpen(false)}>Close</button></div>
          <p className="card__hint">Original synthesized soundscapes and browser voice announcements. Captions mirror every line.</p>
          {(['ambient', 'effects', 'voice', 'music'] as const).map((channel) => (
            <label className="audio-row" key={channel}>
              <span>{channel.charAt(0).toUpperCase()}{channel.slice(1)}</span>
              <input
                type="range" min={0} max={1} step={0.1}
                value={audio.channels[channel]}
                onChange={(event) => audio.setChannels({ [channel]: Number(event.target.value) })}
              />
              <b>{Math.round(audio.channels[channel] * 100)}%</b>
            </label>
          ))}
          <div className="audio-toggles">
            <button className="btn btn--small" aria-pressed={audio.voiceEnabled} onClick={() => audio.setVoiceEnabled(!audio.voiceEnabled)}>
              Voice {audio.voiceEnabled ? 'on' : 'off'}
            </button>
            <button className="btn btn--small" aria-pressed={audio.captionsEnabled} onClick={() => audio.setCaptionsEnabled(!audio.captionsEnabled)}>
              Captions {audio.captionsEnabled ? 'on' : 'off'}
            </button>
          </div>
        </section>
      )}

      {audio.captions.length > 0 && (
        <div className="audio-captions" aria-live="polite">
          {audio.captions.map((caption) => (
            <p key={`${caption.id}-${caption.phase}`}><b>{caption.phase.toUpperCase()}</b> {caption.text}</p>
          ))}
        </div>
      )}

      {notice && (
        <div className={`toast${notice.kind === 'error' ? ' error-box' : ''}`} role={notice.kind === 'error' ? 'alert' : 'status'} onClick={() => setNotice(null)}>
          {notice.text}
        </div>
      )}
    </main>
  );
};
