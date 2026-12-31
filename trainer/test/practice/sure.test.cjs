// NODE_PATH=<playwright>/node_modules node sure.test.cjs   Practice as a player finds it: only spots the solver is sure of,
// until they choose all. The other browser tests run with every drill (see dev.mjs), so this one takes that away again.
const { chromium } = require("playwright");
const { fake } = require("./fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
const out = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));

async function main() {
  const b = await chromium.launch();
  for (const [w, height] of [[390, 844], [1280, 800]].filter(([w]) => !process.env.ONLY || +process.env.ONLY === w)) {
    const at = `at ${w}`;
    const ctx = await b.newContext({ viewport: { width: w, height }, reducedMotion: "reduce" });
    await ctx.addInitScript(() => Object.defineProperty(window, "pokeyAllSpots", { get: () => false, set() {} }));
    await fake(ctx, url);
    const p = await ctx.newPage();
    const errs = [];
    const unsure = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const play = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("practice", x)), o);
    const set = (k, v) => p.evaluate(([x, y]) => import("/js/settings.js").then((m) => m.setSetting(x, y)), [k, v]);
    const hands = () => p.evaluate(async () => {
      const [S, D] = await Promise.all([import("/js/store.js"), import("/js/drills.js")]);
      return S.all("sessions").flatMap((s) => s.hands).map((a) => ({ k: a.k, d: a.d, sure: D.isSure(a) }));
    });
    const run = async (n) => {
      for (let i = 0; i < n; i++) {
        await p.waitForSelector(".pr-dock .act, .pr-opts .btn", { timeout: 60000 }).catch(async (e) => {
          console.log("on screen: " + (await p.innerText("main, body")).replace(/\s+/g, " ").slice(0, 700));
          throw e;
        });
        await p.keyboard.press("1");
        await p.waitForSelector(".pr-next", { timeout: 20000 });
        // An answer hardly behind the best one can be uncertain on any spot (margin in model.js). No other reason belongs among the reliable ones.
        const said = (await p.innerText(".pr")).replace(/\s+/g, " ");
        // A first-in hand that was measured to be close is one more, and it is not called uncertain: "Close", for that reason alone (js/close-opens.js).
        if (/^Close$/m.test(await p.innerText(".pr-grade h3")) && !/too close to call wrong/.test(said)) unsure.push(said.slice(0, 400));
        if (/\bUncertain\b/.test(said) && !/less than this solution can be off|other good (?:preflop )?ranges could change|other ranges or more bet sizes could change|([\d.]+ bb|A hair) behind: does not count/.test(said)) unsure.push(said.slice(0, 400));
        await p.waitForTimeout(400); // a click right after a change is taken for a slip
        // On to another spot, not on with this hand.
        await p.click((await p.$(".pr-on .btn.quiet:has-text('Next spot')")) ? ".pr-on .btn.quiet:has-text('Next spot')" : (await p.$(".pr-on .btn.quiet:has-text('summary')")) ? ".pr-on .btn.quiet:has-text('summary')" : ".pr-next");
        if (await p.$(".pr.over")) break;
      }
    };
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day", { timeout: 90000 });
    await set("coach", "ask");
    await set("playOut", false);
    ok((await p.evaluate(() => import("/js/trust.js").then((m) => m.onlySure()))) && !(await p.locator(".pr-seatrow:has-text('Every kind of spot'), .pr-which:not(:has-text('Say why first')):not(:has-text('How hard'))").count()), `the most reliable spots are dealt to begin with, and the list does not ask about it ${at}`);
    if (out) await p.screenshot({ path: `${out}/${w}-sure-list.png`, fullPage: true });
    ok(!/3-bet|limp|three or more|multiway|crowd/i.test(await p.textContent(".pr-day")), `today's session promises nothing else ${at}`);
    await p.click(".pr-door.morerow");
    const names = () => p.$$eval(".pr-goals button", (l) => l.map((x) => x.textContent));
    ok(!(await names()).includes("Three or more players"), `other drills are not in the list ${at}: ${await names()}`);
    await play({ mode: "endless" });
    await run(w < 500 ? 14 : 8);
    await play({});
    await play({ mode: "daily" });
    await run(w < 500 ? 16 : 6);
    const l = await hands();
    const odd = l.filter((x) => !x.sure);
    ok(l.length >= (w < 500 ? 24 : 11) && !odd.length, `${l.length} spots dealt, all sure ${at} ${odd.slice(0, 3).map((x) => `${x.d} ${x.k}`).join("; ")}`);
    ok(!unsure.length, `none of them is graded uncertain, unless it is hardly behind ${at} ${unsure[0] || ""}`);
    ok(new Set(l.map((x) => x.d)).size > 3 && l.some((x) => !x.k.startsWith("pf|")), `they still vary ${at}: ${[...new Set(l.map((x) => x.d))]}`);
    await play({});
    await p.waitForSelector(".pr-day");
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("more", { page: "settings" })));
    await p.waitForSelector(".mo-fold");
    for (const x of (await p.locator(".mo-fold:not([open]) > summary").all()).reverse()) await x.click(); // on a phone the groups are closed rows
    await p.locator(".mo-row", { hasText: "Every kind of spot" }).locator("input").click();
    await p.waitForTimeout(500);
    await play({});
    await p.waitForSelector(".pr-day");
    if (!(await p.isVisible(".pr-goals"))) await p.click(".pr-door.morerow");
    ok((await names()).includes("Three or more players"), `all of them come back when asked for ${at}`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `it fits ${at}`);
    await set("allSpots", false);
    await p.evaluate(() => (location.hash = "#home"));
    await p.waitForSelector(".hm-hand .act, .hm-hand .btn", { timeout: 30000 });
    ok(!errs.length, `no errors ${at} ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}
main().catch((e) => (console.error(e), process.exit(1)));
