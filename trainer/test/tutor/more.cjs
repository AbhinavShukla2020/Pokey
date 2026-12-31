// Plan, quiz, look back, memory and comparison in a real browser, with a pretend Claude and stand-in flops.
//   node trainer/dev.mjs 8141 &   then
//   APP=http://localhost:8141/ NODE_PATH=<folder with playwright>/node_modules node trainer/test/tutor/more.cjs [folder]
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
  const kept = (p, kind) => p.evaluate((k) => Object.keys(localStorage).filter((x) => x.startsWith(`pokey:${k}:`)).map((x) => ({ id: x.split(":")[2], ...JSON.parse(localStorage[x]) })), kind);
  const topics = async (p) => {
    await p.locator(".morerow", { hasText: "All topics" }).click();
    await p.waitForSelector(".tm-steps li");
  };
  const calls = (p) => p.evaluate(() => window.fakeLog?.length || 0);
  const idle = (p) => p.waitForFunction(() => document.querySelector(".tsend")?.getAttribute("aria-label") === "Send");

  for (const [name, size, dark] of [["phone light", PHONE, false], ["phone dark", PHONE, true], ["wide light", [1280, 800], false], ["wide dark", [1280, 800], true]]) {
    const tag = name.replace(" ", "-");
    await test(`plan ${name}`, { size, dark, data: DATA, at: "#tutor", claude: { exact: 1 } }, async (p) => {
      await topics(p);
      const n = await p.locator(".tm-steps li").count();
      assert.ok(n >= 3 && n <= 5, n + " steps");
      await p.waitForTimeout(700);
      await p.shot("plan-" + tag);
      await p.locator(".tm-quizzes").scrollIntoViewIfNeeded();
      await p.shot("front-" + tag);
      assert.equal(await calls(p), 0, "a plan costs nothing until the player asks for one");
      await p.locator(".tm-plan .btn", { hasText: "Something else" }).click();
      await p.waitForFunction(() => window.fakeLog.length === 1);
      await p.waitForTimeout(400);
      assert.doesNotMatch(await p.locator(".tm-plan").innerText(), /Fold equity/, "a list is not taken as the wording");
      await p.locator(".tm-step", { hasText: "Study" }).first().click();
      await p.waitForFunction(() => location.hash.includes("study"));
      const plan = (await kept(p, "meta")).find((x) => x.id === "plan").plan;
      assert.ok(Object.keys(plan.ticked).some((k) => k.startsWith("study")), "looking at the spot ticks it off");
    });
    await test(`quiz ${name}`, { size, dark, data: { ...DATA, "pokey:meta:settings": { coach: "all" } }, at: "#tutor" }, async (p) => {
      await topics(p);
      await p.locator(".tm-quizzes .chip-btn", { hasText: "Betting the flop after you raised" }).click();
      await p.waitForSelector(".tm-card .act", { timeout: 30000 });
      const before = await calls(p);
      await p.shot("quiz-open-" + tag);
      await p.locator(".tm-card .act").first().click();
      await p.waitForSelector(".tm-verdict");
      await p.waitForSelector(".tm-why", { timeout: 15000 });
      await p.waitForFunction((n) => window.fakeLog.length === n + 1, before, { timeout: 15000 });
      await idle(p);
      assert.ok(await p.evaluate(() => document.querySelector(".tm-card").getBoundingClientRect().top >= document.querySelector(".tlog").getBoundingClientRect().top - 2), "the verdict stays in view");
      await p.shot("quiz-told-" + tag);
      // The reason and the rule in words, the figures one tap away.
      assert.doesNotMatch(await p.locator(".tm-why > p").allInnerTexts().then((l) => l.join(" ")), /%|equity/);
      assert.equal(await p.locator(".tm-why details").evaluate((e) => e.open), false);
      await p.locator(".tm-why summary").click();
      assert.match(await p.locator(".tm-why details > div").innerText(), /%/);
      await p.locator(".tm-why summary").click();
      const said = await p.evaluate(() => window.fakeLog.at(-1).turns.at(-1).content);
      assert.match(said, /only the solver decides/);
      assert.match(said, /Grade:/);
      const s = (await kept(p, "sessions")).find((x) => x.mode === "quiz");
      assert.equal(s.hands.length, 1);
      assert.equal(s.topic, "cbet");
      await p.locator(".tchips .chip-btn", { hasText: "Next question" }).click();
      await p.waitForFunction(() => document.querySelectorAll(".tm-card").length === 2 && document.querySelector(".tm-card .act"), null, { timeout: 30000 });
      assert.match(await p.locator(".tm-card .tv-title").nth(1).innerText(), /Question 2/);
    });
    await test(`review ${name}`, { size, dark, data: DATA, at: "#tutor" }, async (p) => {
      await topics(p);
    await p.locator(".tf-row", { hasText: "costliest decisions of your last run" }).click();
      await p.waitForFunction(() => document.querySelectorAll(".tm-card.is-moment").length === 3);
      await p.waitForFunction(() => window.fakeLog.some((x) => /Talk me through these/.test(JSON.stringify(x.turns))));
      await idle(p);
      await p.evaluate(() => (document.querySelector(".tlog").scrollTop = 0));
      await p.waitForTimeout(200);
      await p.shot("review-" + tag);
      assert.equal(await p.locator(".tv-link.is-drill").count(), 1);
      const costs = await p.locator(".tm-verdict span").allInnerTexts();
      assert.match(costs[0], /0\.80 bb/);
    });
    await test(`compare ${name}`, { size, dark, claude: { chars: false } }, async (p) => {
      await p.evaluate(async () => {
        const [{ replay }, { parse }, { openTutor }] = await Promise.all([import("/js/drills.js"), import("/js/cards.js"), import("/js/tutor.js")]);
        openTutor({ kind: "decision", decision: await replay({ k: "btn-bb-Kd8c5h|0", c: parse("AcKh"), p: "BTN" }), chosen: 0 });
      });
      await p.locator(".tchips .tmore:visible").click({ timeout: 2000 }).catch(() => {}); // a phone shows four at first
      await p.locator(".tchips .chip-btn", { hasText: "Compare with a spot" }).click();
      await p.waitForSelector(".is-spots:not(.tv-wait) .tm-two", { timeout: 30000 });
      await p.waitForTimeout(300);
      assert.equal(await calls(p), 0, "the app finds the spot by itself");
      assert.equal(await p.locator(".tm-side").count(), 2);
      await p.evaluate(() => document.querySelector(".is-spots").scrollIntoView());
      await p.shot("compare-" + tag);
    });
    await test(`memory ${name}`, { size, dark, at: "#settings", data: { "pokey:meta:tutor-memory": { kind: "tutor-memory", list: [{ id: "l-short", kind: "likes", text: "Prefers short answers", t: NOW, n: 1 }, { id: "s-turn-barrel", kind: "struggled", text: "Turn barrels", t: NOW, n: 1 }, { id: "e-cbet", kind: "explained", text: "C-betting", t: NOW, n: 2 }], gone: {}, heard: {} } } }, async (p) => {
      if (!(await p.locator(".tm-memory").count())) await p.evaluate(async () => (await import("/js/app.js")).go("more", { page: "settings" }));
      await p.waitForSelector(".tm-memory", { state: "attached", timeout: 8000 });
      await p.locator(".mo-fold:not([open]) > summary", { hasText: "The tutor" }).click({ timeout: 1000 }).catch(() => {}); // a closed row on a phone
      await p.locator(".tm-memory").scrollIntoViewIfNeeded();
      await p.evaluate(() => document.querySelector(".tm-memory").scrollIntoView());
      await p.shot("memory-" + tag);
      await p.locator('.tm-memory [aria-label="Edit: Turn barrels"]').click();
      await p.fill('.tm-memory [aria-label="Change this note"]', "Barrels on ace turns");
      await p.locator(".tm-edit .main").click();
      await p.locator('.tm-memory [aria-label="Delete: C-betting"]').click();
      const m = (await kept(p, "meta")).find((x) => x.id === "tutor-memory");
      assert.deepEqual(m.list.map((x) => x.text).sort(), ["Barrels on ace turns", "Prefers short answers"]);
      assert.ok(m.list.find((x) => x.id === "s-turn-barrel").own);
    });
  }

  await test("without Claude everything but the talk works", { size: PHONE, claude: { none: true }, data: DATA, at: "#tutor" }, async (p) => {
    await topics(p);
    await p.locator(".tm-quizzes .chip-btn", { hasText: "Big blind defence" }).click();
    await p.waitForSelector(".tm-card .act", { timeout: 30000 });
    await p.locator(".tm-card .act").nth(1).click();
    await p.waitForSelector(".tm-why", { timeout: 15000 });
    await p.locator(".tm-foot .main").click();
    await p.waitForFunction(() => document.querySelectorAll(".tm-card").length === 2, null, { timeout: 30000 });
    await p.shot("quiz-off-phone");
  });
  await test("setting: only when asked", { data: { ...DATA, "pokey:meta:settings": { coach: "ask" } }, at: "#tutor" }, async (p) => {
    await topics(p);
    await p.locator(".tm-quizzes .chip-btn", { hasText: "Big blind defence" }).click();
    await p.waitForSelector(".tm-card .act", { timeout: 30000 });
    await p.locator(".tm-card .act").first().click();
    await p.waitForSelector(".tm-why", { timeout: 15000 });
    await p.waitForTimeout(1500);
    assert.equal(await calls(p), 0);
  });
  await test("a stored quiz draws again after a reload", { data: DATA, at: "#tutor" }, async (p) => {
    await topics(p);
    await p.locator(".tm-quizzes .chip-btn", { hasText: "Big blind defence" }).click();
    await p.waitForSelector(".tm-card .act", { timeout: 30000 });
    const hand = await p.locator(".tm-card .cards").first().getAttribute("aria-label");
    await p.waitForTimeout(800);
    await p.reload();
    await topics(p);
    await p.click("[aria-label='Past chats']");
    await p.locator(".tpast button", { hasText: /quiz: big blind defence/i }).first().click();
    await p.waitForSelector(".tm-card .act");
    assert.equal(await p.locator(".tm-card .cards").first().getAttribute("aria-label"), hand);
    await p.locator(".tm-card .act").first().click();
    await p.waitForSelector(".tm-verdict");
  });
  await browser.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
