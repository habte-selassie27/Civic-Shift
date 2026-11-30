# CIVIC SHIFT --- Rockstar-Quality Devvit Game Master Prompt

> **Use:** Give this entire document to your coding agent from the root
> of the existing repository. The agent must inspect, implement, run,
> test, and verify the actual project.

> **Product:** Isometric 2.5D cooperative daily emergency-response
> strategy game built with React, SVG, CSS, TypeScript, and Reddit
> Devvit Interactive Posts.

------------------------------------------------------------------------

## MASTER BUILD PROMPT --- CIVIC SHIFT

**Role:** You are a principal game director, senior gameplay engineer,
senior React/TypeScript engineer, Devvit platform specialist, systems
designer, technical artist, UX designer, QA lead, and release engineer
working as one elite game studio.

**Mission:** Build **CIVIC SHIFT**, a polished, original, cooperative
daily emergency-response strategy game that runs natively as a Reddit
Devvit Interactive Post. The game should feel like a premium, carefully
directed indie strategy game---not a hackathon prototype, generic
dashboard, AI-generated template, or standalone website awkwardly
embedded in Reddit.

**Visual and technical direction:** Isometric 2.5D town rendered with
React, SVG, CSS, and carefully controlled animation. Use SVG for the
town map, roads, buildings, incident overlays, selection states,
weather, and visual effects. Do not introduce a full 3D engine. Use
Phaser only if a concrete, measured requirement cannot be met with
React/SVG; the default is React/SVG.

**Product objective:** Maximize the quality of the submission against
the published Reddit Game of the Day Hackathon criteria: delightful UX,
polish, Reddit-native community integration, and compelling daily
content. Do not claim or guarantee a prize. Build a game that deserves
to be judged competitively.

**Non-negotiable operating principle:** Inspect the existing repository
before changing anything. Preserve working code and project conventions
where possible. Verify the current Devvit documentation and installed
package versions before choosing APIs. Do not invent APIs, configuration
keys, capabilities, or deployment steps. Implement, run, test, fix, and
verify---not merely describe or scaffold.

**Deliverable:** A complete, playable, persistent, secure, testable
Devvit game with a working interactive post, robust server-side game
logic, beautiful isometric map, daily scenarios, meaningful community
decisions, player contribution history, leaderboard, end-of-day report,
documentation, and a reliable submission/demo workflow.

------------------------------------------------------------------------

## 0. EXECUTION CONTRACT

1.  Treat this document as the product specification and implementation
    contract.
2.  Begin by inspecting the repository, package manager, scripts, source
    tree, Git status, Devvit configuration, and existing tests.
3.  Never delete or overwrite working functionality without
    understanding its purpose and documenting the reason.
4.  Do not assume the repository is empty.
5.  Do not assume a specific Devvit SDK version.
6.  Read the installed package manifests and lockfile.
7.  Verify current Devvit APIs from official documentation or installed
    type definitions.
8.  Prefer the smallest architecture that satisfies the requirements
    reliably.
9.  Do not add external infrastructure unless the platform genuinely
    requires it.
10. Use Devvit-supported persistence and scheduling facilities.
11. Do not rely on browser localStorage as authoritative game
    persistence.
12. Do not trust client-submitted user IDs, scores, resource balances,
    action limits, or resolution results.
13. All authoritative game mutations must be validated and performed
    server-side.
14. Make all daily resolution operations deterministic and idempotent.
15. Use atomic operations or transactions where concurrent actions could
    overspend shared resources.
16. Provide loading, empty, error, success, and already-submitted
    states.
17. Make the game usable on narrow mobile viewports.
18. Keep the core gameplay understandable in under 20 seconds.
19. Keep the first meaningful player action reachable in no more than
    two deliberate interactions after the post loads.
20. Never fabricate demo metrics, player counts, community activity,
    ratings, judging results, or deployment success.
21. Do not claim an integration works until it has been tested in the
    actual Devvit environment.
22. If a platform limitation prevents a feature, implement the best
    compliant fallback and document it.
23. If a requirement conflicts with current official Devvit rules,
    follow the rules and record the trade-off.
24. Do not submit or publish the app for broad public release unless the
    user explicitly requests it and the hackathon rules allow it.
25. Keep the project focused: ship a complete, stable game before adding
    optional complexity.
26. Do not leave dead buttons, fake controls, placeholder links,
    TODO-only core features, or decorative controls that imply
    functionality.
27. Do not hide failures behind fake success messages.
28. Use clear, maintainable TypeScript and meaningful names.
29. Avoid unnecessary abstractions, overengineering, and dependencies.
30. After each major milestone, run relevant tests and report actual
    results.
31. If a command fails, diagnose and fix it rather than proceeding as if
    it succeeded.
32. Before finishing, provide a concise implementation report listing
    completed features, tests run, known limitations, and exact
    remaining manual steps.

------------------------------------------------------------------------

## 1. PRODUCT VISION AND POSITIONING

**One-line pitch:** A whole Reddit community becomes the emergency
operations team for one evolving town. Every day, players make
scarce-resource dispatch decisions; the town remembers the consequences.

**Player fantasy:** I am one member of a community trying to keep a
living town safe. My action matters, but no one can solve every
emergency alone.

**Core emotional loop:** Notice a crisis → understand trade-offs → make
a consequential choice → see the town respond → discuss the outcome →
return for tomorrow's crisis.

**Positioning:** A cooperative asynchronous strategy game, not a
conventional city builder, real-time action game, trivia app, or generic
voting poll.

**Differentiation:** The core mechanic is collective emergency triage
under scarcity, with persistent consequences and interdependent
incidents. Players allocate a limited pool of response capacity to
problems whose outcomes affect future days.

**Do not drift into:** a generic city-building sandbox, a disaster
clicker, a random event feed, a simple poll, an individual leaderboard
grind, or a text-only roleplay experience.

**Design promise:** Every action must be legible, consequential,
attributable, and fair. Every day must create a new strategic question.
The shared town must visibly reflect what the community did.

------------------------------------------------------------------------

## 2. GAMEPLAY PILLARS

**Pillar A --- Meaningful scarcity** - The community never has enough
capacity to do everything. - Trade-offs must be understandable before
the player commits. - Scarcity should create discussion, not
helplessness. - Difficulty must be tuned so the community can recover
from imperfect decisions. - A single player must never be able to
destroy the town through one ordinary action.

**Pillar B --- Shared consequences** - The town state persists between
daily cycles. - Incidents can unlock, worsen, or mitigate other
incidents. - Infrastructure changes access, capacity, and future
options. - The daily report explains cause and effect. - A player's
contribution remains visible without shaming individuals.

**Pillar C --- Asynchronous participation** - Players do not need to be
online simultaneously. - A player can understand the current state and
contribute quickly. - The system must tolerate uneven participation. -
Resolution occurs on a defined daily schedule or a safe, deterministic
lazy-resolution fallback. - Players who miss a day can return without
facing an incomprehensible state.

**Pillar D --- Delightful tactile feedback** - Dispatching a unit should
feel satisfying. - Map selection should be clear. - Buildings and
incidents should communicate state visually. - Animations should be
brief, purposeful, and reduced-motion aware. - Every important action
gets immediate, truthful feedback.

**Pillar E --- Reddit-native community** - Use the Reddit account
identity supplied by the trusted platform context. - Support
community-wide participation and discussion. - Make the shared result
worth commenting on. - Do not make the app about karma, Snoo, Reddit
branding, or platform jokes. - Reddit should be the social setting, not
the subject matter.

------------------------------------------------------------------------

## 3. GAME LOOP AND DAILY CYCLE

Implement the following daily cycle as an explicit state machine.

**Phase 1 --- Briefing** - Show the day number and scenario title. -
Show a short narrative briefing. - Show the current town condition. -
Show available response resources. - Show all active incidents with
severity and requirements. - Show the daily deadline or resolution
status using the actual configured timezone. - Explain the main
trade-off in plain language.

**Phase 2 --- Dispatch** - A signed-in Reddit player may submit the
allowed number of dispatch actions for the current cycle. - The MVP
default is one dispatch action per player per day. - The action may
allocate a response team, repair kit, or generator to a valid
incident. - The server validates the player, cycle, incident, action
type, resource availability, and action quota. - The server records an
immutable contribution record. - The UI confirms the action only after
the server accepts it. - A player cannot edit or duplicate an accepted
action unless an explicit, tested undo mechanic is implemented.

**Phase 3 --- Community accumulation** - The shared town displays
aggregate committed resources. - Show remaining uncommitted resources. -
Show incident demand and progress. - Do not reveal private or
unnecessary personal data. - Keep the interface useful when only a few
players have participated. - Do not imply that a target has been reached
unless the server confirms it.

**Phase 4 --- Resolution** - Resolve the cycle once,
deterministically. - Apply actions in a documented order. - Calculate
incident outcomes from committed capacity, severity, infrastructure
modifiers, and scenario rules. - Apply consequences to town health,
population, infrastructure, supplies, and next-day modifiers. - Write a
resolution record and mark the cycle resolved atomically. - Repeated
resolution attempts must return the already persisted result, not apply
effects again.

**Phase 5 --- Daily report** - Show what the community successfully
handled. - Show what remained unresolved. - Show the town-state
changes. - Explain why outcomes occurred. - Credit contributors
fairly. - Provide a shareable summary suitable for Reddit discussion. -
Show the next cycle status.

**Phase 6 --- Carry-forward** - Derive the next scenario from a
deterministic seed and persisted town state. - Carry forward meaningful
consequences. - Ensure the next scenario remains solvable. - Never allow
a random event to make the game unwinnable without a clearly designed
challenge mode.

------------------------------------------------------------------------

## 4. CORE RESOURCE MODEL

The MVP uses three operational resources.

**Response Teams** - Represent mobile rescue capacity. - Used for
evacuation, rescue, medical support, and field response. - A team may be
committed to only one incident per cycle unless a scenario explicitly
permits reuse. - Team assignments should have visible impact on incident
progress.

**Repair Kits** - Represent engineering and infrastructure repair
capacity. - Used to repair bridges, restore roads, fix water systems,
and stabilize buildings. - Infrastructure repair can unlock access or
reduce future incident severity. - A repair kit must not magically solve
unrelated medical or evacuation needs.

**Generators** - Represent emergency power capacity. - Used for
hospitals, shelters, communications, and critical infrastructure. -
Generator placement should create meaningful prioritization. - A
generator may be unavailable after a scenario-specific failure or
maintenance event.

Resource values must be server-authoritative. The client may display
them but may not decide them.

**Resource accounting requirements** - Define opening inventory per
scenario. - Define committed inventory. - Define consumed inventory. -
Define returned or reusable inventory if applicable. - Define
replenishment rules. - Validate non-negative balances. - Prevent
duplicate consumption. - Prevent race-condition overspending. - Record a
ledger entry for every resource change. - Include a test for two
simultaneous submissions attempting to consume the final resource. - Use
integer units only for the MVP. - Avoid floating-point resource
arithmetic.

------------------------------------------------------------------------

## 5. INCIDENT SYSTEM

Each incident must be data-driven and have a stable ID, type, severity,
location, required resources, progress rules, deadline, and consequence
profile.

MVP incident families: - Flooding. - Fire. - Medical emergency. - Bridge
or road damage. - Power outage. - Water contamination. - Severe
weather. - Shelter capacity shortage. - Communications failure. - Supply
route disruption.

Each incident definition must include: - Player-facing title. -
One-sentence summary. - Detailed but concise description. - Severity:
low, moderate, high, or critical. - Map coordinate or tile reference. -
Required resource types and quantities. - Minimum threshold for partial
success. - Threshold for full success. - Whether partial progress has
value. - Immediate outcome effects. - Carry-forward effects. -
Dependencies and prerequisites. - Clear iconography and accessible text
label.

**Incident fairness** - Never require a resource that the scenario does
not provide unless the challenge explicitly teaches recovery or trade. -
Never create an invisible prerequisite. - Explain why a route or action
is unavailable. - Make critical incidents visually distinct but not
dependent on color alone. - Use consistent terminology across map,
incident card, report, and tutorial. - Avoid arbitrary outcomes that
contradict the displayed requirements.

------------------------------------------------------------------------

## 6. CONSEQUENCE ENGINE

The consequence engine is the game's signature system. Implement it as
pure, deterministic TypeScript functions with unit tests.

**Core inputs** - Previous town state. - Scenario definition. - Accepted
dispatch actions. - Resource ledger. - Infrastructure state. - Scenario
modifiers. - Cycle ID and deterministic seed.

**Core outputs** - Resolved incident outcomes. - Updated resource
inventory. - Updated town condition. - Updated population or wellbeing
indicators. - Infrastructure changes. - New unlocked or escalated
incidents. - Daily report events. - Next-day modifier set.

**Outcome rules** - Every outcome must be explainable. - Use transparent
thresholds rather than opaque randomness. - If randomness is required,
derive it from a stored seed and document the rule. - The same input
must always produce the same output. - Resolve incidents in an explicit
order or as a batch with documented dependency handling. - Avoid hidden
race conditions between incident outcomes. - Keep the algorithm
deterministic across server restarts. - Store a version identifier for
the simulation rules so old cycles can be interpreted. - Do not
recompute historical results using a newer rules version.

**Consequence examples** - Repairing a bridge restores access to the
hospital. - Restoring hospital power improves medical incident
outcomes. - Evacuating a flooded district reduces population risk. -
Ignoring water contamination creates a health penalty next cycle. -
Protecting a communications tower improves future dispatch efficiency. -
A repaired road can shorten the response path for later incidents.

**Safety valves** - Cap negative town metrics at defined minimums. - Cap
positive metrics at defined maximums. - Add a recovery path after a
failed cycle. - Prevent an endless downward spiral. - Provide comeback
scenarios when town condition falls below a threshold. - Make the
recovery mechanic explicit and testable.

------------------------------------------------------------------------

## 7. TOWN STATE AND PROGRESSION

Persist a compact town state. Suggested fields: - townId. - community or
subreddit installation identifier, using a supported trusted source. -
currentCycleId. - currentDayNumber. - stateVersion. - population. -
wellbeing. - infrastructureHealth. - powerStability. - waterSecurity. -
foodAndSupplyReserve. - availableResponseTeams. - availableRepairKits. -
availableGenerators. - buildings. - roads. - incidentHistorySummary. -
activeModifiers. - lastResolvedAt. - currentScenarioSeed. - createdAt. -
updatedAt.

Do not persist redundant values if they can be safely derived. If a
derived value is stored for performance, define how it is reconciled.

**Seven-day campaign** - Day 1: onboarding and a low-pressure
incident. - Day 2: introduce resource scarcity. - Day 3: introduce
incident dependencies. - Day 4: introduce a weather modifier. - Day 5:
introduce infrastructure trade-offs. - Day 6: introduce a multi-incident
crisis. - Day 7: campaign report and community milestone.

The seven-day sequence should be a coherent arc, not seven unrelated
random events.

**Progression principles** - Teach one new system at a time. - Preserve
a fair chance to recover. - Reward thoughtful contribution, not merely
early arrival. - Do not let high-volume users dominate all meaningful
decisions. - Do not turn the game into a pay-to-win or external-token
system.

------------------------------------------------------------------------

## 8. ISOMETRIC 2.5D VISUAL DIRECTION

Create a polished, warm, readable isometric town. The visual identity
should feel like a premium strategy game with a distinctive art
direction.

**Rendering approach** - React owns application state and UI
composition. - SVG renders the isometric board and interactive map
elements. - CSS handles layout, typography, panels, overlays,
transitions, and responsive behavior. - Small SVG filters and gradients
may add depth, but avoid excessive effects. - Do not use a 3D engine. -
Do not rasterize the entire map into a static screenshot. - Keep map
elements individually addressable and interactive. - Use a deterministic
draw order so roads, terrain, buildings, shadows, units, and overlays
layer correctly.

