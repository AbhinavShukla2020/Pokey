// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node late-parts.test.cjs   On the page, while LATE_PARTS in trust.js is off: where a player looks for turns and rivers it says once that they come back, their drills are closed, and a hand played out goes on to the river without a verdict there. SHOTS=<folder> keeps pictures
const engine = require("playwright")[process.env.ENGINE || "chromium"];
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const BACK = /We are checking turns and rivers again\. They come back when their grades hold\./;
(async () => {
  const b = await engine.launch();
  for (const [width, height] of [[390, 844], [1280, 800]]) {
    const ctx = await b.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
    await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false));
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const go = (to, o) => p.evaluate(([t, x]) => import("/js/app.js").then((m) => (m.go(t, x), 0)), [to, o]);
    const shot = (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${n}-${width}.png` });
    const text = () => p.evaluate(() => document.querySelector(".pr-ways")?.innerText || "");
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    ok(!BACK.test(await p.evaluate(() => document.body.innerText)), `${width}: nothing about it on the front of Practice`);
    await go("practice", { goal: "late" });
    await p.waitForFunction((t) => new RegExp(t).test(document.querySelector(".pr-ways")?.innerText), BACK.source);
    await p.waitForTimeout(600);
    await p.locator(".pr-goals [aria-pressed=true]").scrollIntoViewIfNeeded();
    await shot("group");
    ok((await p.locator(".pr-goals [aria-pressed=true]").innerText()) === "Turn and river" && (await text()).match(new RegExp(BACK, "g")).length === 1, `${width}: said once, under Turn and river`);
    ok(!(await p.$(".pr-more-body .pr-lines button")), `${width}: and no drill there`);
    await p.fill(".pr-find input", "river");
    ok(BACK.test(await p.locator(".pr-hits").innerText()), `${width}: the search for "river" says it too`);
    await shot("search");
    await p.fill(".pr-find input", "");
    for (const drill of ["turn-barrel", "river-call", "how-much"]) {
      await go("practice", { drill });
      await p.waitForFunction((t) => [...document.querySelectorAll("[role=status],.toast")].some((x) => new RegExp(t).test(x.innerText)), BACK.source).catch(() => {});
      ok(!(await p.$(".pr-dock .act")) && BACK.test(await p.evaluate(() => document.body.innerText)), `${width}: ${drill} deals nothing and says why`);
    }
    await go("practice", { mode: "skill" });
    await p.waitForFunction(() => /skill test waits/.test(document.body.innerText));
    ok(!(await p.$(".tz-run")), `${width}: the skill test waits`);
    await go("range", { street: 2 });
    await p.waitForSelector(".rp-spot");
    ok((await p.locator(".rp-spot").first().locator(".card").count().catch(() => 3)) <= 3 && !/Go on to a turn|^Turn$/m.test(await p.evaluate(() => document.body.innerText)), `${width}: whole ranges on a flop only`);
    await go("practice", { mode: "challenge" });
    await p.waitForSelector(".cg-kinds button");
    ok(!/Turn and river/.test(await p.locator(".cg-kinds").innerText()) && (await p.locator(".cg-kinds button").count()) === 4, `${width}: no challenge on turns and rivers`);
    // Hands to their end, with the check or the call wherever there is one. What each street was is told at the end.
    let late = "";
    await go("practice", { mode: "hand" });
    for (let hand = 0; hand < 30 && !late; hand++) {
      for (let k = 0; k < 10; k++) {
        await p.waitForFunction(() => document.querySelector(".acts .act") || document.querySelector(".pr-next"));
        if (await p.$(".pr-next")) break;
        await p.waitForTimeout(320); // the second half of a double tap does nothing
        const acts = await p.locator(".acts .act").allInnerTexts();
        const first = (...l) => l.map((r) => acts.findIndex((x) => r.test(x))).find((i) => i >= 0) ?? 0;
        await p.locator(".acts .act").nth(k ? first(/^Check/, /^Call/) : first(/^Raise to 2/, /^Call/)).click();
        await p.waitForTimeout(80);
      }
      await p.waitForSelector(".pr-next");
      await p.waitForTimeout(400);
      const end = await p.evaluate(() => document.querySelector(".pr-stage, .pr-run, main")?.innerText || document.body.innerText);
      if (/\b(turn|river)\b/i.test(end) && /Not graded/.test(end)) { late = end; await shot("played-out"); if (process.env.SHOTS) require("fs").writeFileSync(`${process.env.SHOTS}/end-${width}.txt`, end); }
      else { await p.locator(".pr-next").click(); await p.waitForTimeout(80); }
    }
    ok(!!late, `${width}: a hand played out came to a turn or river, and that has no grade`);
    ok(!errs.length, `${width}: no errors ${errs.slice(0, 2).join(" ")}`);
    await ctx.close();
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})();
