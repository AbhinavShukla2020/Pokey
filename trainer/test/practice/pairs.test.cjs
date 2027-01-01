// The same hand on two flops, and the lesson at the end of a hand, in the page on a phone.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const URL = process.env.URL || process.env.APP;
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const ok = (name, fn) => Promise.resolve().then(fn).then(() => console.log("ok  ", name), (e) => (bad++, console.log("FAIL", name, e.message.split("\n")[0])));
  const ctx = await b.newContext({ viewport: { width: 360, height: 640 }, reducedMotion: "reduce", serviceWorkers: "block" });
  await ctx.addInitScript(() => (globalThis.pokeyLate = "on")); // its turns and rivers are looked at with their grades, also while trust.js holds those back
  await ctx.addInitScript(() => { window.pokeyAllSpots = false; });
  const p = await ctx.newPage();
  p.setDefaultTimeout(90000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(URL + "#practice");
  await p.waitForSelector(".pr-endless");
  await p.evaluate(async () => { const m = await import("/js/settings.js"); for (const [k, v] of [["playOut", false], ["playOn", false], ["endless", "post"]]) m.setSetting(k, v); (await import("/js/app.js")).go("practice", { drill: "flop-pairs" }); });
  const act = async (n) => { await p.waitForSelector(".act"); await p.waitForTimeout(450); await p.locator(".act").nth(n).click(); await p.waitForSelector(".pr-next"); };
  const next = async () => { await p.keyboard.press("Space"); await p.waitForFunction(() => !document.querySelector(".pr-next") || document.querySelector(".pr-review")); };
  await act(0);
  await ok("the first flop says nothing of a second", async () => assert.equal(await p.locator(".pr-pair, .pr-same").count(), 0));
  const cards = () => p.evaluate(() => [...document.querySelectorAll(".seat.hero .card, .hero .card")].map((x) => x.getAttribute("aria-label")).sort().join());
  const mine = await cards();
  await next();
  await p.waitForSelector(".pr-same");
  await ok("the second asks with the same cards and says so", async () => assert.equal(await cards(), mine));
  await act(1);
  await ok("the answer puts both flops side by side, with the reason and one rule", async () => {
    assert.equal(await p.locator(".pr-pair .pr-two > div").count(), 2);
    assert.equal(await p.locator(".pr-pair .card").count(), 6);
    assert.equal(await p.locator(".pr-pair small").count(), 2);
    assert.ok((await p.innerText(".pr-pairrule")).length > 20);
    assert.equal(await p.locator(".pr-fb .co-tip:visible").count(), 0);
  });
  await ok("nothing is wider than the phone", async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
  // hands played on, until one with two decisions has ended
  await p.evaluate(async () => { (await import("/js/settings.js")).setSetting("playOn", true); (await import("/js/settings.js")).setSetting("handSay", "now"); (await import("/js/app.js")).go("practice", { mode: "hand" }); });
  let lesson = "";
  for (let k = 0; k < 40 && !lesson; k++) {
    await p.waitForFunction(() => document.querySelector(".pr-review") || (document.querySelector(".act") && !document.querySelector(".pr-next")));
    if (await p.locator(".pr-review").count()) {
      await p.waitForTimeout(800);
      if ((await p.locator(".pr-review .pr-list button").count()) > 1) lesson = await p.innerText(".pr-lesson");
      else await next();
      continue;
    }
    await act((await p.locator(".act").count()) > 2 ? 1 : (await p.locator(".act").count()) - 1);
    await p.waitForTimeout(300);
    if (await p.locator(".pr-instead:not(.pr-ends)").count()) await ok("a play that cannot be followed says how the hand goes on", async () => assert.match(await p.innerText(".pr-dock"), /Play on: /));
    await next();
  }
  await ok("a hand of two decisions or more ends in a lesson", () => assert.ok(lesson.length > 40 && !/undefined|NaN|^Nothing lost|^Most lost/.test(lesson), lesson));
  await ok("no errors in the page", () => assert.deepEqual(errors, []));
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
