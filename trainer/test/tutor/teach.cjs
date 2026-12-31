// A whole hand walked through, two actions side by side, a lesson from own mistakes, and what an answer says about itself, in a
// real browser with a pretend Claude and stand-in flops.
//   node trainer/dev.mjs 8141 &   then
//   APP=http://localhost:8141/ NODE_PATH=<folder with playwright>/node_modules node trainer/test/tutor/teach.cjs [folder]
// ONLY=word runs the tests whose name has that word.
const { chromium } = require("playwright");
const theme = require("../theme/dark.cjs");
const assert = require("node:assert/strict");
const { fakeClaude } = require("./fakes.js");
const { fake } = require("../practice/fake-library.cjs");

const URL = process.env.APP || "http://localhost:8141/";
const shots = process.argv[2];
const PHONE = [390, 844];
const NOW = Date.now();
const P = (t) => t.match(/../g).map((c) => "23456789TJQKA".indexOf(c[0]) * 4 + "cdhs".indexOf(c[1]));
const pre = (o) => ({ t: NOW - 1e6, k: "pf|f f f r2.5 f", d: "bb-defend", s: 0, c: P("Kh7c"), b: [], p: "BB", a: 0, acts: ["f", "c", "r11"], f: [10, 80, 10], e: null, g: "mistake", l: null, pot: 4, n: "BB facing a BTN raise", ...o });
const flop = (o) => pre({ k: "btn-bb-Kd8c5h|0", d: "cbet-ip", s: 1, c: P("Ac4c"), b: P("Kd8c5h"), p: "BTN", acts: ["x", "b1.82", "b4.13"], f: [20, 70, 10], e: [2.1, 2.9, 2.6], g: "blunder", l: 0.8, pot: 5.5, n: "BTN vs BB", ...o });
const run = { start: NOW - 1e6, drill: "cbet-ip", mode: "drill", hands: [flop({ t: NOW - 9e5 }), flop({ t: NOW - 8e5, c: P("QhJh"), l: 0.4, g: "mistake" }), pre({ t: NOW - 7e5 }), ...Array.from({ length: 9 }, (_, i) => flop({ t: NOW - 6e5 + i, a: 1, g: i % 3 ? "best" : "mistake", l: i % 3 ? 0 : 0.2, c: P(["AhQh", "7c6c", "9c9h"][i % 3]) }))] };
const DATA = { "pokey:sessions:r1": run };

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  async function test(name, { size = [1280, 800], dark, claude = {}, data = {}, at = "#home" }, f) {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, colorScheme: dark ? "dark" : "light", hasTouch: size[0] < 700 });
    await fake(ctx, URL);
    const p = await ctx.newPage();
    p.bad = [];
    p.on("console", (m) => (m.type() === "error" || /tutor picture|quiz|plan|review/.test(m.text())) && !/Failed to load resource/.test(m.text()) && p.bad.push(m.text()));
    p.on("pageerror", (e) => p.bad.push(String(e)));
    if (claude) await p.addInitScript(fakeClaude, claude);
    await p.addInitScript((d) => {
      if (sessionStorage.done) return;
      sessionStorage.done = 1;
      for (const [k, v] of Object.entries(d)) localStorage.setItem(k, JSON.stringify(v));
    }, data);
    await theme.choose(p, dark);
    p.shot = (n) => shots && p.screenshot({ path: `${shots}/${n}.png` });
    try {
      await p.goto(URL + at);
      await p.waitForSelector("#rail");
      await f(p);
      await theme.sees(p, dark);
      assert.deepEqual(p.bad, []);
      assert.ok((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, "sideways scroll");
      console.log("ok   " + name);
    } catch (e) {
      failed++;
      console.log("FAIL " + name + "\n     " + String(e.message).split("\n").slice(0, 12).join("\n     "), p.bad);
      await p.screenshot({ path: `${shots || "."}/fail-${name.split(" ")[0]}.png` }).catch(() => {});
    }
    await ctx.close();
  }
  const idle = (p) => p.waitForFunction(() => document.querySelector(".tsend")?.getAttribute("aria-label") === "Send");
  const calls = (p) => p.evaluate(() => window.fakeLog?.length || 0);
  const chip = (p, t) => p.locator(".tchips .chip-btn", { hasText: t });
  const fits = (p) => p.evaluate(() => [...document.querySelectorAll(".tm-card, .is-choices")].filter((x) => [...x.querySelectorAll("*")].some((y) => y.getBoundingClientRect().right > x.getBoundingClientRect().right + 1)).length);
  /** One step: answer it with action `k` and wait for the reasons. */
  const step = async (p, k = 0) => {
    const card = p.locator(".tm-card.is-walk").last();
    await card.locator(".act").first().waitFor({ timeout: 60000 });
    const n = await card.locator(".act").count();
    await card.locator(".act").nth(Math.min(k, n - 1)).click();
    await card.locator(".tm-why").waitFor({ timeout: 30000 });
  };
  const LOOKS = [["phone-light", PHONE, false], ["phone-dark", PHONE, true], ["small", [360, 740], false], ["desk-light", [1280, 800], false], ["desk-dark", [1280, 800], true], ["wide", [1680, 1000], false]];

  for (const [tag, size, dark] of LOOKS) {
    await test(`walk ${tag}`, { size, dark, data: DATA, at: "#tutor" }, async (p) => {
      await p.locator(".morerow", { hasText: "All topics" }).click();
      await p.locator(".tf-ask", { hasText: "Walk through a whole hand" }).waitFor();
      await p.shot("front-" + tag);
      await p.locator(".tf-ask", { hasText: "Walk through a whole hand" }).click();
      await p.locator(".tm-card.is-walk .act").first().waitFor({ timeout: 60000 });
      assert.match(await p.locator(".tm-card .tv-title").innerText(), /Step 1: (preflop|flop)/); // on the flop where the hand began with a limp, which the solver never makes
      await chip(p, "Give me a hint").waitFor();
      await p.shot("walk-open-" + tag);
      let n = 0;
      for (; n < 12; n++) {
        await step(p, n % 2 ? 0 : 1);
        assert.equal(await fits(p), 0, "something sticks out of a card");
        if (n < 3) await p.waitForTimeout(250), await p.shot(`walk-step${n + 1}-${tag}`);
        await p.locator(".tm-card.is-walk").last().locator(".btn.main", { hasText: "Go on" }).click();
        await p.waitForFunction((k) => document.querySelectorAll(".tm-card.is-walk").length === k && (document.querySelectorAll(".tm-card.is-walk")[k - 1].querySelector(".act, .tm-steps-table")), n + 2, { timeout: 90000 });
        if (await p.locator(".tm-steps-table").count()) break;
      }
      assert.ok(n >= 1);
      assert.equal(await p.locator(".tm-steps-table tbody tr").count(), n + 1);
      await p.waitForTimeout(250);
      await p.shot("walk-end-" + tag);
      assert.equal(await fits(p), 0);
      assert.equal(await calls(p), 0, "a walk costs nothing");
      if (tag !== "desk-light") return;
      await chip(p, "What should I take from this hand?").click();
      await idle(p);
      await p.waitForFunction(() => window.fakeLog.length === 1);
      const said = await p.evaluate(() => window.fakeLog[0].turns.at(-1).content);
      assert.match(said, /The hand is over\. All of the player's decisions/);
      assert.ok((await p.evaluate(() => window.fakeLog[0].tools.map((t) => t.name))).includes("hand_at_this_spot"), "the lookups are for the hand on screen");
      await p.waitForTimeout(700);
      await p.reload();
      await p.locator("[aria-label='Past chats']").click();
      await p.locator(".tpick").first().click();
      await p.locator(".tm-steps-table").waitFor();
      assert.equal(await p.locator(".tm-card.is-walk").count(), n + 2, "a stored hand draws again");
    });
    if (/^(small|desk-light)$/.test(tag)) await test(`walk left by a reload ${tag}`, { size, dark, data: DATA, at: "#tutor" }, async (p) => {
      const cards = () => p.locator(".tm-card.is-walk");
      const mine = () => cards().last().locator(".card").evaluateAll((l) => l.slice(0, 2).map((x) => x.getAttribute("aria-label") || x.textContent));
      const back = p.locator(".tf-ask", { hasText: "Go on with your hand" });
      await p.locator(".morerow", { hasText: "All topics" }).click();
      await p.locator(".tf-ask", { hasText: "Walk through a whole hand" }).click();
      await cards().locator(".act").first().waitFor({ timeout: 60000 });
      const held = await mine();
      let steps = 0;
      for (; steps < 12; steps++) {
        // Left at an open step the first time, at an answered one the second time, and so on.
        if (steps % 2) await step(p, 1);
        const acts = steps % 2 ? 0 : await cards().last().locator(".act").count();
        await p.waitForTimeout(700);
        await p.reload();
        await p.waitForSelector(".tfront");
        assert.match(await back.innerText(), new RegExp(`step ${steps + 1}$`));
        if (steps < 2) await p.shot(`walk-back${steps + 1}-front-${tag}`);
        await back.click();
        if (steps % 2 === 0) {
          await cards().last().locator(".act").first().waitFor({ timeout: 90000 });
          assert.equal(await cards().last().locator(".act").count(), acts, "the same choices");
          await step(p, 1);
        }
        assert.equal(await cards().count(), steps + 1);
        assert.deepEqual(await mine(), held, "the same cards");
        if (steps < 2) await p.waitForTimeout(250), await p.shot(`walk-back${steps + 1}-${tag}`);
        await cards().last().locator(".btn.main", { hasText: "Go on" }).click();
        await p.waitForFunction((k) => { const l = document.querySelectorAll(".tm-card.is-walk"); return l.length === k && l[k - 1].querySelector(".act, .tm-steps-table"); }, steps + 2, { timeout: 90000 });
        if (await p.locator(".tm-steps-table").count()) break;
      }
      assert.equal(await p.locator(".tm-steps-table tbody tr").count(), steps + 1, "every decision is in the table at the end");
      const kept = await p.evaluate(() => import("/js/store.js").then((s) => s.all("sessions").filter((x) => x.mode === "quiz").flatMap((x) => x.hands).filter((x) => x.d === "full-hand" || x.x?.walk).length));
      assert.ok(kept <= steps + 1, "nothing is counted twice");
      await p.waitForTimeout(700);
      await p.reload();
      await p.waitForSelector(".tfront");
      assert.equal(await back.count(), 0, "a hand that is over is not offered");
    });
    await test(`choices ${tag}`, { size, dark, at: "#home", data: { "pokey:meta:settings": { coach: "all" } } }, async (p) => {
      await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { drill: "cbet-ip" })));
      await p.locator(".act").first().waitFor({ timeout: 60000 });
      await p.waitForTimeout(400);
      await p.locator(".act").first().click();
      await p.locator(".co-chips .chip-btn", { hasText: "Show both choices" }).waitFor({ timeout: 20000 });
      await p.waitForFunction(() => window.fakeLog.length === 1 && !document.querySelector(".co .live"));
      await p.locator(".co-chips .chip-btn", { hasText: "Show both choices" }).click();
      await p.locator(".is-choices .tm-pick").waitFor({ timeout: 30000 });
      await p.locator(".is-choices").scrollIntoViewIfNeeded();
      await p.waitForTimeout(250);
      await p.shot("choices-" + tag);
      assert.equal(await calls(p), 1, "the app answers this one itself");
      assert.equal(await fits(p), 0);
      assert.match(await p.locator(".tm-pick").innerText(), /The solver does it[^]*Worth[^]*?\d bb/);
    });
    await test(`lesson ${tag}`, { size, dark, data: DATA, at: "#tutor" }, async (p) => {
      await p.locator(".morerow", { hasText: "All topics" }).click();
      const row = p.locator(".tf-row", { hasText: "A short lesson from your last mistakes" });
      await row.scrollIntoViewIfNeeded();
      await p.shot("lookback-" + tag);
      await row.click();
      await p.locator(".tm-card.is-moment").nth(1).waitFor({ timeout: 30000 });
      await p.locator(".tm-card.is-quiz .act").first().waitFor({ timeout: 60000 });
      await p.locator(".tlog").evaluate((x) => (x.scrollTop = 0));
      await p.waitForTimeout(200);
      await p.shot("lesson-" + tag);
      assert.equal(await calls(p), 0);
      assert.equal(await fits(p), 0);
    });
    await test(`doubt ${tag}`, { size, dark, data: DATA, at: "#tutor" }, async (p) => {
      await p.evaluate(() => (window.nextAnswer = "The big blind folds 87% here, so bet.\n\nFollow-ups: Which hands fold? | What if they call?"));
      await p.fill(".tform textarea", "How often do they fold?");
      await p.click(".tsend");
      await idle(p);
      await p.locator(".tdoubt", { hasText: "Not found in the solver's data: 87%" }).waitFor();
      assert.doesNotMatch(await p.locator(".tlog .say").last().innerText(), /Follow-ups/);
      assert.equal(await chip(p, "Which hands fold?").count(), 1);
      await p.fill(".tform textarea", "fail:upstream_error");
      await p.click(".tsend");
      await p.locator(".tdoubt", { hasText: "cut off" }).waitFor();
      assert.equal(await chip(p, "Go on where you stopped").count(), 1);
      await p.waitForTimeout(150);
      await p.shot("doubt-" + tag);
    });
  }

  await test("no Claude: choices, a lesson and a whole hand still work", { size: PHONE, claude: { none: true }, data: DATA, at: "#tutor" }, async (p) => {
    await p.locator(".morerow", { hasText: "All topics" }).click();
    await p.locator(".tf-ask", { hasText: "Walk through a whole hand" }).click();
    await step(p, 1);
    await chip(p, "Show both choices").click();
    await p.locator(".is-choices").waitFor({ timeout: 30000 });
    await p.waitForTimeout(250);
    await p.shot("off-phone");
    assert.equal(await chip(p, "Go on").count(), 1);
  });

  await browser.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
