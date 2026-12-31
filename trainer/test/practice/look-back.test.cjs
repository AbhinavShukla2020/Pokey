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
    } catch (e) {
      ok(false, `${name}: ${String(e).slice(0, 300)}`);
      if (shots) await p.screenshot({ path: `${shots}/look-fail-${name}.png` });
    }
    ok(!errors.length, `${name}: no errors ${errors.join(" ").slice(0, 300)}`);
    await ctx.close();
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
