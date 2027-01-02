// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node sitting.test.cjs   What a sitting does over many hands: a missed idea comes
// back after a few hands with other cards, the summary deals the missed hands again without counting them, and coming back from Study shows the answer that was left, or the summary as it stood. ENGINE=webkit for Safari's engine.
const engine = require("playwright")[process.env.ENGINE || "chromium"];
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const NUMS = '.pr details:is(.co-nums, [data-fold="numbers-hand"])'; // the row with the numbers, before and since the rows under an answer
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));

(async () => {
  const b = await engine.launch();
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
    /** A hand to play. On Hard a question about two hands or two bet sizes may come first: it is answered and left. */
    const asked = async () => {
      while (await p.waitForSelector(".pr:not(.done,.playing) :is(.pr-dock .act, .pr-opts .btn:enabled)").then(() => p.$(".pr-opts"))) {
        await p.waitForTimeout(700); // a tap in the first moment of a question is taken for a slip
        await p.locator(".pr-opts .btn").first().click();
        await p.waitForSelector(".pr.done .pr-next");
        await p.waitForTimeout(700);
        await p.locator(".pr-next").click();
      }
      await p.waitForTimeout(400);
    };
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
    const backs = []; // about one open in ten is a real miss, so 40 hands were too few once in 25 runs
    for (let i = 0; i < 100 && !backs.length; i++) {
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
    // An answer opened from the summary, its spot in Study and back: the answer as it stood, then the summary at the same place.
    const row = p.locator(".pr-list button").last();
    /** Every part that can be scrolled, a good way down: a short screen, so that there is something to scroll. */
    const down = () => p.evaluate(() => { scrollTo(0, 90); document.querySelectorAll(".pr, .pr *").forEach((x) => /auto|scroll/.test(getComputedStyle(x).overflowY) && (x.scrollTop = 90)); return [document.documentElement, ...document.querySelectorAll(".pr, .pr *")].every((x) => x.scrollHeight < x.clientHeight + 2 || !(x === document.documentElement || /auto|scroll/.test(getComputedStyle(x).overflowY))); });
    await p.setViewportSize({ width: w, height: w < 900 ? 560 : 520 });
    await p.waitForTimeout(300);
    const short = await down(); // a run with few misses may fit whole
    const spot = () => p.evaluate(() => [scrollY, ...[...document.querySelectorAll(".pr, .pr *")].filter((x) => x.scrollTop > 0).map((x) => x.scrollTop)].join());
    const sums = () => p.evaluate(() => document.querySelector(".pr").innerText.length);
    const [stood, long] = [await spot(), await sums()];
    await row.evaluate((x) => x.click());
    await p.waitForSelector(".pr.done .pr-next");
    await p.locator(NUMS).locator("> summary").first().click();
    await p.waitForTimeout(400);
    await down();
    await p.waitForTimeout(200);
    const [answerLeft, there] = [await cards(), await spot()];
    await p.locator(".pr-study").evaluate((x) => x.click());
    await p.waitForFunction(() => location.hash === "#study" && document.querySelector(".screen.study")?.innerText.length > 50);
    await p.waitForTimeout(500);
    await p.goBack();
    await p.waitForSelector(".pr.done .pr-next");
    await p.waitForTimeout(400);
    ok((await cards()) === answerLeft && (await p.locator(NUMS).first().getAttribute("open")) !== null && (await spot()) === there && /[1-9]/.test(there), `back from Study the answer from the summary stands as it was ${at}: ${there} ${await spot()}`);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/back-${process.env.ENGINE || "chromium"}-${w}.png` });
    await p.locator(".pr-next").click();
    await p.waitForSelector(".pr.over .pr-replay");
    await p.waitForTimeout(300);
    ok((await sums()) === long && (await spot()) === stood && (short || /[1-9]/.test(stood)), `and then the summary at the same place ${at}: ${stood} ${await spot()}`);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/back-sum-${process.env.ENGINE || "chromium"}-${w}.png` });
    await p.setViewportSize({ width: w, height });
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
    await go({ drill: "bb-defend" });
    let [again, n] = [0, before];
    for (; n < before + 24 && !again; n++) {
      await answer(-1);
      again = await p.locator(".pr-soon").count();
      if (!again) await onward();
    }
    const hard = (await stored()).slice(before);
    ok(hard.length === n - before && hard.every((x) => x.hc), `on Hard every answer is one to a hard hand, ${again ? "also one that came back" : "none came back"} ${at}: ${hard.length}`);
    // Once more from a summary, and out of it: the list of drills, and nothing of the run is left behind.
    if (!(await p.locator(".pr.over").count())) await p.click(".pr-end");
    await p.locator(".pr-list button").first().click();
    await p.locator(".pr-study").evaluate((x) => x.click());
    await p.waitForFunction(() => location.hash === "#study");
    await p.waitForTimeout(400);
    await p.goBack();
    await p.waitForSelector(".pr.done .pr-next");
    await p.locator(".pr-next").click();
    await p.locator(".pr-dock .btn", { hasText: "All drills" }).click();
    ok(await p.waitForSelector(".pr-day", { timeout: 8000 }).then(() => true, () => false), `All drills still leads to the list ${at}`);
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
