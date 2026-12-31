// "Ask me" in a real browser, with a pretend Claude and without one.
//   TEST_FLOP=1 node trainer/dev.mjs 8141 &   then   APP=http://localhost:8141/ NODE_PATH=<folder with playwright>/node_modules node trainer/test/tutor/ask.cjs [folder for pictures]
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { fakeClaude } = require("./fakes.js");
const URL = process.env.APP || "http://localhost:8141/";
const shots = process.argv[2] || process.env.SHOTS;
const LONG = { timeout: 90000 };

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  async function test(name, { size, claude, settings = {} }, f) {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, colorScheme: "dark", hasTouch: size[0] < 700, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    p.bad = [];
    p.on("pageerror", (e) => p.bad.push(String(e.stack || e)));
    p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && p.bad.push(m.text()));
    if (claude) await p.addInitScript(fakeClaude, claude);
    await p.addInitScript((s) => localStorage.setItem("pokey:meta:settings", JSON.stringify(s)), settings);
    p.shot = (n) => shots && p.screenshot({ path: `${shots}/ask-${n}-${size[0]}.png` });
    p.setDefaultTimeout(60000);
    try {
      await p.goto(URL + "#tutor");
      await p.waitForSelector(".tf-coach");
      await p.shot(`front-${name.split(" ")[0]}`);
      await p.locator(".tf-coach button").click();
      await p.waitForSelector(".is-coach .act", LONG);
      await f(p);
      assert.deepEqual(p.bad, []);
      assert.ok((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, "sideways scroll");
      console.log("ok   " + name);
    } catch (e) {
      failed++;
      console.log("FAIL " + name + "\n     " + String(e.message).split("\n").slice(0, 8).join("\n     "), p.bad);
      await p.screenshot({ path: `${shots || "."}/fail-ask-${name.split(" ")[0]}.png` }).catch(() => {});
    }
    await ctx.close();
  }
  const kept = (p, k) => p.evaluate((x) => Object.keys(localStorage).filter((y) => y.startsWith(`pokey:${x}:`)).map((y) => JSON.parse(localStorage[y])), k);
  const verdicts = (p, n) => p.waitForFunction((k) => document.querySelectorAll(".is-coach .tm-verdict").length === k && document.querySelectorAll(".is-coach .tm-why").length === k, n, LONG);

  for (const size of [[390, 844], [1280, 800]]) {
    await test(`buttons without Claude ${size[0]}`, { size }, async (p) => {
      await p.shot("question");
      for (let n = 1; n <= 5; n++) {
        await p.locator(".is-coach .act").last().click();
        await p.waitForSelector(".is-coach .th-ask");
        if (n === 1) await p.waitForTimeout(400), await p.shot("why");
        await p.locator(".is-coach .th-chips .chip-btn").first().click();
        await p.locator(".is-coach .th-go .main").click();
        await verdicts(p, n);
        assert.equal(await p.locator(".is-coach .th-said").count(), n, "a verdict on every reason");
        await p.waitForTimeout(500);
        if (n < 3) await p.shot("verdict" + n);
        const next = p.locator(".is-coach .tm-foot .btn.main");
        const last = /take along/.test(await next.innerText());
        await next.click();
        if (last) break;
        await p.waitForFunction((k) => document.querySelector(".ck-keep") || document.querySelectorAll(".ck-ask").length === k, n, LONG);
        if (await p.locator(".ck-keep").count()) break;
        await p.waitForTimeout(400);
        if (n === 1) await p.shot("deeper");
      }
      await p.waitForSelector(".ck-keep", LONG);
      await p.waitForTimeout(500);
      await p.shot("end");
      const s = (await kept(p, "sessions")).filter((x) => x.topic === "coach");
      assert.equal(s.length, 1);
      assert.ok(s[0].hands.every((h) => h.why?.r?.length), "the reasons are kept with the answers");
      await p.locator(".ck-keep .btn").click();
      assert.equal((await kept(p, "meta")).filter((x) => x.kind === "rule").length, 1);
      await p.reload();
      await p.waitForSelector(".tf-coach");
      await p.locator(".ck-drill .btn").count();
      await p.goto(URL + "#playbook");
      await p.waitForSelector(".pb-rules li");
      await p.shot("playbook");
    });
    await test(`words with Claude ${size[0]}`, { size, claude: { exact: 1 } }, async (p) => {
      const input = p.locator(".tform textarea");
      await p.waitForFunction(() => /play, and why/.test(document.querySelector(".tform textarea").placeholder));
      const act = (await p.locator(".is-coach .act").last().innerText()).split("\n")[0].toLowerCase();
      const verb = /all-in/.test(act) ? "I go all-in" : `I ${act}`;
      const words = "they always have it here";
      await p.evaluate((q) => (window.nextAnswer = JSON.stringify({ reasons: [{ quote: q, id: null, verdict: "wrong", view: "Their hands here are not all strong." }], missed: "" })), words);
      await input.fill(`${verb}, because ${words}`);
      await input.press("Enter");
      await verdicts(p, 1);
      await p.waitForFunction(() => /Claude's view, not checked/.test(document.querySelector(".is-coach .th-said")?.innerText || ""), null, LONG);
      assert.equal(await p.evaluate(() => window.fakeLog.length), 1, "one request for one reason in words");
      await p.shot("words");
      await p.locator(".tchips .chip-btn", { hasText: "End this hand" }).click();
      await p.waitForSelector(".ck-keep", LONG);
    });
    await test(`end without Claude ${size[0]}`, { size }, async (p) => {
      await p.locator(".is-coach .act").last().click();
      await p.locator(".is-coach .th-chips .chip-btn").first().click();
      await p.locator(".is-coach .th-go .main").click();
      await verdicts(p, 1);
      await p.locator(".tchips .chip-btn", { hasText: "End this hand" }).click();
      await p.waitForSelector(".ck-keep", LONG);
      assert.match(await p.locator(".is-coach").last().innerText(), /Solver, mostly/);
    });
    await test(`reload while a reason is read ${size[0]}`, { size, claude: { exact: 1, wait: 60000 } }, async (p) => {
      const input = p.locator(".tform textarea");
      const act = (await p.locator(".is-coach .act").last().innerText()).split("\n")[0].toLowerCase();
      await input.fill(`${/all-in/.test(act) ? "I go all-in" : `I ${act}`}, because they always have it here`);
      await input.press("Enter");
      await p.waitForFunction(() => document.querySelector(".is-coach .tm-why") && window.fakeLog.length === 1, null, LONG);
      await p.waitForTimeout(500);
      await p.reload();
      await p.waitForSelector(".tf-coach");
      await p.click("[aria-label='Past chats']");
      await p.locator(".tpick").first().click();
      await p.waitForSelector(".is-coach .tm-verdict", LONG);
      const text = await p.locator(".is-coach").last().innerText();
      assert.match(text, /There is no verdict on your reason yet/);
      assert.doesNotMatch(text, /You gave no reason/);
      await p.locator(".tchips .chip-btn", { hasText: "One step deeper" }).waitFor();
      await p.shot("reloaded");
    });
    await test(`beginner ${size[0]}`, { size, settings: { beginner: true } }, async (p) => {
      const l = await p.locator(".is-coach .act").allInnerTexts();
      assert.ok(l.length <= 3 && l.every((t) => !/%/.test(t)), `plain choices: ${l}`);
      await p.shot("beginner");
    });
  }
  await browser.close();
  console.log(failed ? `${failed} failed` : "all ok");
  process.exit(failed ? 1 : 0);
})();
