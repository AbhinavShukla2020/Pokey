// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node explains.test.cjs   Study explains by itself: the app's words at once,
// a pretend Claude's after a moment. BROWSER=webkit for Safari's engine, SHOTS=<folder> for pictures. The server needs TEST_FLOP=1.
const pw = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const engine = process.env.BROWSER || "chromium";
const shots = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const LONGER = "Your range is simply the one that likes this spot more, and that is the whole story. The other player got here with plenty of hands that missed, and most of those cannot stand a bet. So the strong hands want to be paid, the weak ones are happy when everybody gives up, and the middling ones would rather see a cheap showdown than build a pot. Later cards change that less than you might think.";
/** A stand-in for Claude: writes what window.answer says, and keeps every request. */
const fake = (o) => {
  window.asked = [];
  const sample = async (turns, x) => {
    const me = { turns, effort: x.effort, state: "open" };
    window.asked.push(me);
    await new Promise((r, no) => { const t = setTimeout(r, o.wait ?? 500); x.signal?.addEventListener("abort", () => (clearTimeout(t), (me.state = "stopped"), no({ code: "cancelled" }))); });
    if (window.failing) throw { code: window.failing, message: "no" };
    me.state = "done";
    return { text: window.answer || o.text, truncated: false, modelApplied: x.model };
  };
  sample.limits = async () => ({ tools: { maxCount: 16 } });
  if (!o.none) window.claude = { use: (n) => Promise.resolve(n === "sample" ? sample : null) };
};
(async () => {
  const b = await pw[engine].launch();
  for (const [w, h] of [[390, 844], [1280, 800]].filter(([x]) => !process.env.ONLY || process.env.ONLY === String(x))) {
    const phone = w < 700;
    const at = (n) => `${n} (${engine}, ${w})`;
    const start = async (o = {}) => {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: phone, ...(engine === "chromium" && { isMobile: phone }), reducedMotion: "reduce" });
      const p = await ctx.newPage();
      p.errs = [];
      p.on("pageerror", (e) => p.errs.push(e.stack));
      if (!o.shipped) await p.addInitScript(() => (globalThis.pokeyLate = globalThis.pokeyOpeners = "on")); // the closed turns, rivers and flops are looked at with their grades (trust.js)
      await p.addInitScript(fake, { text: LONGER, ...o });
      await p.goto(url + "#study");
      await p.waitForSelector(".sf-find");
      if (o.set) await p.evaluate((v) => import("/js/settings.js").then((m) => m.setSetting("studyExplain", v)), o.set);
      await p.click(".sf-row:has-text('Preflop')");
      await p.waitForSelector(".study .grid13");
      return p;
    };
    const go = (p, o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("study", x)), o);
    const text = (p) => p.locator(".sx-text").innerText();
    const has = (p, re) => p.waitForFunction(([s]) => { const e = document.querySelector(".sx"); return e && !e.hidden && !e.classList.contains("waits") && new RegExp(s).test(e.innerText); }, [re], { timeout: 30000 }).then(() => true, () => false);
    const asked = (p) => p.evaluate(() => window.asked.length);
    const pic = (p, n) => shots && p.screenshot({ path: `${shots}/${engine}-${w}-${n}.png` });
    const box = (p, s) => p.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.top + scrollY, r.height].map((x) => Math.round(x)); }, s);
    const under = (p) => p.evaluate(() => { const t = [...document.querySelectorAll(".study .tiles")].find((x) => x.offsetHeight), s = document.querySelector(".sx"); return s.getBoundingClientRect().top - t.getBoundingClientRect().bottom; });
    const grid = (p) => p.evaluate(() => { const g = document.querySelector(".study .grid13").getBoundingClientRect(); return g.top >= -1 && g.bottom <= innerHeight + 1; });
    const cell = (p, k) => (phone ? p.tap(`.grid13 [data-k="${k}"]`) : p.click(`.grid13 [data-k="${k}"]`));
    const FLOP = { mode: "flops", id: "btn-bb4-Kd8c5h" };

    let p = await start();
    // Before the flop, nothing tapped.
    ok(await has(p, "Raise about two hands in five"), at("before the flop: the idea of the range, without a tap"));
    ok((await under(p)) < 130 && (await under(p)) >= 0 && await grid(p), at("right under the options, with the chart on screen"));
    await pic(p, "pre-range");
    await p.evaluate(() => document.fonts.ready); // a line above is set in another font until then, and wraps
    const before = [await text(p), await box(p, ".sx"), await box(p, ".study .grid13")];
    ok((await asked(p)) === 0, at("no request at once"));
    ok(await p.waitForFunction(() => window.asked.length === 1, null, { timeout: 4000 }).then(() => true, () => false), at("one after a moment on the spot"));
    ok((await p.getAttribute(".sx", "aria-busy")) === "true" && (await text(p)) === before[0], at("the app's words stay while Claude writes"));
    ok(await has(p, "whole story"), at("Claude's words take their place"));
    const [t1, g1] = [await box(p, ".sx"), await box(p, ".study .grid13")];
    ok(Math.abs(t1[0] - before[1][0]) <= 1 && Math.abs(t1[1] - before[1][1]) <= 2 && String(g1) === String(before[2]), at(`nothing moves when they come: ${before[1]} then ${t1}`));
    ok(await p.evaluate(() => { const s = document.querySelector(".sx"); return !s.querySelector(".sx-text").closest("[aria-live],[role=status]") && /fuller/.test(s.querySelector("[role=status]").textContent); }), at("a screen reader hears once that it is there, not the words half finished"));
    await pic(p, "pre-claude");
    // Clicking through.
    for (const k of [168, 154, 140, 126]) { await cell(p, k); await p.waitForTimeout(250); }
    ok((await asked(p)) === 1, at("clicking through asks nothing"));
    await p.waitForFunction(() => window.asked.length === 2, null, { timeout: 5000 }).catch(() => {});
    await cell(p, 116);
    await p.waitForTimeout(700);
    ok(await p.evaluate(() => window.asked[1]?.state === "stopped"), at("a request is given up when the player moves on"));
    ok(await has(p, "Why A|What to make"), at("a hand gets its own reason"));
    await p.waitForFunction(() => window.asked.filter((x) => x.state === "done").length === 2, null, { timeout: 6000 }).catch(() => {});
    const n = await asked(p);
    await cell(p, 116);
    ok(await has(p, "whole story") && !(await p.evaluate(() => document.querySelector(".sx").getAttribute("aria-busy") === "true")), at("back at the range: the kept words at once"));
    await p.waitForTimeout(2200);
    ok((await asked(p)) === n, at("and they are not paid for twice"));

    // After the flop.
    await go(p, FLOP);
    ok(await has(p, "BTN plays it this way[\\s\\S]*Bet .*nearly everything"), at("the flop: the idea of the range"));
    ok((await under(p)) < 130 && await grid(p), at("under the options there too"));
    await pic(p, "flop-range");
    await go(p, { ...FLOP, steps: [0, 1, 1, "Ah", 0], at: 5, k: 155 });
    ok(await has(p, "AKo"), at("the turn: a hand"));
    await pic(p, "turn-hand");
    await go(p, { ...FLOP, steps: [0, 1, 1, "Ah", 0, 1, 1, "Kh", 0], at: 9 });
    ok(await has(p, "BTN plays it this way"), at("the river"));
    // Going on from it.
    await p.waitForFunction(() => /Explained by Claude/.test(document.querySelector(".sx-by").textContent), null, { timeout: 8000 }).catch(() => {});
    await pic(p, "river-claude");
    const paid = await asked(p);
    await p.click('.study button:has-text("Ask the tutor")');
    ok(await p.waitForFunction(() => /whole story/.test(document.querySelector(".tutor")?.innerText || ""), null, { timeout: 8000 }).then(() => true, () => false), at("a question starts from the words on screen"));
    await p.waitForTimeout(600);
    ok((await asked(p)) === paid, at("without paying for them again"));
    await p.evaluate(() => (window.answer = "Because the worse hands still pay."));
    await p.fill(".tutor textarea", "Why not check?");
    await p.press(".tutor textarea", "Enter");
    ok(await p.waitForFunction((k) => window.asked.length > k && window.asked.at(-1).turns.some((t) => t.role === "assistant" && /whole story/.test(JSON.stringify(t.content))), paid, { timeout: 15000 }).then(() => true, () => false), at("and Claude is told what it said"));
    ok(p.errs.length === 0, at(`no errors ${p.errs[0] || ""}`));
    await p.context().close();

    // Several players.
    p = await start({ none: true });
    const id = await p.evaluate(() => fetch("data/multi/index.json").then((r) => r.json()).then((l) => l.find((x) => x.players > 2 && x.kind !== "heads-up").id));
    await go(p, { mode: "multi", id });
    ok(await has(p, "plays it this way"), at("a pot with several players"));
    ok(await has(p, "Single plays are not graded"), at("and what is not graded there says so"));
    ok((await under(p)) < 130, at("under the options"));
    await pic(p, "multi-range");
    const held = await p.evaluate(() => [...document.querySelectorAll(".mw-study .grid13 button:not(.off)")].find((b) => !b.classList.contains("part")).dataset.k);
    await cell(p, held);
    ok(await has(p, "What to make of|Why [AKQJT2-9]{2}"), at("a hand there"));
    await pic(p, "multi-hand");
    ok(!/error|not available|off\b/i.test(await p.locator(".sx").innerText()) && !(await text(p)).includes("whole story"), at("without Claude the app's words stay, and no complaint"));
    ok(p.errs.length === 0, at(`no errors ${p.errs[0] || ""}`));
    await p.context().close();

    // As players have it: where nothing is graded the app says so itself, and no Claude is asked to explain it.
    p = await start({ shipped: true });
    await go(p, FLOP);
    ok(await has(p, "Not exact enough to grade"), at("a flop without grades says so"));
    const then = await asked(p);
    await p.waitForTimeout(2300);
    ok((await asked(p)) === then && !/Explained by Claude/.test(await p.locator(".sx").innerText()), at("and Claude is not asked there"));
    ok(p.errs.length === 0, at(`no errors ${p.errs[0] || ""}`));
    await p.context().close();

    // Settings, a bad answer, a limit.
    p = await start({ set: "short" });
    await go(p, FLOP);
    ok(await has(p, "Bet .*nearly everything"), at("Short: the app's words"));
    await p.waitForTimeout(2300);
    ok((await asked(p)) === 0, at("Short: no request"));
    await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("studyExplain", "off")));
    await go(p, { mode: "preflop", line: ["f"], players: 6, stack: 100 });
    await p.waitForSelector(".study .wk.pf .tiles");
    await p.waitForTimeout(500);
    ok(await p.evaluate(() => !document.querySelector(".sx")?.offsetHeight), at("Off: nothing"));
    await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("studyExplain", "full")));
    await p.evaluate(() => (window.answer = "You win 93% of the time with J\u2663 9\u2663."));
    await go(p, FLOP);
    await p.waitForFunction(() => window.asked.length === 1, null, { timeout: 6000 }).catch(() => {});
    await p.waitForTimeout(900);
    ok(/^Bet .*nearly everything/.test(await text(p)), at("words the facts do not bear out are not shown"));
    await p.evaluate(() => { window.answer = null; window.failing = "rate_limited"; });
    await go(p, { ...FLOP, steps: [0], at: 1 });
    await p.waitForFunction(() => window.asked.length === 2, null, { timeout: 6000 }).catch(() => {});
    await p.waitForTimeout(800);
    await go(p, { ...FLOP, steps: [0, 1], at: 2 });
    await has(p, "Fold");
    await p.waitForTimeout(2300);
    ok((await asked(p)) === 2 && !(await p.locator(".sx [role=alert]").count()), at("after a usage limit nothing more is asked, and nothing complains"));
    // A quiz covers the answer, and the reason with it.
    await go(p, FLOP);
    await has(p, "Bet .*nearly everything");
    await p.click('.study .wk-more .tabs button:has-text("Practise")');
    await p.click('.study .subs button:has-text("Quiz")');
    ok(await p.evaluate(() => !document.querySelector(".sx").offsetHeight), at("a quiz hides it"));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at("nothing sticks out"));
    ok(p.errs.length === 0, at(`no errors ${p.errs[0] || ""}`));
    await p.context().close();
  }
  await b.close();
  console.log(failed ? `${failed} FAILED` : "all passed");
  process.exit(failed ? 1 : 0);
})();
