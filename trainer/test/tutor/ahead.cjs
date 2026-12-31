// The rest of a hand under a practice answer, one thing changed, and one opponent against more, in a real browser with a pretend
// Claude and stand-in flops. The turns are really solved.
//   node trainer/dev.mjs 8141 &   then
//   APP=http://localhost:8141/ NODE_PATH=<folder with playwright>/node_modules node trainer/test/tutor/ahead.cjs [folder]
// ONLY=word runs the tests whose name has that word.
const { chromium } = require("playwright");
const theme = require("../theme/dark.cjs");
const assert = require("node:assert/strict");
const { fakeClaude } = require("./fakes.js");
const { fake } = require("../practice/fake-library.cjs");

const URL = process.env.APP || "http://localhost:8141/";
const shots = process.argv[2];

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
    // Under an answer the rest of the hand and the tutor stand in closed rows (js/study-fold.js): here they are opened as they come.
    await p.addInitScript(() => new MutationObserver(() => document.querySelectorAll(".cf:not([open])").forEach((x) => (x.open = true))).observe(document, { childList: true, subtree: true }));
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
  const calls = (p) => p.evaluate(() => window.fakeLog?.length || 0);
  const LOOKS = [["phone-light", [390, 844], false], ["phone-dark", [390, 844], true], ["small", [360, 740], false], ["desk-light", [1280, 800], false], ["desk-dark", [1280, 800], true], ["wide", [1680, 1000], false]];
  /** What sticks out of a card, and buttons too small to hit. The cards of the deck are narrow, so two big buttons walk along them. */
  const faults = (p) => p.evaluate(() => {
    const cards = [...document.querySelectorAll(".co-plan, .is-plan, .is-whatif, .is-against")].filter((x) => x.offsetParent);
    const out = cards.flatMap((x) => [...x.querySelectorAll("*")].filter((y) => y.getBoundingClientRect().right > x.getBoundingClientRect().right + 1).map((y) => "sticks out: " + y.className));
    const small = cards.flatMap((x) => [...x.querySelectorAll("button")].filter((y) => !y.closest(".ta-deck, .tv-head") && y.offsetParent && y.getBoundingClientRect().height < 43.5).map((y) => `low: ${y.textContent} ${y.getBoundingClientRect().height}`));
    return [...out, ...small];
  });
  const drill = async (p, id) => {
    await p.evaluate((id) => import("/js/app.js").then((m) => m.go("practice", { drill: id })), id);
    await p.locator(".act").first().waitFor({ timeout: 60000 });
    await p.waitForTimeout(400);
  };
  /** Answer hands until one has a rest to plan. */
  const planned = async (p) => {
    for (let go = 0; go < 14; go++) {
      await p.locator(".act:not([disabled])").first().waitFor({ timeout: 60000 });
      await p.locator(".act").first().click();
      await p.locator(".co-lead").waitFor({ timeout: 20000 });
      if (await p.locator(".co-plan:not([hidden]) .ta-short").waitFor({ timeout: 2500 }).then(() => true, () => false) && (await p.locator(".pr-stage .board .card").count()) === 3) return; // a flop: a hand played on may be on its turn already
      await p.keyboard.press("Enter");
      await p.locator(".co-lead").waitFor({ state: "detached", timeout: 60000 });
    }
    assert.fail("no hand with a rest to plan");
  };
  for (const [tag, size, dark] of LOOKS) {
    await test(`plan ${tag}`, { size, dark, data: { "pokey:meta:settings": { coach: "all" } } }, async (p) => {
      await drill(p, "cbet-ip");
      await planned(p);
      await p.waitForFunction(() => !/^Looking/.test(document.querySelector(".ta-short").textContent), null, { timeout: 20000 }); // the chances take a moment
      assert.match(await p.locator(".ta-short").innerText(), /turn cards?/);
      await p.locator(".co-plan").scrollIntoViewIfNeeded();
      await p.waitForTimeout(250);
      await p.shot(`plan-short-${tag}`);
      await p.locator(".co-plan .btn", { hasText: "See every card" }).click();
      await p.waitForFunction(() => document.querySelector(".co-plan .ta-lead:not([hidden])") && !document.querySelector(".co-plan .ta-bar"), null, { timeout: 170000 });
      assert.match(await p.locator(".co-plan .ta-lead").innerText(), /^(Plan|Bet once more|Check from here)/);
      assert.equal(await p.locator(".ta-deck button:not([disabled])").count(), 47);
      await p.locator(".ta-deck button:not([disabled])").nth(9).click();
      const one = await p.locator(".ta-card").innerText();
      assert.match(one, /you win \d+%.*The solver (bets|checks)/s);
      await p.locator("button[aria-label='Next card']").click();
      assert.notEqual(await p.locator(".ta-card").innerText(), one);
      assert.deepEqual(await faults(p), []);
      await p.locator(".co-plan").scrollIntoViewIfNeeded();
      await p.waitForTimeout(200);
      await p.shot(`plan-${tag}`);
      await p.locator(".co-plan .btn", { hasText: "Close" }).click();
      assert.match(await p.locator(".ta-short").innerText(), /^(Plan|Bet once more|Check from here)/, "in short the plan leads");
      // One thing changed: the app answers without Claude.
      const n = await calls(p);
      const chip = p.locator(".co-chips .chip-btn", { hasText: "What if one thing" });
      await chip.waitFor({ timeout: 20000 });
      await chip.click();
      await p.locator(".is-whatif .ta-pick").first().waitFor({ timeout: 30000 });
      for (const b of await p.locator(".is-whatif .ta-pick").all()) {
        await b.click();
        await p.waitForFunction(() => document.querySelector(".is-whatif .tm-exact, .is-whatif .ta-out > p.soft:only-child:not(:empty)") && !/^(Solving|Looking)/.test(document.querySelector(".is-whatif .ta-out").innerText), null, { timeout: 120000 });
        assert.deepEqual(await faults(p), [], await b.innerText());
        assert.equal(await b.getAttribute("aria-pressed"), "true");
        const cells = await p.locator(".is-whatif .ta-out table tr").evaluateAll((l) => l.map((r) => [...r.cells].map((c) => c.textContent.trim())));
        assert.ok(cells.every((r) => r.every(Boolean)), `a row with one side empty: ${JSON.stringify(cells)}`);
      }
      assert.ok(await p.locator(".is-whatif .ta-two").count(), await p.locator(".is-whatif .ta-out").innerText());
      await p.locator(".is-whatif").scrollIntoViewIfNeeded();
      await p.waitForTimeout(200);
      await p.shot(`whatif-${tag}`);
      assert.equal(await calls(p), n, "no Claude for any of it");
    });
    await test(`against ${tag}`, { size, dark, data: { "pokey:meta:settings": { coach: "ask" } } }, async (p) => {
      await drill(p, "mw-bet");
      await p.locator(".act").first().click();
      const chip = p.locator(".co-chips .chip-btn", { hasText: "only one opponent" });
      await chip.waitFor({ timeout: 20000 });
      await chip.click();
      await p.locator(".is-against .ta-pair").first().waitFor({ timeout: 30000 });
      const told = await p.locator(".is-against").innerText();
      assert.match(told, /against one.*rough/s);
      // On a later street it says that the figures are from the flop.
      const dealt = await p.evaluate(() => document.querySelectorAll(".board .card:not(.back)").length);
      if (dealt > 3 && /nearest pair|no twin/.test(told)) assert.match(told, /These are flop figures, and you are on the (turn|river)/);
      assert.deepEqual(await faults(p), []);
      await p.locator(".is-against").scrollIntoViewIfNeeded();
      await p.waitForTimeout(200);
      await p.shot(`against-${tag}`);
      assert.equal(await calls(p), 0);
    });
  }
  await test("the next hand ends the work on the last one", { size: [1280, 800], data: { "pokey:meta:settings": { coach: "off" } } }, async (p) => {
    await drill(p, "cbet-ip");
    await planned(p);
    await p.locator(".co-plan .btn", { hasText: "See every card" }).click();
    await p.locator(".ta-bar").waitFor({ timeout: 20000 });
    await p.evaluate(() => (window.oldBar = document.querySelector(".ta-bar").getAttribute("aria-valuenow"), window.oldPlan = document.querySelector(".co-plan")));
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => !window.oldPlan.isConnected, null, { timeout: 60000 });
    const at = () => p.evaluate(() => window.oldPlan.querySelectorAll(".bets").length);
    await p.waitForTimeout(3000);
    const was = await at();
    await p.waitForTimeout(3000);
    assert.equal(await at(), was);
  });
  await browser.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
