// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ [ENGINE=webkit] [PICS=folder] FLOPS=<folder with index.json and the flops> node screen.test.cjs
// Whole ranges and the report on facing a bet, at three widths. Without FLOPS the flops of the app are taken. The dev server needs TEST_FLOP=1.
const pw = require("playwright");
const fs = require("fs");
const path = require("path");
const { entries } = require("../../web/js/stored.js");
const listed = (f) => entries(JSON.parse(fs.readFileSync(f)));
const three = require("./sizes3.cjs");
const url = process.env.URL || "http://localhost:8123/";
// The flops of the app itself, unless told otherwise. FLOPS=none looks only at what is said without any.
const own = path.join(__dirname, "../../web/data/flops");
const dir = process.env.FLOPS === "none" ? "" : process.env.FLOPS || (listed(path.join(own, "index.json")).length > 24 ? own : "");
const engine = process.env.ENGINE || "chromium";
const pics = process.env.PICS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await pw[engine].launch();
  for (const [w, h] of [[390, 844], [1280, 800], [360, 740]].filter(([w]) => !process.env.W || +process.env.W === w)) {
    const phone = w < 700;
    const at = (n) => `${n} at ${w}`;
    /** list(index) -> index, bin(buffer) -> buffer: what the page is given. */
    const page = async ({ list = (l) => l, bin = (x) => x, sure = false } = {}) => {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone, deviceScaleFactor: phone ? 2 : 1, serviceWorkers: "block" });
      await ctx.addInitScript(() => (globalThis.pokeyLate = globalThis.pokeyOpeners = "on")); // the closed turns, rivers and flops are looked at with their grades (trust.js)
      if (dir) await ctx.addInitScript(() => (window.pokeyOneRiver = true)); // flops with one river size are not graded yet (js/menu.js); what is looked at here is the page
      if (sure) await ctx.addInitScript(() => (window.pokeyAllSpots = false));
      await ctx.route("**/data/flops/*", (r) => {
        const name = r.request().url().split("/").pop().split("?")[0];
        const f = path.join(dir || path.join(__dirname, "../../web/data/flops"), name);
        if (name === "index.json") return r.fulfill({ json: list(listed(f)) });
        const buf = fs.existsSync(f) && bin(fs.readFileSync(f), name);
        return buf ? r.fulfill({ body: buf, contentType: "application/octet-stream" }) : r.fulfill({ status: 404, body: "" });
      });
      const p = await ctx.newPage();
      const errs = [];
      p.on("pageerror", (e) => errs.push(e.stack));
      p.go = (s, o) => p.evaluate(([s, o]) => import("/js/app.js").then((m) => m.go(s, o)), [s, o]);
      p.see = (s, re, t = 60000) => p.waitForFunction(([s, re]) => new RegExp(re).test([...document.querySelectorAll(s)].map((e) => e.innerText).join(" ")), [s, re], { timeout: t }).then(() => true, () => false);
      p.shot = async (n, el) => { if (!pics) return; await p.waitForTimeout(350); if (el) await p.locator(el).first().scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(pics, `${n}-${w}-${engine}.png`) }); };
      p.done = async (n) => { ok(!errs.length, at(`${n}: no errors `) + errs.join("\n")); await ctx.close(); };
      /** Nothing wider than the page, nothing too small to touch. An explained word takes taps around it as well (glossary.js; practice/words-tap). */
      p.fits = async (n, box) => {
        const r = await p.evaluate(([box, phone]) => ({ wide: document.documentElement.scrollWidth - innerWidth, small: phone ? [...document.querySelectorAll(`${box} button, ${box} select`)].filter((e) => e.offsetParent && !e.closest(".grid13") && !e.matches(".term")).map((e) => [e.innerText, Math.round(e.getBoundingClientRect().height)]).filter(([, y]) => y < 43.5) : [], main: [...document.querySelectorAll(".btn.main")].filter((e) => e.offsetParent).length,
          cut: [...document.querySelectorAll(`${box} button`)].filter((e) => e.offsetParent && !e.closest(".grid13") && !e.matches(".term") && e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText) }), [box, phone]);
        ok(r.wide <= 0 && !r.small.length && r.main <= 1 && !r.cut.length, at(`${n} fits ${JSON.stringify(r)}`));
      };
      await p.goto(url + "#more");
      await p.waitForSelector(".mo-tiles");
      return p;
    };

    /* nothing there */
    let p = await page({ list: () => [] });
    await p.go("range");
    ok(await p.see(".rp", "No solved flop to play here[^]*never by a rough solve"), at("without flops nothing is dealt, and it says why"));
    ok(!(await p.locator(".rp-kinds").count()), at("and nothing can be painted"));
    await p.shot("range-none");
    await p.go("study", { mode: "flops", facing: true });
    ok(await p.see("main", "No solved flops|solved flops"), at("Study says so as well"));
    await p.shot("facing-none");
    await p.done("nothing stored");
    if (!dir) continue;

    /* a range by kinds, by hand, and the answer */
    p = await page();
    await p.go("range", { id: "btn-bb-Qs7h4h", steps: [0, 1] });
    ok(await p.see(".rp-spot", "You are BB[^]*You check and BTN bets 33%"), at("the decision is told"));
    await p.fits("the question", ".rp");
    await p.shot("range-ask");
    ok((await p.locator(".rp-kinds li").first().locator("button").count()) === 3, at("the quick way has no sizes: fold, call, raise"));
    const press = (k, t) => p.locator(`.rp-kinds li[data-kind=${k}] .rp-acts button`, { hasText: t }).click();
    for (const k of ["set", "two", "top", "topweak", "mid", "low", "straight"]) await press(k, "Call");
    for (const k of ["flush", "gut", "high"]) await press(k, "Fold");
    ok(await p.see(".rp-note", "still blank: those fold"), at("what is blank is said to fold"));
    await p.shot("range-painted");
    if (phone) await p.click(".rp-tab button:nth-child(3)");
    else await p.click(".rp-tab button:nth-child(2)");
    for (const k of ["set", "two", "top", "topweak", "mid", "low", "straight"]) await p.evaluate((k) => [...document.querySelectorAll(`.rp-kinds li[data-kind=${k}] .rp-acts button`)].find((b) => b.innerText === "Call").click(), k);
    for (const k of ["flush", "gut", "high"]) await p.evaluate((k) => [...document.querySelectorAll(`.rp-kinds li[data-kind=${k}] .rp-acts button`)].find((b) => b.innerText === "Fold").click(), k);
    const cell = (n) => p.locator(`.rp-paint button[aria-label^="${n}"]`);
    ok(/Call/.test(await cell("88").getAttribute("aria-label")), at("the grid has what the kinds say"));
    await p.locator(".rp-brush button", { hasText: "Raise" }).click();
    await cell("88").scrollIntoViewIfNeeded();
    const [q, z] = [await cell("77").boundingBox(), await cell("55").boundingBox()];
    if (!phone) {
      await p.mouse.move(q.x + 9, q.y + 9), await p.mouse.down(), await p.mouse.move(z.x + 9, z.y + 9, { steps: 12 }), await p.mouse.up();
      const said = await Promise.all(["77", "66", "55"].map((n) => cell(n).getAttribute("aria-label")));
      ok(said.every((t) => /Raise/.test(t)), at(`a stroke paints every hand on its way (${said})`));
      await p.locator(".rp-tools button", { hasText: "Undo" }).click();
      ok(/Call/.test(await cell("66").getAttribute("aria-label")), at("and is undone in one go"));
      await cell("77").focus();
      await p.keyboard.press("Enter");
      ok(/Raise/.test(await cell("77").getAttribute("aria-label")), at("the keyboard paints too"));
    } else {
      await p.touchscreen.tap(q.x + 9, q.y + 9);
      ok(/Raise/.test(await cell("77").getAttribute("aria-label")), at("a tap paints a hand"));
      await p.touchscreen.tap(q.x + 9, q.y + 9);
      ok(/blank/.test(await cell("77").getAttribute("aria-label")), at("and a second one takes it off"));
      for (let i = 0; i < 2; i++) await p.locator(".rp-tools button", { hasText: "Undo" }).click();
    }
    await p.fits("the grid", ".rp");
    ok(await p.see(".rp-chart .rp-not", "Not in range here"), at("what a gray square is stands under the chart to paint"));
    await p.shot("range-grid");
    await p.click(".rp-done");
    ok(await p.see(".rp-verdict", "wrong|leak|bad|cost", 5000), at("the verdict"));
    ok(await p.see(".rp-lessons", "You fold (too many|your) flush draws"), at("the biggest misunderstanding: " + (await p.locator(".rp-lessons h4").allInnerTexts()).join(" / ")));
    ok((await p.locator(".rp-lessons li").count()) <= 3 && !/\d%/.test((await p.locator(".rp-lessons").innerText())), at("at most three, without percentages"));
    await p.fits("the answer", ".rp");
    ok(await p.see(".rp-key .rp-not", "Not in range here"), at("and under the answer"));
    ok(await p.evaluate(() => { const [i, off] = [[...document.querySelectorAll(".rp-not i")].at(-1), [...document.querySelectorAll(".grid13 .off")].at(-1)]; return i && off && getComputedStyle(i).backgroundColor === getComputedStyle(off).backgroundColor; }), at("in the very color of such a square"));
    await p.shot("range-answer");
    await p.locator(".rp-lessons button", { hasText: "Show the hands" }).first().click();
    ok(await p.see(".rp-key", "Only the hands of that mistake"), at("its hands are lit"));
    await p.locator(".rp-side .seg button", { hasText: "Solver" }).click();
    await p.locator('.rp-side .grid13 button[aria-label^="A5s"]').click();
    ok(await p.see(".rp-cell", "A5s[^]*Costs[^]*You folded"), at("a hand by its suits"));
    await p.shot("range-hand", ".rp-cell");
    ok((await p.evaluate(() => import("/js/store.js").then((m) => m.get("meta", "range-paint").list.length))) === 1, at("the result is kept"));
    await p.locator(".rp-next button", { hasText: "Try a similar flop" }).click();
    ok(await p.see(".rp-spot", "You are BB[^]*BTN bets 33%[^]*What does each hand do"), at("a similar flop is the same decision"));
    ok((await p.locator(".rp-spot .cards").getAttribute("aria-label").catch(() => "")) !== "Q74", at("on other cards"));
    await p.go("range", { id: "btn-bb-Qs7h4h", steps: [0, 1] });
    await p.see(".rp-kinds", "Sets");
    for (const k of ["set", "two", "top", "topweak", "mid", "low", "straight", "flush", "gut", "high"]) await press(k, "Call");
    await p.click(".rp-done");
    await p.see(".rp-verdict", "Last time on this flop: worse than this");
    await p.waitForFunction(() => !document.querySelector(".rp-lessons .load"), null, { timeout: 60000 });
    await p.locator(".rp-lessons button", { hasText: "Ask the tutor" }).first().click();
    ok(await p.see("body", "You (fold|call|raise|bet|check|should)[^]*"), at("the tutor opens with the mistake"));
    await p.shot("range-tutor");
    await p.go("practice");
    await p.locator("button", { hasText: "Ranges and quick games" }).click();
    ok(await p.see("main", "Play the whole range"), at("Practice has the entry"));
    await p.shot("practice-entry", 'button:has-text("Play the whole range")');
    await p.locator("button", { hasText: "Play the whole range" }).first().click();
    ok(await p.see(".rp-spot", "What does each hand do"), at("and it deals"));
    await p.done("whole range");

    /* bet, check or both, and a turn */
    p = await page();
    await p.go("range", { id: "btn-bb-Qs7h4h", steps: [0] });
    ok(await p.see(".rp-spot", "Bet, check, or some of both"), at("before a bet a kind of hand can do both"));
    for (const k of ["set", "two", "top"]) await press(k, "Bet");
    for (const k of ["mid", "low"]) await press(k, "Bet");
    for (const k of ["flush", "gut", "high", "air"]) if (await p.locator(`.rp-kinds li[data-kind=${k}]`).count()) await press(k, "Mixed");
    await p.fits("the quick way", ".rp");
    await p.shot("range-quick");
    await p.click(".rp-done");
    ok(await p.see(".rp-beside", "You and the solver[^]*(Right|Either is fine|Close|Off)"), at("kind by kind beside the solver"));
    await p.waitForFunction(() => !document.querySelector(".rp-lessons .load"), null, { timeout: 60000 });
    await p.fits("the comparison", ".rp");
    await p.shot("range-beside");
    await p.shot("range-table", ".rp-beside li:last-child");
    await p.locator(".rp-pick .seg button", { hasText: "Turn" }).click();
    ok(await p.see(".rp-spot", "Now (you|BB|BTN|CO|HJ|UTG|SB)", 240000), at("a turn is dealt: " + (await p.locator(".rp-story").innerText().catch(() => ""))));
    ok((await p.locator(".rp-spot .card").count()) === 4, at("with four cards"));
    await p.shot("range-turn");
    await p.locator(".rp-kinds li").first().locator("button").last().click();
    await p.click(".rp-done");
    ok(await p.see(".rp-verdict", "of your hands played right"), at("and judged"));
    await p.waitForFunction(() => !document.querySelector(".rp-lessons .load"), null, { timeout: 60000 });
    await p.shot("range-turn-answer");
    await p.go("progress");
    ok(await p.see("main", "2 whole ranges played"), at("Progress counts them"));
    await p.done("quick and turn");

    /* the report */
    p = await page();
    await p.go("study", { mode: "flops", match: "btn-bb" });
    await p.locator(".lib-bar button", { hasText: "Facing a bet" }).click();
    ok(await p.see(".fr-sizes", "33%[^]*75%"), at("the report has both sizes"));
    const many = listed(path.join(dir, "index.json")).filter((x) => x.match === "btn-bb").length;
    ok(await p.see(".fr-words", `BB (folds|raises|gives)[^]*rest on \\d+ flops of the ${many}`), at("what is plain is said, with the flops it rests on"));
    const one = listed(path.join(dir, "index.json")).some((x) => x.match === "btn-bb" && x.betting.bet[2].length < 2);
    ok(/solved with one bet size on the river/.test(await p.locator(".fr-words").innerText()) === one, at("one bet size on the river is spoken of only where it was so"));
    await p.fits("the report", ".fr");
    await p.shot("facing");
    const col = async () => (await p.locator(".fr .report").last().locator("tbody tr").allInnerTexts()).map((t) => parseFloat(t.match(/([\d.]+)%/)[1]));
    const fold = await col();
    ok(fold.length > 8 && fold.every((x, i) => !i || fold[i - 1] >= x), at("sorted by folds"));
    await p.locator(".fr .sort", { hasText: "Fold" }).click();
    ok((await col()).every((x, i, l) => !i || l[i - 1] <= x), at("and the other way"));
    await p.shot("facing-list", ".fr .sort");
    await p.locator(".fr .seg button", { hasText: "By kind" }).click();
    ok(await p.see(".fr", "High card[^]*Suits[^]*Shape"), at("grouped by kind of flop"));
    await p.fits("the kinds", ".fr");
    await p.shot("facing-kinds", ".fr .by");
    await p.locator(".fr .by .rowlink", { hasText: "Rainbow" }).click();
    ok(await p.see(".fr .fchips", "Rainbow"), at("a kind opens its flops"));
    await p.locator(".fr .report").last().locator("tbody .rowlink").first().click();
    ok(await p.see(".study", "Fold[^]*Call"), at("a flop opens in Study at the answer to the bet"));
    await p.shot("facing-study");
    await p.go("study", { mode: "flops", facing: true, match: "btn-bb" });
    await p.see(".fr", "answers");
    await p.locator(".fr .seg button", { hasText: "BTN answers" }).click();
    ok(await p.see(".fr", "Too few flops|too few|hardly ever|rest on"), at("the other side"));
    await p.shot("facing-other");
    await p.done("report");

    /* few flops, a list without the figures, flops solved here */
    p = await page({ list: (l) => l.filter((x) => x.match === "btn-bb").map(({ face, ...x }, i) => ({ ...x, live: i < 5 || undefined })).slice(0, 12) });
    await p.go("study", { mode: "flops", facing: true, match: "btn-bb" });
    ok(await p.see(".fr", "too few for an average") && !(await p.locator(".fr-words li").count()), at("with few flops no average and no sentence"));
    ok(await p.see(".fr", "of the 7 solved"), at("flops solved on the device do not count, and the figures come from the flops"));
    await p.shot("facing-few");
    await p.done("few");

    /* three sizes */
    p = await page({ bin: (x, n) => (/^co-bb-/.test(n) ? three(x) : x) });
    await p.go("range", { id: "co-bb-Qs7h4h", steps: [0] });
    await p.see(".rp-kinds", "Sets");
    await p.locator(".rp-tab button", { hasText: "Sizes" }).click();
    ok(await p.see(".rp-kinds", "Sets[^]*Bet 33%[^]*Bet 75%[^]*Bet 125%"), at("three sizes in every row"));
    await p.fits("three sizes", ".rp");
    await p.shot("range-three");
    await p.locator(".rp-kinds li[data-kind=mid] button", { hasText: "125%" }).click();
    await p.click(".rp-done");
    ok(await p.see(".rp-sides", "You[^]*Solver"), at("and they are judged"));
    await p.shot("range-three-answer");
    await p.done("three sizes");

    /* a file that does not come */
    p = await page({ bin: () => null, sure: true });
    await p.go("range", { match: "btn-bb" });
    ok(await p.see(".rp", "did not arrive[^]*No rougher answer", 90000), at("without the file there is no question"));
    await p.shot("range-lost");
    await p.done("lost file");

    if (w !== 360) {
      p = await page();
      await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("theme", "light")));
      await p.go("range", { id: "btn-bb-Qs7h4h", steps: [0, 1] });
      await p.see(".rp-kinds", "Sets");
      await press2(p);
      await p.shot("light-ask");
      await p.click(".rp-done");
      await p.see(".rp-lessons", "You");
      await p.shot("light-answer");
      await p.go("study", { mode: "flops", facing: true, match: "btn-bb" });
      await p.see(".fr-sizes", "33%");
      await p.shot("light-facing");
      await p.done("light");
    }
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
const press2 = async (p) => { for (const k of ["set", "mid", "low"]) await p.locator(`.rp-kinds li[data-kind=${k}] .rp-acts button`).nth(1).click(); };
