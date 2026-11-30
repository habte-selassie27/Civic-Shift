# CIVIC SHIFT — Living City Evolution Report

**Date:** 2026-11-28
**Scope:** Transform the existing static isometric city into a living, animated, simulation-driven city while preserving the Devvit Interactive Post and its authoritative server loop.

## 1. Audit of the existing project (before changes)

The repository already contained a complete Devvit Web application; it was not a blank slate. Working systems that were **preserved**:

| Existing system | Location | Decision |
| --- | --- | --- |
| 20×20 deterministic city, 10 districts, ~150 buildings, river + 3 bridges | `src/shared/city.ts` | Reused as-is |
| Stable road-node graph with deterministic A*, closures and bridge handling | `src/shared/world/road-graph.ts` | Extended (flood keys accepted by `blockedRoadKeys`) |
| Authoritative emergency fleet with routes, ETAs and exactly-once work | `src/shared/world/vehicles.ts`, `dispatch.ts` | Reused; routing now also avoids floodwater |
| Missions, operations, consequences, resolution and persistence | `src/shared/engine.ts`, `src/server/**` | Preserved unchanged |
| SVG isometric renderer (default + inline post) | `src/client/components/IsoMap.tsx` | Extended with living layers |
| Three.js renderer (optional toggle) | `src/client/components/City3D.tsx` | Extended to share the same simulations |
| Quality tiers, realtime, presence, audio, share sheet | `src/shared/performance.ts`, `src/client/**` | Reused |

**Gaps found:** ambient cars oscillated between two fixed points with no road graph; "pedestrians" were circles orbiting fixed road tiles; the river was a flat blue strip with no level model; the SVG view had no building activity, street furniture, night lighting or rain motion; weather and time were presentation-only; water level did not affect gameplay.

**Plan executed:** (1) add pure deterministic environment, traffic and pedestrian simulations; (2) derive `GameView.environment` on the server; (3) make floodwater part of authoritative routing; (4) render all three simulations in both renderers; (5) connect visuals to incidents, work and community decisions; (6) test, lint, typecheck and build.

## 2. What was added

### Pure simulation (`src/shared/world/`)
- `environment.ts` — `environmentAt`, `waterLevelAt`, `waterStageFor`, `floodedRoadKeysAt`, `townEnvironmentAt`, `effectiveBlockedRoadKeys`, time-of-day, wind, visibility, rain intensity. Deterministic: identical inputs → identical world.
- `traffic.ts` — `createTrafficRoutes`, `trafficPosesAt`, `hasTrafficSignal`, `greenAxisAt`. Five vehicle classes, **closed three-corner A* circuits** at 3.2–5.2 tiles/second (continuous motion with no teleport at the wrap), lane offsets, smooth turns including across the loop point, weather/flood speed factors, signal stops with brake lights, rush-hour density.
- `pedestrians.ts` — `createPedestrianRoutes`, `pedestrianPosesAt`. Real building endpoints, park gathering, shelter evacuation, outbound/pause/return cycles, incident-aware destinations.

### Authoritative connection
- `blockedRoadKeys` accepts a third `extraBlocked` argument; `dispatch.ts` calls `effectiveBlockedRoadKeys(town, nowMs)` at every routing point. Floodwater therefore changes dispatch routes, return routes and cancellation routes — no teleporting.
- `GameView.environment` is computed server-side in `buildView` from persisted town state; clients never own the truth.
- Water level falls when community work lands (`mission.workUnits`, `repairUnits`, completion and evacuations rise it back down only through unresolved flood pressure and rain).

### Rendering
- SVG (default): flowing river highlights (contamination tint when a water incident is active), flood overlays, swaying park/street trees, streetlights, live traffic signals, graph-following vehicles, citizens, lit night windows, factory smoke, damaged cracks, worksite cranes, restored glows, animated rain, fog, sky gradient by time of day and reduced detail in compact/low-quality mode.
- 3D (optional): the old oscillating cars and orbiting citizens were **replaced** by the same shared traffic/pedestrian poses; trees sway, flooded roads render as water overlays.
- HUD: river stage/level gauge and time-of-day chip in the top bar; persistent "city memory" line in the map caption.

## 3. Acceptance-test mapping

| Test | Demonstration in code | Automated coverage |
| --- | --- | --- |
| A — Traffic | Ambient vehicles use `findPath` over `CITY_GRAPH`, turn with blended orientation and stop at signals (`traffic.ts`); rendered by `AmbientVehicle` / `AmbientTraffic`. | `traffic.test.ts`: graph validity, determinism, closure avoidance, closed-circuit wrap continuity, fast motion, signal alternation. `render.test.tsx`: living layers present, no static car decorations. |
| B — Emergency response | Existing authoritative fleet dispatch/settlement preserved; `dispatch.ts` now routes around flood closures. | Existing `world/gameplay.test.ts`, `world/vehicles.test.ts`, `world/dispatch` coverage plus `environment.test.ts` flood-road derivation. |
| C — Citizens | Routes anchor to real buildings and shelters; affected districts evacuate; `civilianState` at-risk drives counts. | `pedestrians.test.ts`: valid building-to-building routes, closure avoidance, evacuation destinations, deterministic poses. |
| D — River | Water rises with rain and unresolved floods, floods low-lying roads, blocks routing, and recedes with mitigation. | `environment.test.ts`: stage thresholds, rising levels, mitigation reduction, bridge/incident protection, determinism. |
| E — Buildings | Damaged/worksite/restored conditions, lit windows, smoke and contamination tint derive from authoritative `conditions`, incidents and utility state. | Existing SSR render tests + new living-layer render test. |
| F — Reddit | Devvit config, identity, Redis, realtime, scheduler and share flow untouched; `GameView.environment` is additive and normalized on read (no schema bump). | Existing service/concurrency tests; live two-account QA remains a manual platform step (see `TWO_ACCOUNT_QA.md`). |

