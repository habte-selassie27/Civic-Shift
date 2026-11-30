# CIVIC SHIFT — Implementation Audit

**Date:** 2026-11-27
**Repository root:** `/home/izzy/Videos/CIVIC SHIFT`
**Specifications:** `01_CIVIC_SHIFT_ROCKSTAR_MASTER_PROMPT.md`, `02_CIVIC_SHIFT_HACKATHON_WINNER_ENHANCEMENT.md`

## 1. Repository state (baseline, before any code changes)

| Item | Finding |
| --- | --- |
| Files present | Only the two Markdown specification documents |
| `package.json` | **MISSING** |
| `devvit.json` / `devvit.yaml` | **MISSING** |
| `src/` tree | **MISSING** |
| Client entry points | **MISSING** |
| Server entry points | **MISSING** |
| Persistence layer | **MISSING** |
| Tests | **MISSING** |
| Styles / assets | **MISSING** |
| Git repository | No `.git` directory; working tree is not a repo |
| Installed toolchain | Node v26.7.0, npm 11.19.0, pnpm 10.22.0, yarn 1.22.21, git 2.34.1 |
| Devvit CLI | Not installed globally (will be installed as a project dev dependency) |

**Consequence:** there is no existing working functionality to preserve. The specification's instruction "do not blindly rewrite working code" is satisfied trivially. Every feature below must be implemented from a clean slate.

## 2. Platform verification (official documentation, Devvit 0.15)

Sources consulted (all official):
- `https://developers.reddit.com/docs/capabilities/devvit-web/devvit_web_overview`
- `https://developers.reddit.com/docs/capabilities/devvit-web/devvit_web_configuration`
- `https://developers.reddit.com/docs/capabilities/interactive-posts/interactive_posts_overview`
- `https://developers.reddit.com/docs/capabilities/server/redis`
- `https://developers.reddit.com/docs/capabilities/server/scheduler`
- `https://developers.reddit.com/docs/capabilities/server/post-data`
- `https://developers.reddit.com/docs/capabilities/client/overview`
- `https://developers.reddit.com/docs/guides/logged-out-users`
- `https://developers.reddit.com/docs/guides/best-practices/community_games`
- Official React template `github.com/reddit/devvit-template-react` (package manifest, `devvit.json`, entry points, server/client layout)

Verified capabilities and constraints:
- Devvit Web apps consist of `src/client` (webview), `src/server` (`/api/*` and `/internal/*` Hono endpoints), and `devvit.json`.
- Interactive posts are created with `reddit.submitCustomPost({ subredditName, title, entry, postData, splash })`.
- Splash (inline) and expanded (`game`) entry points are separate HTML files referenced by `devvit.json`; `requestExpandedMode(event, 'game')` opens the expanded view.
- Trusted identity comes from server context (`context.userId`) and `reddit.getCurrentUsername()`; never from client payloads.
- Redis: installation-scoped; strings, hashes, sorted sets, `watch`/`multi`/`exec` transactions (20 concurrent blocks, 5s timeout), 40k commands/s, no key scanning. Use stable collection keys/hashes.
- Scheduler: cron tasks declared in `devvit.json`, handled by `/internal/...` endpoints; one run per minute; 10 live recurring actions per installation; `runJob()` also supported.
- Post data: 2KB JSON, client-visible, not authoritative.
- Limits: 30s request time, 4MB request / 10MB response; no external client requests; `localStorage` cleared on app upgrades.
- Server bundle must be CommonJS (`index.cjs`); the `@devvit/start` Vite plugin produces it.
- Logged-out users can play; save progress only for signed-in users; `showLoginPrompt` / `showShareSheet` available from `@devvit/web/client`.

## 3. Implementation classification (before implementation)

| Area | Status | Notes |
| --- | --- | --- |
| Project identity | MISSING | Only specified in documents |
| Devvit configuration | MISSING | Must be created from verified schema |
| Client / server split | MISSING | Must be created |
| Daily scenario engine | MISSING | Must be created |
| Resource economy | MISSING | Must be created |
| Dispatch validation | MISSING | Must be created |
| Consequence engine | MISSING | Must be created |
| Community contributions | MISSING | Must be created |
| Community directive vote | MISSING | Must be created |
| Persistence & concurrency | MISSING | Must be created |
| Scheduler / daily rollover | MISSING | Must be created |
| Isometric renderer | MISSING | Must be created |
| Reddit integration | MISSING | Must be created (post creation menu, discussion prompt) |
| Tests | MISSING | Must be created |
| Documentation | PARTIAL | Two master prompts exist; README/audit/final report needed |

No component can honestly be marked COMPLETE, BROKEN, or PARTIAL beyond documentation, because no implementation exists.

## 4. Key design decisions reconciling the two specifications

1. **One dispatch per player per day** (explicit MVP rule in doc 1) is retained as the authoritative quota. The "limited personal budget" in doc 2 is expressed as that single, consequential choice, plus a **second immutable community directive vote** that mechanically changes resolution. Together they provide two meaningful decisions per session without violating the quota rule.
2. **Shared resource pool** per installation: each accepted dispatch commits one unit of the chosen resource type from the global pool to an incident. This creates real scarcity, race conditions, and meaningful trade-offs. Client never owns balances.
3. **Single authoritative town blob** in Redis plus a player hash and leaderboard sorted set, all mutated inside one `watch`/`multi`/`exec` transaction with bounded retry. This gives atomic multi-key updates and idempotency without external infrastructure.
4. **Deterministic daily content:** UTC date-based cycle ID; curated campaign arc for the first seven installation days, then a date-hashed choice from 12 curated scenarios with consecutive-duplicate avoidance, validated at load time with a fallback scenario.
5. **Lazy resolution plus cron:** a daily cron resolves open cycles; reads also detect expired cycles and call the *same* pure resolution function. Resolution writes a persisted report and is idempotent.
6. **Visual layer:** SVG isometric map generated from game state; no 3D engine; plain CSS design tokens (no large UI framework dependency).
7. **Testing:** pure engine and services are platform-independent; Redis is behind a repository interface with an in-memory implementation for integration/concurrency tests.