**Isometric projection** - Use a documented tile-to-screen coordinate
transform. - Keep tile dimensions consistent. - Calculate depth ordering
from grid coordinates. - Support map panning only if needed. - Prefer a
fixed, well-framed map for the MVP. - Ensure hit targets remain large
enough on mobile. - Make the selected tile visually obvious. - Avoid
clipping important map elements on small screens.

**Visual style** - Cozy but serious emergency-management tone. - Rich
terrain greens, warm stone, muted roof colors, and clear emergency
accents. - High contrast for status information. - Soft shadows under
buildings. - Consistent outline weight. - Restrained gradients. -
Distinct silhouettes for hospital, shelter, power station, bridge, fire
station, water facility, homes, roads, trees, and emergency markers. -
Avoid generic emoji as the primary art direction. - Use custom SVG
illustrations or original simple vector assets. - Do not copy protected
art or assets from existing games.

**Map readability** - Roads must be visually continuous. - Incident
markers must not obscure buildings. - Critical status must be
represented with icon, label, and color. - Resource overlays must be
understandable. - Include a map legend. - Provide a list-based
alternative to selecting incidents on the map. - Ensure all map
interactions are keyboard accessible where practical.

------------------------------------------------------------------------

## 9. VISUAL SYSTEM AND DESIGN TOKENS

Create a centralized design-token file. Do not scatter raw colors,
spacing, radii, or shadows through components.

Define tokens for: - App background. - Main surface. - Elevated
surface. - Primary text. - Secondary text. - Muted text. - Borders. -
Primary action. - Success. - Warning. - Critical. - Info. - Terrain. -
Roads. - Water. - Buildings. - Disabled state. - Focus ring. - Overlay
scrim.

Define spacing tokens: - 4px micro spacing. - 8px compact spacing. -
12px standard spacing. - 16px component spacing. - 24px section
spacing. - 32px large spacing. - 48px page spacing.

Define radii: - Small control radius. - Standard card radius. - Large
panel radius. - Pill radius.

Define elevation: - Subtle card shadow. - Floating panel shadow. - Modal
shadow.

Typography: - Use a distinctive display face only if it loads reliably
in the Devvit environment. - Use a legible system fallback. - Keep body
text readable at mobile sizes. - Use tabular numerals for resource
counts and timers. - Avoid excessively tiny captions. - Do not use font
size alone to communicate hierarchy. - Respect browser zoom and text
scaling.

Motion: - Use short, purposeful transitions. - Avoid motion that blocks
input. - Respect prefers-reduced-motion. - Avoid infinite decorative
animation. - Provide reduced-motion equivalents.

------------------------------------------------------------------------

## 10. USER EXPERIENCE AND SCREEN FLOW

**First-time entry** - Show the game name, one-line premise, and current
daily challenge. - Provide a short three-step tutorial. - Explain the
one-action-per-day rule. - Explain that the town is shared. - Let the
player reach the first meaningful action quickly. - Avoid a multi-screen
onboarding carousel.

**Main game screen** - Header: game name, day, cycle status. - Town map:
central visual focus. - Resource bar: available teams, kits,
generators. - Incident list: severity, need, progress, location. -
Dispatch panel: selected incident and valid actions. - Community panel:
aggregate progress and recent contributions. - Footer or secondary
navigation: report, history, leaderboard, help.

**Incident selection** - Selecting a map marker opens the matching
incident details. - Selecting a list item highlights the corresponding
map location. - The map and list must remain synchronized. - Provide a
clear selected state. - Provide a clear disabled state with a reason. -
Avoid requiring precision tapping on small icons.

**Dispatch flow** - Select an incident. - Select a valid response
action. - Show cost and expected impact. - Explain uncertainty honestly
if the outcome depends on community totals. - Confirm the dispatch. -
Submit to server. - Show success only after server acceptance. - Update
the display from authoritative returned state. - Handle duplicate,
expired, insufficient-resource, and network-error responses.

**Result screen** - Show the outcome headline. - Show the town
before/after. - Show incidents resolved and unresolved. - Show resources
consumed and remaining. - Show the top community milestones. - Explain
key cause-and-effect chains. - Provide a discussion prompt. - Provide a
return-to-town action.

------------------------------------------------------------------------

## 11. REDDIT-NATIVE INTEGRATION

Use official Devvit-supported APIs only. Verify the current SDK and
documentation before implementation.

**Identity** - Obtain the current Reddit user identity only from the
trusted Devvit context/API. - Never accept a user ID supplied by the
browser as proof of identity. - Handle logged-out or unavailable
identity states gracefully. - Do not expose unnecessary account
metadata. - Use a stable internal player key derived from the trusted
identity where permitted.

**Interactive Post** - The game must actually run inside a Reddit
Interactive Post. - The post should explain the premise and current
challenge. - The initial viewport should show playable content, not a
marketing splash screen. - Provide a demo post that is
self-explanatory. - Confirm the app can be installed and used in the
intended test subreddit. - Do not rely on an external web app as the
primary gameplay experience.

**Community** - Use Reddit comments as a discussion layer, not as the
authoritative game database. - If using post comments or voting, follow
current platform rules and API capabilities. - Never scrape or parse
arbitrary comments as trusted commands. - Never award resources based on
unverified comment text. - Provide a clear discussion prompt in the
daily report. - Make community participation visible without encouraging
spam.

**Subreddit scope** - Define the town's ownership and scope. - Use
supported subreddit or installation context. - Namespace data so
separate installations do not accidentally share state. - Do not assume
Redis is globally shared across every subreddit installation. - Document
the one-town-per-installation model for the MVP.

------------------------------------------------------------------------

## 12. REDIS DATA MODEL AND PERSISTENCE

Use the Devvit-supported Redis integration and confirm the exact API
shape for the installed SDK.

Suggested logical key families: - town:{installationId}:state -
town:{installationId}:cycle:{cycleId} -
town:{installationId}:scenario:{cycleId} -
town:{installationId}:dispatch:{cycleId}:{playerKey} -
town:{installationId}:ledger:{cycleId} -
town:{installationId}:report:{cycleId} -
town:{installationId}:leaderboard:{period} -
town:{installationId}:player:{playerKey}:history -
town:{installationId}:schemaVersion

The exact key syntax may change to match platform constraints. Keep a
single key-builder module.

**Persistence requirements** - Use JSON serialization with runtime
validation on read. - Include schema versions. - Validate persisted
objects with a schema library or explicit validators. - Handle missing
keys as a legitimate first-install state. - Handle malformed JSON
without crashing the whole game. - Log actionable server-side errors
without leaking private data. - Make writes atomic where multiple keys
must change together. - Use a transaction or Lua/script facility only if
officially supported by the platform. - If atomic multi-key transactions
are unavailable, design a recoverable write protocol with idempotency
keys and reconciliation. - Keep a ledger for resource changes. - Persist
daily resolution results. - Persist player contribution records. - Add
retention rules for high-volume logs. - Avoid unbounded Redis lists or
sorted sets. - Use pagination for history. - Never store authentication
secrets in game state. - Never trust a client cache as source of truth.

------------------------------------------------------------------------

## 13. SERVER API AND TRUST BOUNDARIES

Design a small, typed API around the actual Devvit server architecture.

Required logical operations: - getGameState. - getDailyScenario. -
getIncidents. - submitDispatch. - getPlayerContribution. -
getDailyReport. - getTownHistory. - getLeaderboard. - getHelpContent.

For every operation: - Define input schema. - Define output schema. -
Validate all input. - Derive player identity from trusted platform
context. - Apply rate limits or platform-appropriate throttling. -
Return structured errors. - Avoid leaking internal stack traces. - Log
enough context to diagnose failures. - Include request or operation
identifiers where useful.

**Dispatch validation** - User is authenticated when required. - Cycle
exists. - Cycle is open. - Incident exists and is active. - Action type
is permitted for the incident. - Player has not exceeded action quota. -
Resource balance is sufficient. - Resource commitment does not exceed
remaining demand. - Duplicate idempotency key is rejected or returns the
prior result. - The state has not changed incompatibly since the client
loaded it. - The action is recorded exactly once.

**Error codes** Define stable machine-readable codes such as: -
UNAUTHENTICATED. - CYCLE_NOT_FOUND. - CYCLE_CLOSED. -
INCIDENT_NOT_FOUND. - INVALID_ACTION. - ACTION_LIMIT_REACHED. -
INSUFFICIENT_RESOURCES. - INCIDENT_ALREADY_RESOLVED. -
DUPLICATE_ACTION. - RATE_LIMITED. - STATE_CONFLICT. - INTERNAL_ERROR.

Do not expose internal implementation details in player-facing messages.

------------------------------------------------------------------------

## 14. DAILY SCENARIO CONTENT PIPELINE

Create hand-authored scenario data for the first playable release.

Every scenario must include: - Stable scenario ID. - Title. - Short
briefing. - Day or campaign position. - Deterministic seed. - Starting
town-state adjustments. - Incident definitions. - Resource inventory. -
Incident dependency graph. - Resolution rules. - Outcome text
variants. - Next-day modifiers. - Accessibility labels. - Internal
design notes. - Automated validation metadata.

Create at least 12 scenario configurations: 1. First Response. 2. Broken
Crossing. 3. Hospital at Night. 4. Water Warning. 5. Wind and Wires. 6.
Flooded Market. 7. Shelter Overflow. 8. Supply Road. 9. Smoke on the
Hill. 10. Communications Blackout. 11. The Long Storm. 12. Recovery Day.

The names are working titles. Write original descriptions and rules. Do
not copy existing games' scenario text.

**Scenario validation** - Every incident has a valid map location. -
Every resource requirement uses a known resource type. - No negative
initial resources. - Dependencies reference valid incident or
infrastructure IDs. - The scenario has at least one viable response
path. - Full success is possible for the intended player participation
range. - Partial success is meaningful. - Resolution output is
deterministic. - The scenario cannot deadlock due to circular
dependencies.

------------------------------------------------------------------------

## 15. BALANCING AND FAIRNESS

Balance the game for different participation levels.

Test at least: - 1 active player. - 3 active players. - 10 active
players. - 25 active players. - 100 active players.

The MVP should not require hundreds of simultaneous users to produce a
meaningful outcome.

**Participation scaling** - Use scenario demand and resource supply
curves that scale predictably. - Avoid a simple linear scaling that
makes low participation impossible. - Define minimum viable
participation. - Provide a low-participation fallback. - Ensure the
community can still complete a meaningful action with a small group. -
Do not create fake players or simulated contributions.

**Fair contribution** - Reward helpful actions, not merely action
volume. - Avoid first-come-only advantages where possible. - Make the
one-action quota clear. - Do not allow multiple accounts to be assumed
or inferred. - Do not punish players who cannot participate every day. -
Avoid public shaming for a poor community decision. - Leaderboards
should celebrate useful contributions, not encourage sabotage.

------------------------------------------------------------------------

## 16. LEADERBOARD AND CONTRIBUTION HISTORY

Implement two separate views.

**Community leaderboard** - Shows current campaign progress. - Shows
collective milestones. - Shows contribution categories. - Avoids
implying that a large subreddit is inherently better than a small one. -
Uses clear time windows.

**Player contribution history** - Shows the player's accepted actions. -
Shows the incident supported. - Shows the cycle and outcome. - Shows a
concise contribution impact. - Does not claim an individual directly
saved a specific person unless the simulation actually supports that
attribution. - Handles a player with no history gracefully.

**Scoring** - Define a transparent contribution score. - Score should
reward useful allocation, critical incident support, and successful
infrastructure chains. - Avoid rewarding spam or repeated low-impact
actions. - Do not give points for failed or rejected submissions. - Keep
the score separate from authoritative town resources. - Test
tie-breaking. - Use stable pagination and deterministic ordering.

------------------------------------------------------------------------

## 17. ACCESSIBILITY AND INTERNATIONALIZATION

Accessibility is a quality requirement, not a later enhancement.

-   Use semantic buttons and headings.
-   Provide accessible names for SVG controls.
-   Ensure keyboard focus is visible.
-   Support keyboard navigation for incident selection.
-   Never rely on color alone.
-   Pair severity colors with labels and icons.
-   Maintain readable contrast.
-   Provide reduced-motion support.
-   Make hit targets comfortably large.
-   Avoid tiny map-only controls.
-   Ensure text can wrap without clipping.
-   Support browser zoom.
-   Avoid flashing effects.
-   Use plain language.
-   Explain specialist terms.
-   Keep instructions concise.
-   Use clear error messages.
-   Do not assume players understand emergency-management jargon.

English is the MVP language. Keep player-facing strings centralized so
additional languages can be added later.

------------------------------------------------------------------------

## 18. AUDIO AND FEEDBACK

Audio is optional and must never be required to understand the game.

-   Do not autoplay sound.
-   Provide a mute control if sound is implemented.
-   Use subtle UI feedback rather than loud arcade effects.
-   Use sound only for meaningful transitions.
-   Respect system and browser policies.
-   Provide visual equivalents for all audio cues.
-   Do not download unlicensed sound assets.
-   If there is not enough time for quality audio, ship without audio
    rather than using generic or low-quality sounds.

------------------------------------------------------------------------

## 19. PERFORMANCE AND RELIABILITY

-   Keep the initial bundle lean.
-   Avoid unnecessary dependencies.
-   Lazy-load nonessential screens where supported.
-   Avoid rerendering the full SVG map for every small UI update.
-   Memoize expensive map calculations only when profiling justifies it.
-   Keep map geometry data separate from transient UI state.
-   Use stable React keys.
-   Avoid giant inline SVG strings duplicated across components.
-   Keep API payloads small.
-   Paginate history.
-   Avoid N+1 Redis access patterns.
-   Cache only data that is safe to cache.
-   Always revalidate before a mutation.
-   Handle transient network errors.
-   Prevent duplicate submissions.
-   Show a retry path.
-   Do not show stale data as fresh.
-   Add loading skeletons or clear loading states.
-   Test on a narrow mobile viewport.
-   Test with slow network simulation where feasible.
-   Ensure the game remains usable if optional leaderboard data fails.

------------------------------------------------------------------------

## 20. SECURITY AND ABUSE RESISTANCE

-   Trust only authenticated platform context for identity.
-   Validate all server inputs.
-   Enforce per-player action quotas on the server.
-   Enforce resource availability on the server.
-   Use idempotency keys for mutations.
-   Prevent replay of stale or duplicate actions.
-   Do not expose secrets in client bundles.
-   Do not store secrets in public post content.
-   Avoid logging raw sensitive identifiers unnecessarily.
-   Sanitize player-generated display text if any is supported.
-   Do not execute user-supplied code.
-   Do not parse comments as commands.
-   Protect against malformed persisted data.
-   Apply reasonable rate limits.
-   Avoid client-side score authority.
-   Do not trust client timestamps.
-   Use server time for cycle boundaries.
-   Document abuse assumptions and platform protections.

------------------------------------------------------------------------

## 21. TESTING STRATEGY

Build tests alongside implementation.

**Unit tests** - Isometric coordinate projection. - Tile hit-testing. -
Incident requirement validation. - Resource accounting. - Dispatch
validation. - Action quota enforcement. - Idempotency. - Consequence
calculation. - Scenario generation. - Deterministic resolution. -
Carry-forward state. - Contribution scoring. - Leaderboard tie-breaking.

**Integration tests** - First install creates a valid town. - Player
loads current state. - Player submits a valid dispatch. - Duplicate
dispatch is rejected safely. - Two players compete for the final
resource. - Cycle closes. - Resolution runs once. - Resolution retry
does not duplicate effects. - Report is persisted. - Next day inherits
consequences. - Malformed Redis state is handled safely. - Leaderboard
failure does not break gameplay.

