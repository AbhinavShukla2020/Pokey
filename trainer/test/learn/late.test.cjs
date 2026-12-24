// The seven lessons on the turn and the river in a real browser: every step draws, the checks can be passed, and questions are dealt.
//   node trainer/dev.mjs 8123 &   then
//   NODE_PATH=<folder with playwright>/node_modules APP=http://localhost:8123/ node trainer/test/learn/late.test.cjs [folder for screenshots]
// ONLY=id for one lesson.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const APP = process.env.APP || "http://localhost:8123/";
const shots = process.argv[2];
const IDS = ["turncard", "secondbet", "checkedflop", "thinriver", "betterbluff", "rivercall", "howbig"].filter((x) => !process.env.ONLY || process.env.ONLY === x);
const LOOKS = [[390, 844, false], [390, 844, true], [1280, 800, false], [1280, 800, true]];

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  for (const id of IDS) for (const [width, height, dark] of LOOKS) {
    const name = `${id} ${width} ${dark ? "dark" : "light"}`;
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? "dark" : "light", hasTouch: width < 700, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000);
    const bad = [];
    p.on("console", (m) => (m.type() === "error" || /lesson example|proof:/.test(m.text())) && !/Failed to load resource/.test(m.text()) && bad.push(m.text()));
    p.on("pageerror", (e) => bad.push(String(e.stack || e)));
    if (dark) await p.addInitScript(() => localStorage.setItem("pokey:meta:settings", JSON.stringify({ at: Date.now(), theme: "dark" })));
    const shot = (n) => shots && p.screenshot({ path: `${shots}/${id}-${n}-${width}-${dark ? "dark" : "light"}.png`, fullPage: true });
    const fits = async (what) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sideways scroll: ${what}`);
    try {
      await p.goto(APP + "#learn");
      const go = (more) => p.evaluate(async ([id, more]) => (await import("./js/app.js")).go("learn", { lesson: id, ...more }), [id, more]);
      await go();
      await p.waitForSelector(".ln-page h1");
      const steps = +(await p.locator(".ln-bar").getAttribute("aria-valuemax"));
      for (let i = 1; i < steps; i++) {
        await p.waitForFunction(() => !document.querySelector(".ln-page [aria-busy=true]"));
        assert.equal(await p.locator("text=This example could not be loaded").count(), 0);
        await fits(`step ${i}`);
        const check = await p.locator(".ln.asks").count();
        if (check) await p.locator(".ln-page .answers button").first().click();
        else await shot(i);
        await p.locator(".ln-dock .main").click();
        await p.waitForFunction((n) => document.querySelector(".ln-bar").getAttribute("aria-valuenow") === String(n), i + 1);
      }
      if (!dark) {
        await go({ prove: true });
        for (let i = 0; i < 2; i++) {
          await p.waitForSelector(".proof .ln-ask .answers button, .proof .ln-ask .acts button");
          await fits("a question");
          await p.locator(".proof .answers button, .proof .acts button").first().click();
          await p.waitForSelector(".proof .said");
          if (!i) await shot("question");
          await p.locator(".ln-dock .main").click();
        }
      }
      assert.deepEqual(bad, []);
      console.log("ok   " + name);
    } catch (e) {
      failed++;
      console.log("FAIL " + name + "\n" + e.stack + "\n" + bad.join("\n"));
    }
    await ctx.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
