import { test } from "node:test";
import { once } from "node:events";
import { chromium, type Page } from "playwright";
import { service } from "./server.ts";
import type { AddressInfo } from "node:net";
import assert from "node:assert/strict";
test("isolated sessions resume a locked match and finish independently", async (t) => {
  const app = service(":memory:").listen(0, "127.0.0.1");
  await once(app, "listening");
  const root = "http://127.0.0.1:" + (app.address() as AddressInfo).port;
  t.after(() => {
    app.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
  });
  t.after(() => browser.close());
  const host = await browser.newPage();
  await host.goto(root);
  await host.click("#create");
  await host.waitForSelector("dialog a");
  const [amber, blue] = await host
    .locator("dialog a")
    .evaluateAll((nodes) => nodes.map((a) => (a as HTMLAnchorElement).href));
  const open = async (url: string) => {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(url);
    return page;
  };
  let a = await open(amber);
  const b = await open(blue);
  for (const page of [a, b]) await page.click("dialog button");
  await a.evaluate("s.g[0].r[0]=[[321.25,390,120]];refresh()");
  await a.click("#commit");
  await a.waitForFunction("mode==='Waiting'");
  await a.close();
  a = await open(amber);
  await a.waitForFunction("mode==='Waiting'");
  for (let turn = 1; turn <= 5; turn++) {
    if (turn > 1) await a.click("#commit");
    await b.click("#commit");
    for (const page of [b, a]) {
      await page.waitForFunction("mode==='Replay'");
      if (page === b && turn < 5)
        assert.equal(
          await page.evaluate("JSON.stringify(online).includes('321.25')"),
          false,
        );
      await page.click("#commit");
    }
  }
  for (const page of [a, b]) {
    await page.click("#commit");
    await page.waitForSelector("dialog[open]");
    assert.match(await page.innerText("dialog"), /Draw/);
    assert.equal(await page.locator(".round").count(), 5);
    await page.click(".round:first-of-type > summary");
    await page.locator(".round button").first().click();
    await page.waitForFunction("mode==='Replay'&&base===0");
    assert.equal(await page.evaluate("tracks[0].r[0][0][0]"), 321.25);
    await page.click("#commit");
    await page.waitForSelector("dialog[open]");
    assert.equal(await page.evaluate("s.t"), 900);
  }
});
