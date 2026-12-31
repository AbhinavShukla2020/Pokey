// NODE_PATH=<playwright>/node_modules URL=http://localhost:8181/ node screen.test.cjs   My playbook at 390 and 1280 px, black and light: looked up from
// Home and Practice, made by hand and from an answer, checked, drilled, and told apart from what cannot be checked. 
// Goes by the flops of the app. LIBRARY=<folder with index.json and the flops> takes others; LIBRARY=none: only what a plan says when no solved flop fits.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const { entries } = require("../../web/js/stored.js");
const listed = (dir) => entries(JSON.parse(fs.readFileSync(path.join(dir, "index.json"))));
const url = process.env.URL || "http://localhost:8123/";
const out = path.join(process.env.OUT || path.join(process.env.TMPDIR || "/tmp", "chk"), "playbook");
fs.mkdirSync(out, { recursive: true });
const own = path.join(__dirname, "../../web/data/flops");
const lib = process.env.LIBRARY === "none" ? "" : process.env.LIBRARY || (listed(own).length > 24 ? own : "");
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const every = (a) => ({ strong: a, top: a, draw: a, weak: a, miss: a });
const base = { kind: "playbook", seats: 8, street: "flop", facing: "check", pot: "raised", players: 2 };
const PLANS = {
  "playbook-many": { ...base, made: 2, hero: "CO", players: 3, does: every("check") },
  "playbook-fish": { ...base, made: 1, hero: "CO", flop: { high: "low" }, does: { ...every("check"), strong: "big" }, note: "Fish at my table never fold a pair." },
};
const STUDY = lib && listed(lib).find((x) => x.match === "btn-bb").id;
(async () => {
  const b = await chromium.launch();
  for (const [w, theme, whole] of [[390, "dark", true], [1280, "light", true], [390, "light", false], [1280, "dark", false]]) {
    const at = `${w} ${theme}: `;
    const full = whole && !!lib;
    const errs = [];
    const ctx = await b.newContext({ viewport: { width: w, height: w < 500 ? 844 : 800 }, hasTouch: w < 500, reducedMotion: "reduce", serviceWorkers: "block" });
    // The passes without a check get four flops of the pot: too few for a verdict.
    if (lib) await ctx.route("**/data/flops/*", (r) => {
      const f = path.join(lib, path.basename(new URL(r.request().url()).pathname));
      if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: "" });
      if (!f.endsWith(".json")) return r.fulfill({ body: fs.readFileSync(f), contentType: "application/octet-stream" });
      const l = listed(lib);
      return r.fulfill({ json: full ? l : l.filter((x) => x.match === "btn-bb" && x.board[0] === "A").slice(0, 4) });
    });
    await ctx.addInitScript(([docs]) => {
      window.pokeyOneRiver = true; // flops with one river size count too (js/menu.js)
      window.pokeyAllSpots = false; // the dev server deals every kind of spot otherwise
      if (localStorage.seeded) return;
      localStorage.seeded = "1";
      for (const [id, d] of Object.entries(docs)) localStorage["pokey:meta:" + id] = JSON.stringify({ at: 5, ...d });
    }, [{ settings: { game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 0, theme, coach: "ask" }, ...PLANS, "live-now": { kind: "live", start: Date.now() - 36e5, sb: 1, bb: 2, n: 8, in: 200 }, "note-one": { kind: "note", when: Date.now() - 18e5, hand: "AKs" } }]);
    const p = await ctx.newPage();
    p.setDefaultTimeout(240000);
    p.on("pageerror", (e) => errs.push(e.stack));
    const shot = (n) => p.screenshot({ path: path.join(out, `${w}-${theme}-${n}.png`) });
    const narrow = async (what) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".hb,.screen")].every((x) => x.scrollWidth <= x.clientWidth + 1)), at + what + " fits the width");
    const go = (n, o) => p.evaluate(([x, y]) => import("/js/app.js").then((m) => m.go(x, y)), [n, o]);
    /** The first action, given like a player would: a tap right after the cards appear counts as a slip. On through the hands before the flop that fill the wait for a drill's first flop. */
    const answer = async () => {
      for (let i = 0; i < 12; i++) {
        await p.waitForSelector(".pr-dock .act");
        await p.waitForTimeout(900);
        const flop = / pot/.test(await p.textContent(".pr-spot b"));
        if (flop) await shot("question");
        await p.click(".pr-dock .act >> nth=0");
        await p.waitForSelector(".pr.done .pr-grade");
        if (flop) return true;
        await p.waitForTimeout(900);
        await p.click(".pr-next");
        await p.waitForSelector(".pr:not(.done)");
      }
      return false;
    };
    await p.goto(url + "#home");

    /* one tap from Home, also while a session runs and a hand waits to be finished */
    await p.waitForSelector(".hm-book");
    await shot("home");
    await narrow("Home");
    await p.click(".hm-book");
    await p.waitForSelector(".pb-sheet .pb-look");
    ok((await p.locator(".pb-sheet .pb-card").count()) === 2, at + "one tap from Home shows the plans");
    await p.click(".pb-sheet .chip-btn:text-is('CO')");
    await p.click(".pb-sheet .chip-btn:text-is('Jack or lower')");
    await shot("look-up");
    await narrow("the look-up");
    ok(/Fish at my table/.test(await p.textContent(".pb-sheet .pb-card")) && /Your note/.test(await p.textContent(".pb-sheet .pb-card")), at + "the plan is read without opening it, with the player's own note marked as theirs");
    const small = await p.evaluate(() => [...document.querySelectorAll(".pb-sheet button")].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 43).map((x) => x.textContent || x.ariaLabel));
    if (w < 500) ok(!small.length, at + `every button is big enough for a thumb (${small.join(", ")})`);
    await p.click(".pb-sheet .chip-btn:text-is('BTN')");
    await p.click(".pb-sheet .chip-btn:text-is('Ace-high')");
    ok((await p.locator(".pb-sheet .pb-card").count()) === 0, at + "no plan for the button yet, and the cutoff's do not stand in for it");

    /* by hand, begun with what was looked up */
    await p.click(".pb-sheet .btn:has-text('Make a plan for this')");
    await p.waitForSelector(".pb-form");
    await p.click(".pb-foot .main");
    ok(/pick at least one/.test(await p.textContent(".pb-foot .bad")), at + "an empty plan is not kept");
    await p.click(".pb-form [aria-label='Against'] .chip-btn:text-is('BB')");
    await p.click(".pb-form [aria-label='With every hand'] .chip-btn:text-is('Bet small')");
    await p.click(".pb-form [aria-label='Strong hands'] .chip-btn:text-is('Check')");
    ok((await p.textContent(".pb-said b")) === "Check with strong hands, bet small with everything else.", at + "the plan is written as it is made: " + (await p.textContent(".pb-said b")));
    await shot("form");
    ok(await p.evaluate(() => {
      const body = document.querySelector(".pb-sheet .hb-body");
      const said = document.querySelector(".pb-said").getBoundingClientRect();
      const row = [...document.querySelectorAll(".pb-row h3")].find((x) => x.textContent === "Flop");
      row.scrollIntoView({ block: "start" });
      return said.bottom <= body.getBoundingClientRect().top + 1 && row.getBoundingClientRect().top >= document.querySelector(".pb-said").getBoundingClientRect().bottom - 1;
    }), at + "the sentence on top covers no heading");
    await shot("form-flop");
    await narrow("the form");
    await p.click(".pb-foot .main");
    await p.waitForSelector(".pb-sheet", { state: "detached" });
    await p.click(".hm-book");
    await p.waitForSelector(".pb-sheet .pb-card");
    ok(/Not checked/.test(await p.textContent(".pb-sheet .pb-card")), at + "a new plan is not called right");
    await p.click(".pb-sheet .pb-card");
    if (!full) {
      const n = lib ? "Only 4 of our solved flops fit" : "None of our solved flops fits";
      await p.waitForSelector(`.pb-check >> text=${n}`);
      ok(!(await p.locator(".pb-check .btn, .pb-head").count()), at + "too few solved flops: how many there are, no verdict and no button");
      await shot("too-few");
    } else {
      await p.waitForSelector(".pb-check .pb-head");
    ok(/Not checked yet/.test(await p.textContent(".pb-head")), at + "nor is it on its own page");
    ok(/\d+ solved flops fit this plan/.test(await p.textContent(".pb-check")), at + "how many flops fit is said before");
    }
    await narrow("a plan");

    /* what cannot be checked */
    await go("playbook", { plan: "many" });
    await p.waitForSelector(".pb-check >> text=Can't check this one");
    ok(!(await p.locator(".pb-check .btn").count()) && /nothing to deal/.test(await p.textContent(".pb-drill")), at + "three players: no check, no drill, and it says so");
    await shot("cannot");

    if (full) {
      const u = await p.evaluate(() => import("/js/playbook.js").then((m) => m.uidOf(m.plans()[0])));
      await go("playbook", { plan: u });
      await p.click(".pb-check .btn:has-text('Check my plan')");
      await p.waitForSelector(".pb-by");
      const said = await p.textContent(".pb-check");
      ok(/of 10|of 20/.test(said) && /strong hands/.test(said) && /betting is better than checking/.test(said), at + "the check finds what is wrong: " + said.slice(0, 260));
      ok((await p.textContent(".pb-head")) !== "Your plan holds", at + "a plan that checks sets is not said to hold");
      ok(/\$|bb/.test(said), at + "and what it costs");
      ok(/sizes were not checked/.test(said) && !/bet (small|big)/.test(await p.textContent(".pb-by")) && !/%/.test(await p.evaluate(() => document.querySelector(".pb-show")?.textContent || "")), at + "bet sizes are left open, in plain words");
      await p.evaluate(() => scrollTo(0, 0));
      await shot("checked");
      await p.screenshot({ path: path.join(out, `${w}-${theme}-checked-whole.png`), fullPage: true });
      await narrow("a checked plan");
      await p.reload();
      await p.waitForSelector(".pb-by");
      ok(true, at + "the result is still there after a reload");

      /* drilled */
      await p.click(".pb-drill .btn");
      await p.waitForSelector(".pr-dock .act");
      ok(!(await p.locator(".pr-plan").count()) && !/Check with strong/.test(await p.textContent(".pr")), at + "the plan is not given away before the answer");
      ok(await answer(), at + "a flop of the plan is dealt");
      await p.waitForSelector(".pr-plan", { timeout: 5000 });
      ok(/^You (followed|left) your plan\./.test(await p.textContent(".pr-plan")) && (await p.locator(".pr-grade").count()) === 1, at + "followed or not, apart from right or wrong: " + (await p.textContent(".pr-plan p")) + " / " + (await p.textContent(".pr-grade h3")));
      await p.evaluate(() => document.querySelector(".pr-plan").scrollIntoView({ block: "center" }));
      await shot("answer");
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector(".pr-plan").getBoundingClientRect().right <= innerWidth), at + "an answer fits the width");
      await p.click(".pr-end");
      ok(/You followed your plan in [01] of 1 hand/.test(await p.textContent(".pr-kept")), at + "the summary counts it");
      ok(await p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").some((s) => /^book-/.test(s.drill) && s.hands.some((x) => "pf" in x)))), at + "and the answer is kept with the others");

      /* from Practice: the look-up, and a plan from an answer in another drill */
      await go("practice");
      await p.waitForSelector(".pr-mybook");
      await shot("practice");
      await p.click(".pr-mybook");
      await p.waitForSelector(".pb-sheet .pb-look");
      await p.keyboard.press("Escape");
      await go("practice", { drill: "vs-cbet" });
      await p.waitForSelector(".pr-dock .act");
      await p.click(".pr-book");
      await p.waitForSelector(".pb-sheet .pb-look");
      await p.keyboard.press("Escape");
      ok((await p.locator(".pr-dock .act").count()) > 0, at + "looking something up leaves the question where it was");
      await answer();
      await p.waitForSelector(".co-lead");
      ok(await p.evaluate(() => document.querySelector(".pr-mk").getBoundingClientRect().top > document.querySelector(".co-lead").getBoundingClientRect().bottom), at + "the reason comes before the button for a plan");
      await p.click(".pr-mk .btn");
      await p.waitForSelector(".pb-form");
      ok(/you called.*facing a bet/.test(await p.textContent(".pb-said")) && (await p.locator(".pb-more:not([open])").count()) === 1, at + "the spot is filled in: " + (await p.textContent(".pb-said .pb-where")));
      await shot("from-answer");
      await p.click(".pb-form [aria-label='With every hand'] .chip-btn:text-is('Call')");
      await p.click(".pb-foot .main");
      await p.waitForSelector(".pb-sheet", { state: "detached" });
      ok((await p.evaluate(() => import("/js/playbook.js").then((m) => m.plans().length))) === 4, at + "and kept");

      /* from Study, on the sample flop */
      await go("study", { mode: "flops", id: STUDY });
      await p.click(".wk-more .tabs button:has-text('Practise')");
      await p.click(".wk-links .btn:has-text('Plan for this spot')");
      await p.waitForSelector(".pb-form");
      ok(/BTN against BB/.test(await p.textContent(".pb-said")), at + "from Study: " + (await p.textContent(".pb-said .pb-where")));
      await p.keyboard.press("Escape");

      /* changed, then deleted */
      await go("playbook", { plan: u });
      await p.waitForSelector(".pb-by");
      await p.click(".pb-do .btn:text-is('Change it')");
      await p.click(".pb-form [aria-label='Strong hands'] .chip-btn:text-is('Bet big')");
      await p.click(".pb-foot .main");
      await p.waitForSelector(".pb-head >> text=Not checked yet");
      ok(true, at + "a changed plan has to be checked again");
      await p.click("text=Delete this plan");
      await p.click("text=Tap again to delete it");
      await p.waitForSelector(".pb-look");
      ok((await p.evaluate(() => import("/js/playbook.js").then((m) => m.plans().length))) === 3, at + "deleted after a second tap");
      await shot("page");
    }
    ok(!errs.length, at + "no errors " + errs.join("\n"));
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed", out);
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
