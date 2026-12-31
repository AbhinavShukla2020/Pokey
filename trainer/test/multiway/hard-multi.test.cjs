// NODE_PATH=<playwright>/node_modules node hard-multi.test.cjs   Hard in the drills with three or more players, on a phone. SHOTS=<folder> keeps pictures.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const out = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 360, height: 640 }, reducedMotion: "reduce", serviceWorkers: "block" });
  await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false));
  const p = await ctx.newPage();
  p.setDefaultTimeout(90000);
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  await p.goto(url + "#practice");
  await p.waitForSelector(".pr-endless");
  const set = (k, v) => p.evaluate(([x, y]) => import("/js/settings.js").then((m) => m.setSetting(x, y)), [k, v]);
  await set("playOut", false);
  await set("coach", "ask");
  await set("hardness", "hard");
  const hands = () => p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").sort((x, y) => x.start - y.start).flatMap((s) => s.hands)));
  let looks = 0;
  for (const [id, n] of [["mw-face", 6], ["mw-late", 3], ["mw-flop", 2]]) {
    await p.evaluate((x) => import("/js/app.js").then((m) => m.go("practice", { drill: x })), id);
    const had = (await hands()).length;
    for (let i = 0; i < n; i++) {
      await p.waitForSelector(".act");
      await p.keyboard.press("2");
      await p.waitForSelector(".pr-next");
      if (await p.$(".pr-looks")) looks++, console.log("    ", await p.textContent(".pr-looks"));
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${id} ${i + 1}: nothing runs off the side`);
      const box = await (await p.$(".pr-next")).boundingBox();
      ok(box.y + box.height <= 641, `${id} ${i + 1}: Next is on the screen`);
      if (out) await p.screenshot({ path: `${out}/${id}-${i + 1}.png` });
      await p.keyboard.press("Space");
      await p.waitForFunction(() => !document.querySelector(".pr-next"));
    }
    const l = (await hands()).slice(had);
    if (id !== "mw-flop") ok(l.length === n && l.every((x) => x.hc && x.k.startsWith("mw|")), `${id}: kept, with the score of the hard hands`);
  }
  ok(looks > 0, `what a hand looks like was said ${looks} times`);
  ok(!errs.length, `no errors ${errs.join("\n")}`);
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log("FAIL", e.message), process.exit(1)));
