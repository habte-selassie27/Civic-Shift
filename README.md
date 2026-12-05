# CIVIC SHIFT

**One city. One crisis. One community deciding its future.**

CIVIC SHIFT is a cooperative daily emergency-response strategy game that runs inside a Reddit Devvit Interactive Post. Each day the whole community faces one crisis in a shared isometric town. Signed-in players can dispatch as often as their action points allow and change their community-directive vote at any time. The server resolves the day deterministically, the town visibly changes, and the daily report explains exactly what caused what.

## Operations transformation (v2)

The dashboard layout has been replaced with a single operations screen:

- **Two living city renderers** — the SVG isometric map is the default, lightweight view (also used for the inline post and as the WebGL fallback). The optional Three.js / React Three Fiber view adds an orthographic camera, selectable buildings, incident beacons, day/night lighting, floodwater and moving emergency units. Both renderers share the same deterministic simulation, so the world is identical in 2D and 3D.
- **Missions** — each incident becomes a three-stage operation: **Locate → Deploy → Stabilize**. Objectives have real completion conditions, work units and contributors.
- **Actions** — players get **3 action points per day** with Inspect, Deploy and Work actions. Deploying creates a server-authoritative unit that drives along an A* road route; Work requires the unit to have arrived (ETA computed from server time).
- **Realtime** — successful actions broadcast a `city-update` message on a Devvit Realtime channel; connected players refetch the authoritative state. Redis remains the source of truth.
- **Progression** — XP, level, role, action points, streak and score are server-owned. Roles grant documented perks (extra AP, deploy/work/repair capacity).
- **Presence** — 30-second heartbeat with 90-second expiry shows live responders.
- **Construction & escalation** — missions progress damaged → worksite → restored with kit-consuming repairs and animated 3D worksites; unresolved incidents lose 1 effective unit every 20 minutes (capped at 3).
- **Audio** — optional synthesized Web Audio cues plus eight layered city voices (traffic, crowd, sirens, radio, rain, water, wind, birds), with a three-step volume/mute control; no autoplay and no external assets.
- **Unified HUD** — mission board (left), city (centre), inspector (right), contextual action bar (bottom), status/resources (top). History, standings, report and help live in a secondary drawer.

## Living city (v3)

The SVG map and the 3D view now share three deterministic simulation layers in `src/shared/world/`:

- **Traffic** (`traffic.ts`) — cars, taxis, buses, vans and trucks follow real A* road routes in **closed circuits** (≈3.2–5.2 tiles/second), so they circle the city continuously instead of teleporting back to a start point. They keep to lanes, turn smoothly at junctions (including the loop point), slow in rain/floodwater, and stop at signalised intersections. Rush hours (07–09, 17–20) increase density; night empties the streets. Ambient vehicles are renderer-only and never impersonate authoritative emergency units.
- **Citizens** (`pedestrians.ts`) — pedestrians walk between actual buildings on a dedicated pavement lane along both sides of every carriageway, gather in parks, wait at destinations, and evacuate toward shelters when their district is affected by an incident. The 2D map paints continuous sidewalks and kerbs; the 3D city adds raised pavement strips and walks citizens on them. Route counts scale with real at-risk population and the device quality tier.
- **Environment** (`environment.ts`) — river level (0–100) is derived from scenario weather, elapsed shift time, unresolved flood pressure and the community's completed work. High water floods low-lying roads (bridges stay clear), and those flood closures feed the *same* A* router used by emergency dispatch. Water contamination, time of day, wind, visibility and rain intensity are derived too.

Visual consequences are tied to state: flowing water highlights, flood overlays, swaying trees, streetlights and traffic signals at night, lit windows, factory smoke, damaged cracks, worksite cranes, restored glows, animated rain and fog. The top bar shows a live river gauge and time of day; the map caption shows **city memory** — durable repairs and yesterday's unresolved incidents persist across daily cycles.

The authoritative simulation remains server-side: `GameView.environment` is computed on the server from the persisted town, and clients only interpolate. Flooded roads are added to the blocked-road set used by dispatch, so a rising river genuinely reroutes response units.

## Incident visual preview

The caption includes a **Preview incident** selector for all **70** incidents. Selecting one switches the *currently active renderer* (2D SVG map or 3D city) into that incident's local visual state. Both renderers resolve the same shared `visualForIncident` profile, so they never disagree about the event, location or severity.