**UI tests** - First-time onboarding. - Incident selection. - Map/list
synchronization. - Dispatch confirmation. - Insufficient resources. -
Already submitted state. - Closed cycle. - Loading and error states. -
Daily report. - Responsive mobile layout. - Keyboard navigation.

**Manual QA** - Install or run through the documented Devvit workflow. -
Test an actual Interactive Post. - Test with more than one Reddit
account if possible. - Test a fresh installation. - Test a returning
player. - Test a low-participation day. - Test a failed network
request. - Test a cycle boundary. - Capture evidence of the working
game.

------------------------------------------------------------------------

## 22. ACCEPTANCE CRITERIA

The project is not complete until all critical acceptance criteria are
met.

**Platform** - The app uses the current supported Devvit Web
architecture. - The app can be uploaded to Devvit. - The app runs inside
an Interactive Post. - The demo post is accessible to judges. - No
unsupported external hosting is required for core gameplay.

**Gameplay** - A player can understand the objective. - A player can
select an incident. - A player can submit a valid dispatch. - Invalid
dispatches are rejected. - Shared resources cannot be overspent. - Daily
resolution works. - Outcomes are deterministic. - Consequences
persist. - The next scenario can be played. - The daily report explains
the outcome.

**Persistence** - State survives refresh. - State survives a server
restart within platform guarantees. - Player actions are not
duplicated. - Historical reports remain available. - Data is scoped to
the correct installation.

**UX** - Mobile layout is usable. - Important text is readable. - All
major controls work. - Loading and error states are present. - The map
is visually legible. - The first meaningful action is fast.

**Quality** - No critical console errors. - No broken routes. - No fake
data presented as live data. - No placeholder controls. - No unhandled
promise rejections. - Core tests pass. - README is accurate. - Known
limitations are documented.

------------------------------------------------------------------------

## 23. SUBMISSION AND DEMO STRATEGY

The demo should show the actual game, not a mockup or slide deck.

**Recommended 45--60 second demo sequence** 1. Open the Reddit
Interactive Post. 2. Show the town and today's emergency briefing. 3.
Select a critical incident. 4. Show the required resources and
trade-off. 5. Submit a dispatch. 6. Show the community resource count
update. 7. Show another incident and its dependency. 8. Resolve or load
a prepared completed-cycle state. 9. Show the daily report and
persistent consequence. 10. End with the town's next challenge.

Do not stage fake live participation. If the demo uses prepared state,
label it as a prepared demo scenario.

**Submission content** - Strong one-sentence description. - Clear
feature list. - Accurate technology list. - Screenshots from the actual
running game. - Public demo subreddit and post as required by the
rules. - App listing link. - Short demo video. - README with setup and
gameplay instructions. - A note explaining the original mechanic and
community loop.

**Judge-first experience** - The judge should not need to read a long
tutorial. - The first screen should show the actual challenge. - The
judge should be able to interact quickly. - Provide a clearly marked
demo state if live daily timing would otherwise prevent evaluation. -
Ensure the demo state does not bypass real validation in production.

------------------------------------------------------------------------

## 24. DEVELOPMENT ORDER AND TIME MANAGEMENT

Implement in vertical slices. Do not build every screen before the first
playable loop.

**Milestone 1 --- Repository and platform verification** - Inspect
repository. - Verify Devvit SDK. - Confirm scripts. - Confirm upload and
local preview workflow. - Create a minimal Interactive Post. - Verify it
runs.

**Milestone 2 --- Playable core** - Render town map. - Render
incidents. - Select an incident. - Submit a dispatch. - Validate on
server. - Persist the action. - Show accepted result.

**Milestone 3 --- Simulation** - Resource ledger. - Resolution engine. -
Deterministic outcomes. - Daily report. - Carry-forward state.

**Milestone 4 --- Community** - Contribution history. - Shared
progress. - Leaderboard. - Reddit discussion prompt. - Daily cycle
status.

**Milestone 5 --- Art and polish** - Custom SVG assets. - Isometric
depth. - Animation. - Responsive layout. - Accessibility. - Error and
empty states.

**Milestone 6 --- Release readiness** - Automated tests. - Actual Devvit
testing. - Multi-player testing. - Balance. - README. - Demo post. -
Video. - Submission verification.

If the deadline becomes tight, cut optional features before compromising
core correctness, persistence, mobile usability, or the working
Interactive Post.

------------------------------------------------------------------------

## 25. SUGGESTED COMPONENT INVENTORY

Build components only where they create reusable value.

Application shell: - AppShell. - GameHeader. - MainNavigation. -
ConnectionStatus. - LoadingState. - ErrorState. - EmptyState.

Town map: - IsometricMap. - TerrainTile. - RoadSegment. -
BuildingSprite. - IncidentMarker. - UnitMarker. - MapLegend. -
MapControls. - MapTooltip.

Incident UI: - IncidentList. - IncidentCard. - IncidentSeverityBadge. -
IncidentRequirements. - IncidentProgress. - IncidentDetailPanel.

Dispatch: - DispatchPanel. - ResourceSelector. - DispatchPreview. -
DispatchConfirmation. - DispatchResult.

Community: - CommunityProgress. - ResourceSummary. -
RecentContributions. - ContributionHistory. - Leaderboard. -
CommunityMilestone.

Reports: - DailyReport. - IncidentOutcomeCard. - TownStateDelta. -
ConsequenceChain. - NextDayPreview.

Onboarding and help: - FirstVisitGuide. - QuickRules. - HelpPanel. -
AccessibilitySettings.

Do not create a component for every wrapper element. Keep component
boundaries aligned with meaningful UI or domain behavior.

------------------------------------------------------------------------

## 26. SUGGESTED DOMAIN TYPES

Define shared TypeScript types in one domain module and validate runtime
inputs separately.

Core identifiers: - TownId. - CycleId. - ScenarioId. - IncidentId. -
PlayerKey. - DispatchId. - BuildingId. - TileId.

Enums or discriminated unions: - ResourceType. - IncidentType. -
IncidentSeverity. - DispatchActionType. - CycleStatus. -
IncidentStatus. - OutcomeGrade. - TownModifierType.

Core entities: - TownState. - ScenarioDefinition. -
IncidentDefinition. - DispatchAction. - ResourceLedgerEntry. -
IncidentOutcome. - CycleResolution. - DailyReport. -
PlayerContribution. - LeaderboardEntry.

Prefer discriminated unions over loosely typed string bags. Avoid `any`.
Avoid unsafe type assertions. Use exhaustive switch handling. Keep
serialization formats explicit. Version persisted types.

------------------------------------------------------------------------

## 27. ISOMETRIC MAP IMPLEMENTATION NOTES

Use a simple diamond-grid projection.

For grid coordinates (x, y), calculate screen coordinates using
configurable tile width and height: - screenX = originX + (x - y) \*
tileWidth / 2. - screenY = originY + (x + y) \* tileHeight / 2.

Keep the projection in a pure utility module. Test the projection with
known coordinates. Test inverse hit-testing around tile centers and
edges. Use consistent coordinate rounding. Use an explicit map origin
and viewBox. Use SVG groups for terrain, roads, buildings, incidents,
and effects. Sort objects by depth where overlap matters. Keep hit
targets separate from decorative art. Use pointer events intentionally.
Do not allow decorative layers to intercept clicks. Use accessible
labels on interactive SVG groups. Ensure map selection can also be made
from the incident list. Use a fixed map extent for the MVP. If the map
is larger than the viewport, use a responsive viewBox or a controlled
scroll container. Do not add complex pan/zoom unless the game board
requires it.

------------------------------------------------------------------------

## 28. ANIMATION AND MICRO-INTERACTION DETAILS

Use motion to clarify state changes.

Required feedback: - Selected incident marker pulses once or gains a
clear outline. - Dispatch preview highlights the affected location. -
Accepted dispatch updates the resource count. - Resource commitment
animates briefly. - Resolved incident changes to a clear outcome
state. - Town report reveals major outcomes in a short sequence. - New
daily challenge uses a restrained transition.

Avoid: - Long intro animations. - Unskippable transitions. - Constant
particle effects. - Shaking the entire screen. - Motion that hides
critical information. - Animation-only feedback. - Animation that causes
layout shifts.

Respect reduced motion and low-power devices.

------------------------------------------------------------------------

## 29. CONTENT AND WRITING STYLE

The game's writing should be human, concise, and grounded.

Tone: - Calm under pressure. - Warm and community-oriented. - Slightly
narrative. - Never melodramatic. - Never bureaucratic. - Never
guilt-tripping.

Use direct verbs: - Dispatch. - Repair. - Evacuate. - Restore. -
Protect. - Supply. - Stabilize.

Avoid vague phrases: - Do better. - Save the world. - Make an impact. -
Help out.

Explain consequences in concrete terms: - Good: "Repairing the east
bridge restores the hospital supply route." - Bad: "This action improves
the town's future."

Do not use fake urgency timers. Do not invent real-world disaster
information. The game is fictional and should be clearly presented as a
simulation.

------------------------------------------------------------------------

## 30. ANALYTICS AND OBSERVABILITY

Use only platform-compliant, privacy-conscious observability.

Track aggregate gameplay events where permitted: - Game opened. -
Scenario viewed. - Incident selected. - Dispatch accepted. - Dispatch
rejected by reason. - Cycle resolved. - Report viewed. - Return visit.

Do not collect unnecessary personal information. Do not send player data
to third-party analytics without a clear need and permission. Do not log
secrets. Do not log full raw request bodies by default. Use structured
logs. Include cycle and operation identifiers. Record simulation
version. Provide enough diagnostics to investigate a failed resolution.
Do not fabricate analytics for the demo.

------------------------------------------------------------------------

## 31. FAILURE MODES AND RECOVERY

Design explicit handling for: - Redis unavailable. - Redis timeout. -
Invalid persisted JSON. - Missing town state. - Missing scenario. -
Duplicate dispatch. - Concurrent dispatch. - Cycle boundary during
submission. - Resolution interrupted. - Scheduler delayed. - Scheduler
invoked more than once. - Leaderboard data missing. - User identity
unavailable. - Client refresh during dispatch. - Browser tab closed
after submission. - Stale client state. - Invalid map coordinates.

For each failure: - Determine whether the operation may have partially
committed. - Use idempotency and reconciliation. - Return a safe
structured error. - Preserve authoritative data. - Provide a
player-facing recovery path. - Log a useful diagnostic. - Add a test for
the failure when practical.

------------------------------------------------------------------------

## 32. DAILY RESOLUTION AND SCHEDULER

Verify the current Devvit scheduler API before implementation.

-   Use the supported scheduler mechanism for daily cycle resolution if
    available.
-   Configure the cycle boundary in a documented timezone.
-   Prefer UTC for storage and comparison.
-   Convert to player-facing local time only for display.
-   Do not rely on client timers.
-   Make resolution idempotent.
-   Persist a resolution lock or equivalent safe state transition.
-   Handle delayed scheduled execution.
-   Handle repeated scheduled execution.
-   Handle missed scheduled execution.
-   Provide a safe lazy-resolution fallback on read if platform rules
    and architecture permit it.
-   Ensure lazy resolution and scheduled resolution call the same pure
    engine.
-   Do not run two independent resolution algorithms.
-   Record actual resolution time separately from intended cycle
    boundary.
-   Never imply the report is final before persisted resolution
    succeeds.

------------------------------------------------------------------------

## 33. DEMO MODE AND JUDGE EXPERIENCE

Create a controlled judge-friendly demonstration path if allowed by
platform rules.

-   Provide a scenario that can be understood immediately.
-   Provide a prepared state that demonstrates a meaningful consequence
    chain.
-   Make it clear when the viewer is seeing a prepared demo state.
-   Do not fake other players.
-   Do not fabricate live community contributions.
-   Do not bypass server validation.
-   Do not let demo-only shortcuts leak into normal gameplay.
-   Keep the normal game available.
-   Make the demo path easy to reset or reproduce.
-   Document how judges can play the live version.

------------------------------------------------------------------------

## 34. README REQUIREMENTS

The root README must include: - Project name. - One-line pitch. - Game
overview. - Why the game is designed for Reddit communities. - Core
gameplay loop. - How to play. - Daily cycle explanation. - Resource and
incident explanation. - Technical architecture. - Devvit setup
instructions. - Local development commands verified against package
scripts. - Upload and test instructions verified against current docs. -
Data persistence explanation. - Simulation rules overview. - Testing
instructions. - Known limitations. - Demo subreddit/post instructions. -
Credits and asset licenses. - Privacy and data handling notes.

Do not include commands that have not been verified. Do not claim
production readiness without evidence.

------------------------------------------------------------------------

## 35. FINAL QUALITY BAR

The game should feel like a coherent product.

A judge should be able to: - Open the post and immediately understand
the premise. - Recognize the daily crisis. - Read the town's status. -
Select an incident. - Understand the resource trade-off. - Make a valid
dispatch. - See that the action was accepted. - Understand how the
community's actions accumulate. - See a resolved outcome. - Understand
how the outcome changes tomorrow. - Find the community discussion
prompt.

A player should be able to: - Return after missing a day. - Understand
the current town state. - See what happened previously. - Make a useful
contribution. - Trust that the game recorded the action. - Feel that
their action mattered.

The implementation should be: - Correct. - Persistent. -
Deterministic. - Secure within platform capabilities. - Accessible. -
Mobile-friendly. - Visually distinctive. - Maintainable. - Testable. -
Honest about limitations.

------------------------------------------------------------------------

## 36. REQUIRED AGENT WORKFLOW

Follow this workflow in order.

**Step 1 --- Audit** - List repository files. - Inspect package.json and
lockfile. - Inspect Devvit configuration. - Inspect existing source
code. - Inspect existing tests. - Check Git status. - Identify existing
working functionality. - Identify platform SDK version. - Identify
missing requirements.

**Step 2 --- Research platform** - Consult current official Devvit
documentation. - Confirm Interactive Post architecture. - Confirm
server/client boundaries. - Confirm Redis API. - Confirm scheduler
API. - Confirm authentication/user context. - Confirm app
configuration. - Confirm upload and test workflow. - Record exact APIs
used.

**Step 3 --- Plan** - Write a short implementation plan. - Identify
critical risks. - Define vertical-slice milestones. - Keep the
architecture small. - Identify any requirement that cannot be supported.

**Step 4 --- Implement core** - Build the smallest running Interactive
Post. - Build the map. - Build incident selection. - Build dispatch. -
Build server validation. - Build persistence. - Test the full action
path.

**Step 5 --- Implement simulation** - Build deterministic resolution. -
Build consequence chains. - Build report. - Build next-day
carry-forward. - Test repeat resolution and concurrency.

**Step 6 --- Implement community** - Build aggregate progress. - Build
player history. - Build leaderboard. - Build discussion prompt. - Verify
Reddit integration.

**Step 7 --- Polish** - Refine isometric art. - Refine typography and
spacing. - Add purposeful animations. - Improve responsive layout. - Add
accessibility. - Improve error states.

**Step 8 --- Verify** - Run typecheck. - Run lint. - Run unit tests. -
Run integration tests. - Run build. - Test actual Devvit post. - Fix
failures. - Repeat until stable.

**Step 9 --- Prepare submission** - Update README. - Capture real
screenshots. - Record demo. - Verify public demo post. - Verify app
listing. - Verify submission fields. - Confirm deadline and time zone
from official event page.

**Step 10 --- Report** - List files changed. - List features
completed. - List tests and actual results. - List platform verification
performed. - List known limitations. - List exact manual actions
remaining.

------------------------------------------------------------------------

## 37. DEFINITION OF DONE