## 5. Security risks identified and mitigations planned

| Risk | Mitigation |
| --- | --- |
| Forged player identity | Derive player key only from server `context.userId`; ignore client identity fields |
| Client-side score/balance manipulation | All balances, quotas, scores, streaks computed server-side |
| Duplicate submissions | Idempotency key per (cycle, player, action) stored in transaction before effects |
| Race for final resource | Optimistic `watch`/`multi`/`exec` with bounded retry and revalidation |
| Negative/invalid payloads | Explicit runtime schema validation; integer-only resources; reject unknown IDs |
| Stale cycle state | Revalidate cycle status and version inside transaction |
| Malformed persisted data | Versioned JSON with explicit validators; safe fallback to fresh state |
| Client clock manipulation | Cycle IDs and deadlines derived only from server `Date` |
| Logged-out abuse | Read-only gameplay for logged-out visitors; mutations require trusted identity |
| Secret leakage | No secrets in client bundle or post data |

## 6. Gameplay and UX weaknesses addressed from scratch

- City must visibly respond to player actions: incident markers, district severity overlays, resource commitments and resolved states all derive from authoritative state.
- Community directive must have mechanical impact: winning directive grants capacity bonuses to matching incident categories at resolution.
- Fairness: no single player can resolve or ruin a cycle; one dispatch per player; low-participation fallback grants a baseline "city crew" contribution that is explicitly labelled as such (never fake players).
- First 15 seconds: inline splash shows today's crisis and community status; one tap opens the playable map with incidents already selectable.
- Mobile: compact vertical layout, tabbed views, large touch targets, list alternative to map selection.

## 7. Prioritized implementation roadmap

1. **Phase 1:** Scaffold verified Devvit Web project; build and typecheck; create post-creation menu and demo post helper.
2. **Phase 2:** Pure domain types, scenario library, validation, daily selection, resource accounting, dispatch validation, consequence engine, scoring — with unit tests.
3. **Phase 3:** Redis repository + service layer with transactional dispatch, idempotency, streaks, leaderboard, reports, lazy/cron resolution; integration and concurrency tests.
4. **Phase 4:** React client: isometric map, incident list, dispatch flow, community panel, report, history, leaderboard, help.
5. **Phase 5:** Polish: design tokens, reduced motion, keyboard access, mobile layout, error states, onboarding.
6. **Phase 6:** Verification: typecheck, lint, unit/integration/concurrency tests, production build; document actual Devvit testing steps requiring credentials.
7. **Phase 7:** README and final implementation report with honest verification status.

## 8. Audit status

This audit is a baseline. Each phase below updates the implementation report with actual commands run and results. No feature will be marked verified without executed evidence.

## 9. Post-implementation status

All eight implementation phases were executed in order. The final state is recorded in `CIVIC_SHIFT_FINAL_IMPLEMENTATION_REPORT.md`, including:

- Phase 1 — Devvit Web project scaffolded and verified against official 0.15 documentation; build produces the expected client and CommonJS server artifacts.
- Phase 2 — pure playable loop implemented (scenarios, resources, dispatch, scoring, resolution) with unit tests.
- Phase 3 — shared community simulation and transactional Redis/in-memory repositories implemented with concurrency and integration tests.
- Phase 4 — deterministic daily engine, validated 12-scenario library, rollover and fallback implemented.
- Phase 5 — isometric SVG renderer connected to authoritative state, with SSR render tests.
- Phase 6 — Interactive Post menus, streaks, achievements, share prompt and logged-out handling implemented; live Reddit verification remains blocked by credentials.
- Phase 7 — responsive layout, design tokens, reduced-motion support, keyboard access and accessible labels implemented.
- Phase 8 — `tsc --build`, `eslint src`, `vitest run` (106 tests) and `vite build` all pass locally. Devvit upload and playtest were subsequently performed successfully (app `civic-shift`, test subreddit `r/civic_shift_dev`, version v0.0.1.45). Two-account live multiplayer QA is still a manual step.

No critical placeholder remains in the codebase. The only unverified area is live platform execution, documented as a blocker rather than claimed as complete.

## 10. Visual audit (production-grade pass)

- City data (`src/shared/city.ts`) is solid: 20×20 grid, 10 districts, ~150 buildings, stable IDs, road graph, river/bridges, park and plaza terrain.
- SVG renderer (`IsoMap.tsx`) draws all terrain types and simple building shapes; 3D renderer (`City3D.tsx`) draws grass as a single plane and ignores `park`/`plaza` tiles.
- `City3D.tsx` still renders a purely decorative outer ring (`ringGeometry` at radius 9.4) with no gameplay meaning — remove.
- Incident beacons exist, but incidents do not yet visibly alter buildings/roads (fire, smoke, flooding, barriers).
- Units are authoritative entities with routes and ETAs, but are not selectable and their routes are not visualised.
- District chips focus the camera but district boundaries are not highlighted.
- Ambient cars are decorative traffic; this is acceptable if kept distinct from authoritative units.
- Road markings in 3D are minimal (one centre dash per tile); no crosswalks or signals.

Implementation priority: remove decorative ring, render park/plaza terrain in 3D, add incident environmental effects, make units selectable, visualise routes, highlight focused districts, add crosswalks/signals, and mirror key effects in the SVG fallback.
