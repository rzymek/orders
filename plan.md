# ORDERS development plan

The next playable milestone is a private two-player match in Linden Valley. Each player draws a plan, commits independently, watches the same three minutes from their own perspective and can return tomorrow to finish the game.

## Starting point

At `0b04f45`, the TypeScript prototype supports six courier groups, two routes per group, arrival editing, rehearsal, a local snapshot and replay of the last turn. Terrain is illustrative. Players set travel times directly, so any distance can be covered in a minute. The main challenge is learning the controls.

Keep the desktop map, graphical orders, flat group selection, untimed planning and three-minute autonomous turns. Preserve the standalone solo build. Use TypeScript throughout.

## 1. Separate simulation from playback — first pull request

- [x] Capture the existing five-turn solution as a regression fixture in addition to the Playwright test.
- [x] Extract typed scenario, group, stop, plan and turn records from `game.ts`. Give groups stable IDs and distinguish map coordinates from simulation seconds.
- [x] Implement a pure `resolveTurn(state, plans, seed)` that returns the next state and timestamped events. Resolve once on commitment. Let the browser render the result at any speed.
- [x] Test stops exactly on a turn boundary, unfinished legs, inactive alternatives, invalid timestamps and unchanged input data.

**Done when** normal playback, skipping and replaying produce identical end states. Rehearsal and timeline scrubbing leave the draft unchanged. The existing browser test still passes with `npm test`.

## 2. Make planning choices matter

- [x] Keep the original puzzle as a tutorial. Add a second fictional courier puzzle with minimum travel times and limited depot capacity. Show the earliest feasible arrival while drawing.
- [x] Highlight invalid stops and explain how to fix them. Warn about idle groups. Validate only against information available to the player.
- [x] Let players prepare a branch at a future stop. At planning boundaries, show the effective time of a prepared switch versus a newly drawn revision. Test shorter delays for prepared switches.
- [x] Add moderate, seeded schedule variation after deterministic tests pass. Rehearsal shows the intended schedule. Replay explains actual delays.

**Done when** two distinct schedules can solve the puzzle, impossible timing is rejected, and a player can explain a missed deadline from replay. Aim for 15–30 minutes of untimed solo play.

## 3. Build one complete two-player scenario

- [x] Give each player a private briefing and different scoring rules. For example, one courier service scores early arrivals while the other scores deliveries spread across both depots. Publish the shared capacity and tie rules before commitment.
- [x] Add a Node.js service with private invitation links, separate player identities and durable storage for drafts, commitments, resolved turns and scenario versions.
- [x] Lock each submitted plan. Resolve both together exactly once, regardless of submission order. Reject stale turn numbers and handle duplicate requests safely.
- [x] Send each browser only its permitted briefing, events and score. Keep the opponent’s draft and hidden objectives on the server until the final review.
- [x] Use the same match flow for live and asynchronous play. Allow independent playback, reconnection and resumption after a server restart.

**Done when** two isolated browser sessions finish a match, including a disconnect after the first commitment. Verify that neither client receives private opponent data and that simultaneous submissions produce one result.

## 4. Review and playtest

- [x] Build a full-match timeline with original plans, revisions, observed events and final scoring. Reveal both objectives after the match. Keep in-play reports qualitative and expose calculations in review.
- [x] Test a scripted solo opponent with repeatable seeds and a retry option. Compare attempts against the same starting conditions.
- [ ] Playtest with 4, 12 and 20 groups. Record planning time, accidental submissions, confusing symbols and unexplained outcomes. Target roughly one hour for live matches without imposing a timer.
- [ ] Use playtest results to tune delay, variability and scenario length before adding more content.

## Decisions to revisit

Choose a contemporary or WWII historical setting after the first multiplayer playtest. Keep the initial scenarios fictional and the rules abstract. Defer a scenario editor, campaign progression, mobile layouts and a sophisticated computer opponent.

### Group-count checks · 2026-12-12

Chromium completed all five turns with 4, 12 and 20 groups at 1440 × 900. Scripted first-turn route entry took 1.26, 2.18 and 4.01 seconds respectively. Final depot counts were 2/2, 6/6 and 10/10. Each run recorded exactly five planning intervals and no page errors. These measurements cover automated interaction only.

Use `npm run playtest -- --human` to collect player planning times, accidental submissions, confusing symbols and unexplained outcomes. Human observations and live match duration remain outstanding. Keep the current dispatch and unloading rules until those sessions provide evidence for changes.
