# CIVIC SHIFT

**One city. One crisis a day. One community deciding its future.**

CIVIC SHIFT is a daily emergency-response game that runs inside a Reddit post. Every day the whole subreddit wakes up to the same ten incidents in a shared city: a fire, a flood, a blackout, a road collapse and more. Players send crews, fix incidents, vote on the city's plan and climb the daily board, alone, with their crew and with their community.

**Play it:** [r/CivicShiftDaily](https://www.reddit.com/r/CivicShiftDaily/comments/1ygfcyr/civic_shift_todays_city_crisis/)

---

## How to play (about 2 minutes)

1. **Open today's post.** The start screen shows the date, the day's crisis, how much of the city is fixed and your own stats.
2. **Pick an incident.** Each card on the left is a live incident with a severity and the unit it needs.
3. **Press your next step.** One button walks you through it: **inspect → send a crew → stabilize → repair**. Each step costs one action; you have **40 actions a day**, enough to work on every incident.
4. **Vote on tonight's city plan.** The winning directive gives every matching incident +2 units.
5. **See your result.** When your shift is done, a result card shows your city grid, points, rank and streak, with one tap to post it in the comments, join the subreddit for tomorrow, or try the Daily Rush.

The city resolves at the UTC day rollover. Tomorrow you get a new crisis, and the city remembers what was fixed and what was left behind.

## Ways to compete

| Mode | What it is |
| --- | --- |
| **Shared city** | Everyone works on the same city. Crews and repair kits come from one shared pool; each player may spend at most a third of it, so fixing the whole city takes a community. |
| **Daily Rush** ⏱ | Your own private copy of today's ten incidents, with the full pool and 30 minutes on the clock. Everyone gets the same incidents and rules, so it is a fair solo race. |
| **Crews** | Join Fire 🔥, Grid ⚡, Water 💧 or Rescue 🚑. Your points count for your crew too. Crews stay balanced, and you can switch once a day before you score. |
| **Seasons** | Each week, your daily city points plus your Daily Rush score move you between Bronze 🥉, Silver 🥈, Gold 🥇 and Commander 🎖️ divisions. |
| **Streaks** | Play on consecutive days to build a 🔥 streak. |

## Why it belongs on Reddit

- **A new crisis every day**, the same for everyone in the subreddit, so the comments have something to talk about.
- **Your result is a comment.** The emoji grid (🟩 fixed, 🟨 worked on, ⬛ untouched) makes every shift easy to share and compare.
- **The community vote changes the outcome**, not just a poll.
- **Your Reddit identity is your player.** Scores, streaks and crews come from the server, never from the browser.
- Comments are for discussion only: the game never reads comment text as commands and never rewards comment spam.

## The city

- A 20×20 city with 10 districts, about 150 buildings, roads, bridges, a river and parks.
- **Two views of the same simulation:** a light 2D map and a full 3D city with day/night lighting, weather, traffic, pedestrians and emergency vehicles that drive real routes.
- **70 incident types**, each with its own visuals, objectives and sound: fires with smoke and embers, floods that close roads and reroute crews, blackouts that darken whole blocks, collapses, contamination and more.
- **Consequences you can see:** incidents nobody works on get worse every 20 minutes (up to 3 times), a rising river floods low roads, and repairs leave the city visibly restored the next day.
- **Audio:** a dispatcher announces each incident, with ambient city sound and captions. Audio is optional and never autoplays.

## Fair play

- One authoritative city per subreddit, stored in Redis. Every change runs in a transaction with a version check, so two players can never spend the same unit.
- Every action carries an idempotency key, so a double-click is never counted twice.
- All timing comes from the server, so a faster connection gives no advantage in the Daily Rush.
- Logged-out visitors can watch the city but cannot act.

## For moderators

Install the app, then choose **Start today's Civic Shift** from the subreddit menu to create the daily post. Daily resolution runs automatically at 00:05 UTC.

---

## For developers

Built with Devvit Web, React 19, Three.js / React Three Fiber, Hono, Redis, TypeScript, Vite and Vitest.

```text
src/shared/   Game rules: scenarios, daily selection, engine, scoring, crews,
              seasons, Daily Rush, routing, validation, world simulation
src/server/   Hono API routes, trusted Reddit context, Redis repository
src/client/   React app: 2D SVG map, 3D city, HUD, splash screen, audio
```

Key files:

- `src/shared/engine.ts`: operations, resources and deterministic daily resolution.
- `src/shared/daily.ts`: picks today's ten incidents from a date seed, so every player gets the same set.
- `src/shared/poolRules.ts`: the shared pool's fair-share and emergency-reserve rules.
- `src/shared/rush.ts`, `crews.ts`, `season.ts`: Daily Rush, crews and seasons.
- `src/server/redis-repository.ts`: WATCH/MULTI/EXEC persistence.

Commands:

```sh
npm install
npm run typecheck   # tsc --build
npm run lint        # eslint src
npm run test:run    # vitest run (366 tests in 43 files)
npm run build       # vite build
npm run deploy      # checks, then devvit upload
```

Test installs whose scope is in `QA_SCOPES` (`src/shared/testing.ts`) get unlimited actions and QA tools; production installs keep the daily rules.

## Assets and license

City artwork is original SVG and 3D geometry made for this project. Audio clips come from public-domain (CC0) Wikimedia Commons sources, processed with ffmpeg; see `AUDIO_ASSETS.md` for the full list. Code is released under BSD-3-Clause.