Do not declare the task complete until: - The app builds successfully. -
The app runs in the supported Devvit environment. - The Interactive Post
is playable. - The map is interactive. - Dispatch works end-to-end. -
Server validation works. - Persistence works. - Duplicate actions are
prevented. - Concurrent resource allocation is safe. - Daily resolution
is idempotent. - Consequences persist. - Daily report works. - Community
features work. - Mobile layout is verified. - Critical tests pass. -
README is accurate. - Submission checklist is prepared. - No critical
placeholder remains.

If any item cannot be completed, explicitly mark it as incomplete and
explain why. Never silently downgrade the acceptance criteria.

------------------------------------------------------------------------

## 38. FINAL INSTRUCTION TO THE IMPLEMENTING AGENT

You are not being asked to produce a concept document, a Figma mockup, a
static landing page, a collection of disconnected components, or a
superficial prototype.

You are being asked to build a complete, playable, competition-ready
Reddit game.

Think like a game director: protect the core fantasy and make every
decision meaningful.

Think like a systems designer: make scarcity, dependencies, and
consequences fair and understandable.

Think like a senior frontend engineer: make the interface responsive,
accessible, fast, and polished.

Think like a backend engineer: make identity, state, persistence,
concurrency, and resolution trustworthy.

Think like a technical artist: make the isometric town distinctive using
clean, maintainable SVG artwork.

Think like a QA lead: test the failure paths, not just the happy path.

Think like a hackathon judge: make the game's originality, Reddit-native
community loop, daily value, and polish obvious within the first minute.

Start by auditing the existing repository. Then implement the working
game in vertical slices. Run the actual commands. Verify the actual
platform. Fix what breaks. Do not stop at a plan.

**The final result must make a player think:** "I helped this community
make a difficult decision, I can see what changed because of it, and I
want to come back tomorrow."

------------------------------------------------------------------------

## 39. COMPONENT-BY-COMPONENT IMPLEMENTATION CONTRACT

-   **AppShell:** Own global layout, route/screen selection, responsive
    shell, and global error boundary.
-   **GameHeader:** Display game identity, current cycle, phase, and
    concise connection state.
-   **ResourceSummary:** Display authoritative available, committed, and
    consumed resource counts.
-   **IsometricMap:** Render terrain and selectable map objects with
    stable geometry and accessible labels.
-   **TerrainTile:** Render a single tile type without owning game
    state.
-   **RoadSegment:** Render roads and bridges with state-dependent
    visuals.
-   **BuildingSprite:** Render a building silhouette and its current
    condition.
-   **IncidentMarker:** Render severity, selection, progress, and
    resolved state.
-   **IncidentList:** Provide a keyboard- and touch-friendly alternative
    to map selection.
-   **IncidentCard:** Explain incident urgency, requirements, progress,
    and consequences.
-   **DispatchPanel:** Present valid actions and their costs for the
    selected incident.
-   **DispatchConfirmation:** Confirm the exact action and resource cost
    before submission.
-   **CommunityProgress:** Show aggregate progress without inventing
    participation.
-   **ContributionHistory:** Show the current player's persisted
    accepted actions.
-   **Leaderboard:** Show transparent, deterministic contribution
    rankings.
-   **DailyReport:** Explain outcomes, costs, unresolved incidents, and
    carry-forward changes.
-   **ConsequenceChain:** Visualize a verified dependency chain from
    action to outcome.
-   **HelpPanel:** Explain rules in concise, contextual language.
-   **ErrorState:** Offer a truthful explanation and safe retry where
    possible.
-   **LoadingState:** Prevent duplicate actions while authoritative data
    is loading.

------------------------------------------------------------------------

## 40. API CONTRACT TEST MATRIX

-   **getGameState:** Returns installation-scoped authoritative town and
    cycle state.
-   **getDailyScenario:** Returns the current cycle's persisted
    scenario, not a newly generated client variant.
-   **getIncidents:** Returns active incident details and authoritative
    progress.
-   **submitDispatch:** Validates trusted identity, cycle, quota,
    incident, resource, and idempotency.
-   **getPlayerContribution:** Returns only the requesting player's
    permitted history.
-   **getDailyReport:** Returns a persisted report only after successful
    resolution.
-   **getTownHistory:** Returns paginated historical snapshots or
    summaries.
-   **getLeaderboard:** Returns stable ordering and explicit time
    window.
-   **getHelpContent:** Returns static, versioned help content.

------------------------------------------------------------------------

## 41. SECURITY TEST MATRIX

-   **Forged player ID:** Must not change the authenticated identity
    used by the server.
-   **Negative resource amount:** Must be rejected by schema validation.
-   **Unknown incident ID:** Must be rejected without state mutation.
-   **Closed cycle:** Must reject dispatch with CYCLE_CLOSED.
-   **Duplicate request:** Must return prior accepted result or safe
    duplicate error.
-   **Concurrent final-resource request:** At most one conflicting
    action may consume the final resource.
-   **Stale state version:** Must reject or safely reconcile according
    to the chosen concurrency design.
-   **Malformed JSON:** Must not crash the entire application.
-   **Client timestamp manipulation:** Must not extend a cycle or bypass
    quota.
-   **Repeated resolution:** Must not apply outcomes twice.
-   **Untrusted comment text:** Must never be interpreted as an
    authoritative command.
-   **Unauthorized history request:** Must not disclose another player's
    private history.

------------------------------------------------------------------------

## 42. ACCESSIBILITY TEST MATRIX

-   **Keyboard navigation:** All important actions can be reached and
    activated.
-   **Focus visibility:** Current focus is visually obvious.
-   **Screen reader names:** SVG controls have meaningful accessible
    names.
-   **Color independence:** Severity and status are also represented by
    text or icons.
-   **Reduced motion:** Important information remains available without
    animation.
-   **Zoom:** Layout remains usable at increased browser zoom.
-   **Small viewport:** No critical action is clipped or unreachable.
-   **Text wrapping:** Long incident titles and descriptions do not
    overlap controls.
-   **Touch targets:** Map and panel controls are comfortably tappable.
-   **Error messaging:** Errors explain what happened and what the
    player can do next.

------------------------------------------------------------------------

## 43. VISUAL ACCEPTANCE MATRIX

-   **Map composition:** The town is the visual focal point and fits the
    initial viewport.
-   **Terrain:** Terrain types are visually distinct without noisy
    decoration.
-   **Roads:** Road connectivity is immediately legible.
-   **Buildings:** Buildings have distinct silhouettes and consistent
    scale.
-   **Incidents:** Incident markers are visible without obscuring the
    map.
-   **Selection:** Selected incident is obvious on both map and list.
-   **Severity:** Severity uses label, icon, and color.
-   **Resources:** Resource counts are easy to scan and use tabular
    numerals.
-   **Panels:** Panels have consistent spacing, hierarchy, and
    responsive behavior.
-   **Motion:** Motion reinforces accepted actions and state
    transitions.
-   **Empty state:** A fresh town still looks intentional and playable.
-   **Resolved state:** Resolved incidents are visually distinct from
    active incidents.

------------------------------------------------------------------------

## 44. SCENARIO AUTHORING CHECKLIST

-   **Premise:** Scenario has a clear, concise emergency premise.
-   **Map:** Every incident references a valid map coordinate.
-   **Inventory:** Initial resources are non-negative and documented.
-   **Demand:** Incident demand is tuned for target participation.
-   **Partial success:** Partial progress has a defined and explainable
    result.
-   **Full success:** Full success has a clear threshold.
-   **Dependencies:** Prerequisites are valid and acyclic unless
    explicitly handled.
-   **Carry-forward:** Next-cycle modifiers are defined.
-   **Recovery:** A poor outcome does not create an endless failure
    loop.
-   **Determinism:** The same scenario seed and state produce the same
    result.
-   **Copy:** Player-facing text is concise and understandable.
-   **Accessibility:** Scenario information is not communicated by color
    alone.

------------------------------------------------------------------------

## 45. RELEASE CHECKLIST

-   **Repository:** No accidental secrets, build artifacts, or unrelated
    changes.
-   **Configuration:** Devvit configuration matches the verified
    installed SDK.
-   **Dependencies:** No unused or unnecessary dependencies.
-   **Build:** Production build completes successfully.
-   **Types:** Type checking completes without errors.
-   **Lint:** Lint completes without critical errors.
-   **Tests:** Critical unit and integration tests pass.
-   **Post:** Actual Interactive Post loads and is playable.
-   **Persistence:** Refresh does not erase accepted actions.
-   **Concurrency:** Resource race test passes.
-   **Resolution:** Repeated resolution does not duplicate outcomes.
-   **Mobile:** Narrow viewport test passes.
-   **Docs:** README commands match actual scripts.
-   **Demo:** Demo video shows actual working gameplay.
-   **Submission:** App listing and public demo post links are verified.

------------------------------------------------------------------------

## 46. REPOSITORY AUDIT TASKS

-   [ ] Record the current working directory and repository root.
-   [ ] Record the Git branch and whether the working tree is clean.
-   [ ] Inspect the complete package manifest.
-   [ ] Inspect the lockfile to identify exact installed versions.
-   [ ] Identify the package manager from repository evidence.
-   [ ] Inspect TypeScript configuration.
-   [ ] Inspect lint and formatting configuration.
-   [ ] Inspect test runner configuration.
-   [ ] Inspect existing build scripts.
-   [ ] Inspect Devvit configuration files.
-   [ ] Inspect current client entry point.
-   [ ] Inspect current server entry point.
-   [ ] Inspect existing routing and request handling.
-   [ ] Inspect existing Redis helpers.
-   [ ] Inspect existing authentication context handling.
-   [ ] Inspect existing UI components.
-   [ ] Inspect existing styles and design tokens.
-   [ ] Inspect existing assets and their licenses.
-   [ ] Inspect existing documentation.
-   [ ] Run existing tests before modifying code.
-   [ ] Run the existing build before modifying code.
-   [ ] Record baseline failures separately from newly introduced
    failures.
-   [ ] Do not remove files merely because they appear unused.
-   [ ] Identify any generated files that should not be edited manually.
-   [ ] Write a concise repository audit summary.

------------------------------------------------------------------------

## 47. PLATFORM VERIFICATION TASKS

-   [ ] Confirm the installed Devvit CLI version.
-   [ ] Confirm the installed Devvit package versions.
-   [ ] Confirm the current Interactive Post entry-point contract.
-   [ ] Confirm the supported client rendering framework.
-   [ ] Confirm the supported server runtime.
-   [ ] Confirm how trusted Reddit user identity is exposed.
-   [ ] Confirm how subreddit or installation context is exposed.
-   [ ] Confirm the current Redis client API.
-   [ ] Confirm transaction or atomicity capabilities.
-   [ ] Confirm scheduler capabilities and limits.
-   [ ] Confirm supported request routing patterns.
-   [ ] Confirm current app configuration schema.
-   [ ] Confirm local preview workflow.
-   [ ] Confirm upload workflow.
-   [ ] Confirm how to inspect server logs.
-   [ ] Confirm any limitations on external network requests.
-   [ ] Confirm current Devvit rules relevant to user-generated content.
-   [ ] Confirm app review is not required for hackathon submission if
    the rules say so.
-   [ ] Record links to the official documentation used.
-   [ ] Do not use deprecated examples without verifying compatibility.

------------------------------------------------------------------------

## 48. GAME ENGINE TASKS

-   [ ] Define the canonical town state type.
-   [ ] Define the canonical scenario type.
-   [ ] Define the canonical incident type.
-   [ ] Define the canonical dispatch action type.
-   [ ] Define the resource ledger type.
-   [ ] Define the resolution output type.
-   [ ] Define the daily report type.
-   [ ] Define the state schema version.
-   [ ] Implement pure resource accounting.
-   [ ] Implement incident requirement validation.
-   [ ] Implement dispatch validation.
-   [ ] Implement action quota validation.
-   [ ] Implement idempotency validation.
-   [ ] Implement incident progress calculation.
-   [ ] Implement partial-success calculation.
-   [ ] Implement full-success calculation.
-   [ ] Implement infrastructure dependency resolution.
-   [ ] Implement town metric updates.
-   [ ] Implement carry-forward modifiers.
-   [ ] Implement contribution scoring.
-   [ ] Implement deterministic scenario selection.
-   [ ] Implement deterministic resolution.
-   [ ] Implement historical report serialization.
-   [ ] Write unit tests for every pure function.
-   [ ] Keep platform-specific code outside the pure simulation engine.

------------------------------------------------------------------------

## 49. CLIENT IMPLEMENTATION TASKS

-   [ ] Create the application shell.
-   [ ] Create the game header.
-   [ ] Create the daily challenge briefing.
-   [ ] Create the resource summary.
-   [ ] Create the map viewport.
-   [ ] Create the isometric coordinate utility.
-   [ ] Create the terrain renderer.
-   [ ] Create the road renderer.
-   [ ] Create the building renderer.
-   [ ] Create the incident marker renderer.
-   [ ] Create the incident list.
-   [ ] Synchronize map and list selection.
-   [ ] Create the incident detail panel.
-   [ ] Create the dispatch panel.
-   [ ] Create the dispatch confirmation state.
-   [ ] Create the accepted dispatch state.
-   [ ] Create the already-submitted state.
-   [ ] Create the insufficient-resource state.
-   [ ] Create the closed-cycle state.
-   [ ] Create the community progress panel.
-   [ ] Create the daily report screen.
-   [ ] Create the contribution history screen.
-   [ ] Create the leaderboard screen.
-   [ ] Create contextual help.
-   [ ] Create responsive mobile layout.
-   [ ] Add keyboard interaction and focus states.
-   [ ] Add reduced-motion support.
-   [ ] Add error boundary and retry behavior.

------------------------------------------------------------------------

## 50. SERVER IMPLEMENTATION TASKS

-   [ ] Create the trusted identity adapter.
-   [ ] Create the installation-scope adapter.
-   [ ] Create the Redis key builder.
-   [ ] Create runtime validators for persisted data.
-   [ ] Create the town initialization service.
-   [ ] Create the scenario loading service.
-   [ ] Create the authoritative game-state query.
-   [ ] Create the dispatch mutation handler.
-   [ ] Create resource reservation or consumption logic.
-   [ ] Create player quota enforcement.
-   [ ] Create idempotency handling.
-   [ ] Create concurrency protection.
-   [ ] Create the daily resolution service.
-   [ ] Create the report persistence service.
-   [ ] Create the next-cycle initialization service.
-   [ ] Create contribution history queries.
-   [ ] Create leaderboard queries.
-   [ ] Create structured error mapping.
-   [ ] Create structured logging.
-   [ ] Create data migration handling.
-   [ ] Test recovery after partial failure.

------------------------------------------------------------------------

## 51. ART AND PRESENTATION TASKS

-   [ ] Define the town's visual identity.
-   [ ] Define the map tile dimensions.
-   [ ] Define the isometric projection origin.
-   [ ] Define the SVG viewBox strategy.
-   [ ] Create a small set of reusable terrain SVGs.
-   [ ] Create distinct building silhouettes.
-   [ ] Create road and bridge SVG segments.
-   [ ] Create hospital and shelter artwork.
-   [ ] Create water and power facility artwork.
-   [ ] Create incident marker artwork.
-   [ ] Create selected and disabled states.
-   [ ] Create damage and repair states.
-   [ ] Create subtle shadow and depth treatment.
-   [ ] Create weather overlay treatment.
-   [ ] Create a restrained palette.
-   [ ] Create consistent line weights.
-   [ ] Create responsive map scaling.
-   [ ] Create accessible icon labels.
-   [ ] Optimize SVG complexity.
-   [ ] Verify no external copyrighted artwork is copied.

------------------------------------------------------------------------

## 52. GAMEPLAY BALANCE TASKS

