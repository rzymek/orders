import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || undefined,
});
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(1800);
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
  console.log("Five turns passed");
} finally {
  await browser.close();
}
