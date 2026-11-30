# CIVIC SHIFT — Two-account multiplayer QA protocol

Automated tests prove two identities share authoritative state, but only real Reddit accounts can prove the live Devvit integration. This is the exact manual sequence.

## Setup

1. You need two Reddit accounts:
   - **Account A** — the developer account that installed the app (`u/MiserableUmpire8987`).
   - **Account B** — any second account. It does not need developer access.
2. Use two separate browser profiles (or one normal + one incognito window) so both accounts can be signed in simultaneously.
3. Ensure playtest is running:
   ```bash
   cd "/home/izzy/Videos/CIVIC SHIFT"
   NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection" npx devvit playtest
   ```
4. Wait for `Updating... done` / `Playtest ready`.

## Test 1 — shared city

- [ ] Open the demo post in **A** and **B**: `https://www.reddit.com/r/civic_shift_dev/?playtest=civic-shift`
- [ ] Both see the same scenario title, day number, resources and missions.
- [ ] Both see the incident beacons at the same locations.

## Test 2 — presence

- [ ] In A, confirm the top bar shows a responder chip for A.
- [ ] In B, confirm a responder chip for B appears (allow ~30s for heartbeat).
- [ ] Close B's tab; after ~90s A's presence list should drop B (stale timeout).

## Test 3 — dispatch and shared progress

- [ ] A selects an incident, clicks **Inspect**, then **Deploy unit** (1–3 units).
- [ ] A sees a unit appear and travel along the road route.
- [ ] B refreshes (or waits for realtime) and sees:
  - contributor count increased,
  - the same unit in the field,
  - the incident's committed count increased.
- [ ] A cannot dispatch again (action-point limit).

## Test 4 — cooperative mission

- [ ] B selects the *same* mission and clicks **Inspect** / **Work** once the unit arrives.
- [ ] A sees mission progress increase without refreshing (Realtime), or after a manual refresh.
- [ ] Both see the objective chain advance.

## Test 5 — directive vote

- [ ] A votes for **Protect People**.
- [ ] B sees vote count `1` and can vote once for a different directive.
- [ ] Neither can vote twice.

## Test 6 — road and building actions

- [ ] A selects a road and clicks **Close**.
- [ ] B sees the road turn red and any newly deployed unit route around it.
- [ ] A or B clicks **Repair (1 kit)**; road returns to open and kit count drops.
- [ ] A selects a building, **Survey**, then **Repair with kit** repeatedly; B sees scaffolding then restored state.

## Test 7 — persistence / reconnection

- [ ] Close both tabs, reopen after a few minutes.
- [ ] Scores, streaks, mission progress, road states and building conditions are unchanged.
- [ ] Use moderator **[QA] Force daily resolution** to resolve the cycle; both accounts see the same report and a fresh shift.

## Pass criteria

All boxes checked, no console errors, and the playtest terminal shows no `[civic] ... failed` lines.

If a step fails, note the step number, which account observed it, and paste the browser console error into the task.
