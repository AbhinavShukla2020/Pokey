// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node right-view.test.cjs   SHOTS=folder keeps pictures
// After a right answer on a phone of 390x844: the reason and the start of the note on low stakes stand in view without scrolling, and the rule too unless the note before it took its place; amounts in dollars. 3-bet pots and the usual mix, as an ordinary player gets them.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let bad = 0;
const ok = (x, t) => (console.log(`${x ? "ok  " : "FAIL"} ${t}`), x || bad++);
(async () => {
  const b = await chromium.launch();
  for (const [w, height] of [[390, 844], [1280, 800]]) {
    const c = await b.newContext({ viewport: { width: w, height }, hasTouch: w < 900, reducedMotion: "reduce" });
    await c.addInitScript(() => ((globalThis.pokeyAllSpots = false), (globalThis.pokeyLate = "on"))); // the last of the three drills is on the river, closed for players (trust.js)
    const p = await c.newPage();
    p.on("pageerror", (e) => ok(false, e.message));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day", { timeout: 90000 });
    let [seen, lows, right] = [0, 0, 0];
    for (const id of ["3bet-pots", "vs-cbet", "river-call"]) {
      await p.evaluate(async (id) => {
        const [D, S] = await Promise.all(["drills", "settings"].map((f) => import(`/js/${f}.js`)));
        for (const [k, v] of [["game", "live25"], ["stakes", "live $2/$5"], ["money", true], ["playOut", false]]) S.setSetting(k, v);
        const d = D.drill(id);
        if (!d.seen) { const make = d.make; d.seen = true; d.make = async (...x) => { const s = await make.apply(d, x); (window.dealt ??= []).push(s); return s; }; }
        (await import("/js/app.js")).go("practice", { drill: id });
      }, id);
      for (let i = 0; i < 7; i++) {
        await p.waitForFunction(() => document.querySelector(".pr-dock .act:not([disabled])") && !document.querySelector(".pr.playing") && !document.querySelector(".pr-next"), null, { timeout: 90000 });
        await p.waitForTimeout(450);
        // the solver's main play of the hand on the table, found by the player's cards
        const at = await p.evaluate(async () => {
          const [M, C] = await Promise.all(["model", "cards"].map((f) => import(`/js/${f}.js`)));
          const mine = [...document.querySelectorAll(".pr-dock .act")];
          const text = document.querySelector(".pr-stage").innerHTML;
          const d = (window.dealt || []).findLast((s) => s.acts.length === mine.length && s.hero.cards.every((x) => text.includes(C.pretty(x)) || text.includes(C.prettyAll([x]))));
          return d ? M.mainOf(d) : -1;
        });
        await p.locator(".pr-dock .act").nth(at < 0 ? 1 : at).click();
        await p.waitForSelector(".pr-next", { timeout: 60000 });
        await p.waitForTimeout(1500);
        const v = await p.evaluate(() => {
          const r = (s) => { const e = document.querySelector(s); return e?.offsetParent ? e.getBoundingClientRect() : null; };
          const foot = Math.min(innerHeight, document.querySelector(".pr-dock").getBoundingClientRect().top);
          const line = (e) => e && parseFloat(getComputedStyle(e).lineHeight);
          const low = document.querySelector(".co-low p");
          return { foot, scroll: scrollY, grade: document.querySelector(".pr-grade")?.innerText.replace(/\s+/g, " ").slice(0, 60), lead: r(".co-lead")?.bottom, tip: r(".co-tip")?.bottom, low: low?.offsetParent ? low.getBoundingClientRect().top + line(low) : null, words: document.querySelector(".co-lead")?.textContent };
        });
        seen++;
        if (/right|best|good/i.test(v.grade || "")) right++;
        if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/right-${w}-${id}-${i}.png` });
        if (v.lead && w < 900) ok(v.lead <= v.foot + 1 && (!v.tip || v.tip <= v.foot + 1 || (v.low !== null && v.low < v.tip && v.low <= v.foot + 1)), `${w} ${id} ${i}: reason ${Math.round(v.lead)} and rule ${Math.round(v.tip)} above ${Math.round(v.foot)} [${v.grade}]`);
        if (v.low !== null && w < 900) lows++, ok(v.low <= v.foot + 1, `${w} ${id} ${i}: low stakes ${Math.round(v.low)} above ${Math.round(v.foot)} (${v.words?.length} letters)`);
        ok(!/\bbb\b/.test(v.words || ""), `${w} ${id} ${i}: no big blinds among the dollars`);
        await p.evaluate((id) => import("/js/app.js").then((m) => m.go("practice", { drill: id })), id); // afresh: a hand that goes on has another screen at its end
      }
    }
    ok(seen >= 15 && (w > 900 || lows > 2), `${w}: ${seen} answers, ${right} right, ${lows} with the note`);
    await c.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