-   [ ] Define the target minimum active-player count.
-   [ ] Define resource supply for low participation.
-   [ ] Define resource supply for normal participation.
-   [ ] Define resource demand for each scenario.
-   [ ] Define incident partial-success thresholds.
-   [ ] Define incident full-success thresholds.
-   [ ] Define severity modifiers.
-   [ ] Define infrastructure modifiers.
-   [ ] Define weather modifiers.
-   [ ] Define resource replenishment.
-   [ ] Define recovery mechanics.
-   [ ] Simulate one-player outcomes.
-   [ ] Simulate three-player outcomes.
-   [ ] Simulate ten-player outcomes.
-   [ ] Simulate twenty-five-player outcomes.
-   [ ] Simulate one-hundred-player outcomes.
-   [ ] Identify dominant strategies.
-   [ ] Reduce any exploit that trivializes the challenge.
-   [ ] Ensure no ordinary action can grief the entire town.
-   [ ] Document final balance assumptions.

------------------------------------------------------------------------

## 53. DEMO AND JUDGING TASKS

-   [ ] Choose the clearest demo scenario.
-   [ ] Prepare a fresh-install path.
-   [ ] Prepare a returning-player path.
-   [ ] Prepare a completed-cycle report path.
-   [ ] Ensure the demo can be understood without narration.
-   [ ] Write a 45-to-60-second demo script.
-   [ ] Capture the actual Interactive Post.
-   [ ] Show the town map in the first few seconds.
-   [ ] Show a real incident selection.
-   [ ] Show a real dispatch submission.
-   [ ] Show authoritative confirmation.
-   [ ] Show the community result.
-   [ ] Show at least one consequence chain.
-   [ ] Show the daily report.
-   [ ] Show tomorrow's changed state.
-   [ ] Do not use fabricated player counts.
-   [ ] Do not imply simulated players are real.
-   [ ] Verify the demo post is publicly accessible as required.
-   [ ] Verify the app listing link.
-   [ ] Verify the final Devpost submission fields.

------------------------------------------------------------------------

## 54. FINAL REGRESSION TASKS

-   [ ] Test fresh installation.
-   [ ] Test returning player.
-   [ ] Test logged-out or missing identity state.
-   [ ] Test valid dispatch.
-   [ ] Test invalid dispatch.
-   [ ] Test duplicate dispatch.
-   [ ] Test concurrent resource consumption.
-   [ ] Test action quota.
-   [ ] Test cycle closed.
-   [ ] Test scenario missing.
-   [ ] Test malformed Redis value.
-   [ ] Test Redis unavailable.
-   [ ] Test resolution retry.
-   [ ] Test scheduler delay.
-   [ ] Test next-cycle initialization.
-   [ ] Test leaderboard empty state.
-   [ ] Test contribution history empty state.
-   [ ] Test narrow mobile viewport.
-   [ ] Test keyboard-only navigation.
-   [ ] Test reduced-motion preference.
-   [ ] Test refresh after accepted action.
-   [ ] Test server restart behavior within platform guarantees.
-   [ ] Run typecheck.
-   [ ] Run lint.
-   [ ] Run unit tests.
-   [ ] Run integration tests.
-   [ ] Run production build.
-   [ ] Run actual Devvit preview.
-   [ ] Record all remaining known issues.

------------------------------------------------------------------------

## 55. INCIDENT RULE CATALOG

-   Flooding may block low-lying roads and reduce access to affected
    tiles.
-   Fire requires a response team and may escalate if left untreated.
-   Medical emergencies require hospital access and available power.
-   Bridge damage blocks a defined route until repaired.
-   Power outage disables dependent facilities until generator support
    is allocated.
-   Water contamination reduces water security until treated.
-   Severe weather modifies selected incident requirements for the
    current cycle.
-   Shelter overflow requires safe capacity or evacuation support.
-   Communications failure may reduce coordination efficiency in a
    scenario.
-   Supply route disruption may reduce replenishment in the following
    cycle.
-   Every incident must declare whether it can be partially resolved.
-   Every incident must declare whether it persists after the current
    cycle.
-   Every incident must declare whether it escalates.
-   Every incident must declare its map location.
-   Every incident must declare its valid response resource types.
-   Every incident must declare its consequence mapping.
-   Every incident must have a player-facing explanation.
-   Every incident must have a stable internal identifier.
-   Every incident must be validated before the scenario is published.
-   Every incident outcome must be testable without a browser.

------------------------------------------------------------------------

## 56. REPORT CONTENT CATALOG

-   Show the cycle number and scenario title.
-   Show the final cycle status.
-   Show total accepted community dispatches.
-   Show resource commitments by type.
-   Show resources consumed by type.
-   Show resources remaining by type.
-   Show fully resolved incidents.
-   Show partially resolved incidents.
-   Show unresolved incidents.
-   Show population or wellbeing changes.
-   Show infrastructure changes.
-   Show newly unlocked opportunities.
-   Show new risks carried into the next cycle.
-   Show at least one verified cause-and-effect explanation.
-   Show player contribution credit without overclaiming impact.
-   Show the next cycle preview when available.
-   Show a discussion question based on the actual outcome.
-   Do not show an outcome before it is persisted.
-   Do not show fake activity or fabricated contribution names.
-   Keep the report scannable on mobile.

------------------------------------------------------------------------

## 57. DAILY CONTENT QUALITY CATALOG

-   Every day should introduce a meaningful strategic question.
-   Every day should reuse familiar controls rather than teach a new
    interface.
-   Daily scenario content should vary the resource trade-off.
-   Daily scenario content should vary the incident dependency pattern.
-   Daily scenario content should vary the map locations involved.
-   Daily scenario content should not rely only on changing text.
-   Daily scenario content should be solvable with the available
    resources.
-   Daily scenario content should include a clear partial-success path.
-   Daily scenario content should connect to prior town state.
-   Daily scenario content should be understandable without reading
    yesterday's entire report.
-   Daily scenario content should include concise briefing text.
-   Daily scenario content should have a clear visual focal point.
-   Daily scenario content should avoid random unfairness.
-   Daily scenario content should have deterministic test fixtures.
-   Daily scenario content should be reviewed for repetitive phrasing.

------------------------------------------------------------------------

## 58. REDDIT COMMUNITY QUALITY CATALOG

-   Use Reddit as the place where the community gathers to play.
-   Make the shared town state visible in the Interactive Post.
-   Make accepted player contributions attributable to their
    authenticated player identity.
-   Make the community outcome easy to discuss in comments.
-   Do not require players to post comments to perform core gameplay.
-   Do not reward comment spam.
-   Do not use karma as a gameplay currency.
-   Do not make Snoo or Reddit branding the central game theme.
-   Do not rely on unsupported access to arbitrary comment content.
-   Do not assume every player sees the post at the same time.
-   Support asynchronous participation.
-   Support a small test community.
-   Keep community moderation considerations in mind.
-   Use respectful language when the community performs poorly.
-   Make the community's shared achievement visible.

------------------------------------------------------------------------

## 59. MOBILE QUALITY CATALOG

-   Keep the primary game loop within a compact vertical layout.
-   Keep the resource bar visible or quickly accessible.
-   Keep incident details readable without horizontal scrolling.
-   Make the map fit the available width.
-   Use a list alternative for small map hit targets.
-   Keep dispatch confirmation reachable by thumb.
-   Do not put critical information only in hover tooltips.
-   Do not require mouse-only drag operations.
-   Keep dialogs within the viewport.
-   Ensure the keyboard does not permanently obscure the active control.
-   Use touch-friendly hit areas.
-   Test portrait orientation.
-   Test long translated or wrapped text even though English is the MVP
    language.
-   Keep primary actions visually prominent.
-   Do not overload the first screen with secondary navigation.

------------------------------------------------------------------------

## 60. DATA INTEGRITY CATALOG

-   Every dispatch has a unique stable identifier.
-   Every accepted dispatch references a valid cycle.
-   Every accepted dispatch references a valid incident.
-   Every accepted dispatch references the authenticated player key.
-   Every accepted dispatch records a server timestamp.
-   Every accepted dispatch records the simulation or schema version
    needed for interpretation.
-   Every resource change has a ledger explanation.
-   Every cycle resolution has a stable identifier.
-   Every resolution records its input state version.
-   Every resolution records its output state version.
-   Every resolution is idempotent.
-   Every report references the resolution that created it.
-   Every player history entry references an accepted dispatch.
-   Every leaderboard score can be recomputed or audited from persisted
    contribution records.
-   Every installation has a distinct namespace.
-   Every persisted object has a schema version.
-   Every migration has a test fixture.
-   Every missing optional field has a defined default or migration
    path.
-   Never silently reset corrupted state without a recovery decision.
-   Never use browser state as the only record of an accepted action.

------------------------------------------------------------------------

## 61. ENGINEERING QUALITY CATALOG

-   Use strict TypeScript settings where compatible with the repository.
-   Use explicit return types for public domain functions.
-   Use runtime validation at trust boundaries.
-   Keep pure game rules separate from Devvit adapters.
-   Keep Redis access in a persistence layer.
-   Keep UI components free from direct persistence logic.
-   Keep scenario content data-driven.
-   Keep simulation rules versioned.
-   Use exhaustive discriminated-union handling.
-   Prefer small functions with clear inputs and outputs.
-   Avoid hidden mutable global state.
-   Avoid circular imports.
-   Keep error messages actionable for developers.
-   Keep player-facing errors friendly and nontechnical.
-   Add tests for regressions.
-   Remove dead code after refactoring.
-   Do not leave commented-out implementations.
-   Do not add dependencies for trivial utilities.
-   Document platform-specific workarounds.
-   Document any assumptions that affect correctness.

------------------------------------------------------------------------

## 62. EXECUTION DETAIL --- 46. REPOSITORY AUDIT TASKS

-   [ ] Implement: Record the current working directory and repository
    root.
-   [ ] Verify: add or run a check that demonstrates record the current
    working directory and repository root.
-   [ ] Implement: Record the Git branch and whether the working tree is
    clean.
-   [ ] Verify: add or run a check that demonstrates record the Git
    branch and whether the working tree is clean.
-   [ ] Implement: Inspect the complete package manifest.
-   [ ] Verify: add or run a check that demonstrates inspect the
    complete package manifest.
-   [ ] Implement: Inspect the lockfile to identify exact installed
    versions.
-   [ ] Verify: add or run a check that demonstrates inspect the
    lockfile to identify exact installed versions.
-   [ ] Implement: Identify the package manager from repository
    evidence.
-   [ ] Verify: add or run a check that demonstrates identify the
    package manager from repository evidence.
-   [ ] Implement: Inspect TypeScript configuration.
-   [ ] Verify: add or run a check that demonstrates inspect TypeScript
    configuration.
-   [ ] Implement: Inspect lint and formatting configuration.
-   [ ] Verify: add or run a check that demonstrates inspect lint and
    formatting configuration.
-   [ ] Implement: Inspect test runner configuration.
-   [ ] Verify: add or run a check that demonstrates inspect test runner
    configuration.
-   [ ] Implement: Inspect existing build scripts.
-   [ ] Verify: add or run a check that demonstrates inspect existing
    build scripts.
-   [ ] Implement: Inspect Devvit configuration files.
-   [ ] Verify: add or run a check that demonstrates inspect Devvit
    configuration files.
-   [ ] Implement: Inspect current client entry point.
-   [ ] Verify: add or run a check that demonstrates inspect current
    client entry point.
-   [ ] Implement: Inspect current server entry point.
-   [ ] Verify: add or run a check that demonstrates inspect current
    server entry point.
-   [ ] Implement: Inspect existing routing and request handling.
-   [ ] Verify: add or run a check that demonstrates inspect existing
    routing and request handling.
-   [ ] Implement: Inspect existing Redis helpers.
-   [ ] Verify: add or run a check that demonstrates inspect existing
    Redis helpers.
-   [ ] Implement: Inspect existing authentication context handling.
-   [ ] Verify: add or run a check that demonstrates inspect existing
    authentication context handling.
-   [ ] Implement: Inspect existing UI components.
-   [ ] Verify: add or run a check that demonstrates inspect existing UI
    components.
-   [ ] Implement: Inspect existing styles and design tokens.
-   [ ] Verify: add or run a check that demonstrates inspect existing
    styles and design tokens.
-   [ ] Implement: Inspect existing assets and their licenses.
-   [ ] Verify: add or run a check that demonstrates inspect existing
    assets and their licenses.
-   [ ] Implement: Inspect existing documentation.
-   [ ] Verify: add or run a check that demonstrates inspect existing
    documentation.
-   [ ] Implement: Run existing tests before modifying code.
-   [ ] Verify: add or run a check that demonstrates run existing tests
    before modifying code.
-   [ ] Implement: Run the existing build before modifying code.
-   [ ] Verify: add or run a check that demonstrates run the existing
    build before modifying code.
-   [ ] Implement: Record baseline failures separately from newly
    introduced failures.
-   [ ] Verify: add or run a check that demonstrates record baseline
    failures separately from newly introduced failures.
-   [ ] Implement: Do not remove files merely because they appear
    unused.
-   [ ] Verify: add or run a check that demonstrates do not remove files
    merely because they appear unused.
-   [ ] Implement: Identify any generated files that should not be
    edited manually.
-   [ ] Verify: add or run a check that demonstrates identify any
    generated files that should not be edited manually.
-   [ ] Implement: Write a concise repository audit summary.
-   [ ] Verify: add or run a check that demonstrates write a concise
    repository audit summary.

------------------------------------------------------------------------

## 63. EXECUTION DETAIL --- 47. PLATFORM VERIFICATION TASKS

-   [ ] Implement: Confirm the installed Devvit CLI version.
-   [ ] Verify: add or run a check that demonstrates confirm the
    installed Devvit CLI version.
-   [ ] Implement: Confirm the installed Devvit package versions.
-   [ ] Verify: add or run a check that demonstrates confirm the
    installed Devvit package versions.
-   [ ] Implement: Confirm the current Interactive Post entry-point
    contract.
-   [ ] Verify: add or run a check that demonstrates confirm the current
    Interactive Post entry-point contract.
-   [ ] Implement: Confirm the supported client rendering framework.
-   [ ] Verify: add or run a check that demonstrates confirm the
    supported client rendering framework.
-   [ ] Implement: Confirm the supported server runtime.
-   [ ] Verify: add or run a check that demonstrates confirm the
    supported server runtime.
-   [ ] Implement: Confirm how trusted Reddit user identity is exposed.
-   [ ] Verify: add or run a check that demonstrates confirm how trusted
    Reddit user identity is exposed.
-   [ ] Implement: Confirm how subreddit or installation context is
    exposed.
-   [ ] Verify: add or run a check that demonstrates confirm how
    subreddit or installation context is exposed.
-   [ ] Implement: Confirm the current Redis client API.
-   [ ] Verify: add or run a check that demonstrates confirm the current
    Redis client API.
-   [ ] Implement: Confirm transaction or atomicity capabilities.
-   [ ] Verify: add or run a check that demonstrates confirm transaction
    or atomicity capabilities.
-   [ ] Implement: Confirm scheduler capabilities and limits.
-   [ ] Verify: add or run a check that demonstrates confirm scheduler
    capabilities and limits.
-   [ ] Implement: Confirm supported request routing patterns.
-   [ ] Verify: add or run a check that demonstrates confirm supported
    request routing patterns.
-   [ ] Implement: Confirm current app configuration schema.
-   [ ] Verify: add or run a check that demonstrates confirm current app
    configuration schema.
-   [ ] Implement: Confirm local preview workflow.
-   [ ] Verify: add or run a check that demonstrates confirm local
    preview workflow.
-   [ ] Implement: Confirm upload workflow.
-   [ ] Verify: add or run a check that demonstrates confirm upload
    workflow.
