// NODE_PATH=<playwright>/node_modules URL=http://localhost:8231/ node live-session.test.cjs   Before a live session, during it and after it. SHOTS=<folder> keeps pictures.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const SHOTS = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const [w, h] of [[360, 640], [1280, 800]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 900, reducedMotion: "reduce" });
    await ctx.addInitScript(() => (globalThis.pokeyLate = globalThis.pokeyOpeners = "on")); // the closed turns, rivers and flops are looked at with their grades (trust.js)
    await ctx.addInitScript(() => (localStorage["pokey:meta:settings"] ||= JSON.stringify({ theme: "dark", game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 0 })));
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => errs.push(e.stack));
    const at = `(${w})`;
    const shot = async (n) => SHOTS && (await p.waitForTimeout(300), await p.screenshot({ path: `${SHOTS}/${n}-${w}.png`, fullPage: true }));
    const wide = async (what) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${what} does not scroll sideways ${at}`);
    const live = () => p.evaluate(() => import("/js/app.js").then((m) => m.go("more", { page: "live" })));

    await p.goto(url + "#home");
    await p.click(".hm-live");
    await p.waitForSelector(".nt-warm");
    await shot("before");
    await wide("the page before a session");

    /* the warm-up */
    await p.click(".nt-warm .btn");
    await p.waitForSelector(".pr-dock .act", { timeout: 90000 });
    const todo = () => p.evaluate(() => import("/js/store.js").then((m) => m.get("meta", "warmup")));
    ok((await todo()).size === 10 && /Warm-up/.test(await p.innerText(".pr-bar")), `ten hands are dealt in Practice ${at}`);
    await shot("warm");
    await p.waitForTimeout(700); // a tap in the first moment of a question is taken for a slip
    await p.click(".pr-dock .act");
    for (let i = 0; i < 50 && (await todo()).todo.length === 10; i++) await p.waitForTimeout(100); // waitForFunction takes a promise for a yes
    ok((await todo()).todo.length === 9, `an answer takes its hand off the list ${at}`);
    await live();
    await p.waitForSelector(".nt-warm");
    ok(/9 hands left/.test(await p.innerText(".nt-warm")) && /Carry on/.test(await p.innerText(".nt-warm .btn")), `one that was left goes on ${at}`);
    await p.evaluate(() => import("/js/warmup.js").then((m) => m.tick(m.warmLeft().todo.slice(0, 1))));
    await p.click(".nt-warm .btn");
    await p.waitForSelector(".pr-dock .act", { timeout: 90000 });
    await p.waitForTimeout(700); // a tap in the first moment of a question is taken for a slip
    await p.click(".pr-dock .act");
    for (let i = 0; i < 12 && !(await p.locator(".pr.over").count()); i++) {
      const next = p.locator(".pr-dock .btn.main, .pr-dock .act").first();
      await next.waitFor();
      await next.click().catch(() => {});
      await p.waitForTimeout(400);
    }
    await p.waitForSelector(".pr.over");
    ok(/You are warmed up/.test(await p.innerText(".pr-bar")) && /not a test/.test(await p.innerText(".pr-work")), `it ends with one thing to take along ${at}`);
    await shot("warm-end");
    await wide("the end of the warm-up");
    await p.click(".pr-dock .btn.main:has-text('Start the session')");
    await p.waitForSelector("text=You are warmed up");

    /* a hand of tonight has no answers until the session is over */
    await p.click(".nt-quick .chip-btn:text-is('$200')");
    await p.click(".nt-card .btn.main");
    await p.waitForSelector(".nt-now");
    const key = await p.evaluate(async () => {
      const [{ keepOwn }, { blank }] = await Promise.all([import("/js/handhistory.js"), import("/js/hand.js")]);
      const x = blank({ n: 6, hero: 3, cards: [23, 1], live: true, sb: 1, bb: 2 }); // a seven and a two: a fold nobody doubts
      x.acts = ["f", "f", "f", "f"];
      // Aces folded on the button, and four players on a flop: the first is for Study, the second has no verdict.
      keepOwn({ ...blank({ n: 6, hero: 5, cards: [50, 51], live: true, sb: 1, bb: 2 }), acts: ["f", "f", "f", "f"] });
      window.many = keepOwn({ ...blank({ n: 8, hero: 1, cards: [45, 28], live: true, sb: 1, bb: 2 }), board: [44, 25, 14], acts: ["f", "r4", "f", "f", "c", "f", "c", "c", "b8", "f"] });
      return keepOwn(x);
    });
    await p.evaluate((k) => import("/js/app.js").then((m) => m.go("more", { page: "hand:" + k })), key);
    await p.waitForSelector(".hh-held");
    ok(!(await p.locator(".judged, .hh-badge, .hh-whole").count()) && !/Walk me through/.test(await p.innerText(".hh-side")), `no grade and no advice while the session runs ${at}`);
    await shot("held");
    await p.click(".hh-held .btn");
    await p.waitForSelector(".nt-now");
    await p.click("text=End session");
    await p.fill(".nt-field:has-text('Cashed out') input", "120");
    await p.fill(".nt-field:has-text('Hours') input", "3");
    await p.click(".nt-card .btn.main");
    await p.waitForFunction(() => /graded|judged/i.test(document.querySelector(".nt-play")?.innerText || "") && !/Looking/.test(document.querySelector(".nt-play").innerText));
    ok(/luck alone/.test(await p.innerText(".nt-money")) && !/\$/.test(await p.innerText(".nt-play")), `afterwards the play and the money stand apart ${at}`);
    ok(/A mistake/.test(await p.innerText(".nt-todo:not(.nt-study)")) && /No mistake found/.test(await p.innerText(".nt-todo:not(.nt-study)")), `each hand says how it was played ${at}: ${(await p.innerText(".nt-todo:not(.nt-study)")).replace(/\s+/g, " ").slice(0, 300)}`);
    await shot("after");
    await wide("the page after a session");
    /* what is worth a look, one tap from Study */
    await p.waitForSelector(".nt-study .nt-row");
    ok((await p.locator(".nt-study .nt-row").count()) <= 3 && /You folded, the solver mostly raises/.test(await p.innerText(".nt-study")), `the aces that were folded are on the list for Study ${at}`);
    await p.click(".nt-study .nt-row");
    await p.waitForFunction(() => location.hash === "#study");
    await p.waitForSelector(".grid13");
    ok(true, `one tap opens it there ${at}`);
    await shot("study");

    /* three and more players: no verdict, but what is certain */
    const many = await p.evaluate(() => window.many);
    await p.evaluate((k) => import("/js/app.js").then((m) => m.go("more", { page: "hand:" + k })), many);
    await p.waitForFunction(() => document.querySelector(".hh-after .hh-sure-of"), null, { timeout: 90000 });
    const sure = await p.innerText(".hh-after");
    ok(/No verdict/.test(sure) && /\$16 to win \$48/.test(sure) && /Rule of thumb/.test(sure) && !/Mistake|Good|Best/.test(sure), `a pot of four has no verdict, and says what is certain ${at} ${sure.replace(/\s+/g, " ").slice(0, 500)}`);
    await shot("many");
    await wide("the hand with four players");
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("more", { page: "live" })));
    await p.click(".nt-past");
    await p.click(".nt-todo:not(.nt-study) .nt-row");
    await p.waitForSelector(".hh-side .judged");
    ok(!(await p.locator(".hh-held").count()), `and its answers are there now ${at}`);
    await ctx.close();
  }
  ok(!errs.length, "no errors" + (errs.length ? ": " + errs.join("\n") : ""));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