Implemented previews:

1. Riverside Lane Flooding — flooded road tiles, water overlay, closures, depth gauge, animated flow.
2. Bridge Pier Scour — eroded pier, fast water, debris, damaged support.
3. Storm Drain Blockage — blocked grate, expanding pool, overflow, closed intersection.
4. Basement Flooding — cellar steps, water pouring down, flooded entrance, building indicator.
5. Reservoir Overflow — water crossing the wall, animated spill, containment flooding.
6. Transit Tunnel Seepage — station entrance drips, wet platform, safety barriers.
7. Flood Barrier Buckle — bent barrier, water pressure, debris.
8. Warehouse Fire — loading-bay flames, burning pallets, heavy smoke, danger perimeter.
9. Apartment Fire — upper-window flames, smoke, evacuation crowd, fire glow.
10. Factory Chimney Fire — glowing chimney, sparks, dark smoke, industrial fire.
11. Substation Fire — burning transformers, blue-white arcs, sparks, safety perimeter.
12. Market Stall Fire — burning awnings and crates, smoke, evacuating shoppers.
13. Parkland Wildfire — burning trees, smoke over the canopy, scorched ground, firebreak.
14. Hospital Wing Fire — smoke and flames at the critical-care wing, evacuation, emergency access.
15. Ambulance Backlog — queued ambulances and medical activity at the emergency entrance.
16. Clinic Blackout — dark clinic, emergency lighting, backup-power failure indicator.
17. Heatstroke Cluster — citizens needing assistance, shade, responders and medical crosses.
18. Market Food Contamination — closed stall, contamination warning, affected shoppers, medical team.
19. School Flu Outbreak — empty classrooms, medical-staff activity and reduced attendance.
20. Intersection Crash — damaged vehicles, debris, responders and road barriers.
21. Plaza Distress Call — respectful distress marker, concerned crowd, responding route.
22. Bridge Deck Crack — fissure across the bridge, barriers, inspection markers.
23. Road Collapse — sinkhole, broken asphalt, debris, traffic diversion.
24. Broken Water Main — geyser from asphalt, pooling water, road impact.
25. Fallen Streetlight — pole lying across the pavement, damaged fixture, blocked path.
26. Fire Hydrant Burst — hydrant, animated water spray, wet road.
27. Sewer Backup — overflowing manhole, dark water, barriers.
28. Retaining Wall Failure — tilted wall, debris, exposed ground, threatened road.
29. Substation Failure — inactive equipment, warning lights, district lighting drop.
30. Downed Power Lines — cables across the street, intermittent sparks, barriers.
31. Grid Cascade — blocks darken in sequence, flickering windows, arcing cables.
32. Transformer Explosion — blackened transformer, flames, sparks, debris and heavy smoke.
33. Hospital Generator Failure — dark ward, failing backup lights, fuel tank and warning indicator.
34. Avenue Blackout — unlit streetlights, dark windows, headlights as the only moving light.
35. Solar Array Damage — shattered tilted panels, branching cracks, scattered equipment.
36. Treatment Contamination — discoloured water in the treatment tank and warning markers.
37. Pump Station Failure — silent pumps, falling reservoir level, dark status indicators.
38. Reservoir Valve Burst — burst valve, arcing water jet and flooded plant floor.
39. Turbid Tap Water — murky water at affected homes, boil-water alert and concerned residents.
40. Dry Fire Hydrant — hydrant with only a trickle, engineer vehicle and no-flow notice.
41. Brown Water Main — rust-coloured geyser, stained road surface and barriers.
42. Filtration Bed Damage — leaking filter tanks, sludge and a containment barrier.
43. Thunderstorm Front — dark storm clouds, lightning flash and driving rain.
44. Heavy Rain Warning — rain sheets, overflowing gutters and pooled water.
45. Heatwave — heat shimmer, sun-baked pavement and residents seeking shade.
46. High Wind Event — bending trees, wind streaks and skittering debris.
47. Dense Fog Bank — layered fog settling over intersections and the river.
48. Hailstorm — falling hail, dented awnings and a wet ground plane.
49. Ice Storm — iced cables and branches, glossy slippery road and cones.
50. Shelter Overflow — queue outside the shelter and a capacity warning.
51. Temporary Shelter Collapse — torn canvas, fallen supports and displaced people.
52. Evacuation Route Blocked — stopped buses, road barrier and alternative route marker.
53. School Lockdown — closed doors, lockdown signage and sheltering students.
54. Nursing Home Evacuation — accessible transport, wheelchair users and responders.
55. Displaced Families Arrival — families registering at civic hall with support activity.
56. Night Cold Exposure — huddled citizens, blankets and emergency supplies.
57. Cell Tower Down — tilted damaged tower, dark equipment and a repair crew.
58. Emergency Radio Failure — failed dispatch indicators, broken signal and responders.
59. Fiber Cut — opened road excavation, severed cable and utility workers.
60. Call Centre Overload — busy indicators, queued calls and a crowded dispatch floor.
61. Public Alert Failure — silent sirens, crossed-out signal and maintenance notice.
62. Weather Radar Offline — inactive radar dome, dark display and repair crew.
63. Digital Signage Jamming — corrupted billboard bars and a flickering display.
64. Stranded Delivery Van — van behind a closure, visible cargo and a diversion arrow.
65. Warehouse Roof Collapse — collapsed roof, buried pallets and scattered debris.
66. Cargo Spill at Depot — toppled containers and goods scattered across the loading area.
67. Fuel Tanker Leak — leaking tanker, dark liquid spill and safety perimeter.
68. Medical Supply Shortage — empty clinic shelves, delivery van and medical cross.
69. Grocery Stockout — bare market stalls, restock boxes and waiting shoppers.
70. Rail Freight Derailment — tilted wagons, damaged rail and scattered cargo.

