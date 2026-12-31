// A player who always bets the flop, one who always checks, and one who plays like the solver: what Practice, Progress and Home say to each.
// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ SHOTS=<folder> node trainer/test/practice/lean.test.cjs   The server needs TEST_FLOP=1.
const { chromium } = require("playwright");
const path = require("node:path");
const url = process.env.URL || "http://localhost:8123/";
let [passed, failed] = [0, 0];
const ok = (x, what) => (x ? (passed++, console.log("ok   " + what)) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, h, light] of [[360, 740], [1280, 860], [360, 740, true], [1280, 860, true]]) for (const who of light ? ["bets"] : ["bets", "checks", "solver"]) {
    const at = (n) => `${who}: ${n} at ${w}${light ? ", light" : ""}`;
    const ctx = await b.newContext({ viewport: { width: w, height: h } });
    await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false));
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    p.on("pageerror", (e) => errs.push(e.stack || e.message));
    const go = (...a) => p.evaluate((x) => import("/js/app.js").then((m) => m.go(...x)), a);
    const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(700), await p.screenshot({ path: path.join(process.env.SHOTS, `lean-${who}-${n}-${w}${light ? "-light" : ""}.png`), fullPage: true }));
    await p.goto(url + "#practice");
    await p.waitForFunction(() => document.querySelector("h1"));
    // Fourteen answers from another day, by the same habit: with the runs below the count is enough.
    await p.evaluate(async ([who, light]) => {
      const [D, M, S, T] = await Promise.all(["drills", "model", "store", "settings"].map((f) => import(`/js/${f}.js`)));
      T.setSetting("playOut", false); T.setSetting("playOn", false);
      if (light) T.setSetting("theme", "light");
      await D.flopsIn;
      const hands = [];
      const pick = { bets: (d) => d.acts.findIndex((a) => a.t !== "x"), checks: (d) => d.acts.findIndex((a) => a.t === "x"), solver: (d) => d.freq.indexOf(Math.max(...d.freq)) }[who];
      while (hands.length < 14) { const d = await D.drill("cbet-ip").make({ level: 2, avoid: new Set() }); hands.push({ ...M.attempt(d, pick(d)), t: Date.now() - 864e5 + hands.length * 1e4 }); }
      S.put("sessions", "old", { start: Date.now() - 864e5, drill: "cbet-ip", mode: "drill", hands });
    }, [who, light]);
    await go("practice", { drill: "cbet-ip" });
    let told = 0;
    const N = 14;
    for (let i = 0; i < N; i++) {
      await p.waitForSelector(".pr:not(.done) .act:visible");
      if (!i) ok(/What matters is how often you bet/.test(await p.locator(".pr-mixed").innerText()), at("the drill says what counts")), await shot("first");
      await p.waitForTimeout(450);
      // The third one bets every other hand, about as often as the solver.
      const n = p.locator(".act:visible");
      const words = await n.allInnerTexts();
      const want = who === "bets" ? words.findIndex((t) => /Bet/.test(t)) : who === "checks" ? words.findIndex((t) => /Check/.test(t)) : i % 2 ? words.findIndex((t) => /Bet/.test(t)) : words.findIndex((t) => /Check/.test(t));
      await n.nth(want).click();
      await p.waitForSelector(".pr.done");
      const c = await p.locator(".pr-lean").count();
      if (c && !told) { told = i + 1; ok(await fits(), at("the message fits")), ok(await p.locator(".pr-lean").evaluate((x) => x.getBoundingClientRect().top < innerHeight), at("the message is on the first screen")); await shot("told"); } else if (c) told = 99;
      await p.waitForTimeout(450);
      if (i < N - 1) await p.locator(".pr-next").click();
    }
    ok(who === "solver" ? !told : told >= 5 && told <= N, at(`told ${who === "solver" ? "nothing" : "once, when there are enough hands"} (${told})`));
    await p.locator(".pr-bar button:has-text('Finish')").first().click();
    await p.waitForSelector(".pr-sum");
    const sum = await p.locator(".pr").innerText();
    if (who === "solver") ok(!(await p.locator(".pr-lean").count()), at("the summary has nothing about it"));
    else {
      ok(new RegExp(who === "bets" ? "You bet nearly every hand on the flop[^]*The solver bets about" : "You check nearly every hand on the flop[^]*The solver checks about").test(sum) && /Practise the whole range/.test(sum), at("the summary says it and offers the whole range"));
      ok(!/Every answer was one the solver plays|Nothing to fix|Try a harder drill|Nothing wrong in this run|Choosing whether to bet:/.test(sum), at("and praises nothing"));
      ok(sum.split(/The solver (?:bets|checks) about/).length === 2 && !(who === "bets" ? /Biggest problem: betting hands the solver checks/ : /Biggest problem: checking hands the solver bets/).test(sum.replace(/\s+/g, " ")), at("and says it once"));
      ok(await fits(), at("the summary fits"));
    }
    await shot("summary");
    await go("practice");
    await p.locator("button", { hasText: "One kind of decision" }).click();
    await p.locator("button", { hasText: /^Bet or check$/ }).click();
    await p.waitForSelector('.pr-line:has-text("Flop bet, acting last")');
    const row = await p.locator('.pr-line:has-text("Flop bet, acting last")').first().innerText();
    ok(who === "solver" ? !/too often/.test(row) : new RegExp(`you ${who === "bets" ? "bet" : "check"} too often`).test(row), at("the list of drills beside the score"));
    await shot("list");
    await go("progress");
    await p.waitForSelector(".pg-lead");
    await p.waitForTimeout(500);
    const prog = await p.locator(".prog").innerText();
    // A phone leaves the sentence under the score out (ROOM in progress.js): there the habit has to be the first leak named.
    const named = w > 1000 ? /it does not show that you (bet|check) / : who === "bets" ? /Your[^\n]*leaks?\s+(\d\s+)?(You bet nearly every hand on the flop|Betting when you should check)/ : /Your[^\n]*leaks?\s+(\d\s+)?(You check nearly every hand on the flop|Checking when you should bet)/;
    ok(who === "solver" ? !/it does not show that you|You (bet|check) nearly every hand/.test(prog) : named.test(prog), at("Progress beside the score"));
    if (who !== "solver" && !named.test(prog)) console.log(prog.slice(0, 500));
    ok(await fits(), at("Progress fits"));
    await shot("progress");
    ok(!errs.length, at("no errors") + (errs.length ? "\n" + errs.join("\n") : ""));
    await ctx.close();
  }
  // The seat drill: the folds by seat after enough hands, here by somebody who always folds.
  for (const w of [360, 1280]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } });
    await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false));
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack || e.message));
    await p.goto(url + "#practice");
    await p.waitForFunction(() => document.querySelector("h1"));
    await p.evaluate(() => import("/js/settings.js").then((T) => (T.setSetting("playOut", false), T.setSetting("playOn", false))));
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("study", { mode: "flops", seats: true, match: "btn-bb" })));
    await p.locator(".os-go button").first().click();
    for (let i = 0; i < 64; i++) {
      await p.waitForSelector(".pr:not(.done) .act:visible");
      await p.waitForTimeout(450);
      await p.locator(".act:visible", { hasText: "Fold" }).first().click();
      await p.waitForSelector(".pr.done");
      await p.waitForTimeout(450);
      if (i < 63) await p.locator(".pr-next").click();
    }
    await p.locator(".pr-bar button:has-text('Finish')").first().click();
    await p.waitForSelector(".pr-seatsum");
    const t = await p.locator(".pr-seatsum").innerText();
    ok(/You fold too much against/.test(t) && (t.match(/Against (UTG|HJ|CO|BTN)/g) || []).length >= 2, `seat drill: folds by seat at ${w}: ${t.replace(/\n+/g, " | ")}`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && !errs.length, `seat drill: fits, no errors at ${w} ${errs.join()}`);
    ok(await p.locator(".pr-seatsum .num").evaluateAll((l) => l.every((x) => { const r = document.createRange(); r.selectNodeContents(x); return r.getBoundingClientRect().right <= innerWidth - 8 && r.getClientRects().length === 1; })), `seat drill: every count is whole and on one line at ${w}`);
    if (process.env.SHOTS) await p.waitForTimeout(700), await p.screenshot({ path: path.join(process.env.SHOTS, `lean-seats-${w}.png`), fullPage: true });
    await ctx.close();
  }
  await b.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
