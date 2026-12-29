// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node sitting.test.cjs   What a sitting does over many hands: a missed idea comes
// back after a few hands with other cards, the summary deals the missed hands again without counting them, and coming back from Study shows the answer that was left.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));

(async () => {
  const b = await chromium.launch();
  for (const [w, height] of [[390, 844], [1280, 800]]) {
    const at = `at ${w}`;
    const ctx = await b.newContext({ viewport: { width: w, height }, reducedMotion: "reduce", hasTouch: w < 900 });
    await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false));
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    await p.evaluate(() => import("/js/settings.js").then((m) => (m.setSetting("coach", "ask"), m.setSetting("playOut", false), m.setSetting("playOn", false), m.setSetting("setLength", 0))));
    const go = (o) => p.evaluate((x) => import("/js/app.js").then((m) => (m.go("practice", x), 0)), o);
    const stored = () => p.evaluate(() => import("/js/store.js").then((S) => S.all("sessions").flatMap((s) => s.hands || []).sort((q, r) => q.t - r.t).map((a) => ({ g: a.g, c: String(a.c), b: String(a.b || ""), k: a.k, hc: a.hc }))));
    const asked = () => p.waitForSelector(".pr:not(.done,.playing) .pr-dock .act").then(() => p.waitForTimeout(400));
    /** The choice the solver takes least: mostly a miss, which is what this test needs. */
    const answer = async (n) => {
      await asked();
      const acts = p.locator(".pr-dock .act");
      await acts.nth(n < 0 ? (await acts.count()) - 1 : n).click();
      await p.waitForSelector(".pr.done .pr-next");
      await p.waitForTimeout(400);
    };
    const onward = () => p.evaluate(() => (document.querySelector(".pr-on .quiet") || document.querySelector(".pr-next")).click());
    await go({ drill: "open" });
    const backs = [];
    for (let i = 0; i < 40 && !backs.length; i++) {
      await answer(-1);
      const line = await p.evaluate(() => document.querySelector(".pr-soon")?.textContent || "");
      if (line) backs.push({ i, line, now: (await stored()).at(-1), low: await p.evaluate(() => document.querySelector(".pr-soon").getBoundingClientRect().bottom > innerHeight) });
      if (!backs.length) await p.click(".pr-next");
    }
    ok(backs.length > 0, `a missed idea comes back in the same run ${at}: ${backs.map((x) => `${x.i}: ${x.line}`).join(" ")}`);
    const all = await stored();
    ok(backs.every((x) => { const n = +x.line.match(/(\d+) hands? ago/)[1]; const was = all[x.i - n]; return n >= 4 && n <= 12 && was && GONE(was.g) && was.c !== x.now.c; }), `4 to 12 hands later, with other cards ${at}`);
    ok(backs.every((x) => !x.low), `that line is on the screen without scrolling ${at}`);

    // Study and back.
    const cards = () => p.evaluate(() => [...document.querySelectorAll(".pr-stage .seat .cards.mine .card, .pr-stage .board .card")].map((c) => c.getAttribute("aria-label") || c.textContent).join(" ") + "|" + document.querySelector(".pr-grade h3")?.textContent);
    const [left, spots] = [await cards(), await p.textContent(".pr-stats span")];
    await p.click(".pr-study");
    await p.waitForFunction(() => location.hash === "#study");
    await p.waitForTimeout(500);
    await p.goBack();
    await p.waitForSelector(".pr.done .pr-next");
    ok((await cards()) === left, `back from Study the same answer is on the screen ${at}: ${await cards()}, ${left}`);
    ok((await p.textContent(".pr-stats span")) === spots, `and the same count ${at}`);
    await onward();
    await asked();
    ok((await cards()) !== left, `Next brings the next hand ${at}`);

    // The summary deals the missed hands again, and those answers are not stored.
    await p.click(".pr-end");
    await p.waitForSelector(".pr.over");
    ok(await p.locator(".pr-replay").count(), `the summary offers the missed hands ${at}`);
    const [before, first] = [(await stored()).length, await p.evaluate(() => [...document.querySelectorAll(".pr-list button")].length)];
    await p.click(".pr-replay");
    await answer(0);
    ok(/does not count/.test(await p.textContent(".pr-side")), `it says that they do not count ${at}`);
    for (let i = 1; i < first; i++) await onward(), await answer(0);
    await onward();
    await p.waitForSelector(".pr.over");
    ok((await stored()).length === before, `they are not stored ${at}`);
    // On Hard, too, and what comes back is scored with the hard hands.
    await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("hardness", "hard")));
    await go({ drill: "vs-open" });
    let [again, n] = [0, before];
    for (; n < before + 24 && !again; n++) {
      await answer(-1);
      again = await p.locator(".pr-soon").count();
      if (!again) await onward();
    }
    const hard = (await stored()).slice(before);
    ok(hard.length === n - before && hard.every((x) => x.hc), `on Hard every answer is one to a hard hand, ${again ? "also one that came back" : "none came back"} ${at}: ${hard.length}`);
    ok(!errs.length, `no errors ${at} ${errs.slice(0, 2).join(" ")}`);
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
/** A grade that is a miss. */
function GONE(g) {
  return !["best", "good"].includes(g);
}
