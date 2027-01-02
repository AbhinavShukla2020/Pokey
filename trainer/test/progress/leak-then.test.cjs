// NODE_PATH=<playwright>/node_modules URL=... [SHOTS=dir] node leak-then.test.cjs   Leaks then and now, on Progress and on My hands.
const { chromium } = require("playwright");
const three = require("./three-habits.cjs");
const url = process.env.URL || "http://localhost:8123/";
const SHOTS = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
/** The three habits over 60 days: opens folded far more often in the last three weeks, rivers and flops as before. */
const sessions = () => {
  const s = three(720);
  s.three.start = Date.now() - 60 * 864e5;
  s.three.hands = s.three.hands.map((a, i) => {
    const t = Date.now() - (720 - i) * 72e5;
    const late = Date.now() - t < 21 * 864e5;
    return a.s ? { ...a, t } : { ...a, t, ...(late || i % 40 === 2 ? { a: 0, g: "blunder" } : { a: 1, g: "best" }) };
  });
  return s;
};
(async () => {
  const b = await chromium.launch();
  for (const [width, height] of [[390, 844], [1280, 800]]) {
    const at = (t) => `${t} at ${width}`;
    const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1.5, reducedMotion: "reduce" });
    await ctx.addInitScript(() => (globalThis.pokeyLate = globalThis.pokeyOpeners = "on")); // the closed turns, rivers and flops are looked at with their grades (trust.js)
    await ctx.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem("pokey:sessions:" + k, JSON.stringify(v)); }, sessions());
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => ok(false, at(e.stack)));
    await p.goto(url + "#progress");
    await p.waitForSelector(".pg-leak .tl");
    const seen = {};
    await p.waitForTimeout(1500); // drawn again as the drills and the measured lists come
    ok(/larger than before/.test(await p.locator(".pg-tag").innerText()), at("and that is said above its name"));
    await p.locator(".pg-ways summary").click(); // it stays open from one leak to the next
    for (const id of [null, ...(await p.locator(".tl-head").evaluateAll((l) => l.map((e) => e.dataset.id)))]) {
      if (id) await p.locator(`.tl-head[data-id="${id}"]`).click();
      const box = p.locator(".pg-leak .lt");
      seen[id] = (await box.count()) ? `${await box.getAttribute("data-say")} | ${await box.innerText()}` : "";
    }
    console.log(seen);
    const l = Object.values(seen);
    ok(l.length >= 2 && l.every((t) => /Next: /.test(t)), at("every leak says what became of it and what to do"));
    ok(l.some((t) => /^larger/.test(t)), at("the one that grew is called larger"));
    ok(l.filter((t) => /^same/.test(t)).length >= 1 && !l.some((t) => /^smaller/.test(t)), at("the others are not called changed"));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at("nothing sticks out"));
    if (SHOTS) await p.locator(".pg-leak").screenshot({ path: `${SHOTS}/${width}-then-progress.png` });
    await p.evaluate(async () => {
      const [store, { blank, toHistory, fromHistory }, { parse }] = await Promise.all(["store.js", "hand.js", "cards.js"].map((f) => import("/js/" + f)));
      const v = `3t|${(globalThis.pokeyData?.tables || []).map((f) => String(f).slice(-24)).join(",")}`;
      const [cards, boards] = [["KhQd", "QhJh", "KsTs", "AhTd", "Jh9h", "AdQs", "KhJs", "Ts9s", "Ah9h", "QsTs"], ["Kc8d5s2h", "Qc7s3d2c", "Td8c4h2s", "Ac9c5d3s", "Js6c4d2h", "Qd9h6c2c"]];
      const hands = [];
      for (let i = 0; i < 70; i++) {
        const fold = i % 2 === 0;
        const hand = { ...blank({ n: 8, sb: 1, bb: 2, live: true }), hero: 1, cards: parse(cards[i % 10]), board: parse(boards[i % 6]), acts: ["f", "f", "f", "f", "r5", "f", "f", "c", "x", "b5", "c", "x", "b14", fold ? "f" : "c"] };
        if (hand.cards.some((c) => hand.board.includes(c))) hand.board = parse("Jc8d5c2d");
        hands.push(toHistory(hand, { id: "t" + i, when: Date.now() - i * 6e7 }));
        const h = fromHistory(hands.at(-1)).hand;
        store.put("meta", "hs-Enteredbyyout" + i, { kind: "solved", v, over: true, of: JSON.stringify([h.n, h.hero, h.cards, h.board, h.acts, h.stacks.map((q) => Math.round(q * 100))]), spots: [
          { at: 8, from: "library", chosen: 0, i: 0, g: { grade: "best", score: 100, loss: 0 }, pot: 15.5, call: 0, acts: [{ t: "x" }, { t: "b", to: 5 }], f: [0.98, 0.02], e: [2, 1], m: 0.005 },
          { at: 13, from: "solver", chosen: fold ? 0 : 1, i: fold ? 0 : 1, g: { grade: fold ? "mistake" : "best", score: fold ? 25 : 100, loss: fold ? 1.6 : 0 }, pot: 15.5, call: 5, acts: [{ t: "f" }, { t: "c", to: 5 }, { t: "r", to: 16 }], f: [0.03, 0.9, 0.07], e: [0, 1.6, 1.4], m: 0.005 }] });
      }
      store.put("meta", "hh-test", { kind: "hands", created: Date.now(), hands });
      (await import("/js/app.js")).go("more", { page: "hands" });
    });
    await p.waitForSelector(".hh-habits:not([hidden]) .lt");
    const own = await p.locator(".hh-habits .lt").first().innerText();
    console.log(own);
    ok(/Next: /.test(own) && !/that is sure/.test(own), at("My hands: the same line, and an even record is no change"));
    if (SHOTS) await p.locator(".hh-habits").screenshot({ path: `${SHOTS}/${width}-then-hands.png` });
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
