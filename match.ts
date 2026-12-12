import {
  crossing,
  resolveTurn,
  depotAt,
  type Plan,
  type Turn,
  type State,
} from "./simulation.ts";

export type Seat = 0 | 1;
export const version = "valley-1";
export const rules =
  "Five turns. Draw up to one arrival per depot per turn. Both services share one slot per depot each turn. Earliest arrival wins. Amber wins exact ties on odd turns, Blue on even turns. A denied group must schedule a new stop to retry. Equal scores draw. Travel covers 60 map units per minute. After turn one, revised routes wait a minute. Prepared routes start immediately. No random delays.";
export const briefs = [
  "Amber · Express service. Earn 6 minus the turn number for each accepted delivery.",
  "Blue · Regional service. Earn 2 points per accepted delivery plus 2 for each North and South pair.",
];
export type Round = { turn: Turn; denied: string[] };
export function opening(): [State, State] {
  return [crossing(), crossing()];
}

export function settle(
  states: [State, State],
  plans: [Plan[], Plan[]],
): [Round, Round] {
  if (states[0].t !== states[1].t) throw new Error("Turn mismatch");
  const resolve = (i: Seat): Round => ({
    turn: resolveTurn(states[i], plans[i], 0),
    denied: [],
  });
  const rounds: [Round, Round] = [resolve(0), resolve(1)];
  const priority = (states[0].t / 180) % 2;
  for (const depot of [0, 1]) {
    const attempts = rounds.flatMap(({ turn }, seat) =>
      turn.events
        .filter((e) => e.kind === "arrival" && depotAt(e.p) === depot)
        .map((e) => ({ seat, ...e })),
    );
    attempts.sort((a, b) => a.t - b.t || (a.seat === priority ? -1 : 1));
    for (const { seat, id } of attempts.slice(1)) {
      const round = rounds[seat];
      const g = round.turn.next.g.find((g) => g.id === id)!;
      delete g.docked;
      delete g.completeAt;
      round.denied.push(id);
    }
  }
  return rounds;
}

export function points(seat: Seat, state: State) {
  const accepted = state.g.filter((g) => g.docked !== undefined);
  if (seat === 0)
    return accepted.reduce(
      (sum, g) => sum + 6 - Math.ceil(g.completeAt! / 180),
      0,
    );
  const north = accepted.filter((g) => g.docked === 0).length;
  return 2 * (accepted.length + Math.min(north, accepted.length - north));
}

// Blue files a full schedule before play and keeps it even after a refusal.
export function scriptedOrders(seed: number): Plan[] {
  let n = seed;
  return crossing().g.map(({ id }, i) => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    const arrival =
      [600, 300, 180, 420, 660, 300][i] + (i !== 2 && n >>> 31 ? 60 : 0);
    return {
      id,
      a: 0,
      r: [
        [[...(i < 3 ? ([750, 200] as const) : ([990, 640] as const)), arrival]],
        [],
      ],
    };
  });
}
