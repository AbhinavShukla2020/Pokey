// "At low stakes" under an answer in Practice: nothing of it before the answer, the solver's reason and the rule above Next on a phone,
// the word that it is a judgement once in a visit, and nothing at all once it is hidden.
//   URL=http://localhost:PORT/ NODE_PATH=<playwright>/node_modules node trainer/test/practice/low-stakes.test.cjs [screenshots]
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const theme = require("../theme/dark.cjs");
const { fake } = require("./fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
const shots = process.argv[2];

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  for (const [name, size, dark] of [["phone", [390, 844], true], ["desk", [1280, 800], true], ["phone-light", [390, 844], false], ["desk-light", [1280, 800], false]]) {
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: size[0] < 700, reducedMotion: "reduce" });
    await theme.choose(ctx, dark);
    await ctx.addInitScript(() => (globalThis.pokeyLate = "on")); // the second drill is on the river
    await fake(ctx, url);
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const bad = [];
    p.on("pageerror", (e) => bad.push(String(e.stack || e)));
    try {
      await p.goto(url);
      await p.waitForFunction(() => document.querySelector("main")?.children.length);
      const drill = (x) => p.evaluate((y) => import("/js/app.js").then((m) => m.go("practice", { drill: y })), x);
      /** Answers hands of a drill until the part shows; says what stood there. */
      const until = async (x, most = 14) => {
        await drill(x);
        for (let n = 0; n < most; n++) {
          await p.waitForSelector(".pr-dock .act");
          assert.equal(await p.locator(".co-low").count(), 0, "nothing of it before the answer");
          await p.waitForTimeout(400); // a tap right after a change is taken for the second half of a double tap
          await p.locator(".pr-dock .act").first().click();
          await p.waitForSelector(".pr.done .pr-next");
          await p.waitForSelector(".co-why :is(.co-lead, .co-tip)");
          await p.waitForTimeout(500);
          const text = await p.evaluate(() => { const e = document.querySelector(".co-low"); return e && !e.hidden ? e.innerText : ""; });
          if (text) return text;
          await p.click(".pr-next");
          await p.waitForSelector(".pr:not(.done) .pr-dock .act");
        }
        return "";
      };
      const first = await until("bb-defend");
      assert.match(first, /^At low stakes: /);
      assert.match(first, /judgement, not a solver result/);
      const at = await p.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const next = box(".pr-next").top;
        const sizes = [...document.querySelectorAll(".co-low *")].map((e) => parseFloat(getComputedStyle(e).fontSize));
        return { lead: box(document.querySelector(".co-lead") ? ".co-lead" : ".pr-grade").bottom, tip: (document.querySelector(".co-tip") || document.querySelector(".cf")).getBoundingClientRect().top, low: box(".co-low").top, said: box(".co-low p").bottom, end: box(".pr-dock").top, next, rule: document.querySelector(".co-tip")?.getBoundingClientRect().bottom || 0, small: Math.min(...sizes), wide: document.documentElement.scrollWidth - innerWidth };
      });
      if (shots) await p.screenshot({ path: `${shots}/low-${name}.png` });
      const first1 = await p.evaluate(() => document.querySelector(".pr-fb").classList.contains("rule-first"));
      assert.ok(at.low >= at.lead - 1 && (first1 ? at.tip <= at.low : at.tip >= at.said - 1), "right under the reason, before the rule, or after it where there is no room for both");
      assert.ok(size[0] !== 390 || at.low < at.end - 20, `the note is in sight, and the rule gives way to it where there is no room for both: ${JSON.stringify(at)}`);
      assert.ok(at.said <= at.end || first1 || size[0] !== 390, `in view without scrolling: ${JSON.stringify(at)}`);
      assert.ok(at.small >= 13 && at.wide <= 0, JSON.stringify(at));
      if (shots) {
        await p.evaluate(() => document.querySelector(".co-low").scrollIntoView({ block: "center" }));
        await p.screenshot({ path: `${shots}/low-${name}-at.png` });
      }
      const second = await until("river-bet");
      assert.match(second, /^At low stakes: /);
      assert.doesNotMatch(second, /judgement/, "said once in a visit");
      if (shots) await p.screenshot({ path: `${shots}/low-${name}-river.png` });
      await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("lowStakes", false)));
      assert.equal(await until("river-bet", 4), "", "hidden is hidden");
      assert.deepEqual(bad, []);
      console.log("ok  ", name);
    } catch (e) {
      failed++;
      console.log("FAIL", name, e.message);
      if (shots) await p.screenshot({ path: `${shots}/low-${name}-fail.png` }).catch(() => {});
    }
    await ctx.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
