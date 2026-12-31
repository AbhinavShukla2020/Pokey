// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node screen.test.cjs   Multiway pots in study, practice and the
// course, walked through like a person would, on the stored library.   SHOTS=<folder> also takes pictures, ONLY=390-dark picks a size.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const { SHOTS, ONLY } = process.env;
if (SHOTS) require("node:fs").mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, h, theme] of [[360, 640, "light"], [390, 844, "light"], [390, 844, "dark"], [1280, 800, "light"], [1280, 800, "dark"]]) {
    if (ONLY && !ONLY.split(",").includes(`${w}-${theme}`)) continue;
    const phone = w < 700;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone });
    // Turns solved on the device are not shown for now (hidden-turns.test.cjs); here they are, to see that solving them works.
    await ctx.route(/\/js\/multiway-lib\.js/, async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, body: (await x.text()).replace("shown: false", "shown: true") }); });
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000);
    const errs = [];
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load|ERR_/.test(m.text()) && errs.push(m.text()));
    p.on("pageerror", (e) => errs.push(e.stack));
    const at = (n) => `${n} at ${w} ${theme}`;
    const go = (n, o) => p.evaluate(([n, o]) => import("/js/app.js").then((m) => m.go(n, o)), [n, o]);
    const tap = (s) => (typeof s === "string" ? p.locator(s).first() : s)[phone ? "tap" : "click"]();
    const shown = (s) => p.waitForSelector(s).then(() => true, () => false);
    const look = async (name) => {
      await p.waitForTimeout(350);
      const r = await p.evaluate(() => {
        const box = document.querySelector("main") || document.body;
        const seen = (e) => e.getClientRects().length > 0;
        // 44 px for a thumb; a mouse on a wide screen gets the 36 px of css/desk.css.
        const least = matchMedia("(min-width:900px) and (pointer:fine)").matches ? 35.5 : 43.5;
        // An explained word in running text has its area around it, not in its own box (learn.css).
        const small = [...box.querySelectorAll("[class^=mw] button, button[class^=mw]")].filter(seen).filter((e) => !e.closest(".grid13") && (e.matches(".term") ? parseFloat(getComputedStyle(e, "::after").height) : e.getBoundingClientRect().height) < least).map((e) => e.className + " " + e.innerText);
        const bad = /NaN|undefined|\bnull\b|Infinity/.exec(box.innerText)?.[0];
        return { wide: document.documentElement.scrollWidth - innerWidth, small, bad };
      });
      ok(r.wide <= 0 && !r.small.length && !r.bad, at(`${name} fits, with large targets and whole sentences`) + (r.wide > 0 || r.small.length || r.bad ? ` ${JSON.stringify(r)}` : ""));
      if (SHOTS) for (const full of [false, true]) await p.screenshot({ path: `${SHOTS}/${w}-${theme}-${name}${full ? "-full" : ""}.png`, fullPage: full });
    };
    await p.goto(url + "#more");
    await p.waitForTimeout(600);
    await p.evaluate((t) => import("/js/settings.js").then((m) => m.setSetting("theme", t)), theme);

    /* study */
    await go("study", { mode: "multi" });
    ok(await shown(".mw-pot"), at("the list of pots"));
    await p.evaluate(() => document.querySelectorAll(".mw-list details").forEach((d) => (d.open = true)));
    ok(/flops[\s\S]* are a rough guide[\s\S]*rivers are nearly exact/i.test(await p.locator(".mw-list").innerText()), at("the list says how exact it is"));
    await look("list");
    await tap(".mw-pot");
    ok(await shown(".mw .grid13"), at("a pot opens"));
    const n = await p.locator(".mw-seat").count();
    ok(n >= 3 && /%/.test(await p.locator(".mw-seat .mw-eq").first().innerText()), at("every player with equity"));
    await look("pot");
    const acting = () => p.locator(".mw-main h2").innerText();
    const first = await acting();
    await tap(".mw .tile");
    await p.waitForFunction((t) => document.querySelector(".mw-main h2").innerText !== t, first);
    ok((await p.locator(".mw-step").count()) === 3, at("an action is followed and stands in the trail"));
    await tap(p.locator(".mw-seat:not(.acts):not(.out)").first());
    ok(/range/.test(await acting()), at("another player's range"));
    await look("range");
    await tap(p.locator(".mw-step").first());
    ok((await acting()) === first, at("the trail leads back"));
    // Follow the usual line until a card falls.
    const turn = await p.evaluate(async () => {
      const L = await import("/js/multiway-lib.js");
      const pot = await L.openPot((await L.multiIndex())[0].id);
      const s = pot.streets[1];
      return s ? s.from[1] : null;
    });
    if (turn) {
      for (const i of turn) (await tap(p.locator(".mw .tile").nth(i)), await p.waitForTimeout(250));
      await tap(".mw-card");
      ok(/^Turn/.test(await p.locator(".mw-main p").first().innerText()), at("the hand goes on to the turn"));
      await look("turn");
    }

    /* a turn that nobody stored, solved here: look early, go on, give up */
    const line = await p.evaluate(async () => {
      const L = await import("/js/multiway-lib.js");
      const e = (await L.multiIndex())[0];
      const pot = await L.openPot(e.id);
      for (const x of pot.streets[0].nodes) for (const i of x.acts.keys()) if (x.odds * x.mix[i] > 0.05 && pot.ending(0, [...x.s, i])) return { id: e.id, path: x.s, i };
    });
    await go("study", { mode: "multi", id: line.id, k: 0, path: line.path });
    await shown(".mw .tile");
    await tap(p.locator(".mw .tile").nth(line.i));
    await tap('.mw-deal button:has-text("Choose a card")');
    ok((await p.locator(".mw-deal .deck button").count()) === 52, at("a card can be chosen"));
    await look("deck");
    // One card in about fifty is solved already and opens at once, so the deal is fixed here to one that is not.
    await p.evaluate(() => ((window.dealt = Math.random), (Math.random = () => 0.5)));
    await tap('.mw-deal button:has-text("Random card")');
    await p.evaluate(() => (Math.random = window.dealt));
    ok(await shown(".solving"), at("the turn is being solved"));
    await p.waitForFunction(() => /of the pot/.test(document.querySelector(".solving")?.innerText || "") && /\d+ s so far/.test(document.querySelector(".solving").innerText));
    await look("solving");
    await tap('.solving button:has-text("Show it")');
    ok(await shown(".mw-rough"), at("a turn cut short says that it is not settled"));
    ok(/^Turn/.test(await p.locator(".mw-main p").first().innerText()) && /too rough to grade/.test(await p.locator(".mw-side").innerText()), at("and how rough it is"));
    await look("rough");
    await tap(".mw-rough button");
    await shown(".solving");
    await tap('.solving button:has-text("Stop")');
    ok(await shown(".mw-rough"), at("solving on can be stopped"));

    /* practice */
    for (const id of ["mw-bet", "mw-face"]) {
      await go("practice", { drill: id });
      ok(await shown(".act"), at(`${id} deals`));
      if (id === "mw-face") await look("drill");
      await p.waitForTimeout(450); // a tap right after the deal is taken for a slip
      await tap(".act");
      if (!(await p.locator(".pr-ranges").isVisible())) await tap('[data-fold="range"] summary');
      await tap('.pr-fb .seg button:has-text("Range")');
      ok(await shown(".mw-chart"), at(`${id} shows the range after the answer`));
      await look(`${id}-told`);
    }

    /* the course */
    for (const id of await p.evaluate(() => import("/js/multiway-lessons.js").then((m) => m.MULTI_LESSONS.map((l) => l.id)))) {
      await go("learn", { lesson: id });
      await p.waitForSelector(".ln-dock .btn.main");
      let pictures = 0;
      for (let step = 1; !(await p.locator(".ln-ask").count()); step++) {
        if (await p.locator(".mw-live").count()) {
          pictures++;
          await p.waitForFunction(() => !document.querySelector(".mw-live[aria-busy]"));
          ok(await p.locator(".mw-live .mw-flops button").count(), at(`${id} step ${step} finds its pots`));
          await look(`${id}-${step}`);
        }
        await tap(".ln-dock .btn.main");
        await p.waitForTimeout(150);
      }
      ok(pictures, at(`${id} has a picture from the solver`));
    }
    await go("learn", { lesson: "multi-order", prove: true });
    ok(await shown(".proof-spot"), at("the lesson can be proven on multiway hands"));
    await look("proof");
    ok(!errs.length, at("no errors") + (errs.length ? "\n" + errs.slice(0, 5).join("\n") : ""));
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
