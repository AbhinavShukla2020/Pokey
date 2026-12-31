// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node beginner.test.cjs
// Beginner mode as a new player meets it: one tap on the first visit, clear hands, honest words that explain themselves, the next step, a simpler
// Study, and all of it gone again with one switch in Settings.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let [passed, failed] = [0, 0];
const ok = (x, what) => (x ? (passed++, console.log("ok   " + what)) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, height, theme] of [[360, 740, "dark"], [390, 844, "dark"], [1280, 800, "dark"], [390, 844, "light"]]) {
    const at = `${w}${theme === "light" ? ", light" : ""}: `;
    const ctx = await b.newContext({ viewport: { width: w, height } });
    const p = await ctx.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    await p.addInitScript(() => (window.pokeyAllSpots = false)); // as players have it
    const go = (...a) => p.evaluate((x) => import("/js/app.js").then((m) => m.go(...x)), a);
    const settings = () => p.evaluate(() => import("/js/store.js").then((m) => m.get("meta", "settings")));
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    await p.goto(url);
    if (theme === "light") await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("theme", "light")));
    await p.click(".ld-play");
    await p.waitForSelector(".playing .hm-hand .act:not(.empty)");
    await p.waitForTimeout(600);
    await p.click(".hm-hand .act >> nth=1");
    await p.waitForTimeout(600);
    await p.click(".hm-dock .btn.main");
    await p.waitForSelector(".asking .su-new");
    ok((await p.locator(".su-game").count()) === 4, at + "the question how they play is there as before");
    ok(await p.evaluate(() => { const bar = document.querySelector("#rail").getBoundingClientRect(); const r = document.querySelector(".asking .su-game:last-child").getBoundingClientRect(); return r.bottom <= (innerWidth < 761 ? bar.top : innerHeight) && document.querySelector(".su-new").getBoundingClientRect().height >= 44; }), at + "every answer is in view without scrolling");
    ok(!(await settings())?.beginner, at + "nothing is on before the tap");
    await p.click(".su-new");
    const s = await settings();
    ok(s.beginner === true && s.game === "unsure", at + "one tap answers both questions");
    ok(/wrong play is still called wrong/.test(await p.locator(".su").innerText()), at + "what it means is said");
    await p.waitForTimeout(400);
    await p.click(".su .btn.main");

    await go("practice", { mode: "endless" });
    const seen = [];
    let up = "";
    let wrong = 0;
    for (let i = 0; i < 24 && !up; i++) {
      await p.waitForFunction(() => document.querySelector(".pr-dock .acts:not(.told) .act")?.innerText.trim(), null, { timeout: 30000 });
      await p.waitForTimeout(450);
      const labels = await p.locator(".pr-dock .act").allInnerTexts();
      if (i < 3) ok(labels.length === 2 && !/\d.*bb|to \d/.test(labels.join()), at + `question ${i + 1}: two choices, no sizes`);
      if (!i) ok(!/Equity|Stack to pot/.test(await p.locator(".pr-figs").innerText()), at + "no equity to work out");
      // Answer number three is wrong on purpose. The right one is found by answering like the solver, which the page knows.
      const best = await p.evaluate(async () => {
        const m = await import("/js/practice-open.js");
        const l = m.openRun();
        const { replay } = await import("/js/drills.js");
        const { mainOf, kindOf } = await import("/js/model.js");
        const q = l?.q;
        const a = q?.a || q?.d || q;
        const d = await replay({ ...a, k: a.k, c: a.c, p: a.p }, {}).catch(() => null);
        return d && kindOf(d.acts[mainOf(d)]);
      });
      seen.push(best);
      const names = labels.map((x) => x.toLowerCase());
      const top = names.findIndex((x) => x.startsWith(best === "raise" ? "raise" : best));
      const pick = i === 2 ? (top + 1) % names.length : top;
      await p.locator(".pr-dock .act").nth(Math.max(0, pick)).click();
      await p.waitForSelector(".pr-fb .co-lead", { timeout: 8000 }).catch(async (e) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/stuck.png` }); console.log(labels, best, pick); throw e; });
      await p.waitForTimeout(450); // a tap within 300 ms is taken for the second half of a double tap
      if (i === 2) {
        wrong++;
        ok(/^(Mistake|Blunder)/.test(await p.locator(".pr-grade h3").innerText()) && / is a (small |big )?mistake here\./.test(await p.locator(".co-lead").innerText()), at + "a wrong play is called wrong, and the words begin with it");
        ok(/Better: .*Costs about|Better: /.test(await p.locator(".pr-grade").innerText()) && !/%/.test(await p.locator(".pr-grade").innerText()), at + "with the better play, and no percentage");
        ok(await p.evaluate(() => { const next = document.querySelector(".pr-next").getBoundingClientRect(); const l = document.querySelector(".co-low p"); const r = (l?.offsetHeight ? l : document.querySelector(".co-tip")).getBoundingClientRect(); return innerWidth > 980 || r.bottom <= next.top + 1; }), at + "the reason and what comes under it are in view above Next");
        ok(!(await p.locator(".pr-fb .seg").isVisible()), at + "charts wait behind one tap");
        const t = p.locator(".co-lead .term, .co-tip .term").first();
        ok((await t.count()) === 1, at + "words can be tapped");
        // Pressed where a finger would: the areas of two words near each other overlap, and the word under the finger takes the tap (glossary.js).
        await t.scrollIntoViewIfNeeded();
        const mid = await t.boundingBox();
        await p.mouse.click(mid.x + mid.width / 2, mid.y + mid.height / 2);
        ok((await p.locator(".term-note p").innerText()).length > 15, at + "and say what they mean");
        await p.locator(".term-note .term-x").click();
        await p.locator(".pr-deep summary").click();
        await p.waitForSelector(".pr-deep .seg");
        await p.waitForTimeout(300);
        ok((await p.locator(".pr-deep .seg + div > *").count()) > 0, at + "one tap brings the chart");
        ok(/\|new$/.test(await p.evaluate(async () => { const { spotKey } = await import("/js/coach.js"); return spotKey({ decision: { key: "pf|", street: 0, board: [], hero: { cards: [1, 2] } }, chosen: 0 }); })), at + "Claude's answers are kept apart from those for others");
      }
      if (await p.locator(".bg-up").count()) up = await p.locator(".bg-up").innerText();
      else ok(!i || /Step 1 of 4/.test(await p.locator(".bg-line").innerText()), at + `answer ${i + 1}: where the player stands`);
      if (i === 2) ok(await wide(), at + "nothing runs off the side");
      if (!up) await p.click(".pr-next");
    }
    ok(/Step 2 of 4/.test(up) && /10 right with no more than 2 wrong/.test(up), at + `the next step comes after ${seen.length} answers and says why`);
    ok(await p.evaluate(() => { const r = document.querySelector(".bg-up").getBoundingClientRect(); return r.top >= 0 && r.bottom <= (innerWidth > 980 ? innerHeight : document.querySelector(".pr-next").getBoundingClientRect().top); }), at + "in view at once");
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/6-up-${w}${theme === "light" ? "-light" : ""}.png` });
    ok(seen.length === 11, at + "ten right and one wrong are eleven answers");
    ok(new Set(seen).size > 1, at + "with more than one kind of answer");

    await go("practice", {});
    await p.waitForSelector(".bg-step");
    ok(/Step 2 of 4/.test(await p.locator(".bg-step").innerText()) && (await wide()), at + "Practice shows the step");

    await go("study");
    await p.waitForSelector(".bg-study .board13");
    ok(!(await p.locator(".study-body .lens").first().isVisible()) && (await wide()), at + "Study: the chart alone at first");
    await p.locator('.board13 [data-k="16"]').click();
    await p.waitForSelector(".sx:not([hidden]) .sx-text");
    ok((await p.locator(".sx-text").innerText()).length > 20, at + "a tapped hand has its reason");
    await p.click(".bg-all");
    ok((await p.locator(".study-body .lens").first().isVisible()) && (await p.locator(".head > .seg").isVisible()), at + "everything else is one tap away");
    await p.click(".bg-all");

    await go("more", { page: "settings" });
    await p.waitForSelector(".mo-fold");
    for (const x of (await p.locator(".mo-fold:not([open]) > summary").all()).reverse()) await x.click(); // on a phone the groups are closed rows
    const box = p.getByRole("switch", { name: /Beginner mode/ });
    ok(await box.isChecked(), at + "Settings has the switch");
    const ev = p.getByRole("switch", { name: /Show values/ });
    ok(!(await ev.isChecked()), at + "values are off with it");
    await box.click();
    ok((await settings()).beginner === false && (await ev.isChecked()), at + "off again in one tap, and values are back");
    await go("practice", { drill: "open" });
    await p.waitForSelector(".pr-dock .acts:not(.told) .act");
    ok(/Raise to|to 2/.test((await p.locator(".pr-dock .act").allInnerTexts()).join(" ")), at + "buttons have their sizes again");
    await go("study", { mode: "preflop" });
    await p.waitForSelector(".board13");
    ok((await p.locator(".bg-top").count()) === 0 && (await p.locator(".bg-study").count()) === 0, at + "and Study is whole");
    ok(!errs.length, at + `no errors ${errs.join(" ").slice(0, 300)}`);
    await ctx.close();
  }
  // Somebody with a history and no answer yet is asked how they play, not whether they are new.
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await p.goto(url);
  await p.evaluate(() => import("/js/store.js").then((m) => m.put("sessions", "old", { start: Date.now() - 1e8, drill: "open", mode: "drill", hands: [{ t: Date.now() - 1e8, k: "pf|", d: "open", s: 0, c: [51, 50], b: [], p: "UTG", a: 1, acts: ["f", "r2.5"], f: [0, 100], e: null, g: "best", l: null, pot: 1.5 }] })));
  await p.evaluate(() => import("/js/app.js").then((m) => (m.go("practice"), m.go("home"))));
  await p.waitForSelector(".su-game");
  ok((await p.locator(".su-new").count()) === 0 && (await p.locator(".bg-step").count()) === 0, "a player with a history sees nothing of it");
  await b.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
