// A flop that Practice dealt opens in Study: in the suits it was dealt in, at the player's own table, with the same shares.
// NODE_PATH=<playwright>/node_modules URL=http://localhost:8171/ [ENGINE=chromium] node trainer/test/study/dealt.test.cjs
const pw = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let [passed, failed] = [0, 0];
const ok = (x, what) => (x ? (passed++, console.log("ok   " + what)) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await pw[process.env.ENGINE || "webkit"].launch();
  for (const seats of [6, 8]) {
    const ctx = await b.newContext({ viewport: { width: 360, height: 740 } });
    await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false)); // as players have it
    await ctx.addInitScript(() => (globalThis.pokeyLate = globalThis.pokeyOpeners = "on")); // the closed turns, rivers and flops are looked at with their grades (trust.js)
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack || e.message));
    await p.goto(url + "#study");
    await p.waitForSelector(".sf-find");
    await p.evaluate((n) => import("/js/settings.js").then((m) => m.setSetting("seats", n)), seats);
    for (const drill of ["cbet-ip", "vs-cbet", "turn-barrel"]) for (let go = 0; go < 3; go++) {
      const at = `${drill}, ${seats} seats, ${go + 1}`;
      const x = await p.evaluate(async (id) => {
        const { DRILLS } = await import("/js/drills.js");
        const { findSpot, studyLink } = await import("/js/tutor-spot.js");
        const { pretty, parse } = await import("/js/cards.js");
        const d = await DRILLS.find((x) => x.id === id).make({});
        const o = await studyLink(await findSpot({ decision: d }, {}));
        const { asDealt, openBook } = await import("/js/flop-pool.js");
        const e = o.mode === "flops" && (await asDealt(o.id));
        const v = e && (await (await openBook(e)).node(o.steps));
        const f = v?.at((await import("/js/cards.js")).combo(...d.hero.cards))?.freq;
        (await import("/js/app.js")).go("study", o);
        const h = o.combo ?? null; return { o, h, flopId: d.flop, key: d.key, players: e?.players || 6, flop: d.board.slice(0, 3).map((c) => pretty(typeof c === "number" ? c : parse(c)[0])), want: Array.from(d.freq), got: f && Array.from(f) };
      }, drill);
      await p.waitForFunction(() => document.querySelector(".study .grid13") && !document.querySelector(".study .load") || /not in the library/.test(document.body.innerText));
      const text = await p.evaluate(() => document.body.innerText);
      ok(x.o.mode === "flops" && !/not in the library/.test(text), `${at}: Study opens it (${x.o.id})`);
      ok(x.players === seats, `${at}: at the player's table`);
      if (x.got) ok(x.got.length === x.want.length && x.got.every((f, i) => Math.abs(f - x.want[i]) < 0.011), `${at}: the same shares`);
    }
    // The button under an answer, and the way back to the practice that was left.
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { drill: "vs-cbet" })));
    await p.waitForSelector(".pr-acts button, .acts button");
    // Practice takes no answer in the first moment, so that nobody answers a hand they have not seen.
    for (let go = 0; go < 20 && !(await p.locator(".pr-study").count()); go++) {
      await p.waitForTimeout(700);
      if (!(await p.locator(".pr-fb").count())) await p.locator(".act").first().click({ timeout: 5000 }).catch(() => {});
    }
    await p.waitForSelector(".pr-study");
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `the button fits, ${seats} seats`);
    await p.click(".pr-study");
    await p.waitForSelector(".study .grid13");
    ok(!/not in the library|cannot be opened/.test(await p.evaluate(() => document.body.innerText)), `Open in Study under an answer, ${seats} seats`);
    await p.goBack();
    await p.waitForSelector(".practice, .pr-fb, .pr-table, .pr-spot");
    ok(/#practice/.test(p.url()), `back to Practice, ${seats} seats`);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/back-${seats}.png` });
    ok(!errs.length, `no errors, ${seats} seats${errs.length ? ": " + errs[0] : ""}`);
    await ctx.close();
  }
  await b.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
