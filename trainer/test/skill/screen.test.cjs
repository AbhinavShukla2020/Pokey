// The skill test on the screen: its way in, one part played with nothing told on the way, left and gone on with, and the result of a stored test.
//   URL=http://localhost:PORT/ NODE_PATH=<playwright>/node_modules node trainer/test/skill/screen.test.cjs [screenshots] [only this name]
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const theme = require("../theme/dark.cjs");
const url = process.env.URL || "http://localhost:8123/";
const [, , shots, only] = process.argv;
/** One whole test as the app dealt it, with every answer there could be: made by dealt.mjs. */
const TEST = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "one-test.json.gz"))));
/** The same test taken by a player who answers a hand right when `right(slot, place)` says so. */
function taken(id, end, right, n = 60) {
  const hands = TEST.slice(0, n).map((x, i) => ({ ...(x.a.find((a) => ["best", "good"].includes(a.g) === right(x.slot, i)) || x.a[0]), slot: x.slot, q: i, t: end - 1e5 * (60 - i), ms: 4000 }));
  return { id, kind: "skill", v: 1, start: end - 1e7, ...(n === 60 && { end }), order: TEST.map((x) => x.slot), hands, none: [] };
}
const half = (s, i) => s.endsWith("plain") || i % 2 === 0;

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  async function test(name, opt, f) {
    if (only && !name.includes(only)) return;
    const [w, h] = opt.size || [390, 844];
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 700, reducedMotion: "reduce" });
    await ctx.addInitScript(() => (globalThis.pokeyLate = "on")); // its turns and rivers are looked at with their grades, also while trust.js holds those back
    await ctx.addInitScript(() => { globalThis.pokeyAllSpots = false; });
    await theme.choose(ctx, !opt.light);
    if (opt.docs) await ctx.addInitScript((docs) => { for (const d of docs) if (!localStorage.getItem(`pokey:meta:${d.id}`)) localStorage.setItem(`pokey:meta:${d.id}`, JSON.stringify({ at: 1, ...d })); }, opt.docs);
    const p = await ctx.newPage();
    p.setDefaultTimeout(150000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
    const shot = (n, full = true) => shots && p.screenshot({ path: `${shots}/${n}.png`, fullPage: full });
    const fits = async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll");
    const targets = async () => w < 700 && assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".tz button,.tz summary")].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.textContent)), [], "targets of 44 px");
    const doc = () => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("pokey:meta:skill-")).map((k) => JSON.parse(localStorage.getItem(k))).sort((a, b) => b.start - a.start)[0]);
    try {
      await f({ p, ctx, shot, fits, targets, doc });
      await theme.sees(p, !opt.light);
      assert.deepEqual(errors, []);
      console.log("ok  ", name);
    } catch (e) {
      failed++;
      console.log("FAIL", name, "\n", e.stack);
      if (shots) await p.screenshot({ path: `${shots}/fail-${name.replace(/\W+/g, "-")}.png` }).catch(() => {});
    }
    await ctx.close();
  }
  /** Waits for the next hand and gives its place in the test. */
  const hand = async (p, not) => {
    await p.waitForFunction((q) => document.querySelector(".tz-run .act") && Object.keys(localStorage).some((k) => k.startsWith("pokey:meta:skill-") && ((o) => o && o.q !== q)(JSON.parse(localStorage.getItem(k)).open)), not ?? null);
    return p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("pokey:meta:skill-")).map((k) => JSON.parse(localStorage.getItem(k)).open).find(Boolean));
  };

  await test("a part, left and gone on with", {}, async ({ p, shot, fits, targets, doc }) => {
    await p.goto(url + "#practice");
    const row = p.locator(".tz-row");
    await p.click(".pr-door:has-text('Work on a weakness')");
    await row.waitFor();
    await row.scrollIntoViewIfNeeded();
    await shot("front-390");
    await row.click();
    await p.getByRole("button", { name: "Start part 1" }).waitFor();
    assert.equal(await p.locator(".btn.main:visible").count(), 1);
    await fits(); await targets();
    await shot("intro-390");
    await p.getByRole("button", { name: "Start part 1" }).click();
    let last = await hand(p);
    await shot("hand-390", false);
    for (let i = 0; i < 12; i++) {
      const said = await p.locator(".tz-run").innerText();
      assert.ok(!/\b(right|wrong|mistake|best|solver|correct|good)\b/i.test(said), "nothing is told: " + said);
      assert.match(said, new RegExp(`${i + 1} of 12`));
      if (i === 4) {
        // Leaving keeps the very hand.
        await p.reload();
        await p.locator(".tz-row", { hasText: "Part 1 of 5 is waiting" }).click();
        await p.getByRole("button", { name: "Go on" }).click();
        await p.waitForSelector(".tz-run .act");
        const again = (await doc()).open;
        assert.deepEqual([again.k, again.c, again.q], [last.k, last.c, last.q]);
      }
      await p.waitForTimeout(350);
      await p.locator(".tz-run .act").last().click();
      if (i < 11) last = await hand(p, last.q);
    }
    await p.getByRole("button", { name: "Start part 2" }).waitFor();
    const d = await doc();
    assert.equal(d.hands.length, 12);
    assert.equal(new Set(d.hands.map((x) => x.q)).size, 12);
    assert.ok(!d.open);
    assert.equal(await p.locator(".tz-part[open] .tz-hands li").count(), 12);
    await fits(); await targets();
    await shot("part-390");
    assert.equal(await p.evaluate(() => Object.keys(localStorage).filter((k) => /^pokey:(sessions|cards):/.test(k)).length), 0, "nothing goes to the averages");
    await p.locator(".tz-part[open] .tz-hands button").first().click();
    await p.getByRole("button", { name: "Back to the test" }).waitFor();
    await shot("review-390");
    await p.getByRole("button", { name: "Back to the test" }).click();
    await p.getByRole("button", { name: "Start part 2" }).waitFor();
    await p.getByRole("button", { name: "Later" }).click();
    await p.getByText("Part 2 of 5 is waiting").waitFor();
  });

  await test("keys on a computer", { size: [1280, 800] }, async ({ p, shot, fits, doc }) => {
    await p.goto(url + "#practice");
    await p.click(".pr-door:has-text('Work on a weakness')");
    await p.locator(".tz-row").click();
    await p.getByRole("button", { name: "Start part 1" }).click();
    let last = await hand(p);
    await shot("hand-1280", false);
    await fits();
    for (const key of ["1", "2", "c"]) {
      await p.waitForTimeout(100);
      await p.keyboard.press(key);
      if (key === "c" && (await doc()).hands.length < 3) await p.keyboard.press("r"); // before the flop, with nobody in yet, there is no call
      last = await hand(p, last.q);
    }
    assert.equal((await doc()).hands.length, 3);
  });

  const now = Date.now();
  const [old, mid, good] = [taken("skill-a", now - 40 * 864e5, (s) => s.endsWith("plain")), taken("skill-b", now - 864e5, half), taken("skill-c", now - 864e5, () => true)];
  for (const [w, h, light] of [[390, 844], [360, 740], [1280, 800], [390, 844, true], [1280, 800, true]]) {
    await test(`result ${w}${light ? " light" : ""}`, { size: [w, h], light, docs: [old, mid] }, async ({ p, shot, fits, targets }) => {
      await p.goto(url + "#practice");
      await p.click(".pr-door:has-text('Work on a weakness')");
      await p.locator(".tz-row").click();
      await p.getByRole("heading", { name: "Do this next" }).waitFor();
      assert.equal(await p.locator(".btn.main:visible").count(), 1);
      await fits(); await targets();
      const [line, light1, all1] = await p.evaluate(() => [".tz-bar b", ".tz-bar i", ".tz-bar"].map((q) => document.querySelectorAll(".tz-line")[1].querySelector(q).getBoundingClientRect()).map((r) => [r.left, r.right]));
      assert.ok(light1[0] > all1[0] + 10 && line[0] > light1[0] && line[1] < light1[1], "the share stands inside its range");
      await shot(`result-${w}${light ? "-light" : ""}`);
      const text = await p.locator(".tz").innerText();
      assert.match(text, /Better than last time/);
      assert.ok(!/bb\/100|percentile|NL\d|%/.test(text), "no win rate, stake, rank or percentage");
      await p.locator(".tz-more summary", { hasText: "kind of decision" }).click();
      await fits();
      await p.locator(".tz-old button").last().click();
      await p.getByRole("heading", { name: "Basics only" }).first().waitFor();
    });
  }
  await test("everything right, and the drill", { docs: [good] }, async ({ p, shot }) => {
    await p.goto(url + "#practice");
    await p.click(".pr-door:has-text('Work on a weakness')");
    await p.locator(".tz-row").click();
    await p.getByRole("heading", { name: "Strong on these spots", exact: true }).waitFor();
    assert.equal(await p.getByRole("heading", { name: "Your most costly mistakes" }).count(), 0);
    await shot("strong-390");
  });
  await test("from Progress, mistakes kept, on to the drill", { docs: [mid] }, async ({ p, shot }) => {
    await p.goto(url + "#progress");
    await p.locator(".tz-row").waitFor();
    await shot("progress-390");
    await p.locator(".tz-row").click();
    await p.getByRole("button", { name: /^Bring these/ }).click();
    assert.ok(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("pokey:cards:")).length) >= 1);
    await p.getByRole("button", { name: "Practise this" }).click();
    await p.waitForSelector(".pr:not(.tz-run) .act");
  });
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
