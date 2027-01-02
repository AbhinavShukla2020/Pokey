// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node own-again.test.cjs   "Your own spots again", from My hands to the end of a round. SHOTS=folder keeps pictures.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
/** Eight hands from the big blind; the first four fold a turn that has to be called. The solver's answers are made up. */
const seed = (p) => p.evaluate(async () => {
  const [store, { blank, toHistory, fromHistory }, { parse }] = await Promise.all(["store.js", "hand.js", "cards.js"].map((f) => import("/js/" + f)));
  const v = `3|${(globalThis.pokeyData?.tables || []).map((f) => String(f).slice(-24)).join(",")}`;
  const cards = ["KhQd", "QhJh", "KsTs", "AhTd", "Jh9h", "AdQs", "KhJs", "Ts9s"];
  const hands = cards.map((c, i) => {
    const bad = i < 4;
    const hand = { ...blank({ n: 6, sb: 1, bb: 2, live: true }), hero: 1, cards: parse(c), board: parse("Jc8d5c2d"), acts: ["f", "f", "r5", "f", "f", "c", "x", "b5", "c", "x", "b14", bad ? "f" : "c"] };
    const x = toHistory(hand, { id: "t" + i, when: Date.now() - (i + 1) * 864e5 });
    const h = fromHistory(x).hand;
    store.put("meta", "hs-Enteredbyyout" + i, { kind: "solved", v, over: true, of: JSON.stringify([h.n, h.hero, h.cards, h.board, h.acts, h.stacks.map((q) => Math.round(q * 100))]), spots: [
      { at: 6, from: "library", i: 0, g: { grade: "best", score: 100, loss: 0, share: 0 }, pot: 5.5, call: 0, acts: [{ t: "x" }, { t: "b", to: 4 }], f: [1, 0], e: [2, 1.9], m: 0.03, exploit: 0.001, why: "" },
      { at: 11, from: "solver", i: bad ? 0 : 1, g: bad ? { grade: "blunder", score: 0, loss: 3, share: 0.15 } : { grade: "best", score: 100, loss: 0, share: 0 }, pot: 12.5, call: 7, acts: [{ t: "f" }, { t: "c", to: 7 }, { t: "r", to: 25 }], f: [0.02, 0.95, 0.03], e: [0, 3, 0.5], m: 0.015, exploit: 0.0002, why: "", said: { text: "You beat enough of the hands that bet here, so the price is good.", tip: "Look at the price before you fold a pair." } }] });
    return x;
  });
  store.put("meta", "hh-test", { kind: "hands", created: Date.now(), hands });
});
(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const [width, height] of [[390, 844], [1280, 800]]) {
    const ctx = await b.newContext({ viewport: { width, height }, hasTouch: width < 760, deviceScaleFactor: 2 });
    await ctx.addInitScript(() => (globalThis.pokeyLate = globalThis.pokeyOpeners = "on")); // the closed turns, rivers and flops are looked at with their grades (trust.js)
    await ctx.addInitScript(() => { localStorage["pokey:meta:settings"] ||= JSON.stringify({ stakes: "live1-2" }); });
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => errs.push(e.stack));
    const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(500), await p.screenshot({ path: `${process.env.SHOTS}/${n}-${width}.png` }));
    const go = () => p.evaluate(() => import("/js/app.js").then((m) => m.go("more", { page: "hands" })));
    await p.goto(url + "#more");
    await p.waitForSelector(".mo-hands");
    await seed(p);
    await go();
    await p.waitForSelector(".oa-card .btn.main");
    await shot("card");
    await p.click(".oa-card .btn.main");
    await p.waitForSelector(".oa-dock .act");
    await shot("ask");
    ok(!/wrong|mistake|right/i.test(await p.innerText(".oa-dock")), `${width}: the question gives nothing away`);
    const [, of] = (await p.innerText(".hh-bar .num")).match(/of (\d+)/);
    ok(await p.evaluate(() => document.querySelector(".hh-stage .felt").offsetHeight > 200), `${width}: the table is there`);
    ok(await p.evaluate(() => [...document.querySelectorAll(".oa-dock .act")].every((x) => x.getBoundingClientRect().bottom <= innerHeight)), `${width}: the buttons are on the screen`);
    for (let i = 0; i < +of; i++) {
      await p.waitForSelector(".oa-dock .act");
      await p.waitForTimeout(320);
      await p.click(".oa-dock .act:first-child"); // folds, or checks
      await p.waitForSelector(".oa-dock .hh-grade");
      if (!i) { await p.waitForTimeout(500); await shot("answer"); ok(await p.evaluate(() => { const r = document.querySelector(".oa-dock > .btn.main").getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.bottom - 6)?.closest(".oa-dock > .btn"); }), `${width}: Next is not covered`); ok(/At the table|at the table/.test(await p.innerText(".oa-dock")), `${width}: the old play stands beside the new one`); }
      await p.click(".oa-dock > .btn.main");
    }
    await p.waitForSelector(".oa-list");
    await shot("end");
    ok((await p.locator(".oa-list li").count()) === +of, `${width}: every spot is in the list at the end`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: nothing is wider than the page`);
    await p.click(".oa-list .morerow");
    await p.waitForSelector(".hh-room");
    ok(true, `${width}: a spot opens its hand`);
    await ctx.close();
  }
  ok(!errs.length, "no errors" + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})();
