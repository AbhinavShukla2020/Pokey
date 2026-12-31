// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node hidden-turns.test.cjs   A turn that is not stored: one sentence and
// no button that leads nowhere, from the flop, from the board of next cards and from a saved link. SHOTS=<folder> takes pictures.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const { SHOTS } = process.env;
if (SHOTS) require("node:fs").mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const WHY = /not exact enough yet: a player could still win about a tenth of the pot/;
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[390, 844], [1280, 800]]) {
    const phone = w < 700;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone });
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const at = (t) => `${t} at ${w}`;
    const go = (n, o) => p.evaluate(([n, o]) => import("/js/app.js").then((m) => m.go(n, o)), [n, o]);
    const tap = (l) => l[phone ? "tap" : "click"]();
    const shot = async (n) => SHOTS && (await p.waitForTimeout(300), await p.screenshot({ path: `${SHOTS}/${w}-${n}.png` }));
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await p.goto(url + "#more");
    await p.waitForTimeout(600);
    const s = await p.evaluate(async () => {
      const [L, R, C] = await Promise.all(["multiway-lib", "study-multi-runouts", "cards"].map((x) => import(`/js/${x}.js`)));
      const e = (await L.multiIndex()).find((x) => x.live > 2);
      const pot = await L.openPot(e.id);
      const { path } = R.quietWay(pot, pot.node(0));
      const card = C.deckWithout(pot.cards)[7];
      const river = pot.streets.find((x) => x.cards.length === 4);
      return { id: e.id, path, key: `0.${path.join(".")}~${C.name(card)}`, k: river.k, way: R.quietWay(pot, pot.node(river.k)).path };
    });
    await go("study", { mode: "multi", id: s.id, k: 0, path: s.path.slice(0, -1) });
    await p.waitForSelector(".mw .tile");
    await tap(p.locator(".mw .tile").nth(s.path.at(-1)));
    await p.waitForSelector(".mw-deal");
    const deal = p.locator(".mw-deal");
    ok(WHY.test(await deal.innerText()), at("after the flop the reason stands where the cards would be"));
    ok(!(await deal.locator("button:not(.mw-card)").count()), at("and nothing to press but the stored turn"));
    await shot("flop");
    await tap(deal.locator(".mw-card").first());
    await p.waitForFunction(() => /^Turn/.test(document.querySelector(".mw-main p")?.innerText || ""));
    const page = () => p.locator(".mw-study").innerText();
    await p.waitForSelector(".mw-veiled");
    ok(/for this turn is not exact enough: by our own measure a player could still win \d\.\d+% of the pot/.test(await page()), at("the stored turn gives its own figure"));
    ok(!(await p.locator(".mw-study .grid13").count()) && !(await p.locator(".mw-study .tabs").count()) && !/\d%/.test((await page()).replace(/still win \d\.\d+%/, "").replace(/(Bet|Raise)[^\n]*\d+%/g, "")), at("no chart, no share, no equity"));
    await shot("turn");
    for (const i of s.way) {
      await tap(p.locator(".mw .tile").nth(i));
      await p.waitForTimeout(250);
    }
    await tap(p.locator(".mw-deal .mw-card").first());
    await p.waitForFunction(() => /^River/.test(document.querySelector(".mw-main p")?.innerText || ""));
    ok((await p.locator(".mw-study .grid13").count()) === 1 && /ranges that reach this river come from our solution of the turn/.test(await page()), at("the river behind it is shown, and says where its ranges come from"));
    await shot("river");
    await go("study", { mode: "multi", id: s.id, k: 0, path: [] });
    await p.waitForSelector(".mw .tile");
    const tab = p.locator('.mw-side .tabs button, .mw-side [role="tab"]').filter({ hasText: /turn|card/i }).first();
    if (await tab.count()) {
      await tap(tab);
      await p.waitForSelector(".runouts");
      await p.waitForFunction(() => /not exact enough yet/.test(document.querySelector(".runouts").innerText), null, { timeout: 60000 });
      const r = await p.evaluate(() => ({ open: document.querySelectorAll(".runouts .run:not([disabled])").length, solve: /Solve|Strategy/.test(document.querySelector(".runouts").innerText), points: /in points/.test(document.querySelector(".runouts").innerText) }));
      ok(r.open <= 1 && !r.solve && r.points, at("the board of turns shows equity, and only the stored card can be pressed") + ` ${JSON.stringify(r)}`);
      await shot("cards");
    } else ok(false, at("the tab of next cards is found"));
    await go("study", { mode: "multi", id: s.id, at: s.key });
    await p.waitForSelector(".mw-rough");
    ok(WHY.test(await p.locator(".mw-rough").innerText()) && !(await p.locator(".mw-rough button").count()), at("a saved link to such a turn says so too"));
    ok((await wide()) <= 0, at("nothing sticks out"));
    await shot("link");
    await go("study", { mode: "multi", id: s.id, k: s.k, path: s.way.slice(0, -1) });
    await p.waitForSelector(".mw .tile");
    await tap(p.locator(".mw .tile").nth(s.way.at(-1)));
    ok((await p.locator('.mw-deal button:has-text("Random card")').count()) === 1, at("rivers can be dealt as before"));
    ok(!errs.length, at("no errors") + errs.join("\n"));
    await ctx.close();
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})();
