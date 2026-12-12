import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || undefined,
});
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(10000);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.setContent(readFileSync("Orders.html", "utf8"));
  const click = (s: string) => p.click(s);
  const snapshot = () => p.evaluate("JSON.stringify(s)");
  const draft = await snapshot();
  await click("#play");
  await p.locator("#slider").fill("450");
  await click("#commit");
  assert.equal(await snapshot(), draft);
  await click("#edit button");
  for (const i of [4, 5]) {
    await p.evaluate("choose(" + i + ");tool(true)");
    const point = await p.evaluate<{ x: number; y: number }>(
      "({x:X+k*" +
        (i === 4 ? 750 : 990) +
        ",y:Y+k*" +
        (i === 4 ? 200 : 640) +
        "})",
    );
    await p.locator("canvas").click({ position: point });
  }
  // Advance the animation clock through the normal completion path.
  const solution = await snapshot();
  await click("#commit");
  await p.evaluate("last -= 16000");
  await p.waitForFunction("mode === 'Planning'");
  const played = await snapshot();
  await p.evaluate("restore(" + solution + ")");
  for (let i = 0; i < 5; i++) {
    await click("#commit");
    await click("#commit");
    if (i === 0) {
      assert.equal(await snapshot(), played);
      await click("#replay");
      await p.locator("#slider").fill("180");
      await click("#commit");
      assert.equal(await snapshot(), played);
    }
  }
  assert.deepEqual(errors, []);
  assert.match(await p.innerText("dialog"), /Delivery complete/);
  await click("dialog button");
  p.once("dialog", (dialog) => dialog.accept());
  await p.selectOption("#puzzle", { index: 1 });
  await click("dialog button");
  assert.match(await p.innerText("#valid"), /Idle ABCDEF/);
  await p.evaluate("s.g[0].r[0]=[[750,200,60]];node=0;refresh()");
  assert.ok(await p.isDisabled("#commit"));
  assert.match(await p.innerText("#tip"), /Allow travel until 08:25/);
  await p.locator("#edit input").fill("08:25");
  await p.locator("#edit input").blur();
  assert.ok(await p.isEnabled("#commit"));
  assert.deepEqual(errors, []);
  console.log("Five turns and Mill Crossing validation passed");
} finally {
  await browser.close();
}