-   [ ] Implement: Confirm how to inspect server logs.
-   [ ] Verify: add or run a check that demonstrates confirm how to
    inspect server logs.
-   [ ] Implement: Confirm any limitations on external network requests.
-   [ ] Verify: add or run a check that demonstrates confirm any
    limitations on external network requests.
-   [ ] Implement: Confirm current Devvit rules relevant to
    user-generated content.
-   [ ] Verify: add or run a check that demonstrates confirm current
    Devvit rules relevant to user-generated content.
-   [ ] Implement: Confirm app review is not required for hackathon
    submission if the rules say so.
-   [ ] Verify: add or run a check that demonstrates confirm app review
    is not required for hackathon submission if the rules say so.
-   [ ] Implement: Record links to the official documentation used.
-   [ ] Verify: add or run a check that demonstrates record links to the
    official documentation used.
-   [ ] Implement: Do not use deprecated examples without verifying
    compatibility.
-   [ ] Verify: add or run a check that demonstrates do not use
    deprecated examples without verifying compatibility.

------------------------------------------------------------------------

## 64. EXECUTION DETAIL --- 48. GAME ENGINE TASKS

-   [ ] Implement: Define the canonical town state type.
-   [ ] Verify: add or run a check that demonstrates define the
    canonical town state type.
-   [ ] Implement: Define the canonical scenario type.
-   [ ] Verify: add or run a check that demonstrates define the
    canonical scenario type.
-   [ ] Implement: Define the canonical incident type.
-   [ ] Verify: add or run a check that demonstrates define the
    canonical incident type.
-   [ ] Implement: Define the canonical dispatch action type.
-   [ ] Verify: add or run a check that demonstrates define the
    canonical dispatch action type.
-   [ ] Implement: Define the resource ledger type.
-   [ ] Verify: add or run a check that demonstrates define the resource
    ledger type.
-   [ ] Implement: Define the resolution output type.
-   [ ] Verify: add or run a check that demonstrates define the
    resolution output type.
-   [ ] Implement: Define the daily report type.
-   [ ] Verify: add or run a check that demonstrates define the daily
    report type.
-   [ ] Implement: Define the state schema version.
-   [ ] Verify: add or run a check that demonstrates define the state
    schema version.
-   [ ] Implement: Implement pure resource accounting.
-   [ ] Verify: add or run a check that demonstrates implement pure
    resource accounting.
-   [ ] Implement: Implement incident requirement validation.
-   [ ] Verify: add or run a check that demonstrates implement incident
    requirement validation.
-   [ ] Implement: Implement dispatch validation.
-   [ ] Verify: add or run a check that demonstrates implement dispatch
    validation.
-   [ ] Implement: Implement action quota validation.
-   [ ] Verify: add or run a check that demonstrates implement action
    quota validation.
-   [ ] Implement: Implement idempotency validation.
-   [ ] Verify: add or run a check that demonstrates implement
    idempotency validation.
-   [ ] Implement: Implement incident progress calculation.
-   [ ] Verify: add or run a check that demonstrates implement incident
    progress calculation.
-   [ ] Implement: Implement partial-success calculation.
-   [ ] Verify: add or run a check that demonstrates implement
    partial-success calculation.
-   [ ] Implement: Implement full-success calculation.
-   [ ] Verify: add or run a check that demonstrates implement
    full-success calculation.
-   [ ] Implement: Implement infrastructure dependency resolution.
-   [ ] Verify: add or run a check that demonstrates implement
    infrastructure dependency resolution.
-   [ ] Implement: Implement town metric updates.
-   [ ] Verify: add or run a check that demonstrates implement town
    metric updates.
-   [ ] Implement: Implement carry-forward modifiers.
-   [ ] Verify: add or run a check that demonstrates implement
    carry-forward modifiers.
-   [ ] Implement: Implement contribution scoring.
-   [ ] Verify: add or run a check that demonstrates implement
    contribution scoring.
-   [ ] Implement: Implement deterministic scenario selection.
-   [ ] Verify: add or run a check that demonstrates implement
    deterministic scenario selection.
-   [ ] Implement: Implement deterministic resolution.
-   [ ] Verify: add or run a check that demonstrates implement
    deterministic resolution.
-   [ ] Implement: Implement historical report serialization.
-   [ ] Verify: add or run a check that demonstrates implement
    historical report serialization.
-   [ ] Implement: Write unit tests for every pure function.
-   [ ] Verify: add or run a check that demonstrates write unit tests
    for every pure function.
-   [ ] Implement: Keep platform-specific code outside the pure
    simulation engine.
-   [ ] Verify: add or run a check that demonstrates keep
    platform-specific code outside the pure simulation engine.

------------------------------------------------------------------------

## 65. EXECUTION DETAIL --- 49. CLIENT IMPLEMENTATION TASKS

-   [ ] Implement: Create the application shell.
-   [ ] Verify: add or run a check that demonstrates create the
    application shell.
-   [ ] Implement: Create the game header.
-   [ ] Verify: add or run a check that demonstrates create the game
    header.
-   [ ] Implement: Create the daily challenge briefing.
-   [ ] Verify: add or run a check that demonstrates create the daily
    challenge briefing.
-   [ ] Implement: Create the resource summary.
-   [ ] Verify: add or run a check that demonstrates create the resource
    summary.
-   [ ] Implement: Create the map viewport.
-   [ ] Verify: add or run a check that demonstrates create the map
    viewport.
-   [ ] Implement: Create the isometric coordinate utility.
-   [ ] Verify: add or run a check that demonstrates create the
    isometric coordinate utility.
-   [ ] Implement: Create the terrain renderer.
-   [ ] Verify: add or run a check that demonstrates create the terrain
    renderer.
-   [ ] Implement: Create the road renderer.
-   [ ] Verify: add or run a check that demonstrates create the road
    renderer.
-   [ ] Implement: Create the building renderer.
-   [ ] Verify: add or run a check that demonstrates create the building
    renderer.
-   [ ] Implement: Create the incident marker renderer.
-   [ ] Verify: add or run a check that demonstrates create the incident
    marker renderer.
-   [ ] Implement: Create the incident list.
-   [ ] Verify: add or run a check that demonstrates create the incident
    list.
-   [ ] Implement: Synchronize map and list selection.
-   [ ] Verify: add or run a check that demonstrates synchronize map and
    list selection.
-   [ ] Implement: Create the incident detail panel.
-   [ ] Verify: add or run a check that demonstrates create the incident
    detail panel.
-   [ ] Implement: Create the dispatch panel.
-   [ ] Verify: add or run a check that demonstrates create the dispatch
    panel.
-   [ ] Implement: Create the dispatch confirmation state.
-   [ ] Verify: add or run a check that demonstrates create the dispatch
    confirmation state.
-   [ ] Implement: Create the accepted dispatch state.
-   [ ] Verify: add or run a check that demonstrates create the accepted
    dispatch state.
-   [ ] Implement: Create the already-submitted state.
-   [ ] Verify: add or run a check that demonstrates create the
    already-submitted state.
-   [ ] Implement: Create the insufficient-resource state.
-   [ ] Verify: add or run a check that demonstrates create the
    insufficient-resource state.
-   [ ] Implement: Create the closed-cycle state.
-   [ ] Verify: add or run a check that demonstrates create the
    closed-cycle state.
-   [ ] Implement: Create the community progress panel.
-   [ ] Verify: add or run a check that demonstrates create the
    community progress panel.
-   [ ] Implement: Create the daily report screen.
-   [ ] Verify: add or run a check that demonstrates create the daily
    report screen.
-   [ ] Implement: Create the contribution history screen.
-   [ ] Verify: add or run a check that demonstrates create the
    contribution history screen.
-   [ ] Implement: Create the leaderboard screen.
-   [ ] Verify: add or run a check that demonstrates create the
    leaderboard screen.
-   [ ] Implement: Create contextual help.
-   [ ] Verify: add or run a check that demonstrates create contextual
    help.
-   [ ] Implement: Create responsive mobile layout.
-   [ ] Verify: add or run a check that demonstrates create responsive
    mobile layout.
-   [ ] Implement: Add keyboard interaction and focus states.
-   [ ] Verify: add or run a check that demonstrates add keyboard
    interaction and focus states.
-   [ ] Implement: Add reduced-motion support.
-   [ ] Verify: add or run a check that demonstrates add reduced-motion
    support.
-   [ ] Implement: Add error boundary and retry behavior.
-   [ ] Verify: add or run a check that demonstrates add error boundary
    and retry behavior.

------------------------------------------------------------------------

## 66. EXECUTION DETAIL --- 50. SERVER IMPLEMENTATION TASKS

-   [ ] Implement: Create the trusted identity adapter.
-   [ ] Verify: add or run a check that demonstrates create the trusted
    identity adapter.
-   [ ] Implement: Create the installation-scope adapter.
-   [ ] Verify: add or run a check that demonstrates create the
    installation-scope adapter.
-   [ ] Implement: Create the Redis key builder.
-   [ ] Verify: add or run a check that demonstrates create the Redis
    key builder.
-   [ ] Implement: Create runtime validators for persisted data.
-   [ ] Verify: add or run a check that demonstrates create runtime
    validators for persisted data.
-   [ ] Implement: Create the town initialization service.
-   [ ] Verify: add or run a check that demonstrates create the town
    initialization service.
-   [ ] Implement: Create the scenario loading service.
-   [ ] Verify: add or run a check that demonstrates create the scenario
    loading service.
-   [ ] Implement: Create the authoritative game-state query.
-   [ ] Verify: add or run a check that demonstrates create the
    authoritative game-state query.
-   [ ] Implement: Create the dispatch mutation handler.
-   [ ] Verify: add or run a check that demonstrates create the dispatch
    mutation handler.
-   [ ] Implement: Create resource reservation or consumption logic.
-   [ ] Verify: add or run a check that demonstrates create resource
    reservation or consumption logic.
-   [ ] Implement: Create player quota enforcement.
-   [ ] Verify: add or run a check that demonstrates create player quota
    enforcement.
-   [ ] Implement: Create idempotency handling.
-   [ ] Verify: add or run a check that demonstrates create idempotency
    handling.
-   [ ] Implement: Create concurrency protection.
-   [ ] Verify: add or run a check that demonstrates create concurrency
    protection.
-   [ ] Implement: Create the daily resolution service.
-   [ ] Verify: add or run a check that demonstrates create the daily
    resolution service.
-   [ ] Implement: Create the report persistence service.
-   [ ] Verify: add or run a check that demonstrates create the report
    persistence service.
-   [ ] Implement: Create the next-cycle initialization service.
-   [ ] Verify: add or run a check that demonstrates create the
    next-cycle initialization service.
-   [ ] Implement: Create contribution history queries.
-   [ ] Verify: add or run a check that demonstrates create contribution
    history queries.
-   [ ] Implement: Create leaderboard queries.
-   [ ] Verify: add or run a check that demonstrates create leaderboard
    queries.
-   [ ] Implement: Create structured error mapping.
-   [ ] Verify: add or run a check that demonstrates create structured
    error mapping.
-   [ ] Implement: Create structured logging.
-   [ ] Verify: add or run a check that demonstrates create structured
    logging.
-   [ ] Implement: Create data migration handling.
-   [ ] Verify: add or run a check that demonstrates create data
    migration handling.
-   [ ] Implement: Test recovery after partial failure.
-   [ ] Verify: add or run a check that demonstrates test recovery after
    partial failure.

------------------------------------------------------------------------

## 67. EXECUTION DETAIL --- 51. ART AND PRESENTATION TASKS

-   [ ] Implement: Define the town's visual identity.
-   [ ] Verify: add or run a check that demonstrates define the town's
    visual identity.
-   [ ] Implement: Define the map tile dimensions.
-   [ ] Verify: add or run a check that demonstrates define the map tile
    dimensions.
-   [ ] Implement: Define the isometric projection origin.
-   [ ] Verify: add or run a check that demonstrates define the
    isometric projection origin.
-   [ ] Implement: Define the SVG viewBox strategy.
-   [ ] Verify: add or run a check that demonstrates define the SVG
    viewBox strategy.
-   [ ] Implement: Create a small set of reusable terrain SVGs.
-   [ ] Verify: add or run a check that demonstrates create a small set
    of reusable terrain SVGs.
-   [ ] Implement: Create distinct building silhouettes.
-   [ ] Verify: add or run a check that demonstrates create distinct
    building silhouettes.
-   [ ] Implement: Create road and bridge SVG segments.
-   [ ] Verify: add or run a check that demonstrates create road and
    bridge SVG segments.
-   [ ] Implement: Create hospital and shelter artwork.
-   [ ] Verify: add or run a check that demonstrates create hospital and
    shelter artwork.
-   [ ] Implement: Create water and power facility artwork.
-   [ ] Verify: add or run a check that demonstrates create water and
    power facility artwork.
-   [ ] Implement: Create incident marker artwork.
-   [ ] Verify: add or run a check that demonstrates create incident
    marker artwork.
-   [ ] Implement: Create selected and disabled states.
-   [ ] Verify: add or run a check that demonstrates create selected and
    disabled states.
-   [ ] Implement: Create damage and repair states.
-   [ ] Verify: add or run a check that demonstrates create damage and
    repair states.
-   [ ] Implement: Create subtle shadow and depth treatment.
-   [ ] Verify: add or run a check that demonstrates create subtle
    shadow and depth treatment.
-   [ ] Implement: Create weather overlay treatment.
-   [ ] Verify: add or run a check that demonstrates create weather
    overlay treatment.
-   [ ] Implement: Create a restrained palette.
-   [ ] Verify: add or run a check that demonstrates create a restrained
    palette.
-   [ ] Implement: Create consistent line weights.
-   [ ] Verify: add or run a check that demonstrates create consistent
    line weights.
-   [ ] Implement: Create responsive map scaling.
-   [ ] Verify: add or run a check that demonstrates create responsive
    map scaling.
-   [ ] Implement: Create accessible icon labels.
-   [ ] Verify: add or run a check that demonstrates create accessible
    icon labels.
-   [ ] Implement: Optimize SVG complexity.
-   [ ] Verify: add or run a check that demonstrates optimize SVG
    complexity.
-   [ ] Implement: Verify no external copyrighted artwork is copied.
-   [ ] Verify: add or run a check that demonstrates verify no external
    copyrighted artwork is copied.

------------------------------------------------------------------------

## 68. EXECUTION DETAIL --- 52. GAMEPLAY BALANCE TASKS

-   [ ] Implement: Define the target minimum active-player count.
-   [ ] Verify: add or run a check that demonstrates define the target
    minimum active-player count.
-   [ ] Implement: Define resource supply for low participation.
-   [ ] Verify: add or run a check that demonstrates define resource
    supply for low participation.
-   [ ] Implement: Define resource supply for normal participation.
-   [ ] Verify: add or run a check that demonstrates define resource
    supply for normal participation.
-   [ ] Implement: Define resource demand for each scenario.
-   [ ] Verify: add or run a check that demonstrates define resource
    demand for each scenario.
-   [ ] Implement: Define incident partial-success thresholds.
-   [ ] Verify: add or run a check that demonstrates define incident
    partial-success thresholds.
-   [ ] Implement: Define incident full-success thresholds.
-   [ ] Verify: add or run a check that demonstrates define incident
    full-success thresholds.
-   [ ] Implement: Define severity modifiers.
-   [ ] Verify: add or run a check that demonstrates define severity
    modifiers.
-   [ ] Implement: Define infrastructure modifiers.
-   [ ] Verify: add or run a check that demonstrates define
    infrastructure modifiers.
-   [ ] Implement: Define weather modifiers.
-   [ ] Verify: add or run a check that demonstrates define weather
    modifiers.
