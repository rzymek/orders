import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { service } from "./server.ts";
import { briefs } from "./match.ts";

test("private drafts survive restart", async (t) => {
  const dir = mkdtempSync(tmpdir() + "/orders-");
  const start = async () => {
    const app = service(dir + "/test.sqlite").listen(0, "127.0.0.1");
    await once(app, "listening");
    return app;
  };
  let app = await start();
  const close = async () => {
    app.close();
    await once(app, "close");
  };
  t.after(async () => {
    await close();
    rmSync(dir, { recursive: true });
  });
  const post = (path: string, authorization = "", body = {}) =>
    fetch(
      "http://127.0.0.1:" +
        (app.address() as AddressInfo).port +
        "/api/" +
        path,
      {
        method: "POST",
        headers: { authorization, "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
  const [a, b] = (await (await post("create")).json()).links.map(
    (link: string) => link.slice(2),
  );
  assert.notEqual(a, b);
  assert.equal((await post("view", "unknown")).status, 401);
  const view = async (key: string) => (await post("view", key)).json();
  const plans = (await view(a)).draft;
  plans[0].r[0] = [[321.25, 390, 120]];
  assert.equal((await post("draft", a, { turn: 1, plans })).status, 200);
  await close();
  app = await start();
  assert.deepEqual((await view(a)).draft, plans);
  const other = await view(b);
  assert.equal(other.brief, briefs[1]);
  assert.ok(!JSON.stringify(other).includes(briefs[0]));
  assert.ok(!JSON.stringify(other).includes("321.25"));

  const first = { turn: 1, plans };
  assert.equal((await post("commit", a, first)).status, 200);
  assert.equal((await post("commit", a, first)).status, 200);
  assert.equal((await post("draft", a, first)).status, 409);
  await close();
  app = await start();
  assert.equal((await view(a)).locked, true);
  assert.equal(
    (await post("commit", b, { turn: 1, plans: other.draft })).status,
    200,
  );
  assert.equal((await post("commit", a, first)).status, 409);
  const submit = async (key: string) => {
    const { draft } = await view(key);
    return { turn: 2, plans: draft };
  };
  const left = await submit(a),
    right = await submit(b);
  await Promise.all(
    [a, b, a, b].map((key) => post("commit", key, key === a ? left : right)),
  );
  await close();
  app = await start();
  assert.equal((await view(b)).history.length, 2);
  assert.equal((await view(a)).turn, 3);
  assert.ok(!JSON.stringify(await view(b)).includes("321.25"));

  for (let turn = 3; turn <= 5; turn++) {
    const first = turn % 2 ? a : b;
    for (const key of [first, first === a ? b : a]) {
      const player = await view(key);
      assert.equal(player.review, undefined);
      assert.ok(!JSON.stringify(player).includes(briefs[key === a ? 1 : 0]));
      assert.equal(
        (await post("commit", key, { turn, plans: player.draft })).status,
        200,
      );
    }
  }
  const final = await view(b);
  assert.deepEqual(final.review.briefs, briefs);
  assert.deepEqual(final.review.scores, [0, 0]);
  assert.equal(final.review.rounds.length, 5);
  assert.equal(final.review.rounds[0][0].turn.start.g[0].r[0][0][0], 321.25);
  assert.equal(
    (await post("commit", b, { turn: 6, plans: final.draft })).status,
    409,
  );

  const practice = async (path: string, key = "") => {
    const { links } = await (await post(path, key)).json();
    assert.equal(links.length, 1);
    const token = links[0].slice(2);
    for (let turn = 1; turn <= 5; turn++) {
      const player = await view(token);
      assert.equal(player.turn, turn);
      assert.equal(player.review, undefined);
      const plans = player.draft;
      if (turn === 1 && path === "retry") plans[2].r[0] = [[750, 200, 180]];
      assert.equal((await post("commit", token, { turn, plans })).status, 200);
    }
    return { token, review: (await view(token)).review };
  };
  const run = await practice("practice"),
    retry = await practice("retry", run.token);
  assert.deepEqual(run.review.scores, [0, 18]);
  assert.deepEqual(retry.review.practice.previous, [0, 18]);
  assert.equal(retry.review.scores[0], 5);
  assert.equal(retry.review.practice.seed, run.review.practice.seed);
  assert.deepEqual(
    retry.review.rounds[0][1].turn.start,
    run.review.rounds[0][1].turn.start,
  );
});
