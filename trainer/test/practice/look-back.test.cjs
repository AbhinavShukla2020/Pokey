// The end of a practice session without Claude: what cost most, the hand that shows it, and ten hands on exactly that.
//   URL=http://localhost:PORT/ NODE_PATH=<playwright>/node_modules node trainer/test/practice/look-back.test.cjs [screenshots]
const { chromium } = require("playwright");
const theme = require("../theme/dark.cjs");
const { fake } = require("./fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
const shots = process.argv[2];
let bad = 0;
const ok = (x, t) => { if (!x) bad++; console.log(x ? "ok  " : "FAIL", t); };

(async () => {
  const browser = await chromium.launch();
  for (const [name, w, h2, drill, key, beginner] of [["phone", 390, 844, "bb-defend", "first", false], ["desk", 1280, 860, "vs-cbet", "why", false], ["beginner", 390, 844, "open", "last", true]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h2 }, reducedMotion: "reduce" });
    await theme.choose(ctx, true);
    await fake(ctx, url);
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e.stack || e)));
    try {
      await p.goto(url);
      await p.waitForSelector("nav");
      if (beginner) await p.evaluate(() => import("/js/beginner.js").then((m) => m.setBeginner(true)));
      await p.evaluate((why) => import("/js/settings.js").then((m) => { m.setSetting("setLength", why ? 5 : 8); m.setSetting("thinkFirst", why); }), key === "why");
      await p.evaluate((x) => import("/js/app.js").then((m) => m.go("practice", { drill: x })), drill);
      // A hand may go on to later streets, so whatever is asked is answered until eight spots are done.
      for (let i = 0; i < 200 && !(await p.locator(".co-run").count()); i++) {
        await p.waitForSelector(".th-chips button, .pr-next, .pr-dock .act, .co-run");
        await p.waitForTimeout(400);
        const [chips, next, acts] = [".th-chips button", ".pr-next", ".pr-dock .act"].map((q) => p.locator(q));
        // "why": calls every bet, each time for the first reason on offer.
        if (await chips.count()) await chips.first().click(), await p.locator(".th-go .main").click();
        else if (await next.count()) await next.first().click();
        else if (await acts.count()) await (key === "why" ? acts.nth(1) : acts[key]()).click();
      }
      await p.waitForSelector(".co-run");
      await p.waitForTimeout(600);
      const text = await p.innerText(".co-run");
      console.log(`--- ${name}\n${text}\n---`);
      if (shots) await p.screenshot({ path: `${shots}/look-${name}.png`, fullPage: true });
      ok(/What cost most:|Your plays held/.test(text), `${name}: the dearest idea is named`);
      ok(/not how you play/.test(text), `${name}: few hands say little`);
      ok((await p.locator(".co-idea .pr-list button").count()) === 1, `${name}: one hand shows it`);
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: nothing sticks out`);
      await p.locator(".co-idea .pr-list button").click();
      await p.waitForSelector(".pr-next");
      await p.waitForTimeout(400);
      await p.click(".pr-next");
      await p.waitForSelector(".co-ten .btn");
      ok(true, `${name}: the hand opens and leads back`);
      await p.click(".co-ten .btn");
      await p.waitForSelector(".pr-dock .act");
      const bar = await p.innerText(".pr-bar");
      ok(/0 of 10/.test(bar), `${name}: ten hands are dealt: ${bar.replace(/\s+/g, " ").slice(0, 90)}`);
      if (shots) await p.screenshot({ path: `${shots}/ten-${name}.png` });
      // Left after a hand and taken up again: still ten in all.
      const step = async () => {
        await p.waitForSelector(".th-chips button, .pr-next, .pr-dock .act");
        await p.waitForTimeout(400);
        const [chips, next, acts] = [".th-chips button", ".pr-next", ".pr-dock .act"].map((q) => p.locator(q));
        if (await chips.count()) return chips.first().click(), p.locator(".th-go .main").click();
        return (await next.count()) ? next.first().click() : acts.first().click();
      };
      for (let i = 0; i < 40 && !/1 of 10/.test(await p.innerText(".pr-bar")); i++) await step();
      for (let i = 0; i < 40 && !(await p.locator(".pr-dock .act").count() && !(await p.locator(".pr-next, .th-chips button").count())); i++) await step();
      const at = /\b\d+ of 10/.exec(await p.innerText(".pr-bar"))?.[0]; // how many hands went by until then is a matter of timing
      await p.reload();
      await p.waitForSelector("nav", { state: "attached" });
      await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { resume: true })));
      await p.waitForSelector(".pr-dock .act");
      const again = (await p.innerText(".pr-bar")).replace(/\s+/g, " ");
      ok(at && !/^0/.test(at) && again.includes(at), `${name}: taken up again it still ends after ten: ${again.slice(0, 90)}`);
    } catch (e) {
      ok(false, `${name}: ${String(e).slice(0, 300)}`);
      if (shots) await p.screenshot({ path: `${shots}/look-fail-${name}.png` });
    }
    ok(!errors.length, `${name}: no errors ${errors.join(" ").slice(0, 300)}`);
    await ctx.close();
  }
  // Today's session in one go, with mistakes: the look back stands in place of "Work on", and only once.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    await theme.choose(ctx, true);
    await fake(ctx, url);
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e.stack || e)));
    try {
      await p.goto(url);
      await p.waitForSelector("nav");
      await p.evaluate(async () => {
        const [store, { day }] = await Promise.all([import("/js/store.js"), import("/js/util.js")]);
        store.put("meta", "daily", { kind: "daily", day: day(), size: 5, done: 0, right: 0, todo: Array.from({ length: 5 }, () => ({ drill: "bb-defend", why: "" })), ticks: {} });
        // The last button is pressed each time. Only hands where that is a clear mistake, or a lucky deal would end without a look back.
        const M = await import("/js/model.js");
        const d = (await import("/js/drills.js")).drill("bb-defend"), make = d.make;
        d.make = async (...x) => { for (let i = 0; ; i++) { const s = await make.apply(d, x); if (i > 60 || (!s.unsure && s.freq.at(-1) < 0.01 && s.freq[0] > 0.95 && M.counts(M.grade(s, s.acts.length - 1)))) return s; } };
        (await import("/js/app.js")).go("practice", { mode: "daily" });
      });
      for (let i = 0; i < 40 && !(await p.locator(".pr-sum").count()); i++) {
        await p.waitForSelector(".pr-next, .pr-dock .act, .pr-sum");
        await p.waitForTimeout(400);
        if (await p.locator(".pr-next").count()) await p.locator(".pr-next").first().click();
        else if (await p.locator(".pr-dock .act").count()) await p.locator(".pr-dock .act").last().click();
      }
      await p.waitForSelector(".pr-sum");
      await p.waitForTimeout(600);
      console.log(`--- daily\n${await p.innerText(".practice, main")}\n---`);
      if (shots) await p.screenshot({ path: `${shots}/look-daily.png`, fullPage: true });
      ok(/Today's session is done/.test(await p.innerText(".pr-bar")), "daily: played to its end");
      ok((await p.locator(".co-run .co-idea").count()) === 1 && (await p.locator(".pr-work").count()) === 0, "daily: the look back, and no second verdict beside it");
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "daily: nothing sticks out");
    } catch (e) {
      ok(false, `daily: ${String(e).slice(0, 300)}`);
      if (shots) await p.screenshot({ path: `${shots}/look-fail-daily.png` });
    }
    ok(!errors.length, `daily: no errors ${errors.join(" ").slice(0, 300)}`);
    await ctx.close();
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