The previews keep the city's current time of day and weather, so they never turn a daylight city into a dark storm night. Selecting a preview leaves the camera **exactly where it was in the normal map** — no auto-focus or zoom jump. The incident simply appears at its real city location. Choosing **Preview incident** again restores the normal view. All previews are synthetic in-memory states and never change the shared community challenge.

On **QA installs only**, exiting a preview persists that incident into the live town as a real target with its own mission, so you can inspect it, dispatch crews and repair it even when it is not one of today's ten incidents. Only one untouched QA target is kept at a time (a new pin replaces the previous one); targets you have actually worked on stay. **Clear QA target** removes an untouched one, and **QA reset** clears them all. Production installs always show exactly today's ten incidents when the preview is closed.

The visuals are layered rather than icon-based: fires have flame cores, embers, heat haze, flickering light, smoke plumes, soot, glowing windows, hazard perimeters, cones and responding fire engines; water incidents have depth gradients, foam, ripples, flow streaks and wet building edges; structural incidents have branching cracks, dust and debris. Effects are deliberately exaggerated so incidents stay readable from a city-wide view, and every active incident carries a floating label showing **what is happening and where** (title, district and tile). Incidents that sit at map edges or behind buildings — bridge pier scour, storm drain blockage, basement flooding, transit tunnel seepage and warehouse fire — use an even larger on-world footprint plus a tall pulsing beacon so they stay noticeable from anywhere in the 3D city.

## Incident audio and voice system

- A data-driven registry in `src/shared/audio.ts` covers **all 70 incidents** with a unique sound recipe and a unique hazard phrase.
- Soundscapes are **original and generated at runtime** with Web Audio: fire crackle, water rush, sprays, drips, sparks, explosions, sirens, radio chatter, alarms, machinery, pumps, collapse rumbles, thunder, wind, rain, hail, crowds, evacuation, engines, glass, steam and beacons. No downloaded assets, licences or network fetches are required inside Devvit.
- When an incident appears, the dispatcher reads its full announcement: name, district, what is happening and what is needed. Each later step (dispatch, arrival, work, containment, resolution, failure) plays one shared line. Lines play one at a time, like a radio channel. **Captions show every line** with the live grid square and severity, even when the voice is muted.
- Events are synchronized to authoritative state: activation, escalation, dispatch, vehicle arrival, work, containment, resolution and failure. Audio is stopped on resolution/failure so nothing keeps playing after a crisis ends.
- Spatial attenuation makes the selected incident the loudest point; distant incidents are quieter. Concurrent layers are capped to prevent chaotic overlap.
- The **Audio** control in the map caption opens independent volume sliders for **ambient, effects, voice and music**, plus voice and caption toggles. Global mute remains in the top bar.
- Audio only starts after a user gesture, as required by browser autoplay rules, and pauses when the document is hidden.
- Real audio assets are bundled: 70 distinct ambient beds, 23 recorded effect assets 70 incident announcements and 8 shared step lines. See `AUDIO_ASSETS.md` for sources, licences and how to re-record the voice.