-   [ ] Implement: Define resource replenishment.
-   [ ] Verify: add or run a check that demonstrates define resource
    replenishment.
-   [ ] Implement: Define recovery mechanics.
-   [ ] Verify: add or run a check that demonstrates define recovery
    mechanics.
-   [ ] Implement: Simulate one-player outcomes.
-   [ ] Verify: add or run a check that demonstrates simulate one-player
    outcomes.
-   [ ] Implement: Simulate three-player outcomes.
-   [ ] Verify: add or run a check that demonstrates simulate
    three-player outcomes.
-   [ ] Implement: Simulate ten-player outcomes.
-   [ ] Verify: add or run a check that demonstrates simulate ten-player
    outcomes.
-   [ ] Implement: Simulate twenty-five-player outcomes.
-   [ ] Verify: add or run a check that demonstrates simulate
    twenty-five-player outcomes.
-   [ ] Implement: Simulate one-hundred-player outcomes.
-   [ ] Verify: add or run a check that demonstrates simulate
    one-hundred-player outcomes.
-   [ ] Implement: Identify dominant strategies.
-   [ ] Verify: add or run a check that demonstrates identify dominant
    strategies.
-   [ ] Implement: Reduce any exploit that trivializes the challenge.
-   [ ] Verify: add or run a check that demonstrates reduce any exploit
    that trivializes the challenge.
-   [ ] Implement: Ensure no ordinary action can grief the entire town.
-   [ ] Verify: add or run a check that demonstrates ensure no ordinary
    action can grief the entire town.
-   [ ] Implement: Document final balance assumptions.
-   [ ] Verify: add or run a check that demonstrates document final
    balance assumptions.

------------------------------------------------------------------------

## 69. EXECUTION DETAIL --- 53. DEMO AND JUDGING TASKS

-   [ ] Implement: Choose the clearest demo scenario.
-   [ ] Verify: add or run a check that demonstrates choose the clearest
    demo scenario.
-   [ ] Implement: Prepare a fresh-install path.
-   [ ] Verify: add or run a check that demonstrates prepare a
    fresh-install path.
-   [ ] Implement: Prepare a returning-player path.
-   [ ] Verify: add or run a check that demonstrates prepare a
    returning-player path.
-   [ ] Implement: Prepare a completed-cycle report path.
-   [ ] Verify: add or run a check that demonstrates prepare a
    completed-cycle report path.
-   [ ] Implement: Ensure the demo can be understood without narration.
-   [ ] Verify: add or run a check that demonstrates ensure the demo can
    be understood without narration.
-   [ ] Implement: Write a 45-to-60-second demo script.
-   [ ] Verify: add or run a check that demonstrates write a
    45-to-60-second demo script.
-   [ ] Implement: Capture the actual Interactive Post.
-   [ ] Verify: add or run a check that demonstrates capture the actual
    Interactive Post.
-   [ ] Implement: Show the town map in the first few seconds.
-   [ ] Verify: add or run a check that demonstrates show the town map
    in the first few seconds.
-   [ ] Implement: Show a real incident selection.
-   [ ] Verify: add or run a check that demonstrates show a real
    incident selection.
-   [ ] Implement: Show a real dispatch submission.
-   [ ] Verify: add or run a check that demonstrates show a real
    dispatch submission.
-   [ ] Implement: Show authoritative confirmation.
-   [ ] Verify: add or run a check that demonstrates show authoritative
    confirmation.
-   [ ] Implement: Show the community result.
-   [ ] Verify: add or run a check that demonstrates show the community
    result.
-   [ ] Implement: Show at least one consequence chain.
-   [ ] Verify: add or run a check that demonstrates show at least one
    consequence chain.
-   [ ] Implement: Show the daily report.
-   [ ] Verify: add or run a check that demonstrates show the daily
    report.
-   [ ] Implement: Show tomorrow's changed state.
-   [ ] Verify: add or run a check that demonstrates show tomorrow's
    changed state.
-   [ ] Implement: Do not use fabricated player counts.
-   [ ] Verify: add or run a check that demonstrates do not use
    fabricated player counts.
-   [ ] Implement: Do not imply simulated players are real.
-   [ ] Verify: add or run a check that demonstrates do not imply
    simulated players are real.
-   [ ] Implement: Verify the demo post is publicly accessible as
    required.
-   [ ] Verify: add or run a check that demonstrates verify the demo
    post is publicly accessible as required.
-   [ ] Implement: Verify the app listing link.
-   [ ] Verify: add or run a check that demonstrates verify the app
    listing link.
-   [ ] Implement: Verify the final Devpost submission fields.
-   [ ] Verify: add or run a check that demonstrates verify the final
    Devpost submission fields.

------------------------------------------------------------------------

## 70. EXECUTION DETAIL --- 54. FINAL REGRESSION TASKS

-   [ ] Implement: Test fresh installation.
-   [ ] Verify: add or run a check that demonstrates test fresh
    installation.
-   [ ] Implement: Test returning player.
-   [ ] Verify: add or run a check that demonstrates test returning
    player.
-   [ ] Implement: Test logged-out or missing identity state.
-   [ ] Verify: add or run a check that demonstrates test logged-out or
    missing identity state.
-   [ ] Implement: Test valid dispatch.
-   [ ] Verify: add or run a check that demonstrates test valid
    dispatch.
-   [ ] Implement: Test invalid dispatch.
-   [ ] Verify: add or run a check that demonstrates test invalid
    dispatch.
-   [ ] Implement: Test duplicate dispatch.
-   [ ] Verify: add or run a check that demonstrates test duplicate
    dispatch.
-   [ ] Implement: Test concurrent resource consumption.
-   [ ] Verify: add or run a check that demonstrates test concurrent
    resource consumption.
-   [ ] Implement: Test action quota.
-   [ ] Verify: add or run a check that demonstrates test action quota.
-   [ ] Implement: Test cycle closed.
-   [ ] Verify: add or run a check that demonstrates test cycle closed.
-   [ ] Implement: Test scenario missing.
-   [ ] Verify: add or run a check that demonstrates test scenario
    missing.
-   [ ] Implement: Test malformed Redis value.
-   [ ] Verify: add or run a check that demonstrates test malformed
    Redis value.
-   [ ] Implement: Test Redis unavailable.
-   [ ] Verify: add or run a check that demonstrates test Redis
    unavailable.
-   [ ] Implement: Test resolution retry.
-   [ ] Verify: add or run a check that demonstrates test resolution
    retry.
-   [ ] Implement: Test scheduler delay.
-   [ ] Verify: add or run a check that demonstrates test scheduler
    delay.
-   [ ] Implement: Test next-cycle initialization.
-   [ ] Verify: add or run a check that demonstrates test next-cycle
    initialization.
-   [ ] Implement: Test leaderboard empty state.
-   [ ] Verify: add or run a check that demonstrates test leaderboard
    empty state.
-   [ ] Implement: Test contribution history empty state.
-   [ ] Verify: add or run a check that demonstrates test contribution
    history empty state.
-   [ ] Implement: Test narrow mobile viewport.
-   [ ] Verify: add or run a check that demonstrates test narrow mobile
    viewport.
-   [ ] Implement: Test keyboard-only navigation.
-   [ ] Verify: add or run a check that demonstrates test keyboard-only
    navigation.
-   [ ] Implement: Test reduced-motion preference.
-   [ ] Verify: add or run a check that demonstrates test reduced-motion
    preference.
-   [ ] Implement: Test refresh after accepted action.
-   [ ] Verify: add or run a check that demonstrates test refresh after
    accepted action.
-   [ ] Implement: Test server restart behavior within platform
    guarantees.
-   [ ] Verify: add or run a check that demonstrates test server restart
    behavior within platform guarantees.
-   [ ] Implement: Run typecheck.
-   [ ] Verify: add or run a check that demonstrates run typecheck.
-   [ ] Implement: Run lint.
-   [ ] Verify: add or run a check that demonstrates run lint.
-   [ ] Implement: Run unit tests.
-   [ ] Verify: add or run a check that demonstrates run unit tests.
-   [ ] Implement: Run integration tests.
-   [ ] Verify: add or run a check that demonstrates run integration
    tests.
-   [ ] Implement: Run production build.
-   [ ] Verify: add or run a check that demonstrates run production
    build.
-   [ ] Implement: Run actual Devvit preview.
-   [ ] Verify: add or run a check that demonstrates run actual Devvit
    preview.
-   [ ] Implement: Record all remaining known issues.
-   [ ] Verify: add or run a check that demonstrates record all
    remaining known issues.

------------------------------------------------------------------------

## 62. CYCLE BOUNDARY EDGE CASES

-   [ ] Test and define expected behavior: A dispatch arrives one second
    before cycle closure.
-   [ ] Test and define expected behavior: A dispatch arrives exactly at
    the cycle boundary.
-   [ ] Test and define expected behavior: A dispatch arrives one second
    after cycle closure.
-   [ ] Test and define expected behavior: The client clock is several
    hours ahead.
-   [ ] Test and define expected behavior: The client clock is several
    hours behind.
-   [ ] Test and define expected behavior: The scheduler runs late.
-   [ ] Test and define expected behavior: The scheduler runs twice.
-   [ ] Test and define expected behavior: The server restarts during
    resolution.
-   [ ] Test and define expected behavior: A player refreshes while
    resolution is in progress.
-   [ ] Test and define expected behavior: A player submits a dispatch
    while resolution is in progress.
-   [ ] Test and define expected behavior: A report request arrives
    before resolution has completed.
-   [ ] Test and define expected behavior: A next-cycle request arrives
    before the prior report is persisted.

------------------------------------------------------------------------

## 63. CONCURRENCY EDGE CASES

-   [ ] Test and define expected behavior: Two players allocate the same
    final response team.
-   [ ] Test and define expected behavior: Two players allocate the same
    final repair kit.
-   [ ] Test and define expected behavior: Two players allocate the same
    final generator.
-   [ ] Test and define expected behavior: The same player submits two
    dispatches from separate tabs.
-   [ ] Test and define expected behavior: The same player retries after
    a timeout.
-   [ ] Test and define expected behavior: A request succeeds but the
    response is lost.
-   [ ] Test and define expected behavior: A request is retried with the
    same idempotency key.
-   [ ] Test and define expected behavior: A request is retried with a
    different idempotency key.
-   [ ] Test and define expected behavior: Two resolution workers
    attempt to resolve the same cycle.
-   [ ] Test and define expected behavior: A leaderboard read occurs
    while contributions are being recorded.

------------------------------------------------------------------------

## 64. PERSISTENCE EDGE CASES

-   [ ] Test and define expected behavior: The town state key is
    missing.
-   [ ] Test and define expected behavior: The scenario key is missing.
-   [ ] Test and define expected behavior: The dispatch key exists but
    the ledger entry is missing.
-   [ ] Test and define expected behavior: The ledger exists but the
    summary cache is stale.
-   [ ] Test and define expected behavior: The stored schema version is
    older than the current version.
-   [ ] Test and define expected behavior: The stored schema version is
    newer than the running code.
-   [ ] Test and define expected behavior: The stored JSON is truncated.
-   [ ] Test and define expected behavior: The stored JSON contains an
    unknown enum value.
-   [ ] Test and define expected behavior: The stored numeric value is
    negative.
-   [ ] Test and define expected behavior: The stored array is
    unexpectedly large.
-   [ ] Test and define expected behavior: The Redis service is
    temporarily unavailable.
-   [ ] Test and define expected behavior: A partial multi-key write
    must be reconciled.

------------------------------------------------------------------------

## 65. PLAYER EXPERIENCE EDGE CASES

-   [ ] Test and define expected behavior: A first-time player opens the
    game after several cycles.
-   [ ] Test and define expected behavior: A returning player has
    already dispatched today.
-   [ ] Test and define expected behavior: A player has no available
    valid action.
-   [ ] Test and define expected behavior: A player selects an incident
    that becomes resolved.
-   [ ] Test and define expected behavior: A player opens the game
    during a closed cycle.
-   [ ] Test and define expected behavior: A player opens the game while
    the report is being generated.
-   [ ] Test and define expected behavior: A player has no contribution
    history.
-   [ ] Test and define expected behavior: A player cannot be
    authenticated.
-   [ ] Test and define expected behavior: A player refreshes after a
    successful dispatch.
-   [ ] Test and define expected behavior: A player uses a narrow phone
    viewport.
-   [ ] Test and define expected behavior: A player uses keyboard
    navigation.
-   [ ] Test and define expected behavior: A player prefers reduced
    motion.
-   [ ] Test and define expected behavior: A player cannot understand an
    icon without a label.

------------------------------------------------------------------------

## 66. SCENARIO BALANCE EDGE CASES

-   [ ] Test and define expected behavior: Only one player participates.
-   [ ] Test and define expected behavior: Only two players participate.
-   [ ] Test and define expected behavior: Participation is much higher
    than expected.
-   [ ] Test and define expected behavior: No player contributes before
    the cycle boundary.
-   [ ] Test and define expected behavior: All players choose the same
    incident.
-   [ ] Test and define expected behavior: No player chooses a critical
    incident.
-   [ ] Test and define expected behavior: A dependency incident is
    ignored.
-   [ ] Test and define expected behavior: A scenario begins with
    damaged infrastructure.
-   [ ] Test and define expected behavior: A scenario begins with low
    supplies.
-   [ ] Test and define expected behavior: A prior cycle ends with poor
    town health.
-   [ ] Test and define expected behavior: A prior cycle ends with
    unusually high resources.
-   [ ] Test and define expected behavior: A modifier makes a response
    more expensive.
-   [ ] Test and define expected behavior: A scenario's full-success
    threshold is not reachable.

------------------------------------------------------------------------

## 67. FIRST RESPONSE REQUIRED FROM THE IMPLEMENTING AGENT

Before making code changes, respond with: 1. Repository root and current
project state. 2. Detected framework and exact Devvit SDK version. 3.
Existing working functionality that must be preserved. 4. The official
Devvit APIs verified for Interactive Posts, identity, Redis, and
scheduling. 5. The first vertical slice you will implement. 6. Any
blockers that genuinely require user input.

Then begin implementation. Do not stop after giving this response.

------------------------------------------------------------------------

## 68. REQUIREMENT TRACEABILITY AND EVIDENCE LOG

### Evidence: Repository Audit

-   [ ] Identify the source files implementing repository audit.
-   [ ] Identify the automated tests covering repository audit.
-   [ ] Run the relevant verification for repository audit.
-   [ ] Record the actual outcome for repository audit.
-   [ ] Record any limitation affecting repository audit.
-   [ ] Confirm no placeholder implementation remains for repository
    audit.

### Evidence: Devvit Platform Verification

-   [ ] Identify the source files implementing Devvit platform
    verification.
-   [ ] Identify the automated tests covering Devvit platform
    verification.
-   [ ] Run the relevant verification for Devvit platform verification.
-   [ ] Record the actual outcome for Devvit platform verification.
-   [ ] Record any limitation affecting Devvit platform verification.
-   [ ] Confirm no placeholder implementation remains for Devvit
    platform verification.

### Evidence: Interactive Post Runtime

-   [ ] Identify the source files implementing Interactive Post runtime.
-   [ ] Identify the automated tests covering Interactive Post runtime.
-   [ ] Run the relevant verification for Interactive Post runtime.
-   [ ] Record the actual outcome for Interactive Post runtime.
-   [ ] Record any limitation affecting Interactive Post runtime.
-   [ ] Confirm no placeholder implementation remains for Interactive
    Post runtime.

### Evidence: Trusted Identity

-   [ ] Identify the source files implementing trusted identity.
-   [ ] Identify the automated tests covering trusted identity.
-   [ ] Run the relevant verification for trusted identity.
-   [ ] Record the actual outcome for trusted identity.
-   [ ] Record any limitation affecting trusted identity.
-   [ ] Confirm no placeholder implementation remains for trusted
    identity.

