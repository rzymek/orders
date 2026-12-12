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
  const html = readFileSync("Orders.html");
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
      if (req.url === "/api/create") {
        const tokens = [
          randomBytes(32).toString("hex"),
          randomBytes(32).toString("hex"),
        ];
        const states = opening();
        const match: Match = {
          version,
          states,
          drafts: [plans(states[0]), plans(states[1])],
          locked: [false, false],
          history: [],
        };
        db.prepare("INSERT INTO matches VALUES(?,?,?)").run(
          hash(tokens[0]),
          hash(tokens[1]),
          JSON.stringify(match),
        );
        return send(201, { links: tokens.map((token) => "/#" + token) });
      }
      const key = hash(req.headers.authorization ?? "");
      const row = db
        .prepare("SELECT rowid,amber,data FROM matches WHERE amber=? OR blue=?")
        .get(key, key);
      if (!row) return send(401, {});
      const seat: Seat = row.amber === key ? 0 : 1;
      const match: Match = JSON.parse(String(row.data));
      if (match.version !== version)
        return send(409, { error: "Scenario version unavailable" });
      const state = match.states[seat];
      const turn = match.history.length + 1;
      if (req.url === "/api/draft") {
        if (body.turn !== turn || turn > 5 || match.locked[seat])
          return send(409, {});
        match.drafts[seat] = validate(state, body.plans);
        db.prepare("UPDATE matches SET data=? WHERE rowid=?").run(
          JSON.stringify(match),
          row.rowid,
        );
      } else if (req.url !== "/api/view") return send(404, {});
      send(200, {
        version,
        seat,
        brief: briefs[seat],
        rules,
        turn,
        state,
        draft: match.drafts[seat],
        locked: match.locked[seat],
        score: points(seat, state),
        history: match.history.map((r) => r[seat]),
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