## QA unlimited-action mode

For playtesting, installations whose trusted server-side scope is `sub:civic_shift_dev` (or a local install) get **unlimited actions**: no 3-AP daily budget, no one-dispatch/one-vote-per-day quota, no once-per-day role tool, no mission-stage order for work/repair (a crew must still be on scene: fixes always come from responders who arrived), and resource pools clamped at zero instead of blocking an action. The HUD shows `AP ∞` and a `QA · unlimited` pill. Duplicate *idempotency keys* are still rejected, so a double-click cannot accidentally submit the same action twice. Add another test scope to `QA_SCOPES` in `src/shared/testing.ts` if needed. Production installations keep the original daily fairness rules.

## Focused operations UI

The HUD was consolidated so the city stays the product:

- The fleet inspector shows grouped readiness (`Rescue · 3 ready ×3`) instead of ten individual rows.
- Mission cards use one compact metadata line.
- Advanced doctrine/effort/role controls start collapsed and reset when the selected mission changes.
- Secondary camera/perf/wide-map controls live behind a single **View options** button.
- **Focus city** hides the side panels and status clutter, leaving the map and the one guided action. **Exit focus** restores everything; no gameplay state is lost.
- Both city views are rotatable. In 2D, drag the map or use the ↺ / ↻ buttons; in 3D, left-drag rotates continuously and the ↺ / ↻ buttons rotate 45° while refitting the city. Focusing an incident or district preserves the chosen angle — only **Reset view** returns home.

## Premium visual pass

The SVG city has a reusable detail layer system (`src/client/components/CityDetails.tsx`): sidewalks, lane markings, turning arrows, drainage grates, bus lanes, crossings, stop lines, road barriers and bus shelters along real road geometry; deterministic tree families with wind sway, grass tufts, drifting leaves, street planters, park furniture and rooftop gardens; riverbanks, reeds, rocks and reflections; kind-specific building architecture; rising smoke puffs that drift with the wind; night headlights, turn indicators and exhaust puffs; time-varying sun shadows and dim park lighting; and distinct fire/flood/power incident visuals.

Moving entities (buildings, traffic, citizens and authoritative units) are now interleaved in isometric depth order instead of always painting on top of buildings. Visual level of detail follows the actual camera zoom as well as the device tier. Static detail layers are memoized so the animation clock does not rebuild them.

Audio is opt-in and synthesized: event cues plus eight independent city voices — traffic, crowd murmur, distant sirens, crackling radio, rain, water, wind and birds. Each voice is synthesized from deterministic noise or oscillators and mixed from the same derived weather, time, river and unresolved-incident state as the renderer. Default volume is raised so the city is clearly audible; the mute button cycles mute → medium → loud. It never autoplays; the audio context is armed on the player's first click or key press anywhere in the post (not just the mute button), resumes when the tab becomes visible again, and mutes with the existing toggle.

## Expanded city world

The original 7×7 prototype grid has been replaced by a deterministic 20×20 city (`src/shared/city.ts`) with **10 districts**, **~150 uniquely identified buildings**, a connected road/bridge network, a river with three crossings, parks, water and transport infrastructure. Buildings carry population, health, importance and vulnerability data. Renderers use instanced geometry for ordinary buildings and detailed meshes only for landmarks, keeping draw calls low.

District chips on the mission board focus the camera; the city inspector shows real building data. Players can **survey** a structure, **evacuate residents**, and advance construction through planning → preparation → work-started → construction → inspection → completed with kit-funded repairs. Road segments are selectable and can be **closed, reopened or repaired**; A* routing (`src/shared/routing.ts`) respects closures. A lightweight civilian model tracks district population, at-risk residents and evacuations, with instanced pedestrian activity in the 3D city. Each mission inherits a unique objective chain from its district, and objectives complete through real actions.

## Why this is a Reddit game

- The town belongs to the subreddit installation. Separate installations never share state.
- Player identity comes only from trusted Devvit server context — never from the browser.
- The shared resource pool creates real scarcity: your dispatches compete with everyone else's choices.
- The community directive vote has a mechanical effect (+2 effective units for matching incidents), so discussion in comments has something real to argue about.
- Comments are a discussion layer only; the game never parses comment text as commands and never rewards comment spam.

