// NODE_PATH=<playwright>/node_modules URL=... node hand-draft.test.cjs   A hand half entered is there again after Close, Escape, the back
// button and a reload, card by card; it goes once the hand is used or begun anew. SHOTS=<folder> takes pictures.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const SHOTS = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const [w, h] of [[390, 844], [1280, 800]]) {
    const at = `(${w})`;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: "reduce", serviceWorkers: "block" });
    await ctx.addInitScript(() => {
      if (localStorage.seeded) return;
      localStorage.seeded = "1";
      localStorage["pokey:meta:settings"] = JSON.stringify({ at: 5, game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 4 });
      localStorage["pokey:meta:note-a"] = JSON.stringify({ at: 5, kind: "note", when: Date.now() - 36e5, hand: "AKs", seat: "CO", did: "raise" });
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(30000);
    p.on("pageerror", (e) => errs.push(e.stack));
    const shot = (n) => SHOTS && p.screenshot({ path: `${SHOTS}/draft-${n}-${w}.png` });
    const list = async () => { await p.evaluate(() => import("/js/app.js").then((m) => m.go("more", { page: "hands" }))); await p.waitForSelector(".hh-enter .btn.main"); };
    const enter = async () => { await p.click(".hh-enter .btn.main"); await p.waitForSelector(".hb-foot"); };
    const draft = () => p.evaluate(() => import("/js/store.js").then((m) => Object.keys(m.get("meta", "draft-hand")?.of || {})));
    const pick = async (r, s) => { await p.click(`.hb .ranks button:text-is("${r}")`); await p.click(`.hb .suits [aria-label=${s}]`); };
    const cards = () => p.$$eval(".hb .picker .card", (l) => l.map((x) => x.textContent).join(" "));
    const acts = () => p.$$eval(".hb-act", (l) => l.map((x) => x.textContent));
    const gone = () => p.waitForSelector(".hb", { state: "detached" });
    const again = ".hb-back";

    await p.goto(url + "#more");
    await p.waitForSelector(".mo-hands");
    await list();
    await enter();
    ok(!(await p.$(again)), `the first hand starts empty ${at}`);
    await p.click(".hb-head [aria-label=Close]");
    await gone();
    ok(!(await draft()).length, `opened and closed: nothing is kept ${at}`);

    // One card, then Close.
    await enter();
    await p.click(".hb-row .chip-btn:text-is('CO')");
    await pick("A", "hearts");
    await p.click(".hb-head [aria-label=Close]");
    await gone();
    ok(/Kept/.test(await p.evaluate(() => document.body.innerText)), `closing says that it is kept ${at}`);
    await enter();
    ok((await cards()) === "A♥" && (await p.getAttribute(".hb-row .chip-btn:text-is('CO')", "aria-pressed")) === "true" && (await p.$(again)), `one card and the seat are back after Close ${at}: ${await cards()}`);
    await shot("back");
    // On to the flop, two of its cards, then the back button.
    await pick("K", "diamonds");
    await p.click("text=Everyone folds to you");
    await p.click(".hb-fast .chip-btn:text-is('$10')");
    await p.click(".hb-jump .chip-btn:text-is('BB')");
    await p.click(".hb-opts .btn:has-text('Call')");
    await pick("K", "spades");
    await pick("8", "clubs");
    const [was, did] = [await cards(), await acts()];
    await p.goBack();
    await gone();
    await list();
    await enter();
    ok((await cards()) === was && (await acts()).join() === did.join(), `two cards of the flop and every action are back after the back button ${at}: ${await cards()}`);
    await pick("5", "hearts");
    await p.click(".hb-opts .btn:has-text('Check')");
    await p.click(".hb-opts .btn:has-text('Bet')");
    await p.fill(".hb-size input", "17");
    // A reload, with a bet half typed.
    await p.reload();
    await p.waitForSelector(".hh-enter .btn.main, .mo-hands");
    await list();
    await enter();
    ok((await p.inputValue(".hb-size input")) === "17", `a sum half typed is back after a reload ${at}`);
    await p.click(".hb-size .main");
    ok((await acts()).some((t) => /\$17/.test(t)), `and can be used ${at}`);
    await shot("flop");
    for (let i = 0; i < 3; i++) await p.click(".hb-foot [aria-label=Undo]");
    ok(/^A♥ K♦/.test(await cards()) && (await acts()).length && !(await acts()).some((t) => /17|check/i.test(t)), `undo goes back past the reload ${at}: ${await cards()}`);
    await p.keyboard.press("Escape");
    await gone();
    await enter();
    await p.click(".hb-back .btn");
    await p.waitForFunction(() => !document.querySelector(".hb-back"));
    ok((await cards()) === "" && !(await acts()).length && !(await draft()).length, `Start over clears it ${at}`);

    // Used: no draft is left.
    await pick("Q", "hearts");
    await pick("Q", "spades");
    await p.click("text=Everyone folds to you");
    await p.click(".hb-fast .chip-btn >> nth=0");
    await p.click(".hb-foot .main");
    await p.waitForSelector(".hh-room");
    ok(!(await draft()).length, `a hand that is used leaves no draft ${at}`);
    await list();

    // A quick note told to the end has a draft of its own.
    await p.click(".nt-todo .nt-row");
    await p.click(".hb-choice .btn:text-is('8 or 9')");
    await p.click(".hb-choice .btn:text-is('$1/$2')");
    await p.keyboard.press("Escape");
    await gone();
    await enter();
    ok(!(await p.$(again)), `a new hand does not start from the note's ${at}`);
    await p.keyboard.press("Escape");
    await gone();
    await p.click(".nt-todo .nt-row");
    ok(/How much could you lose/.test(await p.innerText(".hb-pad")), `the note goes on at the question it was left at ${at}`);
    await p.keyboard.press("Escape");
    await gone();

    // Words typed and not read yet.
    await p.evaluate(() => import("/js/hand-builder.js").then((m) => void m.openText(() => {})));
    await p.fill(".hb textarea", "I raise AKs on the button");
    await p.click(".hb-head [aria-label=Close]");
    await gone();
    await p.reload();
    await p.waitForSelector(".hh-enter, .mo-hands");
    await p.evaluate(() => import("/js/hand-builder.js").then((m) => void m.openText(() => {})));
    ok((await p.inputValue(".hb textarea")) === "I raise AKs on the button", `words are back too ${at}`);
    await p.keyboard.press("Escape");
    // A damaged draft opens the empty form.
    await p.evaluate(() => import("/js/store.js").then((m) => m.put("meta", "draft-hand", { kind: "draft", of: { new: { when: Date.now(), hand: { n: 8, acts: 3 } } } })));
    await list();
    await enter();
    ok(!(await p.$(again)) && (await cards()) === "", `a damaged draft does no harm ${at}`);
    await ctx.close();
  }
  ok(!errs.length, "no errors" + (errs.length ? ": " + errs.slice(0, 3).join("\n") : ""));
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
