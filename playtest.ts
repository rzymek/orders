import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createInterface } from "node:readline/promises";
import type { State } from "./simulation.ts";

const manual = process.argv.includes("--human");
const browser = await chromium.launch({
  headless: !manual,
  executablePath: process.env.CHROMIUM || undefined,
});
const input = manual
  ? createInterface({ input: process.stdin, output: process.stdout })
  : undefined;
try {
  for (const count of [4, 12, 20]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    page.setDefaultTimeout(manual ? 0 : 15000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const state: State = {
      t: 0,
      g: Array.from({ length: count }, (_, i) => ({
        id: String.fromCharCode(65 + i),
        a: 0,
        r: [[], []],
        p: [300 + (i % 5) * 210, 300 + Math.floor(i / 5) * 100],
      })),
    };
    await page.setContent(readFileSync("Orders.html", "utf8"));
    await page.evaluate(`
 document.querySelectorAll("header button, #puzzle").forEach(el=>el.removeAttribute("onclick"));
 document.querySelectorAll("header button, #puzzle").forEach(el=>el.style.display="none");
 restore(${JSON.stringify(state)});
 let planningStart=performance.now();
 window.times=[];
 $("commit").addEventListener("click",()=>{
 if(mode==="Execution"&&time===base)times.push(Math.round(performance.now()-planningStart));
 });
 const originalFinish=finish;
 finish=()=>{originalFinish();planningStart=performance.now()};
 `);
    if (!manual) {
      for (let i = 0; i < count; i++) {
        await page.locator("#groups button").nth(i).click();
        await page.click("nav button:nth-child(2)");
        const point = await page.evaluate<{ x: number; y: number }>(
          `({x:X+k*depots[${i % 2}][0],y:Y+k*depots[${i % 2}][1]})`,
        );
        await page.locator("canvas").click({ position: point });
      }
      for (let turn = 0; turn < 5; turn++) {
        await page.click("#commit");
        await page.click("#commit");
      }
    }
    await page.waitForSelector("dialog[open]");
    const scores = await page.evaluate("score()");
    const planningMs = await page.evaluate<number[]>("times");
    assert.equal(planningMs.length, 5);
    assert.deepEqual(errors, []);
    if (!manual) assert.deepEqual(scores, [count / 2, count / 2]);
    const report = {
      count,
      source: manual ? "human" : "automated",
      scores,
      planningMs,
      accidentalSubmissions: await input?.question(
        "Any accidental submissions? ",
      ),
      confusingSymbols: await input?.question("Which symbols were confusing? "),
      unexplainedOutcomes: await input?.question(
        "Which outcomes could you not explain? ",
      ),
    };
    console.log(JSON.stringify(report));
    await page.close();
  }
} finally {
  input?.close();
  await browser.close();
}
