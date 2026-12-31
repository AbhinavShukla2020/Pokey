// Plays every game in a real browser: NODE_PATH=<playwright>/node_modules node browser.cjs [folder for screenshots]
// Needs the test server (node trainer/dev.mjs 8123). Uses a made-up flop so the last game can be tested.
const { chromium } = require("playwright");
const theme = require("../theme/dark.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const out = process.argv[2];
const base = process.env.URL || "http://localhost:8123/";

const page0 = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Quickfire test</title><link rel="icon" href="data:,">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="css/app.css"></head>
<body><div id="app"><aside id="rail"><nav><a href="#home"><span>Home</span></a><a href="#practice" aria-current="page"><span>Practice</span></a></nav></aside><main id="main"></main></div></body></html>`;

(async () => {
  const { madeUp, entry, ID } = await import("./madeup.mjs");
  const browser = await chromium.launch();
  const problems = [];
  async function open({ width = 390, height = 844, dark = false, touch = true, flops = true } = {}) {
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? "dark" : "light", hasTouch: touch, isMobile: touch });
    await theme.choose(ctx, dark);
    const page = await ctx.newPage();
    page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
    page.on("pageerror", (e) => problems.push(String(e)));
    await page.route("**/quickfire-test.html", (r) => r.fulfill({ contentType: "text/html", body: page0 }));
    await page.route("**/data/flops/index.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(flops ? [entry] : []) }));
    await page.route(`**/data/flops/${ID}.bin`, (r) => r.fulfill({ contentType: "application/octet-stream", body: madeUp() }));
    await page.goto(base + "quickfire-test.html");
    page.start = (opts = {}) => page.evaluate(async (o) => {
      window.stopQf?.();
      const m = await import("./js/quickfire.js");
      window.qfStore = await import("./js/store.js");
      window.stopQf = await m.show(document.getElementById("main"), o);
    }, opts);
    page.shot = async (n) => out && page.screenshot({ path: `${out}/${n}.png` });
    page.fits = async (n) => {
      const w = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(w <= 0, `${n} scrolls sideways by ${w}`);
    };
    return page;
  }
  const answer = async (page) => {
    await page.waitForSelector(".qf-q");
    if (await page.$(".qf-pad")) await page.click(".qf-pad .btn:nth-child(6)");
    else if (await page.$(".qf-slider")) {
      await page.click(".qf-slide .btn:last-child");
      await page.click(".qf-foot .btn.main");
    } else if (await page.$(".qf-paint")) {
      const b = await page.locator(".qf-paint").boundingBox();
      await page.mouse.move(b.x + 10, b.y + 10);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width - 60, b.y + 10, { steps: 25 });
      await page.mouse.up();
      assert.ok((await page.$$(".qf-paint button:not(.off)")).length >= 9, "dragging paints");
      await page.click(".qf-foot .btn.main");
    } else await page.click(".qf-opts .btn, .acts .act");
    await page.waitForSelector(".qf-fb");
  };
  const next = async (page) => {
    await page.waitForTimeout(370);
    await page.click(".qf-foot .btn.main");
    await page.waitForFunction(() => document.querySelector(".qf-q") && !document.querySelector(".qf-fb"));
  };
  const IDS = ["equity", "odds", "outs", "board", "combos", "ranges", "paint", "bets"];

  for (const [name, o] of [["phone", {}], ["phone-dark", { dark: true }], ["narrow", { width: 360, height: 740 }], ["wide", { width: 1280, height: 800, touch: false }], ["wide-dark", { width: 1280, height: 800, touch: false, dark: true }]]) {
    const page = await open(o);
    // A high level, to see the busiest questions.
    await page.evaluate(async (ids) => (await import("./js/store.js")).put("meta", "quickfire", { levels: Object.fromEntries(ids.map((i) => [i, 4])), best: {} }), IDS);
    await page.start();
    await page.waitForFunction(() => document.querySelectorAll(".qf-game").length === 8);
    await page.fits(name + " menu");
    await theme.sees(page, o.dark);
    await page.shot(name + "-menu");
    for (const g of IDS) {
      await page.start({ game: g });
      await page.waitForSelector(".qf-q");
      await page.fits(`${name} ${g}`);
      await page.shot(`${name}-${g}-1`);
      await answer(page);
      await page.fits(`${name} ${g} answered`);
      const btn = await page.locator(".qf-foot .btn.main").boundingBox();
      const limit = o.touch === false ? 800 : o.height || 844; // a run has no tab bar under it
      assert.ok(btn.y + btn.height <= limit, `${name} ${g}: Next is off screen at ${btn.y}`);
      await page.shot(`${name}-${g}-2`);
      for (let i = 0; i < 4; i++) {
        await next(page);
        await answer(page);
      }
      await page.click(".qf-top .btn");
      await page.waitForSelector(".qf-end");
    }
    await page.shot(name + "-end");
    await page.context().close();
  }

  // What gets stored, and a mix.
  let page = await open();
  await page.start({ game: "mix" });
  for (let i = 0; i < 12; i++) {
    await answer(page);
    await next(page);
  }
  const kept = await page.evaluate(() => ({ s: window.qfStore.all("sessions"), m: window.qfStore.get("meta", "quickfire") }));
  assert.equal(kept.s.length, 1);
  assert.equal(kept.s[0].mode, "quickfire");
  assert.deepEqual(kept.s[0].hands, []);
  assert.equal(kept.s[0].quick.length, 12);
  kept.s[0].quick.forEach((x) => {
    assert.deepEqual(Object.keys(x).sort(), ["game", "ms", "off", "ok"]);
    assert.ok(typeof x.ok === "boolean" && Number.isFinite(x.off) && x.ms > 0);
  });
  assert.ok(new Set(kept.s[0].quick.map((x) => x.game)).size >= 4);
  assert.ok(!kept.s[0].quick.some((x, i, a) => i && a[i - 1].game === x.game), "a mix changes game every time");
  assert.ok(Object.keys(kept.m.levels).length >= 4);
  await page.context().close();

  // Sixty seconds, with a fake clock.
  page = await open();
  await page.clock.install();
  await page.start({ game: "odds", mode: "sixty" });
  await page.waitForSelector(".qf-q");
  assert.equal(await page.textContent(".qf-clock"), "60");
  await page.clock.runFor(10000);
  assert.ok(["50", "51"].includes(await page.textContent(".qf-clock")));
  await page.click(".qf-opts .btn, .acts .act");
  await page.clock.runFor(30000); // reading costs nothing
  assert.ok(+(await page.textContent(".qf-clock")) >= 49);
  await page.click(".qf-foot .btn.main");
  await page.waitForFunction(() => !document.querySelector(".qf-fb"));
  await page.clock.runFor(51000);
  await page.waitForSelector(".qf-end");
  assert.equal(await page.textContent(".qf-end h1"), "Time");
  await page.shot("sixty-end");
  await page.context().close();

  // Keyboard only.
  page = await open({ width: 1280, height: 800, touch: false });
  const done = () => page.waitForSelector(".qf-fb");
  await page.start({ game: "ranges" });
  await page.waitForSelector(".acts");
  await page.keyboard.press("f");
  await done();
  await page.waitForTimeout(370);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !document.querySelector(".qf-fb"));
  await page.keyboard.press("ArrowRight");
  await done();
  await page.keyboard.press("Escape");
  await page.waitForSelector(".qf-end");
  await page.start({ game: "outs" });
  await page.waitForSelector(".qf-pad");
  await page.keyboard.press("1");
  await page.keyboard.press("2");
  await page.keyboard.press("Enter");
  await done();
  assert.match(await page.textContent(".qf-fb h3"), /12/);
  await page.start({ game: "equity" });
  await page.waitForSelector(".qf-slider");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  assert.equal(await page.textContent(".qf-guess"), "61%");
  await page.keyboard.press("Enter");
  await done();
  await page.start({ game: "board" });
  await page.waitForSelector(".qf-opts");
  await page.keyboard.press("2");
  await done();
  await page.context().close();

  // No flops: the game is not offered, and a link to it lands on the list.
  page = await open({ flops: false });
  await page.start({ game: "bets" });
  await page.waitForSelector(".qf-game");
  await page.waitForTimeout(300);
  assert.equal((await page.$$(".qf-game")).length, 7);
  await page.context().close();

  await browser.close();
  assert.deepEqual(problems, []);
  console.log("ok   all browser checks passed");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
