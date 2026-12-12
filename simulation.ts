export type Seconds = number;
export type Point = [x: number, y: number];
export type Stop = [...Point, arrival: Seconds];
export type Plan = { id: string; a: number; r: [Stop[], Stop[]] };
export type Group = Plan & {
  completeAt?: Seconds;
  issued?: Plan["r"];
  docked?: number;
  p: Point;
};
export type State = { crossing?: boolean; g: Group[]; t: Seconds };
export type Scenario = {
  depots: Point[];
  initial: State;
  duration: Seconds;
  turnLength: Seconds;
};
export type TurnEvent = {
  id: string;
  t: Seconds;
  p: Point;
  delay?: Seconds;
  kind: "arrival" | "boundary" | "dispatch";
};
export type Turn = {
  start: State;
  next: State;
  events: TurnEvent[];
  seed: number;
};

const depots: Point[] = [
    [750, 200],
    [990, 640],
  ],
  initial: State = {
    t: 0,
    g: (
      [
        [240, 390],
        [520, 210],
        [840, 350],
        [600, 650],
        [355, 610],
        [1070, 390],
      ] as Point[]
    ).map((p, i): Group => ({
      id: "ABCDEF"[i],
      p,
      a: 0,
      r: [
        (
          [
            [
              [405, 380, 120],
              [560, 410, 240],
              [750, 200, 420],
            ],
            [
              [440, 170, 180],
              [750, 200, 420],
            ],
            [
              [890, 500, 180],
              [990, 640, 300],
            ],
            [
              [710, 670, 120],
              [990, 640, 360],
            ],
            [],
            [],
          ] as Stop[][]
        )[i],
        i
          ? []
          : [
              [440, 170, 240],
              [750, 200, 480],
            ],
      ],
    })),
  };

export const linden: Scenario = {
  initial,
  depots,
  duration: 900,
  turnLength: 180,
};
export const route = (g: Plan) => g.r[g.a];
export function validRoute(stops: Stop[], start: Seconds) {
  for (const [, , t] of stops) {
    if (!Number.isInteger(t) || t <= start || t > linden.duration) return false;
    start = t;
  }
  return true;
}
export function pos(g: Group, t: Seconds, start: Seconds): Point {
  let [x, y] = g.p;
  for (let [u, v, b] of route(g)) {
    if (t < b) {
      let f = (t - start) / (b - start);
      return [x + (u - x) * f, y + (v - y) * f];
    }
    x = u;
    y = v;
    start = b;
  }
  return [x, y];
}

// The tutorial has no schedule variation. Keep the seed with the turn.
export function resolveTurn(state: State, plans: Plan[], seed: number): Turn {
  const t = state.t + linden.turnLength;
  if (!Number.isInteger(state.t) || state.t < 0 || t > linden.duration)
    throw new RangeError("Invalid turn time");
  const byId = new Map(plans.map((p) => [p.id, p]));
  if (plans.length !== state.g.length || byId.size !== plans.length)
    throw new Error("Expected one plan per group");
  const start: State = {
    ...(state.crossing ? { crossing: true } : {}),
    t: state.t,
    g: state.g.map(({ id, p, docked, issued, completeAt }) => {
      const plan = byId.get(id);
      if (!plan || !route(plan) || !validRoute(route(plan), state.t))
        throw new Error("Invalid plan for " + id);
      return structuredClone({
        ...(completeAt ? { completeAt } : {}),
        ...(issued ? { issued } : {}),
        ...(docked === undefined ? {} : { docked }),
        id,
        p,
        a: plan.a,
        r: plan.r,
      });
    }),
  };
  if (issues(start).length) throw new Error("Infeasible plan");
  const events: TurnEvent[] = [];
  const g = structuredClone(start.g);
  for (const group of g) {
    const id = group.id;
    const depart = effectiveTime(start, group);
    if (depart > start.t && route(group).length)
      events.push({ id, t: depart, p: [...group.p], kind: "dispatch" });
    for (const [x, y, arrival] of route(group)) {
      if (arrival > t) break;
      const event: TurnEvent = { id, t: arrival, p: [x, y], kind: "arrival" };
      if (state.crossing && depotAt([x, y]) >= 0) {
        group.docked = depotAt([x, y]);
        const delay = unloadingDelay(seed, id, arrival);
        group.completeAt = arrival + delay;
        if (delay) event.delay = delay;
      }
      events.push(event);
    }
    group.p = pos(group, t, depart);
    if (!route(group).some((stop) => stop[2] === t))
      events.push({ id, t, p: [...group.p], kind: "boundary" });
    for (const i of [0, 1])
      group.r[i] = group.r[i].filter((stop) => stop[2] > t);
    if (state.crossing) group.issued = structuredClone(group.r);
  }
  events.sort((a, b) => a.t - b.t);
  return { start, next: { ...start, t, g }, events, seed };
}

