// NODE_PATH=<playwright>/node_modules APP=http://localhost:PORT/ node amounts.test.cjs
// On the screen: a bet, where possible one whose rounded big blinds would give other dollars, reads the same over the table, in the history and by the chips. Many deals, without a page: amounts.test.mjs
const { chromium } = require("playwright");
const url = process.env.APP || process.env.URL || "http://localhost:8123/";
let bad = 0;
const ok = (x, t) => (console.log(`${x ? "ok  " : "FAIL"} ${t}`), x || bad++);
(async () => {
  const b = await chromium.launch();
  for (const [stakes, width, height] of [["live $2/$5", 390, 844], ["live $1/$3", 1280, 800], ["", 1280, 800]]) {
    const c = await b.newContext({ viewport: { width, height }, hasTouch: width < 900 });
    await c.addInitScript(() => (globalThis.pokeyAllSpots = false));
    const p = await c.newPage();
    p.on("pageerror", (e) => ok(false, `${stakes}: ${e.message}`));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    await p.evaluate(async (stakes) => {
      const [D, S, U, P] = await Promise.all(["drills", "settings", "setup", "playout"].map((f) => import(`/js/${f}.js`)));
      if (stakes) for (const [k, v] of [["game", "live25"], ["stakes", stakes], ["money", true]]) S.setSetting(k, v);
      const d = D.drill("vs-raise");
      const make = d.make;
      const say = (t) => U.unit().text(t);
      d.make = async (...x) => { for (let k = 0; ; k++) { const s = await make.apply(d, x); if (!stakes || k > 7 || say(s.history.at(-1)) !== say(P.inFull(s).at(-1))) return s; } };
      (await import("/js/app.js")).go("practice", { drill: "vs-raise" });
    }, stakes);
    let seen = 0;
    for (let i = 0; i < 8 && seen < 2; i++) {
      await p.waitForFunction(() => (document.querySelector(".pr-rewatch") || !document.querySelector(".pr-how .pr-streets")) && document.querySelector(".pr-dock .act:not([disabled])") && !document.querySelector(".pr-next,.pr.playing"), null, { timeout: 150000 });
      await p.waitForTimeout(500);
      const at = await p.evaluate(() => ({ top: document.querySelector(".pr-spot .soft").textContent, how: document.querySelector(".pr-how").textContent, chips: [...document.querySelectorAll(".pr-stage .bet")].map((e) => e.textContent.trim()) }));
      const flop = await p.$(".pr-how .pr-streets"); // while the next flop is looked for, a decision before the flop may come
      if (flop) seen++;
      const last = /raises to (\$?[\d.,]+\d)/.exec(at.top)?.[1];
      if (flop) ok(last && at.how.replace(/\s+/g, " ").includes(`raises to ${last}`) && at.chips.some((x) => x.replace(/[^\d.,$]/g, "") === last), `${stakes || "bb"}: ${last} over the table, in the history and in chips (${at.chips.join(" ")})`);
      await p.locator(".pr-dock .act").first().click();
      await p.waitForSelector(".pr-next", { timeout: 60000 });
      await p.waitForTimeout(700);
      await p.click(".pr-next");
    }
    ok(seen === 2, `${stakes || "bb"}: two flops seen`);
    await c.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
