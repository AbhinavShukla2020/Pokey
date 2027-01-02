// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node screen.test.cjs   Walks the study screen like a person would.
const { chromium } = require("playwright");
const { fake } = require("../practice/fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const only = process.env.ONLY?.split(",");
  for (const [w, h] of [[360, 640], [390, 844], [1280, 800], [1680, 1000]].filter(([x]) => !only || only.includes(String(x)))) {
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
    await p.click(".sf-row:has-text('Preflop')");
    await p.waitForSelector(".study .grid13");
    ok(await fits(), at("the whole preflop chart is on the first screen"));
    await tap('.tile:has-text("Raise")');
    const now = (who) => p.waitForFunction((w) => document.querySelector(".st.now .st-head b")?.textContent === w, who, { timeout: 60000 }).then(() => true, () => false);
    ok(await now("SB"), at("a tile follows its action"));
    ok((await p.locator('.st:has(.st-head b:text-is("BTN")) .st-act').count()) === 2 && (await p.locator('.st-act[aria-pressed="true"]').count()) === 4, at("every column lists its options, the taken one marked"));
    if (!phone) {
      await tap('.study-bar .seg button:has-text("8 seats")');
      ok(await now("BTN") && (await p.locator(".strip .st").count()) === 8, at("a table of eight"));
      const alike = await p.evaluate(() => import("/js/engine.js").then(async ({ preflop }) => String((await preflop([], { players: 8, stack: 100 })).grid) === String((await preflop(["f"], { players: 8, stack: 100 })).grid)));
      ok((await p.locator(".lent").count()) === (alike ? 1 : 0), at("borrowed answers are owned up to"));
      await tap('.study-bar .seg button:has-text("6-max")');
      await now("BTN");
      await tap('.tile:has-text("Raise")');
      await now("SB");
    }
    await tap('.st.wait:has-text("BB")');
    ok(await p.waitForFunction(() => /BB vs BTN open/.test(document.querySelector(".wk-main h2")?.textContent)).then(() => true), at("a waiting seat is folded to"));
    await tap('.grid13 [data-k="116"]');
    ok(/BB with/.test(await text(".wk-say h3")), at("a hand's own numbers stand on the tiles"));
    const tilesSeen = () => p.evaluate(() => { const t = document.querySelector(".tiles").getBoundingClientRect(), nav = document.querySelector("#rail").getBoundingClientRect(); return t.top >= 0 && t.bottom <= (nav.top > 10 ? nav.top : innerHeight); });
    ok(await tilesSeen(), at("and are in view"));
    await tap('.tile:has-text("Call")');
    const flopHere = () => p.waitForFunction(() => /see a flop/.test(document.querySelector(".wk-main h2")?.textContent), null, { timeout: 20000 }).then(() => true, () => false);
    ok(await flopHere(), at("the round ends in a flop"));
    ok(await p.waitForSelector(".flop-btn", { timeout: 20000 }).then(() => true, () => false), at("solved flops for the line"));

    // Everybody holds every hand before acting, so the range view shows what each is worth.
    await open({ mode: "preflop", line: ["f", "f", "f", "r2.5", "f"] });
    await now("BB");
    await p.selectOption(".view", "weight");
    ok(await see(".readout", "against BTN's range"), at("the range before the flop shows equity"));
    ok((await p.locator(".grid13 small:not(:empty)").count()) === 169, at("for every hand"));
    await p.selectOption(".view", "mix");
    // Three players: straight to the solved pots of this line, and a pot reads like one with two.
    // A hand played four-handed with 60 bb: the seats and the depth stay what they were.
    await open({ mode: "preflop", line: ["f", "r2.5", "r10"], players: 4, stack: 60, k: 168 });
    ok(await see(".wk-play h3", "BB with AA"), at("four players keep their seats"));
    ok(await p.evaluate(() => [...document.querySelectorAll(".study-bar [aria-checked=true], .study-bar [aria-pressed=true]")].some((e) => e.textContent === "60") || document.querySelector(".pf-both").value === "6 60"), at("and their stacks"));
    await open({ mode: "preflop", line: ["f", "f", "f", "r2.5", "c", "c"] });
    await tap(".wide .flop-btn >> nth=0");
    await p.waitForSelector(".mw-study .grid13");
    const held = await p.evaluate(() => [...document.querySelectorAll(".mw-study .grid13 button:not(.off)")].find((b) => !b.classList.contains("part")).dataset.k);
    await tap(`.mw-study .grid13 [data-k="${held}"]`);
    ok((await p.locator(".mw-side .combo").count()) >= 4 && /with/.test(await text(".mw-play h3")), at("multiway: a hand by its suits, with its own numbers"));
    await tap('.mw-side .tabs button:has-text("Breakdown")');
    ok(await see(".mw-side .kinds", "Value[\\s\\S]*(BB|BTN) \\d"), at("multiway: the breakdown beside the others'"));
    for (const x of ["ev", "eq"]) {
      await p.selectOption(".mw-study .view", x);
      ok((await p.locator(".mw-study .grid13 small:not(:empty)").count()) > 10, at(`multiway: the view ${x} is drawn`));
    }
    await p.selectOption(".mw-study .view", "mix");
    if (!phone) {
      await p.keyboard.press("1");
      ok((await p.locator(".mw-step").count()) === 3, at("multiway: keys take an action"));
      await p.keyboard.press("Backspace");
      ok((await p.locator(".mw-step").count()) === 2, at("multiway: and go back"));
    }

    // A size the strategy does not know is owned up to, before the flop and after it.
    await open({ mode: "preflop", line: ["f", "f", "f", "r2.5", "f", "r18"] });
    ok(await see(".odd-size", "18 bb.*as (10|12\\.5)"), at("an untrained raise size is owned up to"));
    await open({ mode: "preflop", line: ["f", "f", "f", "r2.5", "f", "r18", "c"] });
    ok(await flopHere() && await see(".wk-main", "18 bb.*as (10|12\\.5)"), at("and where the ranges are taken to a flop"));
    await open({ mode: "preflop", line: ["f", "f", "f", "r2.5", "f", "r11", "r24", "c"] });
    // The sample flop (test/flops), not whichever one the library lists first.
    await tap('.flop-btn[aria-label^="K"][aria-label*=" 8"][aria-label*=" 5"]');
    await now("BTN");
    await p.waitForSelector(".vsbar");
    ok(await fits(), at("the whole postflop chart is on the first screen"));
    ok((await p.locator(".strip .st").count()) >= 10, at("preflop and postflop share the strip"));
    ok((await p.locator(".strip .st.wait").count()) === 1, at("the turn waits at the end of the line"));
    ok(await p.evaluate(() => { const s = document.querySelector(".strip").getBoundingClientRect(), n = document.querySelector(".st.now").getBoundingClientRect(); return n.left >= s.left - 1 && n.right <= s.right + 1; }), at("the current column is in view"));
    await tap('.tabs button:has-text("All hands")');
    ok(await see(".kinds", "Value[\\s\\S]*equity"), at("hand types with equity"));
    const shares = await p.locator(".kind:not(.sub) .kind-top .num").allInnerTexts();
    ok(Math.abs(shares.reduce((t, x) => t + parseFloat(x), 0) - 100) < 2, at("hand types add up to the range"));
    await tap(".kind >> nth=0");
    ok((await p.locator(".fchip").count()) === 2 && (await p.locator(".grid13 .dim").count()) > 5, at("a hand type filters the chart"));
    await tap('.wk-more .tabs button:has-text("More")');
    ok(await see(".over h3", "filtered hands"), at("the totals follow the filter"));
    await tap(".mode >> nth=0");
    await tap('.suitset button[aria-label="Higher card: Hearts"]');
    ok((await p.locator(".fchip").count()) === 3, at("filters combine"));
    await p.fill('[aria-label="EV at least"]', "45");
    await p.press('[aria-label="EV at least"]', "Tab");
    ok((await p.locator(".fchip").count()) === 4, at("and one by EV"));
    await tap(".fchip.all");
    ok((await p.locator(".fchip").count()) === 0 && (await p.locator(".grid13 .dim").count()) === 0, at("the filter is cleared"));
    const views = await p.locator(".view option").allInnerTexts();
    ok(["Strategy", "Strategy + EV", "EV", "Equity", "Equity realised", "Range"].every((x) => views.includes(x)), at("all views of the chart"));
    await p.selectOption(".view", "mixev");
    ok((await p.locator(".grid13 small:not(:empty)").count()) > 10, at("EV is written into the chart"));
    for (const x of ["ev", "eq", "eqr"]) {
      await p.selectOption(".view", x);
      await p.waitForFunction(() => document.querySelectorAll(".grid13 small:not(:empty)").length > 10, null, { timeout: 20000 }).then(() => ok(true, at(`the view ${x} is drawn`)), () => ok(false, at(`the view ${x} is drawn`)));
    }
    await p.selectOption(".view", "mix");
    if (!phone) {
      await p.hover('.grid13 [data-k="154"]');
      ok(/KK[\s\S]*EV[\s\S]*Equity/.test(await text(".hover")), at("hovering tells a hand's numbers"));
      await p.mouse.move(1, 1);
      await p.evaluate(() => scrollTo(0, 0)); // the filters above scrolled down; from there a hand shows its numbers in the Hands tab beside the chart, and the page does not jump
    }
    await tap('.grid13 [data-k="154"]');
    ok((await p.locator(".combo-tiles .combo").count()) === 6, at("a hand shows its suit combinations"));
    ok(await see(".combo-tiles", "Eq"), at("with equity"));
    ok(await see(".over h3", "BTN with KK") && (await p.locator(".over .tile small").allInnerTexts()).filter((x) => /EV/.test(x)).length === 4, at("the actions stay beside it, each with the hand's EV"));
    ok(await tilesSeen(), at("in view without scrolling"));
    ok(await see(".why-cmp", "EV[\\s\\S]*BB folds[\\s\\S]*Bet 25%"), at("and the actions side by side"));
    if (phone) ok((await p.locator(".head-board .card").count()) === 3 && await p.locator(".head-board").isVisible(), at("the board stands in the heading"));
    ok(await wide(), at("nothing runs off the side"));
    ok(await see(".why", "Against calls[\\s\\S]*(For value|As a bluff|For protection)"), at("why the hand is played so"));
    await tap(".combo-tiles button.combo >> nth=0");
    ok(await see(".why h3", "K\\S ?K\\S"), at("and for one suit combination"));
    await tap('.over .btn:has-text("Whole range")');
    await tap('.mode[aria-label="Both ranges"]');
    ok((await p.locator(".pair .grid13").count()) === 2, at("both ranges at once"));
    await tap('.mode[aria-label="Both ranges"]');
    await tap(".tool.keep");
    await p.fill(".sp-save input", "My spot");
    await tap(".sp-save .btn");
    ok(await see(".sp-list", "My spot"), at("a spot is saved by name"));
    await tap('.sp-open:has-text("My spot")');
    await p.waitForSelector(".vsbar");
    ok(await now("BTN"), at("a saved spot opens where it was"));
    await tap('.lens .seg button:has-text("BB")');
    ok((await p.getAttribute(".study .grid13", "aria-label")) === "BB's hands", at("the other player's chart"));
    await tap('.lens .seg button:has-text("BTN")');
    await tap('.wk-more .tabs button:has-text("More")');
    await tap('.subs button:has-text("Runouts")');
    await tap('.run-top button:has-text("Equity")');
    ok(await see(".best", "Best for BTN"), at("every next card has a figure"));
    ok((await p.locator(".run small:not(:empty)").count()) === 49, at("49 cards are marked"));
    await tap('.subs button:has-text("Equity")');
    ok(await see(".buckets", "Best hands[\\s\\S]*Very weak"), at("strong and weak hands of both players"));
    const strong = (await p.locator(".bk b.num").allInnerTexts()).map(parseFloat);
    ok([0, 1].every((q) => Math.abs(strong.filter((_, i) => i % 2 === q).reduce((t, x) => t + x, 0) - 100) < 2), at("they add up to each range"));
    await tap(".bk >> nth=0");
    ok((await p.locator(".fchip").count()) === 2 && (await p.locator(".grid13 .dim").count()) > 0, at("and filter the chart"));
    await tap(".fchip.all");
    // A hand that bets in both sizes; which one does depends on the stored solution.
    const both = await p.evaluate(() => [...document.querySelectorAll(".grid13 [data-k]")].find((x) => /--bet1/.test(x.querySelector("i")?.style.background) && /--bet2/.test(x.querySelector("i").style.background))?.dataset.k);
    const inks = () => p.evaluate((k) => { const f = document.querySelector(`.grid13 [data-k="${k}"] i`).style.background; return [/--bet1/.test(f), /--bet2/.test(f)].join(); }, both);
    await tap(".only button >> nth=2");
    ok((await inks()) === "true,false", at("one action alone"));
    await tap(".only button >> nth=3");
    ok((await inks()) === "false,true", at("one more tap compares it with another"));
    ok(await p.evaluate(() => [...document.querySelectorAll(".only button")].every((b) => b.getBoundingClientRect().height >= (matchMedia("(pointer:coarse)").matches ? 44 : 36))), at("the key is easy to tap"));
    await tap(".only button >> nth=3");
    ok((await inks()) === "true,true" && (await p.locator('.only [aria-pressed="true"]').innerText()) === "All", at("a second tap shows them all again"));
    await p.selectOption(".view", "weight");
    ok(await see(".made", "Value \\d+%[\\s\\S]*BB \\d"), at("the range view says what each range has made"));
    await p.selectOption(".view", "mix");
    ok((await p.locator(".tile").count()) === 4, at("the actions are there on every tab"));
    await tap('.grid13 [data-k="154"]');
    await tap('.st.now .st-act:has-text("Bet 25%")');
    ok(await now("BB"), at("an option in the strip is followed"));
    ok(await see(".over", "BB, whole range[\\s\\S]*BB never has KK"), at("a hand the next player cannot have gives way to the whole range"));
    await tap('.grid13 [data-k="154"]');
    await tap('.wk-more .tabs button:has-text("More")');
    if (!phone) {
      await p.keyboard.press("z");
      ok(await now("BTN"), at("undo"));
      await p.keyboard.press("y");
      ok(await now("BB"), at("redo"));
      await p.keyboard.press("?");
      ok(await see("dialog", "undo, redo"), at("the list of shortcuts"));
      await p.keyboard.press("Escape");
      await p.waitForSelector(".tile");
    }
    await tap('.tile:has-text("Call")');
    ok(await see(".wk-main", "Pick the turn card"), at("a call leads to the turn"));
    await tap(".run.open");
    ok(await p.waitForFunction(() => /to act on the turn/.test(document.querySelector(".study .hush")?.textContent), null, { timeout: 60000 }).then(() => true, () => false), at("a stored turn opens"));
    await tap('.st.dealt:has-text("Turn")').catch(() => {});
    await p.goBack();
    await p.goBack();
    ok(await flopHere(), at("back leaves the flop"));

    // Questions from the spot on screen: the answer is covered until it is given.
    const covered = () => p.evaluate(() => getComputedStyle(document.querySelector(".board13 .grid13")).visibility === "hidden" && getComputedStyle(document.querySelector(".st.now em")).visibility === "hidden");
    await open({ mode: "flops", id: "btn-bb4-Kd8c5h", steps: [0] });
    await p.waitForSelector(".vsbar");
    await tap('.st.wait:has-text("Turn")');
    ok(await see(".wk-main", "Pick the turn card") && (await p.locator('.st-act[aria-pressed="true"]:has-text("Check")').count()) === 2, at("one tap checks through to the next card"));
    await p.keyboard.press("Backspace");
    await now("BTN");
    await tap('.wk-more .tabs button:has-text("Practise")');
    await tap('.subs button:has-text("Quiz")');
    await tap(".quiz .act >> nth=0");
    ok(await see(".quiz", "Not graded[^]*no grades for now[^]*%") && !(await covered()) && (await p.evaluate(() => import("/js/store.js").then((s) => !s.all("sessions").some((x) => x.mode === "quiz")))), at("as shipped a quiz on this flop shows the answer without a grade, and keeps nothing"));
    // As shipped three of the four have no grade: nothing says that they were right.
    const played = () => p.evaluate(async () => {
      const [{ openHandAt }, { blank }, { parse }, { go }] = await Promise.all(["study-hand", "hand", "cards", "app"].map((f) => import(`/js/${f}.js`)));
      openHandAt(blank({ n: 6, hero: 5, cards: parse("AhKd"), sb: 1, bb: 2, board: parse("Ks8c5h2s"), acts: ["f", "f", "f", "r2.5", "f", "r11", "r24", "c", "x", "x", "b12", "f"] }), (x) => go("study", x));
    });
    await played();
    ok(await see("dialog", "No mistake in the one decision with a grade. The others have none."), at("decisions without a grade are not called right"));
    await tap('dialog .btn[aria-label="Close"], dialog button:has-text("Close")');
    // The flops of this pot and the turns are closed (trust.js); what a grade does is looked at with both open, from a fresh page on, since what is open keeps its grades.
    await p.addInitScript(() => { globalThis.pokeyLate = globalThis.pokeyOpeners = globalThis.pokeyThrees = "on"; });
    await p.reload();
    await p.waitForSelector("nav");
    await open({ mode: "preflop", line: ["f", "f", "f"] });
    await p.waitForSelector(".quiz-start");
    await open({ mode: "flops", id: "btn-bb4-Kd8c5h", steps: [0] });
    await p.waitForSelector(".vsbar");
    await now("BTN");
    await tap('.wk-more .tabs button:has-text("Practise")');
    await tap('.subs button:has-text("Quiz")');
    ok((await p.locator(".quiz .act").count()) === 4 && await covered(), at("a quiz hides the answer"));
    await tap(".quiz .act >> nth=0");
    ok(await see(".quiz", "of 1 right") && !(await covered()), at("and shows it afterwards"));
    await p.waitForTimeout(400);
    ok(await p.evaluate(() => import("/js/store.js").then((s) => { const d = s.all("sessions").find((x) => x.mode === "quiz"); return d?.hands[0].k === "btn-bb4-Kd8c5h|0" || JSON.stringify(d || {}).includes("btn-bb4-Kd8c5h|0"); })), at("answers count towards progress"));
    await tap('.quiz .btn:has-text("Why")');
    ok(await see(".why", "Against"), at("the reason is one tap away"));
    await open({ mode: "preflop", line: ["f", "f", "f"] });
    await p.waitForSelector(".quiz-start");
    await tap(".quiz-start");
    ok(await see(".quiz", "What do you do") && await covered(), at("a quiz before the flop"));
    await tap('.btn:has-text("End the quiz")');
    ok(await p.waitForSelector(".tile").then(() => true, () => false) && !(await covered()), at("ends with the chart back"));

    // A played hand opens at the decision that cost the most.
    await p.evaluate(async () => {
      const [{ openHandAt }, { blank }, { parse }, { go }] = await Promise.all(["study-hand", "hand", "cards", "app"].map((f) => import(`/js/${f}.js`)));
      openHandAt(blank({ n: 6, hero: 5, cards: parse("7h2d"), sb: 1, bb: 2, acts: ["f", "f", "f", "f", "r3", "c"], board: [] }), (x) => go("study", x));
      window.__open = 1;
    }).catch((e) => ok(false, at("the hand opener: " + e.message)));
    ok(await see("dialog .decs", "Preflop"), at("a hand's decisions are listed"));
    ok(await p.waitForSelector("dialog .dec .btn.main", { timeout: 60000 }).then(() => true, () => false), at("the key one is marked"));
    await tap("dialog .dec .btn.main").catch(() => {});
    ok(await see(".study .wk-main, .study .wk-acts", "72o|BB"), at("and opens in Study"));

    // One with a stored flop and a turn solved here. The solver hardly ever takes the line on this turn, so the answer at its end is not graded. (Sizes of the flop in test/flops, which a server started with TEST_FLOP=1 hands out.)
    await played();
    ok(await see("dialog", "The flop decision mattered most"), at("a fold after a bet the solver hardly ever makes is not named"));
    ok(/Uncertain/.test(await p.locator("dialog .dec").last().innerText()), at("it is uncertain"));
    ok((await p.locator("dialog .dec .btn").count()) === 4, at("all four can be opened"));
    await tap('dialog .btn[aria-label="Close"], dialog button:has-text("Close")');
    // The same turn along a line the solver does take.
    await p.evaluate(async () => {
      const [{ openHandAt }, { blank }, { parse }, { go }] = await Promise.all(["study-hand", "hand", "cards", "app"].map((f) => import(`/js/${f}.js`)));
      openHandAt(blank({ n: 6, hero: 5, cards: parse("AhKd"), sb: 1, bb: 2, board: parse("Ks8c5h2s"), acts: ["f", "f", "f", "r2.5", "f", "r11", "r24", "c", "x", "x", "x", "b24.25", "r76", "f"] }), (x) => go("study", x));
    });
    ok(await see("dialog", "The turn decision mattered most"), at("the costliest decision is named"));
    ok((await p.locator("dialog .dec .btn").count()) === 5, at("all five can be opened"));
    await tap("dialog .dec .btn.main");
    ok(await p.waitForFunction(() => /BTN to act on the turn/.test(document.querySelector(".study .hush")?.textContent) && document.querySelector(".combo-tiles"), null, { timeout: 60000 }).then(() => true, () => false), at("the turn opens with the hand picked"));

    // A preflop spot whose pot is changed is not that spot any more: neither its name nor its preflop actions stay.
    await open({ mode: "solver", board: "Kd8c5h2s7d" });
    await p.waitForSelector(".solve-bar .btn.main:not([disabled])");
    ok((await p.locator(".set-who > select").inputValue()) === "0", at("the custom solver starts from a preflop spot"));
    await p.evaluate(() => document.querySelectorAll(".setup .other").forEach((d) => (d.open = true)));
    await p.locator(".set-rest .fields input").first().fill("30");
    ok((await p.locator(".set-who > select").inputValue()) === "", at("which a changed pot lets go"));
    await tap(".solve-bar .btn.main");
    ok(await see(".study h1", "BB vs BTN, your own spot"), at("and the solve has a name of its own"));
    await open({ mode: "solver", board: "Kd8c5h2s7d" });
    await p.waitForSelector(".range-row", { state: "attached" });
    await p.evaluate(() => document.querySelectorAll(".setup .other").forEach((d) => (d.open = true)));
    await tap(".range-row >> nth=0");
    await p.waitForSelector("dialog .range-io");
    const before = await p.inputValue("dialog textarea");
    await p.fill('dialog [aria-label^="Strongest"]', "20");
    ok(await see("dialog", "26[56](\\.\\d)? combos"), at("the strongest fifth of hands"));
    await tap('dialog .btn:text-is("Undo")');
    ok((await p.inputValue("dialog textarea")) === before, at("undo in the range editor"));
    await p.fill('dialog [aria-label="Name of the range"]', "My range");
    await tap('dialog .btn:text-is("Save")');
    ok((await p.locator('dialog optgroup[label="Your ranges"] option').count()) === 1, at("a range is kept by name"));
    await tap('dialog .btn:text-is("Cancel")');
    await p.waitForSelector(".unpick");
    ok((await p.locator(".unpick").count()) === 5, at("five cards on the board"));
    await tap(".unpick >> nth=4");
    ok(await see(".solve-bar", "Solve the turn"), at("four cards make a turn"));
    await tap(".unpick >> nth=3");
    ok(await see(".solve-bar", "This flop is (not among the solved ones|solved already)[^]*[Aa]dd a turn card"), at("three cards: a flop that is not stored is not solved here, and it says what works"));
    ok(await p.locator(".solve-bar .btn.main").isDisabled(), at("and the button does nothing"));
    await tap('.deck [aria-label="2♠"]');
    await tap('.deck [aria-label="7♦"]');
    await tap(".solve-bar .btn.main");
    await p.waitForSelector('.wk-more .tabs', { timeout: 60000 });
    await tap('.wk-more .tabs button:has-text("More")');
    await tap('[data-fold="numbers"] summary');
    ok(await see(".wk-more", "Solved here just now, to within [\\d.]+% of the pot"), at("a river is solved, with its accuracy"));
    await tap('.btn:has-text("Set this strategy")');
    await tap("dialog .kind >> nth=0");
    await tap('.btn:has-text("Use this strategy")');
    ok(await see(".locked", "set by you"), at("a strategy is set by hand"));
    await tap(".over .tile:has-text('Bet')");
    ok(await see(".versus2 table", "Perfect"), at("and answered, next to perfect play"));
    await tap('.locked .btn:has-text("Remove")');
    // Setting exactly what the solver plays must not change what the answer is worth.
    const [was, is] = await p.evaluate(async () => {
      const [{ Tree }, { SetTree }, { parse }, { parseRange }] = await Promise.all(["tree", "study-lock", "cards", "rangepicker"].map((f) => import(`/js/${f}.js`)));
      const r = ["22+,A2s+,KTs+,QTs+,JTs,T9s,98s,ATo+,KJo+", "22+,A2s+,K9s+,QTs+,JTs,T9s,98s,87s,ATo+,KJo+"].map((t) => parseRange(t).range);
      const board = parse("Kd8c5h2s7d");
      const t = new Tree({ board, pot: 20, stacks: [60, 60], ranges: r.map((x) => x.map((w, c) => w)), sizes: { riverBet: [0.75], riverRaise: [0.75] } });
      const v = await t.node([]);
      const i = v.acts.findIndex((a) => a.t === "b");
      const a = await t.node([i]);
      const s = new SetTree(t, [], new Map([...v.hands].map(([c, q]) => [c, q.freq])));
      const b = await s.node([i]);
      return [a.ev, b.ev];
    });
    ok(Math.abs(was - is) < 0.25, at(`a set strategy equal to GTO is answered alike, ${was.toFixed(2)} and ${is.toFixed(2)} bb`));
    await p.selectOption(".foe", "station");
    ok(await see(".foe-row", "folds far too little"), at("another opponent"));
    await tap(".back");
    ok(await see(".solve-bar", "Solve the river"), at("back to the form, with the spot kept"));
    ok((await p.locator('.set-done .sp-open:has-text("7♦"):not(:has-text("your own spot"))').count()) === 1, at("the solve is kept for the session"));
    await p.evaluate(() => document.querySelectorAll(".setup .other").forEach((d) => (d.open = true)));
    await tap('[aria-label^="River bets"] .chip-btn:text-is("33%")');
    await tap(".solve-bar .btn.main");
    await p.waitForSelector(".with:not([hidden])", { timeout: 60000 });
    await p.selectOption(".with", { index: 1 });
    ok(await see(".versus2 table", "no such size"), at("two solves next to each other"));
    await open({ mode: "flops", view: "groups" });
    // A river runout and one size, both solved here.
    await open({ mode: "solver", solve: true, board: "Kd8c5h2s", pot: 20, stacks: [90, 90], ranges: ["22+,ATs+,KTs+,AJo+", "22+,A8s+,KTs+,QJs,AJo+"], names: ["BB", "BTN"], title: "Test spot", rake: "none" });
    await p.waitForSelector(".tabs", { timeout: 60000 });
    await tap('.wk-more .tabs button:has-text("More")');
    await tap('.subs button:has-text("Runouts")');
    await tap('.run-top button:has-text("Strategy")');
    await tap('.run-tools button:has-text("Solve all")');
    ok(await p.waitForFunction(() => document.querySelectorAll(".run.filled").length === 48, null, { timeout: 90000 }).then(() => true, () => false), at("every river is solved"));
    ok(await see(".run-kinds", "Pairs the board") && await see(".runouts", "Each within (less than )?[\\d.]+% of the pot"), at("grouped, with the accuracy"));
    await tap('.subs button:has-text("Simplify")');
    await tap('.simple button:has-text("Work it out")');
    ok(await p.waitForSelector(".simple-row.best", { timeout: 100000 }).then(() => true, () => false), at("one size is priced"));
    await tap('.simple button:has-text("See it") >> nth=0');
    ok(await p.waitForFunction(() => /one size/.test(document.querySelector(".study h1")?.textContent) && document.querySelector(".study .tabs"), null, { timeout: 30000 }).then(() => true, () => false), at("and opens in the solver"));
    if (w === 1280) {
      // On a stored flop a strategy of one's own would need the flop solved here: that is not offered.
      await open({ mode: "flops", id: "btn-bb4-Kd8c5h", steps: [0] });
      await p.waitForSelector(".vsbar");
      ok(!(await p.locator('.btn:has-text("Set this strategy")').count()), at("no strategy to set on a flop"));
    }
    if (w === 1280) for (const x of [900, 940, 980]) {
      await p.setViewportSize({ width: x, height: 800 });
      await open({ mode: "preflop", line: ["f", "f", "f", "r2.5", "f"] });
      await now("BB");
      ok(await p.evaluate(() => { const [a, t, g] = [".wk-acts .tile", ".wk-felt", ".board13"].map((s) => document.querySelector(s).getBoundingClientRect()); return a.top < t.top && a.left > g.right; }) && (await wide()), `the answers stand beside the chart and above the table at ${x}`);
    }
    if (w === 1280) await p.setViewportSize({ width: w, height: h });
    ok(await wide(), at("no sideways scroll"));
    ok(!errs.length, at("no errors") + errs.join("\n"));
    await ctx.close();
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})();
