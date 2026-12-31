// NODE_PATH=<playwright>/node_modules URL=... [SHOTS=dir] node other.test.cjs [webkit]   Study: "What if they play differently?" on a river.
const pw = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const shots = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await pw[process.argv[2] || "chromium"].launch();
  for (const [w, h] of [[390, 844], [1280, 800]]) {
    const at = (t) => `${t} at ${w}`;
    const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1.5, reducedMotion: "reduce" })).newPage();
    p.setDefaultTimeout(120000);
    p.on("pageerror", (e) => ok(false, at(e.stack)));
    await p.goto(url + "#study");
    await p.waitForSelector(".sf-flops button");
    const go = (steps) => p.evaluate(async (steps) => (await import("/js/app.js")).go("study", { mode: "flops", id: "btn-bb-Ks8c3d", steps }), steps);
    await go([0, 1, 1, "5h", 0]);
    await p.waitForFunction(() => /to act on the turn/.test(document.querySelector(".wk-more")?.textContent || ""));
    ok(!(await p.locator(".other-open").count()), at("not before the river"));
    await go([0, 1, 1, "5h", 0, 0, "Jc", 1]);
    const open = p.locator(".other-open");
    await open.waitFor();
    const before = await p.evaluate(() => JSON.stringify({ ...localStorage }));
    await open.scrollIntoViewIfNeeded();
    if (shots) await p.screenshot({ path: `${shots}/${w}-other-button.png` });
    const dlg = p.locator("dialog.other");
    await open.click();
    ok(await dlg.isVisible() && (await p.locator(".other-how .btn").count()) === 4, at("one tap opens the four ways"));
    for (const name of ["Never bluffs", "Folds more", "Calls more", "Bets only strong hands"]) {
      await dlg.getByRole("button", { name, exact: true }).click();
      await p.waitForFunction(() => document.querySelectorAll(".other-play").length === 2 && !document.querySelector(".other-body.busy"));
      await p.waitForTimeout(300);
      const text = await dlg.innerText();
      ok(/Only against a player who really does this/.test(text) && /nothing here is graded/.test(text) && !/NaN|undefined/.test(text), at(`${name}: the answer, and that it is for this player only`));
      ok(await dlg.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), at(`${name}: nothing sticks out`));
      if (shots) { await dlg.evaluate((e) => (e.scrollTop = 0)); await p.screenshot({ path: `${shots}/${w}-other-${name.split(" ")[0]}.png` }); await dlg.evaluate((e) => (e.scrollTop = 1e6)); await p.screenshot({ path: `${shots}/${w}-other-${name.split(" ")[0]}-2.png` }); }
    }
    const was = await p.locator(".other-play.now .num").innerText();
    await dlg.getByRole("button", { name: "Very strong" }).click();
    await p.waitForFunction((t) => document.querySelector(".other-play.now .num")?.innerText !== t, was);
    ok(true, at("another step, another answer"));
    await dlg.getByRole("button", { name: "Close" }).click();
    await dlg.waitFor({ state: "detached" });
    ok(true, at("closed, it is gone"));
    const [was0, now0] = [JSON.parse(before), await p.evaluate(() => ({ ...localStorage }))];
    const wrote = Object.keys({ ...was0, ...now0 }).filter((k) => was0[k] !== now0[k] && !/meta[:/]study$/.test(k)); // Study's own list of spots looked at
    ok(!wrote.length, at(`nothing is written down${wrote.map((k) => ` | ${k}: ${was0[k]} -> ${now0[k]}`).join("").slice(0, 600)}`));
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
