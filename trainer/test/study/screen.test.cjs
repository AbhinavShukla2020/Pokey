// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node screen.test.cjs   Walks the study screen like a person would.
const { chromium } = require("playwright");
const { fake } = require("../practice/fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[360, 640], [390, 844], [1280, 800]]) {
    const phone = w < 700;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone });
    await fake(ctx, url);
    const p = await ctx.newPage();
    const errs = [];
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    p.on("pageerror", (e) => errs.push(e.stack));
    const at = (n) => `${n} at ${w}`;
    const open = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("study", x)), o);
    const text = (s) => p.locator(s).innerText();
    const see = (s, re) => p.waitForFunction(([s, re]) => new RegExp(re).test(document.querySelector(s)?.innerText || ""), [s, re], { timeout: 60000 }).then(() => true, () => false);
    const tap = (s) => (phone ? p.tap(s) : p.click(s));
    const fits = () => p.evaluate(() => {
      const g = document.querySelector(".study .grid13").getBoundingClientRect();
      const nav = document.querySelector("#rail").getBoundingClientRect();
      return g.top >= 0 && g.bottom <= (nav.top > 10 ? nav.top : innerHeight) + 1;
    });
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

    await p.goto(url + "#study");
    await p.waitForSelector(".study .grid13");
    ok(await fits(), at("the whole preflop chart is on the first screen"));
    await tap('.tile:has-text("Raise")');
    ok(await see(".wk-line", "SB\\s*to act"), at("a tile follows its action"));
    await tap('.st.wait:has-text("BB")');
    ok(await see(".wk-main h2", "BB vs BTN open"), at("a waiting seat is folded to"));
    await tap('.grid13 [data-k="116"]');
    ok(/BB with/.test(await text(".wk-say h3")), at("a hand's own numbers stand on the tiles"));
    await tap('.tile:has-text("Call")');
    ok(await see(".wk", "BB and BTN see a flop"), at("the round ends in a flop"));
    ok(await see(".flops", ".*") && (await p.locator(".flop-btn").count()) > 0, at("solved flops for the line"));

    await open({ mode: "preflop", line: ["f", "f", "f", "r2.5", "f", "r11", "r24", "c"] });
    await p.waitForSelector(".flop-btn");
    await tap(".flop-btn");
    await see(".wk-line", "BTN\\s*to act");
    ok(await fits(), at("the whole postflop chart is on the first screen"));
    ok(await see(".kinds", "Value[\\s\\S]*equity"), at("hand types with equity"));
    const shares = await p.locator(".kind:not(.sub) .kind-top .num").allInnerTexts();
    ok(Math.abs(shares.reduce((t, x) => t + parseFloat(x), 0) - 100) < 2, at("hand types add up to the range"));
    await tap(".wk-seat.left");
    ok(await see(".wk-main", "BB's hands at this point"), at("the other player's chart"));
    await tap(".wk-seat.right");
    await tap('.seg button:has-text("Next card")');
    ok(await see(".best", "Best for BTN"), at("every next card has a figure"));
    ok((await p.locator(".deck button small:not(:empty)").count()) === 49, at("49 cards are marked"));
    await tap('.tile:has-text("Bet 25%")');
    await see(".wk-line", "BB\\s*to act");
    await tap('.tile:has-text("Call")');
    ok(await see(".wk-main", "Pick the turn card"), at("a call leads to the turn"));
    await tap(".deck button.stored");
    ok(await see(".study", "to act on the turn"), at("a stored turn opens"));
    await tap('.st.dealt:has-text("Turn")').catch(() => {});
    await p.goBack();
    ok(await see(".wk", "see a flop"), at("back leaves the flop"));

    await open({ mode: "solver", board: "Kd8c5h2s7d" });
    await p.waitForSelector(".unpick");
    ok((await p.locator(".unpick").count()) === 5, at("five cards on the board"));
    await tap(".unpick >> nth=4");
    ok(await see(".solve-bar", "Solve the turn"), at("four cards make a turn"));
    await tap('.deck [aria-label="7♦"]');
    await tap(".solve-bar .btn.main");
    ok(await see(".wk-acts", "Solved here just now, to within [\\d.]+% of the pot"), at("a river is solved, with its accuracy"));
    await p.selectOption(".foe", "station");
    ok(await see(".foe-row", "folds far too little"), at("another opponent"));
    await tap(".back");
    ok(await see(".solve-bar", "Solve the river"), at("back to the form, with the spot kept"));
    ok(await wide(), at("no sideways scroll"));
    ok(!errs.length, at("no errors") + errs.join("\n"));
    await ctx.close();
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})();
