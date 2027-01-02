// Progress and Learn in a real browser.
//   node trainer/dev.mjs 8123 &   then
//   NODE_PATH=<folder with playwright>/node_modules APP=http://localhost:8123/ node trainer/test/progress/screen.test.cjs [folder for screenshots]
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const made = require("./made-up.cjs");
const APP = process.env.APP || "http://localhost:8123/";
const only = process.env.ONLY;
const shots = process.argv[2];

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  async function open(hash, { size = [1280, 800], dark, hands = 0, sessions, meta = {}, settings } = {}) {
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, colorScheme: dark ? "dark" : "light", hasTouch: size[0] < 700, reducedMotion: "reduce" });
    await ctx.addInitScript(() => (globalThis.pokeyLate = "on")); // its turns and rivers are looked at with their grades, also while trust.js holds those back
    const p = await ctx.newPage();
    p.setDefaultTimeout(30000);
    p.bad = [];
    p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && p.bad.push(m.text()));
    p.on("pageerror", (e) => p.bad.push(String(e.stack || e)));
    await p.addInitScript(([s, m]) => {
      if (sessionStorage.done) return;
      sessionStorage.done = 1;
      for (const [k, v] of Object.entries(s)) localStorage.setItem("pokey:sessions:" + k, JSON.stringify(v));
      for (const [k, v] of Object.entries(m)) localStorage.setItem("pokey:meta:" + k, JSON.stringify({ at: Date.now(), ...v }));
    }, [sessions || (hands ? made(hands) : {}), { ...(settings && { settings }), ...meta }]);
    await p.goto(APP + "#" + hash);
    p.fits = async (what) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sideways scroll: ${what}`);
    p.shot = (n) => shots && p.screenshot({ path: `${shots}/${n}.png` });
    p.end = async () => (assert.deepEqual(p.bad, []), ctx.close());
    return p;
  }
  async function test(name, run) {
    if (only && !name.includes(only)) return;
    try {
      await run();
      console.log("ok   " + name);
    } catch (e) {
      failed++;
      console.log("FAIL " + name + "\n" + e.stack);
    }
  }

  const numbers = async (p, tab = "By situation") => {
    if ((await p.locator(".morerow", { hasText: "All the numbers" }).getAttribute("aria-expanded")) === "false") await p.click("text=All the numbers");
    await p.locator(".pg-tabs button", { hasText: tab }).click();
  };
  // A focus on opening the pot: so many wrong folds before it, practice since, and perhaps a re-test.
  const worked = (test) => {
    const D = 864e5;
    const from = (ago, l) => l.map((o, i) => ({ t: Date.now() - ago * D + i * 1000, k: "pf|f f f", d: "open", s: 0, c: [48, 45], b: [], p: "BTN", a: o ? 1 : 0, acts: ["f", "r2.5"], f: [1, 99], e: null, hd: 1, g: o ? "best" : "blunder", l: null, pot: 1.5, n: "BTN, first to act" }));
    const all = (n, bad) => Array.from({ length: n }, (_, i) => i % 10 >= bad);
    const s = { old: { start: Date.now() - 40 * D, drill: "mixed", mode: "endless", hands: from(40, all(60, 6)) }, since: { start: Date.now() - 20 * D, drill: "mixed", mode: "endless", hands: from(20, all(30, 3)) } };
    if (test) s.test = { start: Date.now() - 2 * D, drill: "retest", mode: "retest", focus: "pre-open-fold", since: Date.now() - 30 * D, hands: from(2, all(20, 0)) };
    return { sessions: s, meta: { plan: { kind: "plan", plan: { topic: "opening", title: "Opening", why: "A test.", made: Date.now() - D, base: null, steps: [{ id: "drill", kind: "drill", drill: "open", text: "Play", goal: 20, go: ["practice", { drill: "open" }] }], ticked: {}, past: [], focuses: [{ id: "pre-open-fold", title: "Folding too much when nobody has opened", at: Date.now() - 30 * D }] } } } };
  };
  await test("progress: your reasons, with the hands that prove it", async () => {
    // Right plays only, so no weakness in the plays: 6 of 14 for a reason that does not hold, all of one kind.
    const hands = Array.from({ length: 14 }, (_, i) => ({ t: Date.now() - 864e5 + i * 6e4, k: `btn-bb-x|0.${i}`, d: "cbet-ip", s: 1, c: [48 - i, 20], b: [1, 6, 11], p: "BTN", a: 1, acts: ["x", "b3"], f: [10, 90], e: [1, 2], g: "best", l: 0, pot: 6, n: "Raised pot", off: 5e-4,
      why: { r: [i < 8 ? { i: "worse-call", v: "main" } : { i: "protect", v: "wrong", x: "dead", s: "The hands that fold had almost no chance to catch up." }], v: i < 8 ? "main" : "wrong" } }));
    for (const size of [[1280, 800], [390, 844]]) {
      const p = await open("progress", { size, sessions: { r: { start: Date.now() - 864e5, drill: "mixed", mode: "endless", hands } } });
      const row = p.locator(".morerow", { hasText: "Your reasons" });
      await row.waitFor();
      assert.match(await row.innerText(), /to protect/);
      await row.click();
      const text = await p.innerText("#pg-why");
      assert.match(text, /Of 14 right plays, 6 came from a reason that does not hold/);
      assert.match(text, /6 of the last 6 times/);
      await p.locator("#pg-why summary").click();
      assert.match(await p.innerText("#pg-why"), /almost no chance to catch up/);
      assert.equal(await p.locator("#pg-why .pg-eg").count(), 3);
      await p.waitForFunction(() => /not a play but a reason/.test(document.querySelector(".pg-pieces")?.textContent || ""));
      await p.fits("the reasons");
      await p.locator("#pg-why").scrollIntoViewIfNeeded();
      if (shots) await p.locator("#pg-why").screenshot({ path: `${shots}/reasons-${size[0]}.png` });
      await p.end();
    }
    const p = await open("progress", { size: [390, 844], hands: 60 });
    await p.locator(".morerow", { hasText: "Your reasons" }).click();
    if (shots) await p.locator("#pg-why").screenshot({ path: `${shots}/reasons-none.png` });
    await p.click("#pg-why .btn");
    await p.waitForFunction(() => import("/js/settings.js").then((m) => m.settings().thinkFirst === true));
    await p.end();
  });
  await test("progress: a weakness that went shows before, now and how sure", async () => {
    for (const size of [[1280, 800], [390, 844]]) {
      const p = await open("progress", { size, ...worked(true) });
      await p.locator(".gt-better").waitFor({ state: "attached" });
      await p.locator(".morerow", { hasText: "Is the work paying off?" }).click();
      await p.waitForSelector(".gt-better");
      const text = await p.locator(".gt").innerText();
      assert.match(text, /36 of 60/);
      assert.match(text, /0 of 20/);
      assert.match(text, /by more than luck explains/);
      assert.doesNotMatch(text, /bb each/, "before the flop there is no price to quote");
      assert.ok((await p.locator(".gt-row").first().boundingBox()).width > 300, "a row has room");
      await p.fits("the work section");
      await p.shot(`work-${size[0]}`);
      await p.end();
    }
  });
  await test("progress: older answers that do not count any more are told once, and stay stored", async () => {
    const at = Date.now() - 864e5;
    const old = (i, o) => ({ t: at + i, k: "x|1", d: "turn-barrel", s: 2, c: [48, 45], b: [44, 25, 12, 0], p: "BTN", a: 1, acts: ["x", "b5"], f: [97, 3], e: [5, 4.8], g: "inaccuracy", l: 0.2, pot: 10, n: "BTN vs BB, raised pot", ...o });
    const good = Array.from({ length: 30 }, (_, i) => old(10 + i, { a: 0, g: "best", l: 0 }));
    const sessions = { old: { start: at, drill: "turn-barrel", mode: "endless", hands: [...good, old(1), old(2), old(3, { l: 0.5, g: "mistake" }), old(4, { off: 0.0005, l: 0.5, g: "mistake" })] } };
    for (const [size, dark] of [[[1280, 800], false], [[390, 844], true]]) {
      const p = await open("progress", { size, dark, sessions });
      const note = p.locator(".pg-regraded").first(); // turns told in the second line, for another reason
      await note.waitFor();
      assert.match(await note.innerText(), /^2 older answers no longer count as wrong\.$/, "one line, and why is a tap away");
      await note.locator("summary").click();
      assert.match(await note.innerText(), /Nothing was deleted\.$/);
      await p.fits("the note");
      await p.shot(`regraded-${size[0]}`);
      await p.evaluate(async () => (await import("./js/app.js")).go("home"));
      await p.waitForFunction(() => !document.querySelector(".prog"));
      await p.evaluate(async () => (await import("./js/app.js")).go("progress"));
      await p.waitForSelector(".find");
      assert.equal(await note.count(), 0, "once is enough");
      assert.equal(await p.evaluate(async () => (await import("./js/store.js")).get("sessions", "old").hands.filter((x) => x.g !== "best").length), 4, "nothing is deleted");
      await p.end();
    }
  });
  await test("progress: a re-test that is ready is dealt without hints, and one broken off stays on offer", async () => {
    const p = await open("progress", { size: [390, 844], ...worked(false) });
    await p.locator(".gt-ready button").click();
    for (let i = 0; i < 3; i++) {
      await p.waitForSelector(".pr-dock .acts button");
      assert.equal(await p.locator("text=Give me a hint").count(), 0);
      await p.waitForTimeout(400); // the second half of a double tap does nothing
      await p.locator(".pr-dock .acts button").first().click();
      await p.waitForSelector(".pr-next");
      assert.equal(await p.locator("text=Similar spot").count(), 0);
      if (i < 2) await p.waitForTimeout(400), await p.click(".pr-next");
    }
    await p.click(".pr-end");
    assert.match(await p.locator(".gt-end").innerText(), /stays on offer/);
    await p.fits("the summary of a re-test");
    await p.locator(".pr-dock .main").click();
    await p.waitForSelector(".gt-ready");
    await p.end();
  });
  await test("progress: verdict, map, drill from the map, review", async () => {
    const p = await open("progress", { hands: 700 });
    await p.waitForSelector(".pg-lead h2");
    // Both in one look: the page is drawn anew when the drills and the measured lists arrive, and until its size is known, before the next paint, a new chart is empty.
    await p.waitForSelector(".chart .line.easy ~ .line.hard");
    assert.equal(await p.locator(".sk, .miss, .pg-map").count(), 0, "maps and tables wait behind All the numbers");
    await numbers(p);
    assert.equal(await p.locator(".sk-row").count() > 2, true);
    assert.ok(await p.locator(".sk-few").count(), "thin squares say how many hands they have, not a figure");
    await p.locator(".sk-row button.sk-cell.early, .sk-row button.sk-cell.fair").first().click();
    await p.waitForSelector(".sk-detail h3");
    assert.match(await p.locator(".sk-say").innerText(), /bb lost per 100/);
    assert.match(await p.locator(".sk-thin").innerText(), /Not enough spots yet: .*pot/);
    await numbers(p, "Missed hands");
    await p.locator(".pg-filters select").first().selectOption({ index: 1 });
    await p.locator(".missrow").first().click();
    await p.waitForSelector(".missmore .mix");
    await p.shot("progress-review");
    await p.end();
  });
  // Heads-up calls that are fine, and the same calls with three players in that are not. On the river: with three players that is the street that is graded.
  const RIVERS = +/RIVERS = (\d+)/.exec(require("node:fs").readFileSync(require("node:path").join(__dirname, "../../web/js/model.js"), "utf8"))[1]; // stamped on answers of today
  const crowd = (n) => ({ crowd: { start: Date.now() - 36e5, drill: "mixed", mode: "endless", at: 1, hands: Array.from({ length: n }, (_, i) => {
    const many = i % 3 === 0;
    const bad = many ? i % 2 : i % 10 === 1;
    return { t: Date.now() - 36e5 + i * 1000, k: many ? "mw|btn-sb-bb-Kd8c5h|2.0.0.1" : "btn-bb-Kd8c5h|0.1.2s.0.3c.0", d: many ? "mw-late" : "river-call", s: 3, c: [21, 16], b: [46, 24, 1, 0, 33], p: "BB", a: bad ? 1 : 0, acts: ["f", "c", "r9"], f: [95, 5, 0], e: [0, -1, -3], g: bad ? "blunder" : "best", l: bad ? 1 : 0, pot: 8, ...(many && { rv: RIVERS }), n: many ? "BTN raises, both blinds call" : "BB vs BTN, raised pot" };
  }) } });
  for (const size of [[1280, 800], [390, 844]]) await test(`progress: three or more players are a subject of their own, ${size[0]}`, async () => {
    const p = await open("progress", { size, sessions: crowd(99) });
    assert.match(await p.locator(".pg-crowd").innerText(), /Calling too much/);
    await p.locator(".pg-crowd").click();
    await p.waitForSelector(".cw-find");
    assert.match(await p.locator(".cw-grid").innerText(), /Three players[\s\S]*33 spots/);
    assert.match(await p.locator(".cw-find").innerText(), /heads-up/i);
    await p.fits("by players");
    await p.getByRole("button", { name: /^Practise: Multiway (turns|rivers)/ }).first().click();
    await p.waitForFunction(() => location.hash.startsWith("#practice"));
    await p.end();
  });
  await test("progress: too few spots with several players are called too few", async () => {
    const p = await open("progress", { sessions: crowd(30) });
    assert.match(await p.locator(".pg-crowd").innerText(), /Only 10 spots .* too few/);
    await p.end();
  });
  await test("home: a proven lesson comes back once, as four questions", async () => {
    const old = Date.now() - 30 * 864e5;
    const p = await open("home", { hands: 200, settings: { game: "live12" }, meta: { check: { skipped: true, when: 1 }, lessons: { done: { cbet: 1, odds: 1 }, mastery: { cbet: { at: old, right: 7, of: 8 }, odds: { at: old + 9e7, right: 8, of: 8 } } } } });
    // Home shows only the first entry of the list, so the check is opened from the list itself.
    const recall = (open) => p.evaluate((o) => import("/js/next.js").then((m) => m.nextUp()).then(({ list }) => ((x) => (o && x?.open(), x?.title || null))(list.find((x) => x.id === "recall"))), open);
    assert.match(await recall(true), /Still know it/);
    for (let i = 0; i < 4; i++) {
      await p.locator(".acts .act, .answers .btn").first().click();
      await p.waitForSelector(".said");
      await p.locator(".ln-dock .main").click();
    }
    await p.waitForSelector(".proof-end");
    const { mastery } = await p.evaluate(() => JSON.parse(localStorage.getItem("pokey:meta:lessons")));
    assert.ok(mastery.cbet.seen && mastery.cbet.at === old && mastery.cbet.right === 7, "the proof stays");
    assert.equal(mastery.odds.seen, undefined);
    await p.goto(APP + "#home");
    await p.waitForSelector(".hm-doors");
    await p.waitForTimeout(600);
    assert.equal(await recall(false), null, "one a day");
    await p.end();
  });
  await test("progress: practise from the map", async () => {
    const p = await open("progress", { hands: 700 });
    await numbers(p);
    await p.locator("button.sk-cell:not(.none)").first().click(); // hard hands have a score of their own, so fewer fill a cell
    await p.locator(".sk-do .main").click();
    await p.waitForFunction(() => location.hash.startsWith("#practice"));
    await p.end();
  });
  await test("progress: with few hands it says so", async () => {
    const p = await open("progress", { hands: 12 });
    await p.waitForSelector(".pg-lead");
    await p.waitForSelector(".pg-leak h2"); // the focus card says "Looking at your results" until the plan is in
    assert.match(await p.locator(".pg-leak").innerText(), /Too few answers to name a leak[^]*too few to show a habit/);
    assert.equal(await p.locator(".tl").count(), 0, "nothing is named");
    assert.equal(await p.locator(".chart .line").count(), 0);
    await p.end();
  });
  // A first visit by its answers, but with a week's plan from before: next.js makes no plan then, and still knows the focus.
  await test("a stored plan and hardly any answers: every screen that shows the focus opens", async () => {
    const plan = { topic: "opening", title: "Opening the pot", why: "Kept from before.", made: Date.now() - 864e5, base: null, answers: 0, ticked: {}, past: [], note: "", steps: [{ id: "drill", kind: "drill", drill: "open", text: "Play", goal: 20, min: 10, go: ["practice", { drill: "open" }] }] };
    const p = await open("progress", { hands: 3, sessions: { few: { start: Date.now() - 1e6, drill: "open", mode: "drill", hands: Object.values(made(12))[0].hands.slice(0, 3) } }, meta: { plan: { kind: "plan", plan } } });
    await p.waitForSelector(".pg-leak h2");
    assert.match(await p.locator(".pg-focus").textContent(), /Kept from before/);
    for (const [at, see] of [["home", ".hm-lead, .ld-play"], ["practice", ".pr-day"], ["learn", "main h1, main h2"], ["tutor", ".tf-side"]]) await p.evaluate((x) => (location.hash = x), at), await p.waitForSelector(see);
    await p.click("text=All topics");
    await p.waitForSelector(".tm-steps li");
    await p.end();
  });
  // The first screen of a phone says how it goes, what goes wrong with a hand of one's own, and what to do, above the bar at the bottom.
  const rivers = { rivers: { start: Date.now() - 36e5, drill: "mixed", mode: "endless", at: 1, hands: Array.from({ length: 330 }, (_, i) => {
    const s = i % 3 ? 2 : 3; // folding turns now and then, rivers half the time
    const bad = s === 3 ? i % 2 : i % 6 === 1;
    return { t: Date.now() - 36e5 + i * 1000, k: "btn-bb-Kd8c5h|0.1.2s.0", off: 5e-4, d: s === 3 ? "river-call" : "turn-defence", s, c: [44, 16], b: [46, 24, 13, 0, ...(s === 3 ? [5] : [])], p: "BB", a: bad ? 0 : 1, acts: ["f", "c", "r30"], f: [2, 95, 3], e: [0, 3, 1], g: bad ? "blunder" : "best", l: bad ? 3 : 0, pot: 18, n: "BB vs BTN, raised pot" };
  }) } };
  for (const [size, dark] of [[[390, 844], false], [[390, 844], true], [[1280, 800], false]]) await test(`progress: the first screen answers three questions, ${size[0]}${dark ? " dark" : ""}`, async () => {
    const p = await open("progress", { size, dark, sessions: rivers, settings: { theme: dark ? "dark" : "light" } });
    await p.waitForSelector(".pg-leak .btn.main");
    const text = await p.locator(".pg-leak").innerText();
    assert.match(text, /Your one proven leak\s+Folding too much to bets/);
    assert.match(text, /You let go of hands (on the river )?that are good enough to call/);
    assert.match(text, /You folded\. Solver calls\./);
    assert.doesNotMatch(text, /\d%/);
    assert.equal(await p.locator(".pg-leak .btn:visible").count(), 1, "one button");
    assert.equal(await p.locator(".pg-leak .btn.main").innerText(), "Work on exactly this");
    assert.equal(await p.locator(".tl-hand:visible").count(), 1, "one hand");
    const y = await p.evaluate(() => { const b = document.querySelector(".pg-leak .btn.main").getBoundingClientRect(); const x = b.left + b.width / 2; return { bottom: b.bottom, clear: document.elementFromPoint(x, b.bottom - 3)?.closest(".btn.main") !== null, scroll: scrollY }; });
    assert.ok(y.clear && y.scroll === 0 && y.bottom < size[1], JSON.stringify(y));
    await p.shot(`first-${size[0]}${dark ? "-dark" : ""}`);
    await p.locator(".pg-ways summary").click();
    assert.match(await p.locator(".pg-ways").innerText(), /Do this instead: /);
    await p.locator(".pg-ways button", { hasText: "Play that hand again" }).waitFor();
    await p.fits("the first screen");
    await p.end();
  });
  for (const size of [[1280, 800], [390, 844], [360, 740]]) await test(`progress: the biggest of three leaks with one hand and one button, the others a tap away, ${size[0]}`, async () => {
    const p = await open("progress", { size, sessions: require("./three-habits.cjs")() });
    await p.waitForSelector(".pg-leak .btn.main");
    const title = () => p.locator(".pg-leak h2").innerText();
    const tag = () => p.locator(".pg-tag").innerText();
    assert.equal(await tag(), "Your biggest proven leak");
    await p.shot(`leaks-${size[0]}`);
    const at = await p.evaluate(() => { const b = document.querySelector(".pg-leak .btn.main").getBoundingClientRect(); return { bottom: b.bottom, clear: document.elementFromPoint(b.left + b.width / 2, b.bottom - 3)?.closest(".btn.main") !== null, all: document.documentElement.scrollHeight }; });
    assert.ok(at.clear, "the button is on the first screen: " + JSON.stringify(at));
    if (size[0] < 700) assert.ok(at.all < 1400, "short on a phone: " + at.all);
    await p.waitForTimeout(1500); // drawn again as the drills and the measured lists come
    const seen = new Set([await title()]);
    for (let i = 0; i < 2; i++) {
      assert.equal(await p.locator(".tl-head").count(), 2, "the two others");
      const next = await p.locator(".tl-head").nth(i).innerText();
      await p.locator(".tl-head").nth(i).click();
      assert.equal(await title(), next);
      assert.equal(await tag(), "Another proven leak");
      seen.add(next);
      await p.waitForSelector(".pg-leak .btn.main");
      assert.equal(await p.locator(".tl-hand:visible").count(), 1);
      assert.doesNotMatch(await p.locator(".pg-leak").innerText(), /\d%|undefined|NaN/);
      await p.fits(`leak ${i + 2}`);
    }
    assert.equal(seen.size, 3, [...seen].join());
    if (!/nobody has opened/.test(await title())) await p.locator(".tl-head", { hasText: "nobody has opened" }).click(); // these hands are real ones, so they can be opened again
    const was = await title();
    await p.locator(".tl-hand:visible").click();
    await p.locator(".pr-bar", { hasText: "Hand from your history" }).waitFor();
    await p.getByRole("button", { name: "Back to Progress" }).click();
    await p.waitForSelector(".tl-hand");
    assert.equal(await title(), was, "the same one is shown");
    await p.locator(".morerow", { hasText: "Days played" }).click();
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("home")));
    await p.waitForFunction(() => !document.querySelector(".prog"));
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("progress")));
    await p.waitForSelector(".pg-leak .btn.main");
    assert.equal(await p.locator(".morerow", { hasText: "Days played" }).getAttribute("aria-expanded"), "true", "a row stays as it was left");
    await p.locator(".pg-leak .btn.main").click();
    await p.waitForFunction(() => location.hash.startsWith("#practice"));
    await p.waitForSelector(".pr-dock .acts button");
    await p.end();
  });
  for (const size of [[390, 844], [1280, 800]]) await test(`home: how it goes, the biggest leak with a hand, a button on just that, ${size[0]}`, async () => {
    const p = await open("home", { size, sessions: rivers, settings: { game: "online" } });
    await p.waitForSelector(".hm-leak .btn");
    const text = await p.locator(".hm-leak").innerText();
    assert.match(text, /Your biggest leak\s+Folding too much to bets/);
    assert.match(text, /you folded, solver calls/);
    assert.match(await p.locator(".hm-how").innerText(), /no sure change|better|harder|early/i);
    assert.equal(await p.locator(".hm-plan .btn.main").count(), 1, "the day still has one main button");
    await p.fits("home");
    await p.shot(`home-leak-${size[0]}`);
    await p.locator(".hm-leak .btn").click();
    await p.waitForSelector(".pr-dock .acts button");
    await p.end();
  });
  await test("progress: the week is changed in place", async () => {
    const p = await open("progress", { hands: 200 });
    await p.locator(".morerow", { hasText: "Days played" }).click();
    await p.locator(".wk-top .btn").click();
    await p.waitForSelector(".wk-step");
    const was = await p.locator(".wk-step b").last().innerText();
    await p.locator(".wk-step .btn").last().click();
    await p.waitForFunction((w) => (document.querySelector(".wk-step:last-child b")?.textContent ?? w) !== w, was);
    await p.end();
  });
  for (const [size, dark] of [[[1280, 800]], [[1280, 800], true], [[390, 844]], [[390, 844], true], [[360, 740]]])
    await test(`progress fits ${size[0]}${dark ? " dark" : ""}`, async () => {
      const p = await open("progress", { size, dark, hands: 700, settings: { theme: dark ? "dark" : "light" } });
      await p.waitForSelector(".pg-lead h2");
      if (size[0] < 700) assert.ok((await p.evaluate(() => document.documentElement.scrollHeight)) < 2100, "short on a phone, the pieces of the week included");
      for (const t of ["Your habits", "Missed hands", "Starting hands", "By drill"]) await numbers(p, t), await p.fits(t);
      await numbers(p);
      await p.locator("button.sk-cell").first().click();
      await p.fits("progress");
      await p.shot(`progress-fold-${size[0]}${dark ? "-dark" : ""}`);
      if (shots) await p.screenshot({ path: `${shots}/progress-${size[0]}${dark ? "-dark" : ""}.png`, fullPage: true });
      await p.end();
    });

  const read = { done: { position: 1, ranges: 1 }, right: {}, step: { equity: 2 } };
  await test("learn: path shows minutes, what for, and what is not proven", async () => {
    const p = await open("learn", { meta: { lessons: read } });
    await p.waitForSelector(".stop");
    assert.equal(await p.locator(".stop").count(), await p.evaluate(async () => (await import("./js/lessons.js")).LESSONS.length));
    assert.match(await p.locator(".course-hero").innerText(), /Prove it/);
    assert.match(await p.locator(".stop").first().innerText(), /not proven/);
    await p.end();
  });
  await test("learn: glossary filters, a word opens its note and Escape closes it", async () => {
    const p = await open("learn");
    await p.getByRole("button", { name: "Glossary" }).click();
    await p.getByLabel("Find a word").fill("blocker");
    assert.equal(await p.locator(".gl dt").first().innerText(), "blocker");
    await p.locator(".gl-page .back").click();
    await p.locator(".stop button").nth(1).click();
    await p.locator(".term").first().click();
    await p.waitForSelector(".term-note b");
    await p.keyboard.press("Escape");
    assert.equal(await p.locator(".term-note").count(), 0);
    await p.end();
  });
  await test("learn: a step says which part of it is general advice", async () => {
    const p = await open("learn", { size: [390, 844] });
    await p.evaluate(async () => (await import("./js/app.js")).go("learn", { lesson: "river" }));
    for (let i = 0; i < 2; i++) await p.click(".ln-dock .btn.main");
    const text = await p.locator(".ln-lead .md").innerText();
    assert.equal(text.replace(/\s+/g, " "), await p.evaluate(async () => (await import("./js/lessons.js")).lesson("river").body.filter((b) => typeof b === "string" && b.startsWith("When several"))[0].replaceAll("**", "")));
    await p.click(".adv-show");
    assert.equal(await p.getAttribute(".adv-show", "aria-pressed"), "true");
    assert.ok(await p.locator(".show-adv .adv").count() >= 2);
    await p.click(".ln-dock .btn.main");
    assert.equal(await p.locator(".show-adv,.adv-note").count(), 0);
    await p.end();
  });

  await test("learn: a proof runs to its end and only a pass counts", async () => {
    const p = await open("learn", { meta: { lessons: read } });
    await p.locator(".course-hero").click();
    for (let i = 0; i < 8; i++) {
      await p.locator(".acts .act, .answers .btn").first().click();
      await p.waitForSelector(".said");
      assert.doesNotMatch(await p.locator(".said").innerText(), /undefined|NaN/);
      if (!i) await p.shot("learn-proof-answer");
      await p.locator(".ln-dock .main").click();
    }
    await p.waitForSelector(".proof-end");
    const [title, kept] = [await p.locator(".proof-end h2").innerText(), await p.evaluate(() => JSON.parse(localStorage.getItem("pokey:meta:lessons")))];
    assert.equal(title === "Proven", !!kept.mastery?.position, title);
    assert.match(await p.locator(".ln-dock .main").innerText(), title === "Proven" ? /^Next: / : /^Try again$/);
    await p.end();
  });
  await test("learn: every step of every lesson draws", async () => {
    const p = await open("learn");
    await p.waitForSelector(".stop");
    const ids = await p.evaluate(async () => (await import("./js/lessons.js")).LESSONS.map((l) => l.id));
    for (const id of ids) {
      await p.evaluate(async (id) => (await import("./js/app.js")).go("learn", { lesson: id }), id);
      await p.waitForFunction((id) => document.querySelector(".ln") && document.querySelector(".ln-page h1,.ln-page h2"), id);
      for (let i = 0; i < 20; i++) {
        await p.waitForFunction(() => !document.querySelector(".ln-stage [aria-busy=true]"), null, { timeout: 60000 });
        const t = await p.locator(".ln").innerText();
        assert.doesNotMatch(t, /could not be (loaded|drawn)|undefined|NaN/, `${id} step ${i + 1}`);
        await p.fits(`${id} step ${i + 1}`);
        if (await p.locator(".ln.asks").count()) break;
        await p.locator(".ln-dock .main").click();
      }
      await p.evaluate(async () => (await import("./js/app.js")).go("progress"));
      await p.waitForSelector(".screen.progress");
    }
    await p.end();
  });
  await test("learn: sort, order, guess and paint can be played", async () => {
    const p = await open("learn");
    await p.waitForSelector(".stop");
    await p.evaluate(async () => {
      const { TASKS } = await import("./js/lesson-tasks.js");
      const { lesson } = await import("./js/lessons.js");
      document.querySelector("#main").replaceChildren(...["sort", "order"].map((k) => Object.assign(document.createElement("div"), { id: k })), ...["guess", "paint"].map((k) => Object.assign(document.createElement("div"), { id: k })));
      for (const b of lesson("cbet").body) if (["sort", "order", "guess"].includes(b.live)) document.getElementById(b.live).replaceChildren(TASKS[b.live](b));
      document.getElementById("paint").replaceChildren(TASKS.paint(lesson("position").body.find((b) => b.live === "paint")));
    });
    for (let i = 0; i < 6; i++) await p.locator("#sort .act").first().click();
    await p.waitForSelector("#sort .lt-sorted");
    for (let i = 0; i < 5; i++) await p.locator("#order .lt-pick").nth(i).click();
    await p.waitForSelector("#order .lt-row");
    await p.locator("#guess .btn.main").click();
    await p.waitForSelector("#guess .lt-guess");
    await p.locator("#paint .grid13 button").first().click();
    await p.locator("#paint .btn.main").click();
    await p.waitForSelector("#paint .lt-key");
    assert.match(await p.locator("#paint").innerText(), /You painted 0%|You painted/);
    if (shots) await p.screenshot({ path: `${shots}/learn-tasks.png`, fullPage: true });
    // Close hands are neither missed nor too many: all the clear raises of the cutoff and nothing else leaves no mistake.
    await p.locator("#paint .btn", { hasText: "Paint again" }).click();
    await p.locator("#paint .seg button", { hasText: "CO" }).click();
    await p.evaluate(async () => {
      const pf = await (await import("./js/engine.js")).preflop(["f", "f"], { players: 6, stack: 100 });
      for (const o of pf.measured) if (o.how === "clear" && o.side === "raise") document.querySelector(`#paint [data-k="${o.k}"]`).dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    });
    await p.locator("#paint .btn.main").click();
    await p.waitForSelector("#paint .lt-key");
    assert.match(await p.locator("#paint").innerText(), /Every clear hand is right[^]*Close, either counts/);
    assert.ok(await p.locator('#paint [aria-label*="close, either counts"]').count(), "hands the solver raises and we call close are named so");
    assert.equal(await p.locator('#paint [aria-label*="only the solver"], #paint [aria-label*="only you"]').count(), 0, "and no square is a mistake");
    if (shots) await p.locator("#paint").screenshot({ path: `${shots}/learn-paint.png` });
    await p.end();
  });
  for (const [size, dark] of [[[1280, 800]], [[1280, 800], true], [[390, 844]], [[390, 844], true]])
    await test(`learn looks: ${size[0]}${dark ? " dark" : ""}`, async () => {
      if (!shots) return;
      const tag = `${size[0]}${dark ? "-dark" : ""}`;
      const p = await open("learn", { size, dark, meta: { lessons: read }, settings: { theme: dark ? "dark" : "light" } });
      await p.waitForSelector(".stop");
      await p.shot(`learn-${tag}`);
      const at = async (id, n, name) => {
        await p.evaluate(async (id) => (await import("./js/app.js")).go("learn", { lesson: id }), id);
        for (let i = 0; i < n; i++) await p.locator(".ln-dock .main").click();
        await p.waitForFunction(() => !document.querySelector(".ln-stage [aria-busy=true]"), null, { timeout: 60000 });
        await p.waitForTimeout(300);
        await p.shot(`learn-${name}-${tag}`);
        await p.evaluate(async () => (await import("./js/app.js")).go("progress"));
      };
      await at("oop", 1, "rows");
      await at("cbet", 4, "order");
      await at("facing", 3, "sort");
      await at("thinvalue", 1, "called");
      await at("stacks", 2, "guess");
      await p.evaluate(async () => (await import("./js/app.js")).go("learn", { lesson: "facing", prove: true }));
      await p.waitForSelector(".act");
      await p.shot(`learn-proof-${tag}`);
      await p.end();
    });
  await browser.close();
  if (failed) process.exit(1);
})();