## 4. Verification executed

```
npx tsc --build          -> pass (0 errors)
npx eslint src           -> pass (0 errors)
npx vitest run           -> 24 files, 231 tests passed
npm run build            -> dist/client/{splash,game}.html + dist/server/index.cjs
```

Local SSR render assertions confirm that flowing water, traffic agents, citizens, night windows and rain are emitted into the SVG, and that decorative traffic never masquerades as authoritative vehicles.

## 4a3. QA unlimited actions

A trusted-scope bypass (`src/shared/testing.ts`) disables the daily AP budget, dispatch/vote quotas, role-tool once-per-day lock and resource exhaustion for `sub:civic_shift_dev` / local installs. It is derived from the server installation scope, never from client input. Stale mission/incident ids after rollover are accepted, and an unknown incident id becomes a synthetic QA target, so testing actions never fail with "That incident is not part of today's crisis." Idempotency and cycle/status validation remain active. `GameView.unlimitedActions` surfaces the mode in the HUD (`AP ∞`, `QA · unlimited`); repeated dispatches, votes, operations and stale ids are covered by `testing.test.ts`. Production scopes are unchanged.

## 4a2. UI consolidation

A presentation-only pass reduced HUD density without changing any game rules: grouped fleet readiness, one-line mission metadata, advanced options collapsed by default and reset per mission, secondary camera/perf controls behind a **View options** toggle, and a **Focus city / Exit focus** mode that hides side panels and top-bar clutter while preserving selection and action state.

## 4a. Premium visual pass

A graphics-only pass was applied to the SVG renderer (the default and inline view). New reusable layers live in `src/client/components/CityDetails.tsx`:

- **Roads** — sidewalks on every non-road road-tile edge, dashed lane markers, zebra crossings and stop lines at real intersections, asphalt patches, manhole covers, parking strips, bus shelters and roadside signs.
- **River** — riverbank strips, reeds, rocks, surface colour variation, animated reflections, flood barriers when water is high.
- **Vegetation** — four deterministic tree families (broadleaf, pine, round, shrub) with wind-aware sway, plus park benches, flower beds and playground equipment.
- **Buildings** — kind-specific architecture: balconies, doors and AC units on homes; window grids, rooftop HVAC and antennas on towers; storefronts and awnings on shops; pipes and tanks on industrial plants; loading docks, water tanks, school grounds and hospital entrances. Power incidents darken nearby windows.
- **Smoke** — deterministic rising/expanding puffs with wind drift; light residential chimneys, heavy industrial stacks, dense incident smoke.
- **Lighting** — morning/day/sunset/night sky, lit windows, streetlight glow, car headlights at night, dusk warm tint, soft directional ground shadows, fire flames and perimeter markers.
- **Performance** — detail density follows the quality tier, compact mode **and actual camera zoom** (`lod = low/medium/high`); static detail layers are memoized so the 30fps animation clock does not rebuild them; only buildings with smoke or active worksites receive the clock.
- **Depth sorting** — buildings, ambient traffic, citizens and authoritative vehicles are merged into one array sorted by isometric depth `x + y`, so a car behind a tower is correctly occluded instead of always drawn on top.
- **Second pass (remaining gaps)** — turning arrows, drainage grates, bus lanes and barriers on closed/damaged roads; drifting leaves, swaying grass tufts, street planters and rooftop gardens; dim park lighting at night and longer sunrise/sunset shadows; turn indicators, wheel cues and exhaust puffs; deterministic vehicle queues (every fourth car follows a leader); opt-in synthesized ambient beds (traffic/rain/water/wind/birds) driven by `ambientKindFor(weather, night, waterLevel)`.
- **Caveat fixes** — fine detail is no longer restricted to maximum zoom and the highest tier: any non-compact, non-low device at normal zoom or higher renders leaves, planters, bus lanes and rooftop gardens (counts still scale with tier). The audio context is armed on the first pointer/key gesture anywhere in the post and resumed on tab visibility, so the ambient bed starts without requiring the player to find the mute button first.

`EnvironmentView.windDirection` was added to the derived server state so smoke and vegetation share one deterministic wind. No gameplay rules or persistence schema changed.

## 4b. Live playtest fix

The first Devvit playtest surfaced `R3F: G is not part of the THREE namespace` and the 3D view fell back to SVG. Cause: the new `FloodedRoads` component returned an SVG-style `<g>` element inside the React Three Fiber canvas. It now returns a fragment, and `City3D.tsx` contains no SVG DOM elements inside the canvas. The other console messages (`ERR_BLOCKED_BY_CLIENT` for Reddit ads, `web-share` feature warning, font preload hints, `THREE.Clock` deprecation) come from Reddit/three.js and are non-fatal.

## 5. Remaining work (requires platform access, not code)

1. `devvit playtest` / upload and a real Interactive Post inspection with Reddit credentials.
2. Two-account live QA using `TWO_ACCOUNT_QA.md` (dispatch, vote, duplicate submission, refresh persistence, rollover).
3. Capture screenshots/video from the running post for the hackathon submission.

No gameplay logic was moved to the client, no fake player counts were introduced, and no dependency was added. The city now moves, reacts and remembers — while the 2–5 minute daily community loop remains the objective.
