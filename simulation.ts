export type Seconds = number;
export type Point = [x: number, y: number];
export type Stop = [...Point, arrival: Seconds];
export type Plan = { id: string; a: number; r: [Stop[], Stop[]] };
export type Group = Plan & { p: Point };
export type State = { g: Group[]; t: Seconds };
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
  kind: "arrival" | "boundary";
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
    t: state.t,
    g: state.g.map(({ id, p }) => {
      const plan = byId.get(id);
      if (!plan || !route(plan) || !validRoute(route(plan), state.t))
        throw new Error("Invalid plan for " + id);
      return structuredClone({ id, p, a: plan.a, r: plan.r });
    }),
  };
  const events: TurnEvent[] = [];
  const g = structuredClone(start.g);
  for (const group of g) {
    const id = group.id;
    for (const [x, y, arrival] of route(group)) {
      if (arrival > t) break;
      events.push({ id, t: arrival, p: [x, y], kind: "arrival" });
    }
    group.p = pos(group, t, start.t);
    if (!route(group).some((stop) => stop[2] === t))
      events.push({ id, t, p: [...group.p], kind: "boundary" });
    for (const i of [0, 1])
      group.r[i] = group.r[i].filter((stop) => stop[2] > t);
  }
  events.sort((a, b) => a.t - b.t);
  return { start, next: { t, g }, events, seed };
}

export function playbackGroup(group: Group, events: TurnEvent[]): Group {
  const stops: Stop[] = events
    .filter((e) => e.id === group.id)
    .map((e) => [...e.p, e.t]);
  return { ...group, a: 0, r: [stops, []] };
}
