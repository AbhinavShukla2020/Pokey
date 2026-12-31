// NODE_PATH=<playwright>/node_modules URL=http://localhost:8231/ node quick-note.test.cjs   A quick note from Home, finishing it, and the log of a session.
// SHOTS=<folder> keeps pictures. The time a note takes is an estimate: the taps are real, their places and sizes are measured, and a thumb's
// speed is taken from a formula (Fitts: 0.1 s + 0.15 s for each doubling of distance over size) plus 0.45 s to find each next button.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const SHOTS = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const [w, h, theme] of [[390, 844, "dark"], [360, 640, "dark"], [1280, 800, "dark"], [390, 844, "light"]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 900, deviceScaleFactor: w < 500 ? 2 : 1, reducedMotion: w === 360 ? "reduce" : "no-preference" });
    await ctx.addInitScript((t) => {
      localStorage.setItem("pokey-theme", t);
      if (!localStorage["pokey:meta:settings"]) localStorage["pokey:meta:settings"] = JSON.stringify({ theme: t, game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 4 });
    }, theme);
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => errs.push(e.stack));
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load|ERR_INTERNET/.test(m.text()) && errs.push(m.text()));
    const at = `(${w} ${theme})`;
    const shot = async (n, full) => SHOTS && (await p.waitForTimeout(300), await p.screenshot({ path: `${SHOTS}/${n}-${w}-${theme}.png`, fullPage: !!full }));
    /** Nothing sideways, no small text, no small target in this part of the page. */
    const sound = async (part, what) => {
      const bad = await p.evaluate((sel) => {
        const out = [];
        if (document.documentElement.scrollWidth > innerWidth) out.push("the page scrolls sideways");
        for (const e of document.querySelectorAll(`${sel}, ${sel} *`)) {
          if (!e.checkVisibility() || e.closest("svg,.card,.felt,.sr-only")) continue;
          const own = [...e.childNodes].some((x) => x.nodeType === 3 && x.data.trim());
          if (own && parseFloat(getComputedStyle(e).fontSize) < 13) out.push(`small text: ${e.textContent.slice(0, 30)}`);
          const r = e.getBoundingClientRect();
          if (r.right > innerWidth + 0.5 || r.left < -0.5) out.push(`off the side: ${e.className || e.localName}`);
          if (own && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== "ellipsis" && getComputedStyle(e).display !== "inline") out.push(`cut off: ${e.textContent.slice(0, 30)}`);
          if (innerWidth < 900 && e.localName === "button" && !e.disabled && r.height < 43.5) out.push(`low button ${Math.round(r.height)}: ${e.textContent.slice(0, 30)}`);
        }
        return [...new Set(out)].slice(0, 6);
      }, part);
      ok(!bad.length, `${what} ${at} ${bad.join("; ")}`);
    };
    const meta = (kind) => p.evaluate((k) => import("/js/store.js").then((m) => m.all("meta").filter((d) => d.kind === k)), kind);

    /* the note */
    await p.goto(url + "#home");
    await p.waitForSelector(".hm-jot");
    await p.waitForSelector(".hm-lead");
    ok(await p.evaluate(() => { const r = document.querySelector(".hm-jot").getBoundingClientRect(); return r.top >= 0 && r.bottom < innerHeight * 0.7; }), `it stands on the first screen of Home, under the next step ${at}`);
    await shot("home");
    await sound(".hm-doors", "Home's row");
    let taps = 0;
    let model = 0;
    let app = 0;
    let last = null;
    const tap = async (sel) => {
      const l = p.locator(sel).first();
      await l.waitFor();
      await p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
      let r = await l.boundingBox();
      for (let i = 0; !r && i < 20; i++) await p.waitForTimeout(50), (r = await l.boundingBox()); // Home was drawn again in between
      const c = [r.x + r.width / 2, r.y + r.height / 2];
      model += 0.45 + 0.1 + (last ? 0.15 * Math.log2(Math.hypot(c[0] - last[0], c[1] - last[1]) / Math.min(r.width, r.height) + 1) : 0);
      last = c;
      taps++;
      // How long the app itself holds up the next tap: the work of this one and the picture after it.
      app = Math.max(app, await l.evaluate((e) => new Promise((done) => { const t = performance.now(); e.click(); requestAnimationFrame(() => setTimeout(() => done(performance.now() - t))); })));
    };
    await tap(".hm-jot");
    await p.waitForSelector(".qn .ranks");
    ok(/own rules about phones/.test(await p.innerText(".qn-known")), `the card room's rules are mentioned ${at}`);
    ok((await p.innerText(".hb-head h2")) === "Quick note" && (await p.locator(".hb-foot .main").isDisabled()), `a note needs its cards ${at}`);
    await shot("note-cards");
    await sound(".hb", "cards");
    const fits = () => p.evaluate(() => { const q = document.querySelector(".qn"); return q.scrollHeight <= q.clientHeight + 1; });
    ok(await fits(), `the cards fit without scrolling ${at}`);
    await tap('.qn .ranks button:text-is("A")');
    await tap('.qn .ranks button:text-is("K")');
    ok((await meta("note")).length === 0 && !(await p.locator(".qn-kind").first().isDisabled()), `two ranks ask for one more tap ${at}`);
    await shot("note-ranks");
    await tap(".qn-kind:text-is('Suited')");
    ok((await meta("note")).length === 1 && (await p.innerText(".hb-foot p")) === "Saved", `kept as soon as both cards are there ${at}`);
    await shot("note-seat");
    await sound(".hb", "seat");
    ok(await p.evaluate(() => document.activeElement.textContent === "Your seat"), `the question is what a screen reader hears next ${at}`);
    await tap(".qn-big:text-is('CO')");
    await shot("note-did");
    await sound(".hb", "what happened");
    await tap(".qn-big:text-is('Raised')");
    await shot("note-players");
    await sound(".hb", "players");
    await tap(".qn-big:text-is('2')");
    await shot("note-end");
    await sound(".hb", "how it ended");
    await tap(".qn-big:text-is('Showdown')");
    ok((await p.locator(".qn-big.ok").isDisabled()) && (await fits()), `a result needs an amount, and the keys fit ${at}`);
    await tap(".qn-keys .qn-big:text-is('4')");
    await tap(".qn-keys .qn-big:text-is('5')");
    await shot("note-won");
    await sound(".hb", "result");
    await tap(".qn-big.ok");
    await shot("note-line");
    await sound(".hb", "a line");
    await tap(".hb-foot .main");
    console.log(`     ${taps} taps, about ${model.toFixed(1)} s for a thumb (estimated); the app's longest pause after a tap: ${Math.round(app)} ms ${at}`);
    ok(taps === 12 && model < 11, `everything but the line in ${taps} taps ${at}`);
    const [note] = await meta("note");
    ok(note.seat === "CO" && note.did === "raise" && note.players === 2 && note.end === "show" && note.won === 45 && note.hand === "AKs" && !("cards" in note) && !("session" in note), `what was tapped is what is kept ${at}`);
    await p.waitForSelector(".hm-side");
    ok(/1\s*to finish/.test(await p.innerText(".hm-side")), `Home says what waits ${at}`);

    /* offline, with nothing but the cards, by keyboard, and closed at once */
    await ctx.setOffline(true);
    await p.click(".hm-jot");
    await p.waitForSelector(".qn .ranks");
    ok(!/phones/.test(await p.innerText(".qn")), `the rules are not said twice ${at}`);
    for (const k of ["7", "7"]) await p.keyboard.press(k);
    await p.waitForSelector("text=Your seat");
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => /2/.test(document.querySelector(".hm-side b")?.textContent));
    ok((await meta("note")).some((x) => x.hand === "77" && !x.cards) && (await meta("note")).length === 2, `two cards alone are enough, without a connection ${at}`);
    await ctx.setOffline(false);
    await p.reload();
    await p.waitForSelector(".hm-side");
    ok(/2\s*to finish/.test(await p.innerText(".hm-side")), `and both are there after a restart ${at}`);
    await shot("home-after");

    /* finishing */
    await p.click(".hm-side");
    await p.waitForSelector(".nt-todo .nt-row");
    ok((await p.locator(".nt-todo .nt-row").count()) === 2 && (await p.locator(".hh-enter .btn", { hasText: "Quick note" }).count()) === 1, `My hands lists them, and a note is one tap from here ${at}`);
    await shot("hands");
    await sound(".hh", "My hands");
    await p.locator(".nt-row", { hasText: "AK suited, CO, raised" }).click();
    await p.waitForSelector("text=How many players were dealt in?");
    ok(/You had AK suited\. You were in CO\. You raised before the flop\. Two players saw the flop\. It went to a showdown\. You won \$45\./.test((await p.innerText(".hb-told")).replace(/\s+/g, " ")), `the note stands beside the questions ${at}`);
    ok((await p.locator(".hb-foot .main").isDisabled()) && !/\$1|200|8 players/.test(await p.innerText(".hb-body")), `nothing is taken for granted ${at}`);
    await shot("finish-1");
    await sound(".hb", "questions");
    await p.click(".hb-choice .btn:text-is('8 or 9')");
    await p.click(".hb-choice .btn:text-is('$1/$2')");
    await p.waitForSelector("text=How much could you lose?");
    await shot("finish-stacks");
    await sound(".hb", "stacks");
    await p.click(".hb-choice .btn:text-is('$200')");
    await p.waitForSelector(".hb-opts");
    ok(/8 players, \$1\/\$2, \$200 each/.test(await p.innerText(".hb-table summary")) && (await p.locator(".hb-row .chip-btn[aria-pressed=true]").first().innerText()) === "CO", `then the present builder goes on with it ${at}`);
    await p.click("[aria-label=Undo]");
    await p.waitForSelector("text=How much could you lose?");
    await p.click("text=I don't remember, take $200");
    await p.click("text=Everyone folds to you");
    await p.click(".hb-opts .btn:has-text('Call')");
    await p.click(".hb-jump .chip-btn:text-is('BB')");
    await p.click(".hb-opts .btn:has-text('Check')");
    ok(/Your note says that you raised before the flop\. Here you do not/.test(await p.innerText(".hb-foot")), `where the two do not fit it says so ${at}`);
    await shot("finish-differs");
    for (let i = 0; i < 3; i++) await p.click("[aria-label=Undo]"); // the check, the folds, the call
    ok(/did not note the suits/.test(await p.innerText(".hb-body")), `the suits that stand in are called that ${at}`);
    // The flop brings the very king that stands in: it is free, and another one takes its place.
    const own = () => p.locator(".hb-body [aria-label='Your cards'] .card").evaluateAll((l) => l.map((e) => e.className.match(/s-(\w)/)[1]));
    const [before] = await own();
    const standing = { s: "spades", h: "hearts", d: "diamonds", c: "clubs" }[before];
    await p.click(".hb-opts .btn:has-text('Raise')");
    await p.click(".hb-sizes .btn >> nth=1");
    await p.click(".hb-jump .chip-btn:text-is('BB')");
    await p.click(".hb-opts .btn:has-text('Call')");
    for (const [r, s] of [["K", standing], ["8", "clubs"], ["5", "hearts"]]) { await p.click(`.hb .ranks button:text-is("${r}")`); await p.click(`.hb .suits [aria-label=${s}]`); }
    const after = await own();
    ok(after[0] === after[1] && after[0] !== before, `the king that stood in makes room on the flop, and both stay suited ${at} ${before} ${after}`);
    await shot("finish-stand");
    await p.click(".hb-opts .btn:has-text('Check')");
    await p.click(".hb-opts .btn:has-text('Bet')");
    await p.click(".hb-sizes .btn >> nth=1");
    await p.click(".hb-opts .btn:has-text('Fold')");
    ok(/Your note says \+\$45, this hand comes to about \+\$\d+\./.test(await p.innerText(".hb-foot")), `a result far from the note is pointed out ${at} ${await p.innerText(".hb-foot p")}`);
    await shot("finish-end");
    await p.click(".hb-foot .main");
    await p.waitForSelector(".hh-side .judged");
    const side = await p.innerText(".hh-side");
    ok(/Your note: You had AK suited\. You were in CO/.test(side) && /Guessed: The stacks, taken as \$200 each; The suit of your A, taken as \w+; The suit of your K/.test(side), `it is reviewed like any hand, with the note and what was guessed ${at} ${side.match(/Guessed.*/)?.[0]}`);
    await shot("review", true);
    ok((await meta("note")).filter((x) => x.done).length === 1 && Math.abs((await meta("hands"))[0].hands[0].when - note.when) < 1, `the hand has the time it was played ${at}`);
    await p.click(".hh-bar .back");
    await p.waitForSelector(".hand-row");
    ok((await p.locator(".nt-todo .nt-row").count()) === 1, `and leaves the list ${at}`);
    // Changing and deleting one.
    await p.click(".nt-list .ticon");
    await p.waitForSelector(".qn-tab");
    await p.click(".qn-tab:has-text('A line')");
    await p.fill(".qn-pad input", "limped, set on the turn");
    ok((await meta("note")).some((x) => x.text === "limped, set on the turn"), `a line is kept while it is typed ${at}`);
    await p.click("text=Delete this note");
    ok((await meta("note")).length === 2, `one tap deletes nothing ${at}`);
    await p.click("text=Tap again to delete it");
    await p.waitForFunction(() => !document.querySelector(".nt-todo"));
    ok((await meta("note")).length === 1, `two do ${at}`);

    /* the log */
    await p.click(".nt-log");
    await p.waitForSelector("text=Start a session");
    await shot("log-empty", true);
    await sound(".nt", "an empty log");
    await p.click(".nt-card .btn.main");
    ok(/bought in for/.test(await p.innerText(".nt-card .bad")), `a session needs its buy-in ${at}`);
    ok(/Ten more|Warm up/.test(await p.innerText(".nt-warm .btn")), `the ten hands before it are offered ${at}`);
    await p.click(".nt-quick .chip-btn:text-is('$100')");
    ok((await p.inputValue(".nt-field input")) === "100", `a usual buy-in is one tap ${at}`);
    await p.fill(".nt-field input", "$200");
    await p.keyboard.press("Enter");
    await p.waitForSelector(".nt-now");
    await p.click(".nt-now .btn.main");
    for (const k of ["Q", "h", "Q", "s"]) await p.keyboard.press(k);
    ok((await meta("note")).some((x) => x.cards?.length === 2 && !x.hand), `suits can still be said ${at}`);
    await p.click(".qn-big:text-is('UTG')");
    await p.click(".hb-foot .main");
    await p.waitForSelector(".nt-todo .nt-row");
    ok(/in for \$200/.test(await p.innerText(".nt-now")) && (await p.locator(".nt-todo .nt-row").count()) === 1, `a note taken now belongs to it ${at}`);
    await p.click("text=Add a buy-in");
    await sound(".nt", "adding a buy-in");
    await p.click(".nt-more .chip-btn:text-is('+$200')");
    await p.waitForFunction(() => /in for \$400 in 2 buy-ins/.test(document.querySelector(".nt-now").innerText));
    await p.click("text=Add a buy-in");
    await p.click("text=Take back $200");
    await p.waitForFunction(() => /in for \$200\./.test(document.querySelector(".nt-now").innerText));
    await p.click("text=Add a buy-in");
    await p.fill(".nt-more input", "100");
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => /in for \$300/.test(document.querySelector(".nt-now").innerText));
    await shot("log-running", true);
    await sound(".nt", "a running session");
    // The session's own table and blinds are known: only the stacks are asked.
    await p.click(".nt-todo .nt-row");
    await p.waitForSelector("text=How much could you lose?");
    ok(/8 players, \$1\/\$2, you in UTG/.test(await p.innerText(".hb-body")), `the session answers what it can ${at}`);
    await p.keyboard.press("Escape");
    await p.click("text=End session");
    await p.fill(".nt-field:has-text('Cashed out') input", "420");
    await p.fill(".nt-field:has-text('Hours') input", "3.5");
    await shot("log-end", true);
    await sound(".nt", "ending a session");
    await p.click(".nt-card .btn.main");
    await p.waitForSelector(".nt-play .btn.main");
    ok(/Finish the last hand/.test(await p.innerText(".nt-play")) && /luck alone usually moves/.test(await p.innerText(".nt-money")) && !/\$/.test(await p.innerText(".nt-play")), `after it the hands come first, and the money stands apart ${at}`);
    await sound(".nt", "after the session");
    await p.click(".back");
    await p.waitForSelector(".nt-sum");
    const sum = await p.innerText(".nt-sum");
    ok(/\+\$120/.test(sum) && /3 h 30 min/.test(sum) && /says almost nothing about how well you play/.test(sum) && /judge your decisions/.test(sum) && !/(per|an) hour\b(?!s)/.test(sum.replace(/hands an hour/g, "")), `the total is money and hours, with what it is worth ${at}`);
    await shot("log", true);
    await sound(".nt", "the log");
    await p.click(".nt-past");
    await p.waitForSelector("text=Delete this session");
    ok(/In for \$300, out with \$420/.test(await p.innerText(".nt-money")) && (await p.locator(".nt-todo .nt-row").count()) === 1, `a past session opens with its hands ${at}`);
    await shot("log-one", true);

    /* practice knows nothing of it */
    const same = await p.evaluate(async () => { const s = await import("/js/store.js"); return s.all("sessions").length + s.all("cards").length; });
    ok(same === 0, `no practice session and no card for review ${at}`);
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("progress")));
    await p.waitForSelector(".progress h1, .progress h2");
    ok(!/\$120|QhQs/.test(await p.innerText(".progress")), `nothing of it in Progress ${at}`);
    await ctx.close();
  }
  ok(!errs.length, "no errors" + (errs.length ? ": " + errs.join("\n") : ""));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
