// NODE_PATH=<playwright>/node_modules node crowd.test.cjs   Calls along at a table of calling stations until a turn or river with
// three or more players has been graded, and looks at the answer.   SHOTS=<folder> takes a picture.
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
  await p.click(".playsit");
  let hands = 0;
  for (let i = 0; i < 900 && hands < 40; i++) {
    await p.waitForFunction(() => document.querySelector(".playdock .act:not([disabled])") || document.querySelector(".playdock .nexthand"));
    if (await p.locator(".playdock .nexthand").count()) {
      hands++;
      await p.waitForFunction(() => !/Solving/.test(document.querySelector(".playdock").parentElement.innerText), null, { timeout: 200000 });
      if ((await many()).length) break;
      await p.click(".playdock .nexthand").catch(() => {});
    } else await p.locator(".playdock .act", { hasText: /call|check/i }).first().click({ timeout: 3000 }).catch(() => {});
    await p.waitForTimeout(150);
  }
  const l = await many();
  ok(l.length, `a decision with three or more players was graded after ${hands} hands`);
  if (l.length) {
    const x = l[0];
    console.log("     ", x.n, x.acts, x.f, x.e, x.g, "limit", x.ac);
    ok(x.e.every(Number.isFinite) && x.ac > 0, "with a value for every choice and a limit");
  }
  if (l.length) {
    // Look through the notes of the hand for the answer that says how it was solved.
    const tags = p.locator(".playnotes button");
    let told = "";
    for (let i = (await tags.count()) - 1; i >= 0 && !/Solved on this device/.test(told); i--) {
      await tags.nth(i).evaluate((e) => e.click());
      await p.waitForTimeout(400);
      told = await p.evaluate(() => document.body.innerText);
    }
    ok(/Solved on this device/.test(told) && !/NaN|undefined/.test(told), "the answer says how exact it is");
  }
  ok(!errs.length, "no errors " + errs.join("\n"));
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/play-crowd.png", fullPage: true });
  await b.close();
  process.exit(failed ? 1 : 0);
})();
