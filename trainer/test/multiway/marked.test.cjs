// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node marked.test.cjs [folder for pictures]
// The three-way flops on which big mistakes are marked, in Practice and in Study, in Chromium and in WebKit. ENGINE=webkit for one of them.
const pw = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const dir = process.argv[2];
let bad = 0;
const ok = (x, t) => (console.log(`${x ? "ok  " : "FAIL"} ${t}`), x || bad++);
const NO_MARK = /No mark does not mean right: about half of the big mistakes here get none\./;
(async () => {
  for (const engine of process.env.ENGINE ? [process.env.ENGINE] : ["chromium", "webkit"]) {
    const b = await pw[engine].launch();
    for (const [w, h] of [[360, 740], [1280, 800]]) {
      const phone = w < 700;
      const at = (t) => `${t} (${engine}, ${w})`;
      const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: phone, ...(engine === "chromium" && { isMobile: phone }) });
      // The usual test server asks for every kind of spot by itself. Here the player has to.
      await c.addInitScript(() => Object.defineProperty(globalThis, "pokeyAllSpots", { get: () => undefined, set() {} }));
      const p = await c.newPage();
      p.setDefaultTimeout(60000);
      p.on("pageerror", (e) => ok(false, at(e.stack || e.message)));
      const shot = async (n) => dir && p.screenshot({ path: `${dir}/marked-${n}-${engine}-${w}.png`, fullPage: true });
      const fits = async (n) => ok(await p.evaluate(() => {
        // A word that explains itself has an unseen area of 44 px around it for the finger (learn.css). At the end of a line that reaches past the paragraph, so the words are measured without it, the page with it.
        const page = document.documentElement.scrollWidth <= innerWidth;
        const bare = document.head.appendChild(Object.assign(document.createElement("style"), { textContent: ".term::after{display:none}" }));
        const out = [...document.querySelectorAll(".tell,.tile,.combo,.pr-fb p,.pr-grade,.mw-nomark")].filter((e) => e.getClientRects().length && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1));
        bare.remove();
        return page && !out.length;
      }), at(`${n}: nothing sticks out`));
      await p.goto(url + "#practice");
      await p.waitForSelector(".pr-day");
      ok(await p.evaluate(() => getComputedStyle(document.body).backgroundColor.match(/\d+/g).slice(0, 3).every((x) => x < 30)), at("the page is black"));
      ok(await p.evaluate(async () => { const D = await import("/js/drills.js"); await (await import("/js/multiway.js")).pots; D.offer(); return !D.DRILLS.some((x) => x.id === "mw-flop") && !D.byName().some((x) => x.id === "mw-flop"); }), at("not in the usual practice"));
      await p.evaluate(async () => { (await import("/js/settings.js")).setSetting("allSpots", true); (await import("/js/settings.js")).setSetting("playOut", false); (await import("/js/drills.js")).offer(); });
      ok(await p.evaluate(async () => (await import("/js/drills.js")).DRILLS.some((x) => x.id === "mw-flop")), at("there with every kind of spot"));

      // One answer with a mark and one without, both on a hand that has both kinds of plays.
      for (const marked of [true, false]) {
        const key = await p.evaluate(async (marked) => {
          const D = await import("/js/drills.js");
          const drill = D.drill("mw-flop");
          const real = (window.realMake ??= drill.make);
          const d = await real({});
          drill.make = async () => d;
          const A = await import("/js/app.js");
          A.go("home");
          await new Promise((r) => setTimeout(r, 1200)); // WebKit drops the second of two moves at once
          A.go("practice", { drill: "mw-flop" });
          return String(d.acts.findIndex((_, i) => d.marks.includes(i) === marked) + 1);
        }, marked);
        await p.waitForFunction(() => document.querySelector(".pr-dock .act") && !document.querySelector(".pr-next"));
        await p.waitForTimeout(500);
        await p.keyboard.press(key);
        await p.waitForSelector(".pr-next");
        await p.waitForTimeout(400);
        const name = marked ? "a marked play" : "a play without a mark";
        ok((await p.innerText(".pr-grade h3")) === (marked ? "Mistake" : "Not marked"), at(`${name}: the grade`));
        const line = (await p.innerText(".pr-grade")).replace(/\s+/g, " ");
        ok(marked ? /Two separate solutions both put this play more than a tenth of the pot behind/.test(line) : NO_MARK.test(line), at(`${name}: what that means`));
        const said = (await p.innerText(".pr-fb")).replace(/\s+/g, " ");
        ok(/does not count towards your progress/.test(said) && !/Better:|\bEV\b|NaN|undefined|well played/.test(said), at(`${name}: no better play, no value, no score`));
        ok((await p.locator(".tell.marked").count()) >= 1 && (await p.locator(".tell.best").count()) === 0, at(`${name}: the tiles show the marks and no best play`));
        ok(await p.evaluate(async () => !(await import("/js/store.js")).all("sessions").some((s) => s.hands?.some((x) => x.d === "mw-flop"))), at(`${name}: nothing is kept`));
        await fits(name);
        await shot(marked ? "mistake" : "open");
      }

      // Study: the list, a decision after a bet, one hand.
      await p.evaluate(async () => (await import("/js/app.js")).go("study", { mode: "multi" }));
      await p.waitForSelector(".mw-pot");
      await p.evaluate(() => document.querySelectorAll(".mw-list details").forEach((d) => (d.open = true)));
const tagged = await p.locator(".mw-pot", { hasText: "Marks" }).count();
      ok(tagged > 1 && (await p.innerText(".mw-list")).includes(`Only on the ${tagged} flops that say "Marks" are big mistakes marked.`), at("Study says on which flops, and they are the ones with the word on them"));
      const hand = await p.evaluate(async () => {
        const [L, C, A] = await Promise.all(["multiway-lib", "cards", "app"].map((f) => import(`/js/${f}.js`)));
        const pot = await L.openPot("btn-sb-bb-KhJsTd");
        const v = pot.place("0.0.0.1");
        const [c] = [...v.hands].filter(([c, x]) => x.marks.length === 1 && v.reach[v.p][c] > 0.5)[0];
        A.go("study", { mode: "multi", id: pot.id, at: v.key });
        return C.className(C.CLASS[c]);
      });
      await p.waitForSelector(".mw-play .tile");
      ok(NO_MARK.test(await p.innerText(".mw-nomark")), at("Study: a missing mark is explained for the whole range"));
      ok(!/\bEV\b/.test(await p.innerText(".mw-study")), at("Study: no values"));
      await fits("Study, the range");
      await shot("range");
      await p.evaluate(async (hand) => { const C = await import("/js/cards.js"); document.querySelector(`.board13 [data-k="${Array.from({ length: 169 }, (_, k) => k).find((k) => C.className(k) === hand)}"]`).click(); }, hand);
      await p.waitForFunction(() => /Mistake|Some suits/.test(document.querySelector(".mw-play .tiles")?.textContent));
      const text = (await p.innerText(".mw-study")).replace(/\s+/g, " ");
      ok(/Big mistake with|Only with some suits/.test(text) && NO_MARK.test(text) && !/\bEV\b|NaN|undefined/.test(text), at("Study: one hand, its marks in words"));
      ok((await p.locator(".cb-marks").count()) > 0, at("Study: the marks by suits"));
      await fits("Study, one hand");
      await shot("hand");
      // Every view of the chart, every tab, every player, every decision: nothing breaks.
      for (const t of ["eq", "weight", "mix"]) await p.locator("select.view").selectOption(t);
      ok(!(await p.locator("select.view option").allInnerTexts()).some((t) => /EV|realised/i.test(t)), at("Study: no view of values"));
      for (const t of ["Breakdown", "Turns", "Hands", "Overview"]) { await p.locator(".mw-side .tabs button", { hasText: t }).click(); await p.waitForTimeout(250); ok(!/NaN|undefined/.test(await p.innerText(".mw-study")), at(`Study: ${t}`)); }
      await c.close();
    }
    await b.close();
  }
  console.log(bad ? `${bad} FAILED` : "all good");
  process.exit(bad ? 1 : 0);
})();