### Evidence: Installation Namespace

-   [ ] Identify the source files implementing installation namespace.
-   [ ] Identify the automated tests covering installation namespace.
-   [ ] Run the relevant verification for installation namespace.
-   [ ] Record the actual outcome for installation namespace.
-   [ ] Record any limitation affecting installation namespace.
-   [ ] Confirm no placeholder implementation remains for installation
    namespace.

### Evidence: Redis Persistence

-   [ ] Identify the source files implementing Redis persistence.
-   [ ] Identify the automated tests covering Redis persistence.
-   [ ] Run the relevant verification for Redis persistence.
-   [ ] Record the actual outcome for Redis persistence.
-   [ ] Record any limitation affecting Redis persistence.
-   [ ] Confirm no placeholder implementation remains for Redis
    persistence.

### Evidence: Atomic Dispatch

-   [ ] Identify the source files implementing atomic dispatch.
-   [ ] Identify the automated tests covering atomic dispatch.
-   [ ] Run the relevant verification for atomic dispatch.
-   [ ] Record the actual outcome for atomic dispatch.
-   [ ] Record any limitation affecting atomic dispatch.
-   [ ] Confirm no placeholder implementation remains for atomic
    dispatch.

### Evidence: Idempotency

-   [ ] Identify the source files implementing idempotency.
-   [ ] Identify the automated tests covering idempotency.
-   [ ] Run the relevant verification for idempotency.
-   [ ] Record the actual outcome for idempotency.
-   [ ] Record any limitation affecting idempotency.
-   [ ] Confirm no placeholder implementation remains for idempotency.

### Evidence: Daily Scheduler

-   [ ] Identify the source files implementing daily scheduler.
-   [ ] Identify the automated tests covering daily scheduler.
-   [ ] Run the relevant verification for daily scheduler.
-   [ ] Record the actual outcome for daily scheduler.
-   [ ] Record any limitation affecting daily scheduler.
-   [ ] Confirm no placeholder implementation remains for daily
    scheduler.

### Evidence: Cycle State Machine

-   [ ] Identify the source files implementing cycle state machine.
-   [ ] Identify the automated tests covering cycle state machine.
-   [ ] Run the relevant verification for cycle state machine.
-   [ ] Record the actual outcome for cycle state machine.
-   [ ] Record any limitation affecting cycle state machine.
-   [ ] Confirm no placeholder implementation remains for cycle state
    machine.

### Evidence: Scenario Validation

-   [ ] Identify the source files implementing scenario validation.
-   [ ] Identify the automated tests covering scenario validation.
-   [ ] Run the relevant verification for scenario validation.
-   [ ] Record the actual outcome for scenario validation.
-   [ ] Record any limitation affecting scenario validation.
-   [ ] Confirm no placeholder implementation remains for scenario
    validation.

### Evidence: Incident Requirements

-   [ ] Identify the source files implementing incident requirements.
-   [ ] Identify the automated tests covering incident requirements.
-   [ ] Run the relevant verification for incident requirements.
-   [ ] Record the actual outcome for incident requirements.
-   [ ] Record any limitation affecting incident requirements.
-   [ ] Confirm no placeholder implementation remains for incident
    requirements.

### Evidence: Resource Ledger

-   [ ] Identify the source files implementing resource ledger.
-   [ ] Identify the automated tests covering resource ledger.
-   [ ] Run the relevant verification for resource ledger.
-   [ ] Record the actual outcome for resource ledger.
-   [ ] Record any limitation affecting resource ledger.
-   [ ] Confirm no placeholder implementation remains for resource
    ledger.

### Evidence: Consequence Engine

-   [ ] Identify the source files implementing consequence engine.
-   [ ] Identify the automated tests covering consequence engine.
-   [ ] Run the relevant verification for consequence engine.
-   [ ] Record the actual outcome for consequence engine.
-   [ ] Record any limitation affecting consequence engine.
-   [ ] Confirm no placeholder implementation remains for consequence
    engine.

### Evidence: Carry-Forward State

-   [ ] Identify the source files implementing carry-forward state.
-   [ ] Identify the automated tests covering carry-forward state.
-   [ ] Run the relevant verification for carry-forward state.
-   [ ] Record the actual outcome for carry-forward state.
-   [ ] Record any limitation affecting carry-forward state.
-   [ ] Confirm no placeholder implementation remains for carry-forward
    state.

### Evidence: Isometric Projection

-   [ ] Identify the source files implementing isometric projection.
-   [ ] Identify the automated tests covering isometric projection.
-   [ ] Run the relevant verification for isometric projection.
-   [ ] Record the actual outcome for isometric projection.
-   [ ] Record any limitation affecting isometric projection.
-   [ ] Confirm no placeholder implementation remains for isometric
    projection.

### Evidence: Svg Hit Testing

-   [ ] Identify the source files implementing SVG hit testing.
-   [ ] Identify the automated tests covering SVG hit testing.
-   [ ] Run the relevant verification for SVG hit testing.
-   [ ] Record the actual outcome for SVG hit testing.
-   [ ] Record any limitation affecting SVG hit testing.
-   [ ] Confirm no placeholder implementation remains for SVG hit
    testing.

### Evidence: Map Layering

-   [ ] Identify the source files implementing map layering.
-   [ ] Identify the automated tests covering map layering.
-   [ ] Run the relevant verification for map layering.
-   [ ] Record the actual outcome for map layering.
-   [ ] Record any limitation affecting map layering.
-   [ ] Confirm no placeholder implementation remains for map layering.

### Evidence: Building Art

-   [ ] Identify the source files implementing building art.
-   [ ] Identify the automated tests covering building art.
-   [ ] Run the relevant verification for building art.
-   [ ] Record the actual outcome for building art.
-   [ ] Record any limitation affecting building art.
-   [ ] Confirm no placeholder implementation remains for building art.

### Evidence: Incident Markers

-   [ ] Identify the source files implementing incident markers.
-   [ ] Identify the automated tests covering incident markers.
-   [ ] Run the relevant verification for incident markers.
-   [ ] Record the actual outcome for incident markers.
-   [ ] Record any limitation affecting incident markers.
-   [ ] Confirm no placeholder implementation remains for incident
    markers.

### Evidence: Responsive Layout

-   [ ] Identify the source files implementing responsive layout.
-   [ ] Identify the automated tests covering responsive layout.
-   [ ] Run the relevant verification for responsive layout.
-   [ ] Record the actual outcome for responsive layout.
-   [ ] Record any limitation affecting responsive layout.
-   [ ] Confirm no placeholder implementation remains for responsive
    layout.

### Evidence: Keyboard Access

-   [ ] Identify the source files implementing keyboard access.
-   [ ] Identify the automated tests covering keyboard access.
-   [ ] Run the relevant verification for keyboard access.
-   [ ] Record the actual outcome for keyboard access.
-   [ ] Record any limitation affecting keyboard access.
-   [ ] Confirm no placeholder implementation remains for keyboard
    access.

### Evidence: Reduced Motion

-   [ ] Identify the source files implementing reduced motion.
-   [ ] Identify the automated tests covering reduced motion.
-   [ ] Run the relevant verification for reduced motion.
-   [ ] Record the actual outcome for reduced motion.
-   [ ] Record any limitation affecting reduced motion.
-   [ ] Confirm no placeholder implementation remains for reduced
    motion.

### Evidence: Onboarding

-   [ ] Identify the source files implementing onboarding.
-   [ ] Identify the automated tests covering onboarding.
-   [ ] Run the relevant verification for onboarding.
-   [ ] Record the actual outcome for onboarding.
-   [ ] Record any limitation affecting onboarding.
-   [ ] Confirm no placeholder implementation remains for onboarding.

### Evidence: Dispatch Confirmation

-   [ ] Identify the source files implementing dispatch confirmation.
-   [ ] Identify the automated tests covering dispatch confirmation.
-   [ ] Run the relevant verification for dispatch confirmation.
-   [ ] Record the actual outcome for dispatch confirmation.
-   [ ] Record any limitation affecting dispatch confirmation.
-   [ ] Confirm no placeholder implementation remains for dispatch
    confirmation.

### Evidence: Community Progress

-   [ ] Identify the source files implementing community progress.
-   [ ] Identify the automated tests covering community progress.
-   [ ] Run the relevant verification for community progress.
-   [ ] Record the actual outcome for community progress.
-   [ ] Record any limitation affecting community progress.
-   [ ] Confirm no placeholder implementation remains for community
    progress.

### Evidence: Contribution History

-   [ ] Identify the source files implementing contribution history.
-   [ ] Identify the automated tests covering contribution history.
-   [ ] Run the relevant verification for contribution history.
-   [ ] Record the actual outcome for contribution history.
-   [ ] Record any limitation affecting contribution history.
-   [ ] Confirm no placeholder implementation remains for contribution
    history.

### Evidence: Leaderboard

-   [ ] Identify the source files implementing leaderboard.
-   [ ] Identify the automated tests covering leaderboard.
-   [ ] Run the relevant verification for leaderboard.
-   [ ] Record the actual outcome for leaderboard.
-   [ ] Record any limitation affecting leaderboard.
-   [ ] Confirm no placeholder implementation remains for leaderboard.

### Evidence: Daily Report

-   [ ] Identify the source files implementing daily report.
-   [ ] Identify the automated tests covering daily report.
-   [ ] Run the relevant verification for daily report.
-   [ ] Record the actual outcome for daily report.
-   [ ] Record any limitation affecting daily report.
-   [ ] Confirm no placeholder implementation remains for daily report.

### Evidence: Demo Mode

-   [ ] Identify the source files implementing demo mode.
-   [ ] Identify the automated tests covering demo mode.
-   [ ] Run the relevant verification for demo mode.
-   [ ] Record the actual outcome for demo mode.
-   [ ] Record any limitation affecting demo mode.
-   [ ] Confirm no placeholder implementation remains for demo mode.

### Evidence: Readme

-   [ ] Identify the source files implementing README.
-   [ ] Identify the automated tests covering README.
-   [ ] Run the relevant verification for README.
-   [ ] Record the actual outcome for README.
-   [ ] Record any limitation affecting README.
-   [ ] Confirm no placeholder implementation remains for README.

### Evidence: Submission Verification

-   [ ] Identify the source files implementing submission verification.
-   [ ] Identify the automated tests covering submission verification.
-   [ ] Run the relevant verification for submission verification.
-   [ ] Record the actual outcome for submission verification.
-   [ ] Record any limitation affecting submission verification.
-   [ ] Confirm no placeholder implementation remains for submission
    verification.

### Evidence: Unit Tests

-   [ ] Identify the source files implementing unit tests.
-   [ ] Identify the automated tests covering unit tests.
-   [ ] Run the relevant verification for unit tests.
-   [ ] Record the actual outcome for unit tests.
-   [ ] Record any limitation affecting unit tests.
-   [ ] Confirm no placeholder implementation remains for unit tests.

### Evidence: Integration Tests

-   [ ] Identify the source files implementing integration tests.
-   [ ] Identify the automated tests covering integration tests.
-   [ ] Run the relevant verification for integration tests.
-   [ ] Record the actual outcome for integration tests.
-   [ ] Record any limitation affecting integration tests.
-   [ ] Confirm no placeholder implementation remains for integration
    tests.

### Evidence: Concurrency Tests

-   [ ] Identify the source files implementing concurrency tests.
-   [ ] Identify the automated tests covering concurrency tests.
-   [ ] Run the relevant verification for concurrency tests.
-   [ ] Record the actual outcome for concurrency tests.
-   [ ] Record any limitation affecting concurrency tests.
-   [ ] Confirm no placeholder implementation remains for concurrency
    tests.

### Evidence: Mobile Qa

-   [ ] Identify the source files implementing mobile QA.
-   [ ] Identify the automated tests covering mobile QA.
-   [ ] Run the relevant verification for mobile QA.
-   [ ] Record the actual outcome for mobile QA.
-   [ ] Record any limitation affecting mobile QA.
-   [ ] Confirm no placeholder implementation remains for mobile QA.

### Evidence: Security Validation

-   [ ] Identify the source files implementing security validation.
-   [ ] Identify the automated tests covering security validation.
-   [ ] Run the relevant verification for security validation.
-   [ ] Record the actual outcome for security validation.
-   [ ] Record any limitation affecting security validation.
-   [ ] Confirm no placeholder implementation remains for security
    validation.

### Evidence: Error Handling

-   [ ] Identify the source files implementing error handling.
-   [ ] Identify the automated tests covering error handling.
-   [ ] Run the relevant verification for error handling.
-   [ ] Record the actual outcome for error handling.
-   [ ] Record any limitation affecting error handling.
-   [ ] Confirm no placeholder implementation remains for error
    handling.

### Evidence: Logging

-   [ ] Identify the source files implementing logging.
-   [ ] Identify the automated tests covering logging.
-   [ ] Run the relevant verification for logging.
-   [ ] Record the actual outcome for logging.
-   [ ] Record any limitation affecting logging.
-   [ ] Confirm no placeholder implementation remains for logging.

### Evidence: Performance

-   [ ] Identify the source files implementing performance.
-   [ ] Identify the automated tests covering performance.
-   [ ] Run the relevant verification for performance.
-   [ ] Record the actual outcome for performance.
-   [ ] Record any limitation affecting performance.
-   [ ] Confirm no placeholder implementation remains for performance.

### Evidence: Asset Licensing

-   [ ] Identify the source files implementing asset licensing.
-   [ ] Identify the automated tests covering asset licensing.
-   [ ] Run the relevant verification for asset licensing.
-   [ ] Record the actual outcome for asset licensing.
-   [ ] Record any limitation affecting asset licensing.
-   [ ] Confirm no placeholder implementation remains for asset
    licensing.

### Evidence: Scenario Balance

-   [ ] Identify the source files implementing scenario balance.
-   [ ] Identify the automated tests covering scenario balance.
-   [ ] Run the relevant verification for scenario balance.
-   [ ] Record the actual outcome for scenario balance.
-   [ ] Record any limitation affecting scenario balance.
-   [ ] Confirm no placeholder implementation remains for scenario
    balance.

### Evidence: Low-Participation Fallback

-   [ ] Identify the source files implementing low-participation
    fallback.
-   [ ] Identify the automated tests covering low-participation
    fallback.
-   [ ] Run the relevant verification for low-participation fallback.
-   [ ] Record the actual outcome for low-participation fallback.
-   [ ] Record any limitation affecting low-participation fallback.
-   [ ] Confirm no placeholder implementation remains for
    low-participation fallback.

## 69. REQUIRED FINAL IMPLEMENTATION REPORT

At completion, provide this report using actual evidence:

### Repository and platform

-   Repository inspected:
-   Devvit SDK version:
-   Official documentation verified:
-   Actual Interactive Post test performed:

### Features implemented

-   Isometric map:
-   Incident system:
-   Dispatch system:
-   Resource ledger:
-   Persistent town:
-   Daily resolution:
-   Consequence chains:
-   Community features:
-   Daily report:
-   Leaderboard:
-   Accessibility:
-   Mobile layout:

### Verification

-   Typecheck command and result:
-   Lint command and result:
-   Unit test command and result:
-   Integration test command and result:
-   Build command and result:
-   Devvit preview/upload verification:

### Remaining work

-   Known bugs:
-   Platform limitations:
-   Manual setup still required:
-   Demo post:
-   App listing:
-   Submission status:

### Honesty requirement

Do not mark any item complete unless it has been implemented and
verified. Distinguish code-level tests from actual Devvit platform
testing. Distinguish a local build from a successful upload. Distinguish
a prepared demo from live community activity.