## Core gameplay loop

1. Open today's Interactive Post. The inline first screen already shows the crisis and community status.
2. Read the briefing and inspect the isometric city. Every incident shows severity, required resource and committed units.
3. Select an incident and dispatch the matching resource. The resource comes from the shared pool.
4. Cast **one community directive vote**. The winning directive changes resolution.
5. When the UTC day rolls over, the cycle resolves once. See stabilized / contained / unresolved outcomes, cause-and-effect chains, city metric changes and tomorrow's challenge.
6. Return tomorrow. Streaks, contribution history, achievements and standings are server-owned.

A session is designed to take about two minutes.

## Resources and incidents

| Resource | Purpose |
| --- | --- |
| Response Team | Rescue, evacuation, medical support |
| Repair Kit | Bridges, roads, water systems, structures |
| Generator | Hospitals, shelters, communications, critical power |

Each dispatch commits **1–3 units** from the shared pool and chooses an **operating doctrine**:

- **Rescue** — +1 effective on flood, fire, medical and shelter incidents.
- **Fortify** — +1 effective on power, water, infrastructure and weather incidents.
- **Restore** — +1 effective on supply and communications incidents.

You can dispatch as often as your action points allow, but how much you commit and which doctrine you use are real, server-validated decisions. Leftover units remain in the pool for other players.

Every incident declares a resource type, a partial-success threshold and a full-success threshold. Some incidents depend on another being fully stabilized first, granting a +1 route bonus. Storm, rain and heat weather modify specific incident types. There is no free municipal capacity: an incident only stabilizes if responders commit units. Every dispatch path — deploy, rescue, fortify and restore — spends from the shared pool, and incidents nobody engages harden by −1 capacity every 20 minutes (max −3). Engagement stops that clock, so a long shift is never punished for taking time. The shared pool is sized to the day's combined demand, while one responder can spend at most nine units a day (three action points x three effort), so multi-incident days genuinely need several people.

## Daily content

- **Production daily campaign:** every UTC date generates a persisted, deterministic challenge of **exactly 10 different incident types** — one from each of the ten categories in the 70-incident library. Every player on that date receives the same ten incidents.
- The challenge is versioned and seeded from the date (`civic-shift:daily:v1:<cycleId>`). Refreshing or redeploying cannot change today's set; the next UTC date receives a different valid set. All ten IDs come from the 70-item library.
- Every incident now has its own objective chain stored beside its visual spec, so a warehouse fire, bridge crack and shelter overflow no longer share the same generic steps.
- Incidents 31–70 have fully authored bespoke visuals in both renderers; the shared recipe system remains only as a fallback for unknown future incident IDs.
- A server-authoritative **shift timer** starts on a player's first action and appears in the HUD alongside a UTC reset countdown. Incident missions carry per-incident target response windows and status.
- The **daily leaderboard** ranks players by server-calculated score at rollover, with deterministic tie-breaks on incidents resolved and response time. The HUD shows your live daily score and rank; Standings shows the top ten with resolved counts and response times.
- Curated seven-day teaching arc: First Response → Broken Crossing → Hospital at Night → Water Warning → Wind and Wires → Flooded Market → Shelter Overflow.
- Twenty-three hand-authored scenarios and 70 unique incident types, with varied resources, categories, dependencies, weather and map locations.
- Cycle IDs are UTC dates (`YYYY-MM-DD`) derived from server time. Scenario choice after day seven uses a deterministic FNV-1a hash of the cycle ID with consecutive-duplicate avoidance.
- Every scenario is validated (map coordinates, resource types, thresholds, acyclic dependencies) before it can be selected; a validated fallback exists.
- Daily resolution runs at `00:05 UTC` via the Devvit scheduler. Reads also lazily resolve expired cycles using the **same pure engine**, so a delayed or repeated cron delivery cannot double-apply outcomes. The resolved cycle retains its report; the next playable cycle is opened lazily on the following server read.

## Architecture

```
src/shared/     Pure domain: types, constants, scenarios, daily selection,
                engine, scoring, validation, isometric projection, API DTOs
src/server/     Hono endpoints, trusted context adapter, Redis repository,
                in-memory repository for tests, service layer
src/client/     React 19 SPA, isometric SVG renderer, CSS design tokens,
                inline splash entry and expanded game entry
```

