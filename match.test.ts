import { test } from "node:test";
import assert from "node:assert/strict";
import { opening, points, settle } from "./match.ts";
test("shared slots use earliest arrivals, then alternating priority", () => {
  const states = opening();
  for (const state of states) state.g[2].r[0] = [[750, 200, 180]];
  const [a, b] = settle(states, [states[0].g, states[1].g]);
  assert.deepEqual(b.denied, ["C"]);
  assert.equal(points(0, a.turn.next), 5);
  assert.equal(points(1, b.turn.next), 0);
  const next = [a.turn.next, b.turn.next] as typeof states;
  for (const state of next) state.g[1].r[0] = [[750, 200, 360]];
  // B cannot reach in two minutes after dispatch. Use a staged waypoint.
  for (const state of next) state.g[1].p = [700, 200];
  const tied = settle(next, [next[0].g, next[1].g]);
  assert.deepEqual(tied[0].denied, ["B"]);
  assert.equal(points(1, tied[1].turn.next), 2);
  next[0].g[1].r[0][0][2] = 300;
  assert.deepEqual(settle(next, [next[0].g, next[1].g])[1].denied, ["B"]);
});
