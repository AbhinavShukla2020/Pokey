// NODE_PATH=<playwright>/node_modules node crowd.test.cjs   Calls along at a table of calling stations until a turn or river was played
// with three or more players. Who holds what there is only an estimate, so it says that it is not graded, at once, and nothing is counted.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  p.setDefaultTimeout(60000);
  const errs = [];
  p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
  p.on("pageerror", (e) => errs.push(e.stack));
  const many = () => p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").flatMap((s) => s.hands).filter((x) => x.s > 1 && /[3-8] players/.test(x.n))));
  await p.goto(url + "#play");
  await p.locator("button", { hasText: "Calling stations" }).first().click();
  const auto = p.getByRole("switch", { name: /Deal by itself/ }).or(p.getByLabel(/Deal by itself/)).first();
  if ((await auto.getAttribute("aria-checked")) === "true" || (await auto.isChecked().catch(() => false))) await auto.click();
  await p.locator(".playform .seg button", { hasText: "Anything" }).click(); // the usual choice keeps to pots of two
  await p.click(".playsit");
  let hands = 0;
  let said = "";
  /** Every note of the hand, opened one after another. */
  const notes = async () => {
    const tags = p.locator(".playnotes button");
    let all = "";
    for (let i = 0; i < (await tags.count()); i++) {
      await tags.nth(i).evaluate((e) => e.click());
      await p.waitForTimeout(200);
      all += "\n" + (await p.evaluate(() => document.body.innerText));
    }
    return all;
  };
  const HINT = /Not graded: with three or more players in, who holds what after the flop is only an estimate here\./;
  for (let i = 0; i < 900 && hands < 25 && !HINT.test(said); i++) {
    await p.waitForFunction(() => document.querySelector(".playdock .act:not([disabled])") || document.querySelector(".playdock .nexthand"));
    if (await p.locator(".playdock .nexthand").count()) {
      hands++;
      await p.waitForFunction(() => !/Solving/.test(document.querySelector(".playdock").parentElement.innerText), null, { timeout: 200000 });
      said = await notes();
      if (HINT.test(said)) break;
      // The open hand lies over the table: without closing it the next hand is never dealt, and the same one is read again.
      while (await p.locator(".playclose").count()) await p.locator(".playclose").first().click();
      await p.click(".playdock .nexthand");
    } else await p.locator(".playdock .act", { hasText: /call|check/i }).first().click({ timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(150);
  }
  ok(HINT.test(said) && !/NaN|undefined/.test(said), `three or more players on a turn or river: not graded, and why, after ${hands} hands`);
  ok(!(await many()).length, "nothing of it is kept as an answer");
  ok(!errs.length, "no errors " + errs.join("\n"));
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/play-crowd.png", fullPage: true });
  await b.close();
  process.exit(failed ? 1 : 0);
})();