Key files:

- `src/shared/engine.ts` — dispatch validation, resource accounting, deterministic consequence engine, idempotent resolution.
- `src/shared/scenarios.ts` — the 23-scenario curated library with 70 unique incidents.
- `src/shared/daily.ts` — deterministic daily selection and UTC cycle handling.
- `src/server/redis-repository.ts` — WATCH/MULTI/EXEC compare-and-swap persistence.
- `src/server/service.ts` — authoritative service used by both HTTP routes and tests.
- `src/client/components/IsoMap.tsx` — data-driven isometric SVG city.
- `devvit.json` — verified Devvit Web configuration (post entrypoints, Redis, cron, menu, trigger).

The city renderer is generated from authoritative game state: incident markers, committed-unit counters, severity colors, damage/route overlays and weather all derive from the server view. No decorative layer intercepts map clicks; incident markers are keyboard-accessible and the incident list provides an equivalent selection path.

## Persistence and security

- One authoritative town JSON blob per installation, plus a player hash and a leaderboard sorted set.
- All mutations use a Redis `WATCH` / `MULTI` / `EXEC` transaction with a version check and bounded retry. Two players racing for the final unit cannot both spend it.
- Idempotency keys are recorded inside the same transaction. Replays return `DUPLICATE_ACTION`.
- Repeat dispatches and vote changes are allowed; action points and shared resources are the server-enforced budget.
- Runtime validation of every persisted object and every client payload; malformed data falls back safely instead of crashing.
- Scores, streaks, resources, community totals and leaderboard ranking are all server-authoritative. Client timestamps are ignored.
- Post data is limited to non-sensitive metadata; secrets are never placed in the client bundle.

## Development commands

Verified in this repository with Node v26.7.0 and npm 11.19.0:

```bash
npm install
npm run typecheck     # tsc --build
npm run lint          # eslint src
npm run test:run      # vitest run
npm run build         # vite build (client + CJS server)
```

Devvit commands (require a logged-in Reddit developer account):

```bash
npm run login
npm run dev           # devvit playtest — needs a test subreddit
npm run deploy        # typecheck + lint + tests + devvit upload
```

`devvit.json` configures a moderator menu item **Start today's Civic Shift** that creates the daily Interactive Post in the current subreddit. The post uses the inline `default` entrypoint (compact live briefing) and the `game` entrypoint (full playable view).

## Testing

- 122 automated tests across 13 files: isometric projection, scenario validation, daily selection, dispatch/directive validation, A* routing, mission operations and action-point budgets, deterministic resolution, scoring/streaks, balance simulations at 1/3/10/25/100 participants, malformed payloads, transactional concurrency, service integration and server-side React rendering of the operations HUD.

The isometric renderer is a living city: time-of-day lighting derived from server time, lit windows at night, animated beacons, smoke, water ripples, moving traffic, weather, hover tooltips, zoom controls, progress arcs and a response-unit animation when a dispatch is accepted. The sidebar includes a UTC shift clock, a live community activity feed and a citywide response meter.
- Run with `npm run test:run`.

## Known limitations

- **Actual Devvit playtest/upload was not executed here** because no Reddit developer credentials or test subreddit were available. `devvit playtest` was attempted but requires interactive login. All code-level verification passed; platform testing remains a manual step.
- The installed Devvit 0.15.6 SDK does not accept the documented `splash` option on `submitCustomPost`; the post is created with the inline `default` entrypoint instead. The gameplay experience is unchanged.
- Redis writes can fail when an installation hits storage quota; reads remain available and errors are returned as structured messages.
- Logged-out visitors can browse and understand the game but cannot commit actions (by design, to prevent untrusted contributions).
- Audio feedback is included (mute toggle in the top bar); visual accessibility is also supported.

## Demo and submission

A judge-friendly demo is the live Interactive Post created from the moderator menu. The inline first screen shows today's crisis and contributor count; one tap opens the full game with incidents already selectable. No fabricated players, fake leaderboard entries or staged participation are used.

Manual steps remaining before submission: log in with the Devvit CLI, install the app in the hackathon test subreddit, create the demo post from the subreddit menu, capture real screenshots/video from that post, and verify the app listing and Devpost fields.

## License and assets

All game artwork is original inline SVG authored for this project. No external images, fonts or audio assets are bundled. Project code is provided under BSD-3-Clause.
