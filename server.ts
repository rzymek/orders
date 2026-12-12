import { scriptedOrders, settle } from "./match.ts";
import { issues } from "./simulation.ts";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  opening,
  version,
  rules,
  briefs,
  points,
  type Round,
  type Seat,
} from "./match.ts";
import { type Plan, type State } from "./simulation.ts";

type Pair<T> = [T, T];
type Match = {
  practice?: { seed: number; previous?: number[] };
  version: string;
  states: Pair<State>;
  drafts: Pair<Plan[]>;
  locked: Pair<boolean>;
  history: Pair<Round>[];
};
const hash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
function plans(state: State): Plan[] {
  return state.g.map(({ id, a, r }) => ({ id, a, r }));
}
function validate(state: State, input: Plan[]) {
  if (!Array.isArray(input) || input.length !== state.g.length) throw Error();
  return state.g.map(({ id }, i) => {
    const { id: key, a, r } = input[i];
    if (
      key !== id ||
      ![0, 1].includes(a) ||
      !Array.isArray(r) ||
      r.length !== 2
    )
      throw Error();
    for (const path of r) {
      if (!Array.isArray(path) || path.length > 64) throw Error();
      for (const stop of path) {
        if (
          !Array.isArray(stop) ||
          stop.length !== 3 ||
          !stop.every(Number.isFinite) ||
          stop[0] < 0 ||
          stop[0] > 1600 ||
          stop[1] < 0 ||
          stop[1] > 900 ||
          !Number.isInteger(stop[2]) ||
          stop[2] < 0 ||
          stop[2] > 900
        )
          throw Error();
      }
    }
    return { id, a, r };
  });
}
export function service(path: string) {
  const db = new DatabaseSync(path);
  db.exec(
    "CREATE TABLE IF NOT EXISTS matches (amber TEXT UNIQUE, blue TEXT UNIQUE, data TEXT NOT NULL)",
  );
  const html = readFileSync("Orders.html", "utf8").replace(
    "<header>",
    '<header><button id="create" onclick="createMatch()">New match</button><button onclick="practice()">Practice</button>',
  );
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    function send(status: number, data: unknown) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    }
    try {
      if (req.url === "/" && req.method === "GET") {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(html);
        return;
      }
      if (
        req.method !== "POST" ||
        req.headers["content-type"] !== "application/json"
      )
        return send(404, {});
      let raw = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        raw += part;
        if (raw.length > 64000) return send(413, {});
      }
      const body = JSON.parse(raw);
      const key = hash(req.headers.authorization ?? "");
      if (
        ["/api/create", "/api/practice", "/api/retry"].includes(req.url ?? "")
      ) {
        let practice: Match["practice"];
        if (req.url === "/api/practice")
          practice = { seed: randomBytes(4).readUInt32LE() };
        if (req.url === "/api/retry") {
          const row = db
            .prepare("SELECT data FROM matches WHERE amber=?")
            .get(key);
          if (!row) return send(401, {});
          const prior: Match = JSON.parse(String(row.data));
          if (!prior.practice || prior.history.length !== 5)
            return send(409, {});
          practice = {
            seed: prior.practice.seed,
            previous: [points(0, prior.states[0]), points(1, prior.states[1])],
          };
        }

        const tokens = [
          randomBytes(32).toString("hex"),
          randomBytes(32).toString("hex"),
        ];
        const states = opening();
        const match: Match = {
          version,
          practice,
          states,
          drafts: [plans(states[0]), plans(states[1])],
          locked: [false, false],
          history: [],
        };
        if (practice) match.drafts[1] = scriptedOrders(practice.seed);
        db.prepare("INSERT INTO matches VALUES(?,?,?)").run(
          hash(tokens[0]),
          hash(tokens[1]),
          JSON.stringify(match),
        );
        return send(201, {
          links: tokens.slice(0, practice ? 1 : 2).map((token) => "/#" + token),
        });
      }

      const row = db
        .prepare("SELECT rowid,amber,data FROM matches WHERE amber=? OR blue=?")
        .get(key, key);
      if (!row) return send(401, {});
      const seat: Seat = row.amber === key ? 0 : 1;
      const match: Match = JSON.parse(String(row.data));
      if (match.version !== version)
        return send(409, { error: "Scenario version unavailable" });
      const turn = match.history.length + 1;
      if (req.url === "/api/draft" || req.url === "/api/commit") {
        if (body.turn !== turn || turn > 5)
          return send(409, { error: "Stale turn" });
        const draft = validate(match.states[seat], body.plans);
        const commit = req.url === "/api/commit";
        if (match.locked[seat]) {
          if (
            !commit ||
            JSON.stringify(draft) !== JSON.stringify(match.drafts[seat])
          )
            return send(409, { error: "Plan locked" });
        } else {
          match.drafts[seat] = draft;
          if (commit) {
            const current = match.states[seat];
            const errors = issues({
              ...current,
              g: current.g.map((g, i) => ({ ...g, ...draft[i] })),
            });
            if (errors.length) return send(422, { errors });
            match.locked[seat] = true;
            if (match.practice) match.locked[1] = true;
            if (match.locked.every(Boolean)) {
              const result = settle(match.states, match.drafts);
              match.history.push(result);
              match.states = [result[0].turn.next, result[1].turn.next];
              match.drafts = [plans(match.states[0]), plans(match.states[1])];
              match.locked = [false, false];
            }
          }
          // Persist both locks and any outcome in one conditional write.
          const updated = db
            .prepare("UPDATE matches SET data=? WHERE rowid=? AND data=?")
            .run(JSON.stringify(match), row.rowid, row.data);
          if (!updated.changes) return send(409, { error: "Refresh match" });
        }
      } else if (req.url !== "/api/view") return send(404, {});
      const state = match.states[seat];
      send(200, {
        version,
        seat,
        practice: !!match.practice,
        brief: briefs[seat],
        rules,
        turn: match.history.length + 1,
        state,
        draft: match.drafts[seat],
        locked: match.locked[seat],
        score: points(seat, state),
        history: match.history.map((r) => r[seat]),
        ...(match.history.length === 5
          ? {
              review: {
                practice: match.practice,
                briefs,
                scores: [
                  points(0, match.states[0]),
                  points(1, match.states[1]),
                ],
                rounds: match.history,
              },
            }
          : {}),
      });
    } catch {
      send(400, { error: "Invalid request" });
    }
  });
  server.on("close", () => db.close());
  return server;
}
if (import.meta.main)
  service(process.env.ORDERS_DB ?? "orders.sqlite").listen(
    Number(process.env.PORT ?? 3000),
    process.env.HOST ?? "127.0.0.1",
  );
