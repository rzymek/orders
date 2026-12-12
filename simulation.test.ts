import assert from "node:assert/strict";
import { test } from "node:test";
import { linden, resolveTurn, playbackGroup, pos } from "./simulation.ts";

test("five-turn Linden Valley solution", () => {
  let state = structuredClone(linden.initial);
  state.g[4].r[0] = [[750, 200, 120]];
  state.g[5].r[0] = [[990, 640, 120]];
  for (let turn = 1; turn <= 5; turn++) {
    const result = resolveTurn(state, state.g, 0);
    assert.equal(result.next.t, turn * 180);
    for (const group of state.g) {
      const track = playbackGroup(group, result.events);
      for (const offset of [0, 60, 120, 150, 180]) {
        const t = state.t + offset;
        const actual = pos(track, t, state.t),
          expected = pos(group, t, state.t);
        assert.ok(
          Math.hypot(actual[0] - expected[0], actual[1] - expected[1]) < 1e-9,
        );
      }
    }
    state = result.next;
  }
  const [north, south] = linden.depots;
  assert.deepEqual(
    state.g.map((g) => g.p),
    [north, north, south, south, north, south],
  );
});

test("boundary arrivals, unfinished legs and inactive alternatives", () => {
  const state = structuredClone(linden.initial);
  const plans = structuredClone(state.g).reverse();
  const a = plans.find((g) => g.id === "A")!;
  a.r[1].unshift([1, 1, 180]);
  const before = structuredClone(plans);
  const result = resolveTurn(state, plans, 42);
  assert.deepEqual(state, linden.initial);
  assert.deepEqual(plans, before);
  assert.deepEqual(result.next.g[0].p, [482.5, 395]);
  assert.deepEqual(result.next.g[0].r, [a.r[0].slice(1), a.r[1].slice(1)]);
  assert.deepEqual(result.next.g[1].p, [440, 170]);
  assert.deepEqual(result.next.g[1].r[0], [[750, 200, 420]]);
  assert.deepEqual(
    result.events.filter((e) => e.kind === "arrival").map((e) => [e.id, e.t]),
    [
      ["A", 120],
      ["D", 120],
      ["B", 180],
      ["C", 180],
    ],
  );
  assert.deepEqual(resolveTurn(state, plans.reverse(), 42), result);
});

test("reject invalid active timestamps", () => {
  for (const t of [-1, 0, 120, 119, 901, NaN, Infinity, 120.5]) {
    const plans = structuredClone(linden.initial.g);
    plans[0].r[0][1][2] = t;
    assert.throws(() => resolveTurn(linden.initial, plans, 0), /Invalid plan/);
  }
});

import { crossing, issues } from "./simulation.ts";
test("two schedules deliver three per depot at Mill Crossing", () => {
  for (const times of [
    [600, 300, 360, 420, 780, 780],
    [780, 420, 360, 600, 600, 780],
  ]) {
    let state = crossing();
    state.g.forEach(
      (g, i) =>
        (g.r[0] = [[...linden.depots[[0, 0, 1, 1, 0, 1][i]], times[i]]]),
    );
    for (let i = 0; i < 5; i++) {
      assert.deepEqual(issues(state), []);
      state = resolveTurn(state, state.g, 0).next;
    }
    assert.deepEqual(
      state.g.map((g) => g.docked),
      [0, 0, 1, 1, 0, 1],
    );
  }
});
test("reject impossible travel and double bookings", () => {
  const state = crossing();
  state.g[0].r[0] = [[750, 200, 60]];
  assert.throws(() => resolveTurn(state, state.g, 0));
  state.g[0].r[0][0][2] = 600;
  state.g[1].r[0] = [[750, 200, 720]];
  assert.throws(() => resolveTurn(state, state.g, 0));
});

import { branchAt, effectiveTime } from "./simulation.ts";
test("prepared switch moves immediately while a revision waits one minute", () => {
  const s = crossing(),
    a = s.g[0];
  a.r[0] = [
    [300, 390, 180],
    [420, 390, 360],
  ];
  branchAt(a, 0);
  a.r[1].push([300, 510, 360]);
  a.a = 0;
  const next = resolveTurn(s, s.g, 0).next;
  const group = next.g[0];
  group.a = 1;
  assert.equal(effectiveTime(next, group), 180);
  assert.deepEqual(resolveTurn(next, next.g, 0).next.g[0].p, [300, 510]);
  group.r[1][0][1] = 490;
  assert.equal(effectiveTime(next, group), 240);
  const turn = resolveTurn(next, next.g, 0);
  assert.deepEqual(
    pos(playbackGroup(group, turn.events), 240, 180),
    [300, 390],
  );
  assert.deepEqual(turn.next.g[0].p, [300, 490]);
});

test("seeded unloading explains missed deadlines and replays exactly", () => {
  const s = crossing();
  s.g[0].r[0] = [[750, 200, 900]];
  let next = s;
  for (let i = 0; i < 4; i++) next = resolveTurn(next, next.g, 0).next;
  const outcomes = Array.from({ length: 32 }, (_, i) =>
    resolveTurn(next, next.g, i + 1),
  );
  const late = outcomes.find((turn) => turn.next.g[0].completeAt === 960)!;
  assert.ok(late);
  assert.ok(outcomes.some((turn) => turn.next.g[0].completeAt === 900));
  assert.equal(late.events.find((e) => e.id === "A")?.delay, 60);
  assert.deepEqual(resolveTurn(next, next.g, late.seed), late);
});