export function playbackGroup(group: Group, events: TurnEvent[]): Group {
  const stops: Stop[] = events
    .filter((e) => e.id === group.id)
    .map((e) => [...e.p, e.t]);
  return { ...group, a: 0, r: [stops, []] };
}

export function crossing(): State {
  const state = structuredClone(initial);
  for (const group of state.g) group.r = [[], []];
  return { ...state, crossing: true };
}
export function depotAt([x, y]: number[]) {
  return depots.findIndex(([u, v]) => Math.hypot(u - x, v - y) <= 44);
}
// One map unit per second, rounded up to the editor's next whole minute.
export function earliest(from: number[], to: number[], start: Seconds) {
  return (
    Math.ceil(
      (start +
        Math.max(1, Math.hypot(to[0] - from[0], to[1] - from[1]) - 1e-8)) /
        60,
    ) * 60
  );
}
export type Issue = { id: string; index: number; message: string };
export function issues(state: State) {
  const result: Issue[] = [];
  const slots = new Map<string, string>();
  for (const g of state.g) {
    let from: number[] = g.p,
      t = effectiveTime(state, g);
    const stops = route(g);
    stops.forEach((p, index) => {
      const add = (message: string) =>
        result.push({ id: g.id, index, message });
      if (!validRoute([p], t))
        add("Choose a time after " + clock(t) + " by 08:30");
      else if (state.crossing) {
        const min = earliest(from, p, t);
        if (g.docked !== undefined)
          add("Delivered groups must stay at the depot");
        else if (p[2] < min)
          add(
            min > 900
              ? "Move closer or remove this stop"
              : "Allow travel until " + clock(min),
          );
        const depot = depotAt(p);
        if (depot >= 0) {
          if (index !== stops.length - 1) add("End the route at the depot");
          const key = depot + "/" + Math.ceil(p[2] / 180);
          const other = slots.get(key);
          if (other) add("Share with " + other + " by choosing another turn");
          else slots.set(key, g.id);
        }
      }
      from = p;
      t = p[2];
    });
  }
  return result;
}
export function clock(t: Seconds) {
  return new Date((29700 + Math.floor(t)) * 1000).toISOString().slice(11, 16);
}

// Both routes are issued together. A later edit requires a fresh dispatch.
export function effectiveTime(state: State, g: Group) {
  if (!state.crossing || !state.t) return state.t;
  const issued = g.issued?.[g.a];
  const unchanged =
    issued && JSON.stringify(issued) === JSON.stringify(route(g));
  return state.t + (unchanged ? 0 : 60);
}
export function branchAt(g: Group, index: number) {
  const prefix = structuredClone(route(g).slice(0, index + 1));
  g.a ^= 1;
  g.r[g.a] = prefix;
}

// Seed zero runs deterministic fixtures. Independent draws keep group order irrelevant.
export function unloadingDelay(seed: number, id: string, arrival: Seconds) {
  if (!seed) return 0;
  let n = seed ^ Math.imul(arrival, 0x9e3779b1);
  for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 16), 0xc2b2ae35);
  return n >>> 0 < 0x40000000 ? 60 : 0;
}
