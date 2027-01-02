// The Tutor screen, hands brought to it, and coaching under practice answers, with a pretend Claude and the real
// practice screen, solver and drills.
//   node trainer/dev.mjs 8135 &  then
//   APP=http://localhost:8135/ NODE_PATH=<playwright>/node_modules node trainer/test/tutor/coach.cjs [screenshots] [only this name]
const { chromium } = require("playwright");
const theme = require("../theme/dark.cjs");
const assert = require("node:assert/strict");
const { sessions } = require("./fakes.js");
const { fake } = require("../practice/fake-library.cjs");

const URL = process.env.APP || "http://localhost:8135/";
const [, , shots, only] = process.argv;

/** Runs in the page. window.say decides what comes back; codes in window.failWith are thrown. */
const claude = (opt) => {
  const log = (window.fakeLog = []);
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const sample = async (turns, o) => {
    const me = { turns, effort: o.effort, tools: (o.tools || []).map((t) => t.name), results: [], ended: "" };
    log.push(me);
    await nap(opt.wait ?? 60);
    if (o.signal?.aborted) throw ((me.ended = "cancelled"), { code: "cancelled" });
    if (window.failWith) throw { code: window.failWith, message: "no" };
    const q = turns.at(-1).content;
    let text = "The king helps the raiser more than you, and top pair is happy to **let worse hands bet**. Think about who holds the strong hands before you think about your own.";
    if (/Turn a poker player/.test(turns[0].content)) text = (window.words || []).shift() || "{}";
    else if (/Follow-ups: question/.test(q)) text += "\n\nFollow-ups: What if I bet small? | Which turns are bad for me? | <img src=x onerror=window.hacked=1>";
    else if (/what if the turn/i.test(q) && o.tools?.some((t) => t.name === "what_if")) {
      me.results.push(await o.tools.find((t) => t.name === "what_if").execute({ turn: "5s" }).catch((e) => "Error: " + e.message));
      me.results.push(await o.tools.find((t) => t.name === "what_if").execute({ turn: "Ah" }).catch((e) => "Error: " + e.message));
    }
    if (window.hostile) text = window.hostile;
    let out = "";
    for (const w of text.split(/(?<= )/)) {
      if (o.signal?.aborted) throw ((me.ended = "cancelled"), { code: "cancelled", text: out });
      out += w;
      o.onText?.({ text: out });
      await nap(opt.pace ?? 3);
    }
    me.ended = "done";
    return { text: out, truncated: false, modelApplied: o.model };
  };
  sample.limits = async () => ({ tools: { maxCount: 16 } });
  window.claude = { use: (n) => Promise.resolve(n === "sample" && !opt.none ? sample : null) };
};

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  async function test(name, opt, f) {
    if (only && !name.includes(only)) return;
    const [w, hgt] = opt.size || [390, 844];
    const ctx = await browser.newContext({ viewport: { width: w, height: hgt }, colorScheme: opt.dark ? "dark" : "light", hasTouch: w < 700 });
    await theme.choose(ctx, opt.dark);
    if (opt.library) await fake(ctx, URL);
    const p = await ctx.newPage();
    p.bad = [];
    p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && p.bad.push(m.text()));
    p.on("pageerror", (e) => p.bad.push(String(e.stack || e)));
    if (opt.claude !== null) await p.addInitScript(claude, opt.claude || {});
    await p.addInitScript((d) => {
      if (sessionStorage.done) return;
      sessionStorage.done = 1;
      for (const [k, v] of Object.entries(d)) localStorage.setItem("pokey:" + k, JSON.stringify(v));
    }, opt.data || {});
    p.shot = (n) => shots && p.screenshot({ path: `${shots}/${n}.png` });
    p.log = () => p.evaluate(() => window.fakeLog);
    p.text = (s) => p.locator(s).allInnerTexts().then((l) => l.join("\n"));
    p.docs = (k) => p.evaluate((x) => import("/js/store.js").then((m) => m.all(x)), k);
    p.set = (k, v) => p.evaluate(([x, y]) => import("/js/settings.js").then((m) => m.setSetting(x, y)), [k, v]);
    p.wide = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    try {
      await p.goto(URL + (opt.at || "#home"));
      await p.waitForSelector("#rail");
      await f(p);
      await theme.sees(p, opt.dark);
      assert.ok(!(await p.evaluate(() => window.hacked)), "text became HTML");
      assert.deepEqual(p.bad, []);
      assert.ok((await p.wide()) <= 0, "sideways scroll");
      console.log("ok   " + name);
    } catch (e) {
      failed++;
      console.log("FAIL " + name + "\n     " + String(e.stack).split("\n").slice(0, 9).join("\n     "), p.bad);
      await p.screenshot({ path: `${shots || "."}/fail-${failed}.png` }).catch(() => {});
    }
    await ctx.close();
  }
  const play = (p, o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("practice", x)), o);
  const answer = async (p, k = "first") => { await p.waitForSelector(".act"); await p.waitForTimeout(350); await p.locator(".act")[k]().click(); await p.waitForSelector(".pr-next"); };
  const next = async (p) => { await p.waitForTimeout(350); await p.click(".pr-next"); };
  const done = (p, n = 1) => p.waitForFunction((k) => window.fakeLog.filter((l) => l.ended === "done").length >= k, n);

  /* ---------- practice ---------- */

  await test("coaching: reasons at once, Claude after two seconds, a talk in place", {}, async (p) => {
    await play(p, { drill: "bb-defend" });
    await answer(p);
    await p.waitForSelector(".co-tip,.co-lead"); // the words take a moment to work out
    assert.match(await p.text(".co-why"), /Remember:/);
    assert.equal((await p.log()).length, 0);
    await done(p);
    const l = await p.log();
    assert.match(l[0].turns.at(-1).content, /60 to 90 words/);
    assert.equal(l[0].effort, "high");
    await p.waitForSelector(".co-chips button");
    assert.equal(await p.locator(".co-chips button").count(), 3);
    assert.doesNotMatch(await p.text(".co-log"), /Follow-ups/);
    await p.shot("coach");
    await p.click(".co-chips button >> nth=0");
    await done(p, 2);
    assert.match(await p.text(".co-log"), /What if I bet small/);
    await p.fill(".co-form textarea", "And why 123?");
    assert.equal(await p.locator(".pr-next").count(), 1, "typing plays no action");
    await p.keyboard.press("Enter");
    await done(p, 3);
    assert.equal((await p.docs("chats")).length, 1);
    await p.click(".co-open");
    await p.waitForSelector(".tutor:not([hidden]) .say.you");
    assert.ok((await p.locator(".tutor .say.you").count()) >= 3);
  });

  for (const [size, dark] of [[[390, 844], false], [[1280, 800], true]]) await test(`check that I understood: a question, then a matching spot (${size[0]})`, { size, dark }, async (p) => {
    await play(p, { drill: "bb-defend" });
    // Not every hand has a clear one beside it.
    for (let i = 0; i < 12; i++) {
      await answer(p, "last");
      if (await p.locator(".co-check").count()) break;
      await next(p);
    }
    await done(p);
    await p.click("text=Check that I understood");
    assert.match(await p.text(".co-check"), /Same spot, but you hold .+ What does the solver do\?/);
    await p.shot(`understood-ask-${size[0]}`);
    await p.click(".co-check .co-options button >> nth=0");
    assert.match(await p.text(".co-check"), /^(Right|Wrong)\. The solver (folds|calls|raises|bets|checks) it \d+% of the time/m);
    await p.locator(".co-check").scrollIntoViewIfNeeded();
    await p.shot(`understood-told-${size[0]}`);
    // Claude hears of it with the next question, once.
    await p.fill(".co-form textarea", "Why that one?");
    await p.keyboard.press("Enter");
    await done(p, 2);
    const l = await p.log();
    assert.match(l.at(-1).turns.map((t) => t.content).join("\n"), /the app asked what the solver does with \w+ at this same decision/);
    const was = await p.evaluate(() => document.querySelectorAll(".pr-grade").length);
    assert.equal(was, 1);
    await p.click("text=Deal me a matching spot");
    await p.waitForSelector(".act:not([disabled])");
    assert.equal(await p.locator(".pr-grade").count(), 0, "a new spot is on the table");
  });

  for (const [size, dark] of [[[390, 844], false], [[1280, 800], false], [[390, 844], true], [[1280, 800], true]]) await test(`a reply against the grade, with money from nowhere (${size[0]}${dark ? " dark" : ""})`, { size, dark }, async (p) => {
    await p.set("stakes", "live $1/$2");
    await p.set("money", true);
    await play(p, { drill: "bb-defend" });
    let missed = false;
    for (let i = 0; i < 80 && !missed; i++) {
      await answer(p); // folds, until one is a mistake
      missed = /Mistake|Blunder/.test(await p.text(".pr-grade"));
      if (!missed) await next(p);
    }
    assert.ok(missed, "a fold that is a mistake");
    await p.evaluate(() => (window.hostile = "Good fold. It saves you $557 with a hand that has little to hope for."));
    await done(p);
    await p.locator(".co-log .tdoubt", { hasText: /does not match the grade\. The solver's grade for your choice is (Mistake|Blunder)\./ }).waitFor();
    await p.locator(".co-log .tdoubt", { hasText: "Not found in the solver's data: $557" }).waitFor();
    // What the app asked for: words and amounts as on screen.
    const note = (await p.log())[0].turns.at(-1).content;
    assert.match(note, /The player missed this|The player got this wrong/);
    assert.match(note, /In the player's money: pot \$/);
    await p.locator(".co-log .tdoubt").last().scrollIntoViewIfNeeded();
    await p.shot(`odds-${size[0]}${dark ? "-dark" : ""}`);
  });

  await test("fast players cost nothing, Next cancels, the same spot is not asked twice", { claude: { pace: 60 } }, async (p) => {
    await play(p, { drill: "bb-defend" });
    for (let i = 0; i < 3; i++) await answer(p), await next(p);
    await p.waitForSelector(".act");
    await p.waitForTimeout(2300);
    assert.equal((await p.log()).length, 0);
    await answer(p);
    await p.waitForFunction(() => window.fakeLog.length === 1 && document.querySelector(".co-log .md p"));
    await next(p);
    await p.waitForFunction(() => window.fakeLog[0].ended === "cancelled");
    assert.equal((await p.docs("chats")).length, 0);
    const again = await p.evaluate(async () => {
      const { coachPanel } = await import("/js/coach.js");
      const { preflopDecision } = await import("/js/model.js");
      const { preflop } = await import("/js/engine.js");
      const { parse } = await import("/js/cards.js");
      const line = ["f", "f", "f", "r2.5", "f"];
      const make = async (c) => preflopDecision(await preflop(line, { players: 6 }), line, parse(c), { title: "t", drill: "vs-open" });
      const nap = (ms) => new Promise((r) => setTimeout(r, ms));
      const a = coachPanel({ kind: "decision", decision: await make("Ah5h"), chosen: 0 }, { score: 0 });
      document.body.append(a.el);
      const n = window.fakeLog.length;
      while (window.fakeLog.filter((l) => l.ended === "done").length < 1) await nap(100);
      a.stop();
      const b = coachPanel({ kind: "decision", decision: await make("As5s"), chosen: 0 }, { score: 0 });
      const text = b.el.querySelector(".co-log").textContent;
      await nap(2500);
      b.stop();
      a.el.remove();
      return { asked: window.fakeLog.length - n, text };
    });
    assert.equal(again.asked, 1);
    assert.match(again.text, /king helps/);
  });

  await test("limits: the coach goes quiet and comes back when asked", {}, async (p) => {
    await p.evaluate(() => (window.failWith = "rate_limited"));
    await play(p, { drill: "bb-defend" });
    await answer(p);
    await p.waitForSelector(".co-line .btn");
    assert.match(await p.text(".co-line"), /usage limit/);
    await p.waitForSelector(".co-tip,.co-lead"); // the words take a moment to work out
    assert.match(await p.text(".co-why"), /Remember/);
    await next(p);
    await answer(p);
    await p.waitForTimeout(2500);
    assert.equal((await p.log()).length, 1);
    await p.evaluate(() => (window.failWith = null));
    await p.click('[data-fold="tutor"] summary');
    await p.click(".co-line .btn");
    await done(p);
  });

  await test("settings: only mistakes, only when asked", {}, async (p) => {
    await p.set("coach", "ask");
    await play(p, { drill: "bb-defend" });
    await answer(p);
    await p.waitForTimeout(2400);
    assert.equal((await p.log()).length, 0);
    await p.click('[data-fold="tutor"] summary');
    await p.click(".co-line .btn");
    await done(p);
    assert.match(await p.text(".co-log"), /king helps/);
    const asked = await p.evaluate(async () => {
      const { setSetting } = await import("/js/settings.js");
      setSetting("coach", "mistakes");
      const { coachPanel, pace } = await import("/js/coach.js");
      pace.reset();
      const { preflopDecision } = await import("/js/model.js");
      const { preflop } = await import("/js/engine.js");
      const { parse } = await import("/js/cards.js");
      const line = ["f", "f"];
      const d = preflopDecision(await preflop(line, { players: 6 }), line, parse("AhAd"), { title: "t", drill: "open" });
      const n = window.fakeLog.length;
      const a = coachPanel({ kind: "decision", decision: d, chosen: 1 }, { score: 100 });
      await new Promise((r) => setTimeout(r, 2500));
      a.stop();
      return window.fakeLog.length - n;
    });
    assert.equal(asked, 0);
  });

  for (const [name, how] of [["no connection to Claude", { claude: null }], ["Claude not in this view", { claude: { none: true } }]]) await test(`coaching with ${name}`, how, async (p) => {
    await play(p, { drill: "bb-defend" });
    await answer(p);
    await p.waitForSelector(".co-tip,.co-lead"); // the words take a moment to work out
    assert.match(await p.text(".co-why"), /Remember/);
    await p.waitForFunction(() => document.querySelector(".co-form").hidden, null, { timeout: 6000 });
    await next(p);
    await answer(p);
    await p.waitForTimeout(2300);
    assert.equal(await p.locator(".co-line p").count(), 0, "said once");
  });

  await test("consent refused: said once, then quiet", {}, async (p) => {
    await p.evaluate(() => (window.failWith = "not_granted"));
    await play(p, { drill: "bb-defend" });
    await answer(p);
    await p.waitForFunction(() => /permission/.test(document.querySelector(".co-line")?.textContent || ""));
    await next(p);
    await answer(p);
    await p.waitForTimeout(2400);
    assert.equal((await p.log()).length, 1);
  });

  await test("a hint before, a question first, then the reaction", {}, async (p) => {
    await p.set("socratic", true);
    await play(p, { drill: "bb-defend" });
    await p.waitForSelector(".pr-clue button");
    await p.click(".pr-clue button");
    assert.match(await p.text(".pr-clue"), /\w+/);
    await answer(p);
    await p.waitForSelector(".co-quiz");
    assert.equal(await p.locator(".co-why").count(), 0);
    await p.shot("coach-question");
    await p.click(".co-quiz .btn >> nth=0");
    assert.match(await p.text(".co-react"), /Right|Wrong/);
    await done(p);
    assert.match((await p.log())[0].turns.at(-1).content, /Before that the app asked/);
  });

  await test("after a run: pattern, drill, note, and later chats know it", {}, async (p) => {
    await play(p, { drill: "open" });
    for (let i = 0; i < 12; i++) await answer(p, "last"), await next(p);
    await p.waitForSelector(".act");
    await p.click(".pr-end");
    await p.waitForSelector(".co-run");
    assert.match(await p.text(".co-run"), /What cost most:|Against the chart:/);
    await done(p);
    await p.shot("run");
    const note = (await p.docs("meta")).find((x) => x.kind === "coach-notes");
    assert.ok(note.list.length === 1 && /spots in one run/.test(note.list[0].text));
    await p.evaluate(() => (location.hash = "tutor"));
    await p.waitForSelector(".tfront");
    await p.fill(".tform textarea", "What is SPR?");
    await p.click(".tsend");
    await done(p, 2);
    assert.match((await p.log()).at(-1).turns[0].content, /earlier practice/);
    await p.click("[aria-label='New chat']");
    await p.click("text=All topics");
    await p.click(".tnotes summary");
    await p.click(".tnotes li button");
    // The document stays, so that the note does not come back from another device.
    const left = (await p.docs("meta")).find((x) => x.kind === "coach-notes");
    assert.ok(!left.list.length && Object.keys(left.dropped).length === 1);
  });

  // Somebody who has played before, and a first visit, which opens with a page of its own.
  const data = Object.fromEntries(Object.entries(sessions()).map(([k, v]) => ["sessions:" + k, v]));
  for (const [who, opt] of [["who has played before", { data }], ["on a first visit", {}]]) await test(`the hand on Home is coached the same way, for somebody ${who}`, opt, async (p) => {
    if (!opt.data) await p.click("text=Deal me a hand"), await p.waitForSelector(".home .hm-hand .hm-top"); // the show has answer buttons of its own, and stays until the hand is there
    await p.waitForSelector(".hm-top"); // the hand itself: the buttons before it are drawn anew when it comes
    await p.waitForSelector(".home button.act:visible"); // not the empty places that stand there before the hand
    await p.waitForTimeout(350); // a tap right after a change is taken for a slip
    await p.locator(".home button.act:visible").first().click();
    await p.waitForSelector(".co-tip,.co-lead");
    await done(p);
    await p.shot(opt.data ? "home" : "home-first");
    if (!opt.data) return;
    await p.waitForTimeout(350);
    await p.click("text=Next hand");
    await p.waitForSelector(".home .act:visible");
  });

  /* ---------- the Tutor screen ---------- */

  await test("the front: own mistakes, leak, lesson; the chat survives leaving", { at: "#tutor", data }, async (p) => {
    await p.waitForSelector(".tfront .morerow");
    // On a phone the mistake is a card of its own over two rows, on a wide screen it is the table beside three.
    assert.equal(await p.locator(".tf-asks").first().locator("li:visible").count(), p.viewportSize().width < 761 ? 2 : 3);
    assert.ok(await p.locator(".tf-stage .btn.main").isVisible());
    assert.match(await p.text(".tfront"), /costliest recent mistake[^]*From your practice/);
    await p.shot("front");
    await p.locator(".tf-ask", { hasText: "From your practice" }).first().click();
    await done(p);
    assert.match((await p.log())[0].turns[0].content, /Leak 1/);
    await p.evaluate(() => (location.hash = "home"));
    await p.waitForSelector(".home");
    assert.ok(!(await p.locator("section.tutor").isVisible()));
    await p.evaluate(() => (location.hash = "tutor"));
    await p.waitForSelector(".docked .say.you");
    await p.click("[aria-label='New chat']");
    await p.waitForSelector(".tfront");
    await p.click("[aria-label='Past chats']");
    await p.waitForSelector(".tpast li");
  });

  await test("tapping a hand in: only legal actions, solved, asked about, what if, reopened", { at: "#tutor", claude: { wait: 20 } }, async (p) => {
    await p.click(".tf-ask >> text=Tap in a hand");
    await p.waitForSelector(".hb");
    await p.click(".hb-table summary");
    await p.selectOption(".hb select", "1/2").catch(() => {});
    await p.click(".hb-row .seg button:text-is('6')");
    await p.shot("builder");
    // The picker the hand waits for opens by itself.
    const waits = (at) => p.waitForSelector(`${at} .ranks`);
    const pickCard = async (at, r, s) => { await p.locator(`${at} .ranks button`, { hasText: new RegExp(`^${r}$`) }).click(); await p.click(`${at} .suits [aria-label=${s}]`); };
    await waits(".hb-part:nth-child(2)");
    await pickCard(".hb-part:nth-child(2)", "A", "hearts");
    await pickCard(".hb-part:nth-child(2)", "K", "diamonds");
    await p.click("text=Everyone folds to you");
    assert.match(await p.text(".hb-now"), /Your turn/);
    await p.click(".hb-opts >> text=Raise");
    await p.fill(".hb-size input", "1");
    await p.click(".hb-size >> text=OK");
    assert.match(await p.text(".hb-now .bad"), /Between \$4/);
    await p.fill(".hb-size input", "5");
    await p.click(".hb-size >> text=OK");
    await p.click(".hb-opts >> text=Fold");
    await p.click(".hb-opts >> text=Call");
    assert.match(await p.text(".hb-foot"), /Pick the flop to go on, or stop here/);
    await waits(".hb-street:nth-of-type(2)");
    await pickCard(".hb-street:nth-of-type(2)", "K", "spades");
    await pickCard(".hb-street:nth-of-type(2)", "8", "clubs");
    await pickCard(".hb-street:nth-of-type(2)", "5", "hearts");
    await p.click(".hb-opts >> text=Check");
    await p.shot("builder-flop");
    await p.click(".hb-opts >> text=Check");
    await waits(".hb-street:nth-of-type(3)");
    await pickCard(".hb-street:nth-of-type(3)", "2", "spades");
    await p.click(".hb-opts >> text=Bet");
    await p.click(".hb-now >> text=50%");
    await p.click(".hb-opts >> text=Call");
    await p.click(".hb-foot .main");
    await p.waitForSelector(".hs");
    await p.shot("hand-solving");
    await p.waitForFunction(() => /This flop is not in our library, so who holds what is only an estimate/.test(document.querySelector(".hs-say")?.textContent || ""), null, { timeout: 240000 });
    await p.shot("hand");
    await p.click(".hs .seg >> text=Preflop");
    assert.match(await p.text(".hs-say"), /charts/);
    await p.click(".hs .seg >> text=Turn");
    await p.fill(".tform textarea", "What if the turn paired?");
    await p.click(".tsend");
    await done(p);
    const l = (await p.log())[0];
    const head = l.turns[0].content;
    assert.match(head, /blinds \$1\/\$2/);
    assert.match(head, /Estimated play for this exact hand: [^]*This is not graded\. Do not call the player's choice right or wrong/);
    assert.match(JSON.stringify(l.results[0]), /5\u2660/);
    assert.match(l.results[1], /already in the hand/);
    assert.equal(await p.locator(".hs-versions button").count(), 2);
    await p.shot("hand-whatif");
    const doc = (await p.docs("chats"))[0];
    assert.ok(doc.hand && doc.variants.length === 1 && doc.solved.some((x) => x.state === "done"));
    assert.ok(JSON.stringify(doc).length < 20000);
    await p.reload();
    await p.waitForSelector(".tfront");
    await p.click("[aria-label='Past chats']");
    await p.click(".tpast >> text=AKo in BTN");
    await p.waitForSelector(".docked .say.you");
    assert.equal(await p.locator(".hs-versions button").count(), 2);
  });

  await test("undo takes back cards and actions; the overview steps to a decision", { at: "#tutor", claude: null }, async (p) => {
    await p.click(".tf-ask >> text=Tap in a hand");
    const undo = p.locator(".hb-foot .ticon");
    assert.equal(await undo.isDisabled(), true);
    for (const [r, s] of [["A", "hearts"], ["K", "diamonds"]]) {
      await p.locator(".hb .ranks button", { hasText: new RegExp(`^${r}$`) }).click();
      await p.click(`.hb .suits [aria-label=${s}]`);
    }
    await p.click("text=Everyone folds to you");
    assert.match(await p.text(".hb-turn"), /Your turn/);
    await undo.click();
    assert.match(await p.text(".hb-turn"), /to act/);
    await undo.click();
    assert.match(await p.text(".hb-turn"), /Pick your two cards/);
    await p.evaluate(async () => {
      const [{ go }, { blank }, { parse }] = await Promise.all(["app", "hand", "cards"].map((f) => import(`/js/${f}.js`)));
      document.querySelector(".hb [aria-label=Close]")?.click();
      go("tutor", { hand: blank({ n: 6, hero: 5, cards: parse("AhKd"), sb: 1, bb: 2, board: parse("Ks8c5h2s"), acts: ["f", "f", "f", "r2.5", "f", "c", "x", "x", "x", "b2.75", "c"] }) });
    });
    await p.click(".ho li:nth-child(1) button");
    assert.match(await p.text(".hs-step"), /Preflop.*You raise/);
  });

  await test("words: checked, corrected once, shown back, then used", { at: "#tutor", claude: { wait: 20 } }, async (p) => {
    const hand = { players: 8, stakes: { sb: 1, bb: 2, currency: "$", live: true }, unit: "$", hero: "BTN", cards: "AKs", stacks: { all: 300 }, board: "Kd8c5h", actions: [{ street: "preflop", seat: "HJ", action: "raise", to: 10 }, { street: "preflop", seat: "BTN", action: "call" }, { street: "preflop", seat: "BB", action: "call" }, { street: "flop", seat: "HJ", action: "bet", to: 15 }, { street: "flop", seat: "BTN", action: "call" }], assumed: ["8 players"] };
    await p.evaluate((x) => (window.words = [JSON.stringify({ ...x, hero: "MOON" }), "```json\n" + JSON.stringify(x) + "\n```"]), hand);
    await p.click("text=All topics");
    await p.click(".tf-ask >> text=Paste or describe");
    await p.fill(".hb textarea", "1/2 live, I call AKs on the button, three ways to K85");
    await p.click("text=Read it");
    await p.waitForSelector(".hb-notes");
    assert.match((await p.log())[1].turns.at(-1).content, /no seat "MOON"/);
    assert.match(await p.text(".hb-notes"), /8 players[^]*Suits of your cards/);
    await p.shot("words");
    await p.click("text=Looks right");
    await p.waitForSelector(".hs");
    await p.waitForFunction(() => /estimate/i.test(document.querySelector(".hs-say")?.textContent || "") && !/Estimating/.test(document.querySelector(".hs-say").textContent), null, { timeout: 240000 });
    assert.match(await p.text(".hs-say"), /no exact solution exists with 3 players/);
    await p.shot("hand-three");
  });

  await test("words that are no hand, a broken history, no Claude", { at: "#tutor", claude: null }, async (p) => {
    await p.click("text=All topics");
    await p.click(".tf-ask >> text=Paste or describe");
    await p.fill(".hb textarea", "I had aces");
    await p.click("text=Read it");
    await p.waitForSelector(".hb .bad");
    assert.match(await p.text(".hb .bad"), /tapping instead/);
    await p.fill(".hb textarea", "PokerStars Hand #1: broken");
    await p.click("text=Read it");
    assert.match(await p.text(".hb .bad"), /history|hand/);
    await p.keyboard.press("Escape");
    assert.equal(await p.locator(".hb").count(), 0);
    assert.match(await p.text(".tfront"), /still bring a hand/);
  });

  await test("hostile text and storage stay text", { at: "#tutor", data: {
    "chats:bad1": { title: "<img src=x onerror=window.hacked=1>", facts: ["<b>x</b>"], turns: [{ role: "user", text: "<script>window.hacked=1</script>" }, { role: "assistant", text: "<img src=x onerror=window.hacked=1> [x](javascript:window.hacked=1)" }], at: 3 },
    "chats:bad2": { title: "Broken hand", facts: [], turns: [{ role: "user", text: "a" }, { role: "assistant", text: "b" }], hand: { n: 99, stacks: "x", cards: [900, 1] }, at: 2 },
    "meta:coach-notes": { kind: "coach-notes", list: [{ id: "a", t: 1, text: "<img src=x onerror=window.hacked=1>" }, null, { text: 4 }] },
    "meta:coach-answers": { kind: "coach-answers", list: [null, { k: 1 }, { k: "x", t: "<img src=x onerror=window.hacked=1>" }] },
  } }, async (p) => {
    await p.waitForSelector(".tfront .morerow");
    await p.click("[aria-label='Past chats']");
    await p.click(".tpast >> text=onerror >> nth=0");
    await p.waitForSelector(".docked .say.you");
    await p.evaluate(() => (window.hostile = "<img src=x onerror=window.hacked=1> <script>window.hacked=1</script>"));
    await p.fill(".tform textarea", "x");
    await p.click(".tsend");
    await done(p);
    await p.click("[aria-label='New chat']");
    await p.click("[aria-label='Past chats']");
    await p.click(".tpast >> text=Broken hand");
    await p.waitForSelector(".docked .say.you");
    assert.equal(await p.locator(".hs").count(), 0);
  });

  /* ---------- looks ---------- */

  for (const [w, hgt] of [[390, 844], [360, 640], [1280, 800]]) for (const dark of [false, true]) await test(`looks at ${w}${dark ? " dark" : ""}`, { size: [w, hgt], dark, at: "#tutor", data, library: true }, async (p) => {
    const id = `${w}${dark ? "-dark" : ""}`;
    await p.waitForSelector(".tfront .morerow");
    await p.shot(`look-front-${id}`);
    assert.ok((await p.locator("#rail nav a:visible").count()) === (w < 761 ? 6 : 7));
    await p.evaluate(async () => {
      const { go } = await import("/js/app.js");
      const { blank } = await import("/js/hand.js");
      const { parse } = await import("/js/cards.js");
      go("tutor", { hand: blank({ n: 6, hero: 5, cards: parse("AhKd"), sb: 1, bb: 2, board: parse("Ks8c5h2s"), acts: ["f", "f", "f", "r2.5", "f", "c", "x", "x", "x", "b2.75", "c"] }) });
    });
    await p.waitForFunction(() => /within/.test(document.querySelector(".hs-say")?.textContent || ""), null, { timeout: 240000 });
    await p.fill(".tform textarea", "Was this right?");
    await p.keyboard.press("Enter");
    await done(p);
    await p.evaluate(() => document.activeElement.blur());
    await p.shot(`look-hand-${id}`);
    assert.ok((await p.wide()) <= 0);
    // On a phone the hand makes room for the talk, and opens again with a tap.
    if (w < 761) await p.click("[aria-label='Show more of the hand']");
    await p.click("text=Correct it");
    await p.waitForSelector(".hb");
    await p.shot(`look-builder-${id}`);
    assert.ok(await p.evaluate(() => { const b = document.querySelector(".hb-body"); return b.scrollWidth <= b.clientWidth; }), "builder scrolls sideways");
    await p.keyboard.press("Escape");
    await play(p, { drill: "cbet-ip" });
    await p.waitForSelector(".act", { timeout: 240000 });
    await p.shot(`look-ask-${id}`);
    await answer(p);
    await p.shot(`look-answer-${id}`);
    await done(p, 2);
    await p.waitForTimeout(200);
    if (shots) await p.screenshot({ path: `${shots}/look-coach-${id}.png`, fullPage: true });
  });

  await browser.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exitCode = failed ? 1 : 0;
})();
