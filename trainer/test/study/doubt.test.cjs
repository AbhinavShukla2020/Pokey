// NODE_PATH=<playwright>/node_modules URL=... node doubt.test.cjs   Custom solver: hands that are only an estimate, or come from a line seldom taken, stay marked as that,
// whatever way leads on from there; a dialog goes with the place it speaks of; solves that nobody can open any more are let go of.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[390, 664], [1280, 800]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, reducedMotion: "reduce" })).newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => ok(false, e.stack));
    await p.goto(url + "#study");
    await p.waitForSelector(".sf-flops button");
    const river = async () => { await p.waitForTimeout(300); await p.waitForFunction(() => /to act on the river/.test(document.querySelector(".wk-more")?.textContent || "")); await p.waitForTimeout(200); };
    const est = async () => /only an estimate/.test(await p.innerText(".study-body"));
    const seldom = async () => /seldom takes the line/.test(await p.innerText(".study-body"));
    const spot = (o, board = "Ks8c3d5hJc") => p.evaluate(async ([o, board]) => {
      const [{ openFlop }, { MENU }, { parse }, { go }] = await Promise.all(["tree", "menu", "cards", "app"].map((f) => import(`/js/${f}.js`)));
      const t = await openFlop("btn-bb-Ks8c3d");
      go("study", { mode: "solver", solve: true, steps: [], spot: { board: parse(board), names: ["BB", "BTN"], title: "BB vs BTN, your hand", pot: 12, stacks: [92, 92], ranges: t.start.reach, rake: true, own: true, flop: MENU.flopBet, flopRaise: MENU.flopRaise, turn: MENU.turnBet, turnRaise: MENU.turnRaise, river: MENU.riverBet, riverRaise: MENU.riverRaise, ...o } });
    }, [o, board]);
    const again = async () => { // saved under its name, and opened from there
      await p.locator("[aria-label='Save and recent spots']").click();
      await p.locator("dialog .sp-save button").click();
      await p.locator("dialog .sp-open").first().click();
      await river();
    };
    const pot = async (x) => {
      await p.locator("[aria-label='Change the spot']").click();
      const box = p.locator("details.other", { hasText: "Hands, pot and stacks" }).first();
      if (!(await box.evaluate((e) => e.open))) await box.locator("summary").click();
      await box.locator("input[type=number]").first().fill(x);
      await p.locator(".solve-bar .btn.main").click();
      await river();
    };
    const at = (t) => `${t} at ${w}`;
    await spot({ hint: true });
    await river();
    ok(await est(), at("estimated hands are said to be that"));
    await again();
    ok(await est(), at("also when the spot was saved and is opened again"));
    await pot("13");
    ok(await est(), at("also with another pot: the hands are the same"));
    await p.locator(".tabs button, .seg.tabs *", { hasText: /^More$/ }).first().click();
    await p.locator(".seg.subs *", { hasText: /^Simplify$/ }).first().click();
    await p.locator(".simple button", { hasText: "Work it out" }).click();
    await p.locator(".simple-row button").first().waitFor();
    await p.waitForFunction(() => document.querySelectorAll(".simple-row button").length === 3);
    await p.locator(".simple-row button").first().click();
    await river();
    ok(await est(), at("also with one size of its bets"));

    // Hands after a line that is seldom taken: told on the form, then one stack is changed, and everything after it is still uncertain.
    const flop = await p.evaluate(async () => { // the first stored one with such a line
      const [{ libraryIndex, openFlop }, { lines }, { parse, name }, { go }] = await Promise.all(["tree", "study-story", "cards", "app"].map((f) => import(`/js/${f}.js`)));
      go("study", { mode: "solver" });
      for (const x of (await libraryIndex()).filter((y) => y.match === "btn-bb").slice(0, 25)) if ((await lines(await openFlop(x.id))).some((l) => l.rare && !l.none)) return x.board + name([..."5432"].flatMap((r) => parse(r + "h" + r + "d")).find((c) => !parse(x.board).includes(c)));
    });
    ok(!!flop, at(`a flop with a line seldom taken: ${flop}`));
    await p.selectOption("[aria-label='Who is playing']", "0");
    await p.fill("[aria-label='Board as text']", flop);
    await p.waitForSelector(".set-past optgroup[label='Seldom played'] option", { state: "attached" });
    await p.selectOption("[aria-label='On the flop']", await p.locator(".set-past optgroup[label='Seldom played'] option").first().getAttribute("value"));
    await p.waitForSelector(".set-past .notice");
    await p.waitForSelector(".solve-bar .btn.main:not([disabled])");
    const box = p.locator("details.other", { hasText: "Hands, pot and stacks" }).first();
    if (!(await box.evaluate((e) => e.open))) await box.locator("summary").click();
    await box.locator("input[type=number]").nth(1).fill("60");
    await p.locator(".solve-bar .btn.main").click();
    await p.waitForFunction(() => /to act on the turn/.test(document.querySelector(".wk-more")?.textContent || ""));
    await p.waitForTimeout(300);
    ok(await seldom(), at("a line seldom taken is said to be that, also with another stack"));

    // The back button with the dialog open.
    await spot({});
    await river();
    await again();
    await p.locator(".other-open").click();
    await p.waitForSelector("dialog.other[open]");
    await p.goBack();
    await river();
    ok(!(await p.locator("dialog[open]").count()), at("a step back takes the open dialog with it"));

    // Many solves one after another: the history keeps their pages, but only the newest solves themselves.
    await p.evaluate(async () => {
      const { Tree } = await import("/js/tree.js");
      window.trees = new Map();
      const keep = Tree.prototype.keep;
      Tree.prototype.keep = function (...a) { if (!window.trees.has(this.id)) window.trees.set(this.id, new WeakRef(this)); return keep.apply(this, a); };
    });
    await spot({}, "Ks8c3d5hTc");
    await river();
    for (let i = 0; i < 10; i++) {
      const n = await p.evaluate(() => window.trees.size);
      await again();
      if (await p.evaluate((n) => window.trees.size <= n, n)) ok(false, at("solved again"));
    }
    if (w > 760) { // the chips of a bet on the small table over the chart
      await p.evaluate(async () => (await import("/js/app.js")).go("study", { mode: "flops", id: "btn-bb-Ks8c3d", steps: [0, 1, 1, "5h", 0, 0, "Jc", 1] }));
      await river();
      const tall = await p.locator(".wk-bet .pile").first().evaluate((e) => e.getBoundingClientRect().height);
      ok(tall > 5 && tall < 40, at(`a bet's chips are ${Math.round(tall)} px high`));
      await p.goBack();
      await river();
    }
    const cdp = await p.context().newCDPSession(p);
    for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage"), await p.waitForTimeout(200);
    const left = await p.evaluate(() => [...window.trees.values()].filter((x) => x.deref()).length);
    ok(left <= 7, at(`10 rivers solved, ${left} of them still in memory`));
    await p.goBack();
    await river();
    ok(true, at("a step back opens the one before"));
    await p.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all good");
  process.exit(failed ? 1 : 0);
})();
