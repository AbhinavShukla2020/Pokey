// NODE_PATH=<playwright>/node_modules URL=... [SHOTS=dir] node hand-river.test.cjs   Study: one hand street by street, dealt on to the river.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const shots = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[390, 844], [1280, 800]]) {
    const at = (t) => `${t} at ${w}`;
    const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1.5, reducedMotion: "reduce" })).newPage();
    p.setDefaultTimeout(120000);
    p.on("pageerror", (e) => ok(false, at(e.stack)));
    const shot = async (n) => { if (!shots) return; await p.waitForTimeout(500); await p.locator(".hr").scrollIntoViewIfNeeded(); await p.locator(".hr").screenshot({ path: `${shots}/${w}-hand-${n}.png` }); };
    const rows = p.locator(".hr-row");
    const streets = () => p.locator(".hr-top b").allInnerTexts();
    const has = (t) => p.waitForFunction((x) => [...document.querySelectorAll(".hr-top b")].some((e) => e.textContent === x), t);
    await p.goto(url + "#study");
    await p.waitForSelector(".sf-flops button");
    await p.evaluate(async () => { const [a, c] = await Promise.all([import("/js/app.js"), import("/js/cards.js")]); a.go("study", { mode: "flops", id: "btn-bb-Qs7h4h", steps: [0], k: c.classFrom("AQo") }); });
    await rows.first().waitFor();
    ok((await streets()).join() === "Flop", at("one row on the flop"));
    const title = await p.locator(".hr h3").innerText();
    await p.locator(".hr-foot .btn").click();
    await has("Turn");
    ok(await p.locator(".hr h3").innerText() === title, at("the same two cards on the turn"));
    ok(/^The .+, and your/.test(await rows.filter({ hasText: "Turn" }).first().locator(".hr-text").innerText()), at("the turn card is told about"));
    await shot("turn");
    await p.locator(".hr-foot .btn").click();
    await has("River");
    ok(await p.locator(".hr-foot .btn").count() === 0, at("nothing to deal after the river"));
    ok(await p.locator('.hr-row[aria-current="step"]').count() === 1, at("the row of the decision on screen is marked"));
    await shot("river");
    if (shots) await p.screenshot({ path: `${shots}/${w}-hand-page.png` });
    const n = await rows.count();
    await rows.first().click();
    await p.waitForFunction(() => document.querySelector(".hr-row")?.getAttribute("aria-current") === "step");
    ok(await rows.count() === n, at("back on the flop the later streets stay"));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at("nothing sticks out"));
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
