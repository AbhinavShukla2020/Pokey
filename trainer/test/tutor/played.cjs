// A saved hand walked through beside the solver, the 3-bet step of a walk, and the pictures of pots with three or more players,
// in a real browser with the real solver and a pretend Claude.
//   node trainer/dev.mjs 8141 &   then
//   APP=http://localhost:8141/ NODE_PATH=<folder with playwright>/node_modules node trainer/test/tutor/played.cjs [folder]
// ONLY=word runs the tests whose name has that word.
const { chromium } = require("playwright");
const theme = require("../theme/dark.cjs");
const assert = require("node:assert/strict");
const { fakeClaude } = require("./fakes.js");

const URL = process.env.APP || "http://localhost:8141/";
const shots = process.argv[2];
const LOOKS = [["phone-light", [390, 844], false], ["phone-dark", [390, 844], true], ["small", [360, 740], false], ["desk-light", [1280, 800], false], ["desk-dark", [1280, 800], true], ["wide", [1680, 1000], false]];
const seats = ["b: $200", "c: $200", "d: $200", "e: $200", "me: $200", "a: $200"].map((x, i) => `Seat ${i + 1}: ${x.split(":")[0]} (${x.split(" ")[1]} in chips)`);
const story = (id, day, cards, lines) => [`PokerStars Hand #${id}: Hold'em No Limit ($1/$2 USD) - 2026/01/0${day} 10:00:00 ET`, "Table 'X' 6-max Seat #6 is the button", ...seats, ...lines[0], "*** HOLE CARDS ***", `Dealt to me [${cards}]`, ...lines[1], "*** SUMMARY ***"].join("\n");
const BLINDS = ["b: posts small blind $1", "c: posts big blind $2"];
// The cutoff calls a 3-bet and folds the turn; and a flop seen by three.
const TWO = story(101, 2, "Ah 6h", [BLINDS, ["d: folds", "e: folds", "me: raises $3 to $5", "a: folds", "b: folds", "c: raises $13 to $18", "me: calls $13", "*** FLOP *** [Kh 8c 5h]", "c: bets $12", "me: calls $12", "*** TURN *** [Kh 8c 5h] [2s]", "c: bets $40", "me: folds", "Uncalled bet ($40) returned to c", "c collected $61 from pot"]]);
const THREE = story(102, 1, "Ts 9s", [BLINDS, ["d: folds", "e: folds", "me: calls $2", "a: folds", "b: calls $1", "c: checks", "*** FLOP *** [Kd 8c 5h]", "b: checks", "c: bets $4", "me: folds", "b: folds", "Uncalled bet ($4) returned to c", "c collected $6 from pot"]]);

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  async function test(name, { size, dark, claude = {}, at = "#tutor" }, f) {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, colorScheme: dark ? "dark" : "light", hasTouch: size[0] < 700 });
    const p = await ctx.newPage();
    p.bad = [];
    p.on("console", (m) => (m.type() === "error" || /tutor picture|played|hand /.test(m.text())) && !/Failed to load resource/.test(m.text()) && p.bad.push(m.text()));
    p.on("pageerror", (e) => p.bad.push(String(e)));
    await p.addInitScript(fakeClaude, claude);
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
      await p.screenshot({ path: `${shots || "."}/fail-${name.replace(/\W+/g, "-")}.png` }).catch(() => {});
    }
    await ctx.close();
  }
  const calls = (p) => p.evaluate(() => window.fakeLog?.length || 0);
  const chip = (p, t) => p.locator(".tchips .chip-btn", { hasText: t });
  // The tap areas of .tv-kind and .tv-more reach a few px past the picture on purpose, with nothing drawn there.
  const fits = (p) => p.evaluate(() => [...document.querySelectorAll(".tm-card, .tv")].filter((x) => [...x.querySelectorAll("*")].some((y) => !y.closest(".tv-title,.tv-sub,.tv-cap,.grid13,.tv-kind,.tv-more") && y.getBoundingClientRect().right > x.getBoundingClientRect().right + 1)).length);
  const save = (p, texts) => p.evaluate(async (texts) => {
    const [{ readHands }, store] = await Promise.all([import("/js/hhparse.js"), import("/js/store.js")]);
    const r = readHands(texts.join("\n\n\n"));
    store.put("meta", "hh-test", { kind: "hands", created: Date.now(), hands: r.hands });
    return r.hands.length;
  }, texts);

  for (const [tag, size, dark] of LOOKS) {
    await test(`played ${tag}`, { size, dark }, async (p) => {
      assert.equal(await save(p, [TWO, THREE]), 2);
      await p.locator(".morerow", { hasText: "All topics" }).click();
      await p.locator(".tf-ask", { hasText: "Go through a hand you played" }).click();
      await p.locator(".is-played .tv-hands li").first().waitFor();
      assert.equal(await p.locator(".is-played .tv-hands li").count(), 2);
      await p.waitForTimeout(250), await p.shot("played-list-" + tag);
      await p.locator(".is-played .tv-hands .btn").first().click();
      const own = ["Raise to $5", "Call", "Call", "Fold"];
      for (let n = 1; n <= own.length; n++) {
        const card = p.locator(".tm-card.is-played:has(.tm-beside)").nth(n - 1);
        await card.locator(".tm-exact").last().waitFor({ timeout: 150000 });
        assert.match(await card.locator(".tv-title").innerText(), new RegExp(`Your decision ${n} of 4`));
        assert.equal(await card.locator(".tm-beside > div").first().locator("b").innerText(), own[n - 1]);
        assert.equal(await fits(p), 0, "something sticks out");
        if (n === 2) assert.match(await card.innerText(), /only a rough guide[\s\S]*nothing is graded here/, "an answer to a 3-bet has no grade, and says why");
        if (n === 4) assert.match(await card.innerText(), /Rougher than usual/, "a 3-bet pot says so");
        if (n === 3) assert.match(await card.innerText(), /No answer[\s\S]*not judged/, "a flop that is not among the solved ones gets no answer");
        await p.waitForTimeout(300), await p.shot(`played-${n}-${tag}`);
        await card.locator(".btn.main").click();
      }
      await p.locator(".tm-played").waitFor();
      assert.equal(await p.locator(".tm-played tbody tr").count(), 4);
      await p.waitForTimeout(300), await p.shot("played-end-" + tag);
      assert.equal(await fits(p), 0);
      assert.equal(await calls(p), 0, "the walk costs nothing");
      if (tag !== "desk-light") return;
      await chip(p, "What should I take from this hand?").click();
      await p.waitForFunction(() => window.fakeLog.length === 1);
      assert.match(await p.evaluate(() => JSON.stringify(window.fakeLog[0].turns)), /The player's own hand, all decisions/);
      await p.waitForTimeout(900);
      await p.reload();
      await p.locator("[aria-label='Past chats']").click();
      await p.locator(".tpick").first().click();
      await p.locator(".tm-played").waitFor();
      assert.equal(await p.locator(".tm-beside").count(), 4, "a stored walk draws again");
    });
    await test(`crowd ${tag}`, { size, dark, claude: { chars: true } }, async (p) => {
      const show = (k, cards) => p.evaluate(async ([k, cards]) => {
        const [d, c, t] = await Promise.all([import("/js/drills.js"), import("/js/cards.js"), import("/js/tutor.js")]);
        t.openTutor({ kind: "decision", decision: await d.replay({ k, c: c.parse(cards) }), chosen: 0 });
      }, [k, cards]);
      await p.waitForSelector(".tfront"); // the Tutor's own first page comes a moment after the menu, and would take the place of the hand
      await show("mw|co-btn-bb-Kd8c5h|0.0", "AsKh");
      const draw = async (m) => {
        await p.fill(".tform textarea", "draw: " + m);
        await p.click(".tsend");
        await p.waitForFunction(() => document.querySelector(".tsend")?.getAttribute("aria-label") === "Send" && !document.querySelector(".tutor .tv-wait"), null, { timeout: 60000 });
      };
      for (const [m, kind] of [["[[makeup]]", "makeup"], ["[[equity]]", "equity"], ["[[range who=them]]", "range"], ["[[nextcard]]", "nextcard"], ["[[plays]]", "plays"]]) {
        await draw(m);
        const fig = p.locator(`.tutor .is-${kind}`).last();
        assert.match(await fig.locator(".tm-rough").innerText(), /^Three players on the flop: too rough to grade\./);
        if (kind === "nextcard") await p.waitForFunction(() => /^Best/.test([...document.querySelectorAll(".is-nextcard .tv-line")].at(-1).textContent), null, { timeout: 60000 });
        await fig.scrollIntoViewIfNeeded();
        await p.waitForTimeout(250), await p.shot(`crowd-${kind}-${tag}`);
        assert.equal(await fits(p), 0, kind);
      }
      await draw("[[example kind=close]]"); // nothing is graded here, so no hand is held up as an example
      await p.locator(".tutor").getByText("With this many players the solution is too rough to pick example hands from.").waitFor();
      assert.equal(await p.locator(".tutor .is-example").count(), 0);
      await p.shot(`crowd-example-${tag}`);
      assert.equal(await p.locator(".tutor .is-makeup .tv-cap .tv-dot").count(), 3);
      const head = await p.evaluate(() => window.fakeLog[0].turns[0].content);
      assert.match(head, /Three players on the flop: too rough to grade/);
      assert.doesNotMatch(head, /only \[\[choices\]\] can be drawn/);
      await show("mw|limp4-Kd8c5h|0.0.0.1", "Ac8s");
      await draw("[[makeup]]");
      assert.match(await p.locator(".tutor .is-makeup .tm-rough").last().innerText(), /Four players on the flop: too rough to grade/);
      await p.waitForTimeout(250), await p.shot(`crowd-four-${tag}`);
      await draw("[[example kind=call]]");
      assert.match(await p.locator(".tutor .tv-gone").last().innerText(), /too rough to pick example hands/);
    });
  }

  // A hand at $200/$400: every amount in its own money. Left in the middle and loaded again, the front page leads back to it.
  await test("money and back", { size: [360, 740] }, async (p) => {
    await p.evaluate(async () => {
      const [c, h, t, st] = await Promise.all(["cards", "hand", "tutor-played", "settings"].map((x) => import(`/js/${x}.js`)));
      st.setSetting("showEv", true);
      await t.openPlayed(h.blank({ n: 6, hero: 1, cards: c.parse("AhKc"), board: c.parse("Kd8c5h2s7d"), stacks: Array(6).fill(100), acts: "f f f r2.5 f c x x b3 c b8 f".split(" "), sb: 200, bb: 400, cur: "$" }));
    });
    const card = (n) => p.locator(".tm-card.is-played:has(.tm-beside)").nth(n);
    let seen = "";
    for (let n = 0; n < 4; n++) {
      await card(n).locator(".tm-exact").last().waitFor({ timeout: 150000 });
      seen += await card(n).innerText();
      await p.waitForTimeout(300), await p.shot("money-" + (n + 1));
      if (n === 2) {
        assert.equal(await fits(p), 0);
        await p.waitForTimeout(900);
        await p.reload();
        await p.waitForSelector(".tfront");
        const back = p.locator(".tf-ask", { hasText: "Go on with your hand" });
        assert.match(await back.innerText(), /decision 3/);
        await p.shot("money-front");
        await back.click();
        await card(2).locator(".tm-exact").last().waitFor({ timeout: 60000 });
      }
      await card(n).locator(".btn.main").click();
    }
    await p.locator(".tm-played").waitFor();
    seen += await p.locator(".tm-played").innerText();
    await p.waitForTimeout(300), await p.shot("money-end");
    assert.deepEqual(seen.match(/.{0,40}\d bb\b.{0,20}/g), null, "no big blinds beside dollars");
    assert.deepEqual(seen.match(/.{0,40}\b(raises?|raising|bets?|calls?) (to )?\d[\d.]*(?![\d.%]).{0,20}/gi), null, "nor a bare number");
    assert.match(seen, /\$/);
    await p.waitForTimeout(900);
    await p.reload();
    await p.waitForSelector(".tfront");
    assert.equal(await p.locator(".tf-ask", { hasText: "Go on with your hand" }).count(), 0, "a walk that is over is not offered");
  });

  for (const [tag, size, dark] of LOOKS) await test(`3-bet step ${tag}`, { size, dark }, async (p) => {
    // The step of the picture that started this: A6s in the small blind, 3-bet by the big blind. TSolver's chart has the spot and it is not graded.
    await p.waitForSelector(".tfront");
    await p.evaluate(async () => {
      const [m, c, s, w, r, u, t] = await Promise.all(["drills", "cards", "tutor-spotcard", "why", "realise", "util", "tutor"].map((x) => import(`/js/${x}.js`)));
      const d = await m.replay({ k: "pf|f f f f r3 r9", c: c.parse("Ah6h") });
      await m.rangeEquity(d);
      const { lines, tip } = w.why(d, 0);
      const chat = new t.Chat({ kind: "topic", title: "A whole hand", facts: [] });
      const q = s.pack(d);
      const src = 'walk hand="x" n="2"';
      chat.turns = [{ role: "user", text: "Go on" }, { role: "assistant", text: `[[${src}]]`, shown: { [src]: { q, a: 0, lines: r.firstLines(lines), tip } } }];
      t.open(chat);
    });
    const card = p.locator(".tm-card.is-walk");
    await card.locator(".tm-why").waitFor();
    assert.match(await card.locator(".tm-why").innerText(), /We do not grade this spot before the flop\. Take the chart as a guide\.[^]*51% equity[^]*a call needs 33%/);
    const [rough, told] = await Promise.all([".tm-rough", ".acts.told"].map((x) => card.locator(x).evaluate((e) => e.getBoundingClientRect().top)));
    assert.match(await card.locator(".tm-rough").innerText(), /We do not grade this spot before the flop\. Take the chart as a guide\./);
    assert.doesNotMatch(await card.innerText(), /another chart/, "a fold made just now was never graded by an earlier chart");
    assert.match(await card.innerText(), /Chart: TSolver/);
    assert.ok(rough < told, "how rough it is stands above the answer");
    await p.waitForTimeout(300), await p.shot(`threebet-${tag}`);
    if (shots) await card.screenshot({ path: `${shots}/threebet-card-${tag}.png` });
    assert.equal(await fits(p), 0);
  });

  await test("saved hands: three on the flop is an estimate, and the button on its page", { size: [390, 844], at: "#hands" }, async (p) => {
    await save(p, [THREE]);
    await p.evaluate(async () => (await import("/js/tutor-played.js")).savedHands().then((l) => import("/js/tutor-played.js").then((m) => m.openPlayed(l[0].hand))));
    await p.locator(".tm-beside ~ .tm-exact").last().waitFor({ timeout: 60000 });
    await p.locator(".tm-card.is-played .btn.main").click();
    const card = p.locator(".tm-card.is-played:has(.tm-beside)").nth(1);
    await card.locator(".tm-exact").last().waitFor({ timeout: 120000 });
    assert.match(await card.innerText(), /Three players on the flop: a rough estimate\. It is not graded/);
    assert.match(await card.innerText(), /Estimate, mostly/i);
    assert.doesNotMatch(await card.locator(".tm-result").innerText(), /mistake|blunder|inaccuracy/i);
    await p.waitForTimeout(300), await p.shot("played-three");
  });

  await test("no hand saved: words and two ways to enter one", { size: [390, 844], claude: { none: true } }, async (p) => {
    await p.locator(".morerow", { hasText: "All topics" }).click();
    await p.locator(".tf-ask", { hasText: "Go through a hand you played" }).click();
    await p.locator(".is-played", { hasText: "No hand is saved yet" }).waitFor();
    await p.locator(".is-played .btn", { hasText: "Paste or describe" }).click();
    await p.locator("[role=dialog] textarea").fill(TWO);
    await p.locator("[role=dialog] .btn.main").click();
    await p.locator(".tm-beside").first().waitFor({ timeout: 60000 });
  });

  await browser.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
