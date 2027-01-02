// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node rough.test.cjs   What the screen says where an answer is rough, borrowed or missing.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[390, 844], [1280, 800]]) {
    const at = (n) => `${n} at ${w}`;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 700, isMobile: w < 700 });
    await ctx.addInitScript(() => (window.pokeyAllSpots = false));
    const p = await ctx.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const study = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("study", x)), { mode: "preflop", stack: 100, ...o });
    const see = (s, re) => p.waitForFunction(([s, re]) => new RegExp(re).test([...document.querySelectorAll(s)].map((e) => e.innerText).join(" ")), [s, re], { timeout: 60000 }).then(() => true, () => false);
    await p.goto(url + "#home");
    await p.evaluate(async () => (await import("/js/store.js")).put("meta", "settings", { game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 4 }));

    await study({ line: ["f", "f", "f"], players: 6 }); // the first seats have no tie left (apart.js)
    ok(await see(".pf-key", "Either way is fine"), at("the chart says what a grey hand is"));
    const grey = await p.locator('.grid13 button[aria-label$="either way is fine"]').count();
    ok(grey > 4, at(`and has some (${grey})`));
    await p.locator('.grid13 button[aria-label="96s: either way is fine"]').click();
    ok(await see(".wk-play", "Either way is fine here") && (await p.locator(".tile").allInnerTexts()).join(" ").includes("%"), at("a hand is told so, beside its own numbers"));
    // The chart alone would mostly fold it.
    await study({ line: ["f", "f"], players: 6 });
    await p.locator('.grid13 button[aria-label^="Q9s"]').click();
    const a2 = (await see(".wk-play", "Raising is probably a little better here[^]*A raise is probably a little better here, even if a chart shows a fold")) && (await p.locator(".tile").allInnerTexts()).join(" ").replace(/\s+/g, " ");
    ok(/Fold close.*Raise.* a little better/.test(a2) && !/%/.test(a2), at(`Q9s in the cutoff is a raise, and it says that the chart is not (${a2})`));
    const cell = p.locator('.grid13 button[aria-label^="Q9s"]');
    ok(/^Q9s: Fold \(close\), Raise.* \(a little better\)$/.test(await cell.getAttribute("aria-label")) && (await cell.getAttribute("class")).includes("near") && (await see(".pf-key", "A dot: close")), at("its square has the dot of a close hand and no share"));
    await study({ line: ["f", "f", "r2.5"], players: 6 });
    ok(await see(".wk-main .notice", "^Rough: this chart calls too often") && (await p.locator(".rough-calls").count()) === 1, at("calls are called rough, once"));
    const chart = await p.evaluate(() => { const r = document.querySelector(".grid13").getBoundingClientRect(), n = document.querySelector("#rail").getBoundingClientRect(); return r.bottom <= (n.top > 10 ? n.top : innerHeight) + 1; });
    ok(chart, at("and the whole chart is still on the first screen"));
    const borrows = await p.evaluate(() => import("/js/seats.js").then((s) => s.borrowed(8)));
    if (borrows) {
      await study({ line: [], players: 8 });
      ok(await see(".wk-main .lent", "^TSolver.s chart, not ours") && (await p.locator(".lent").count()) === 1, at("the first of eight seats is told whose chart it sees, over the chart"));
      await study({ line: [], players: 8, stack: 40 });
      ok(await see(".wk-main .lent", "^Six-handed chart, play tighter here") && (await p.locator(".lent").count()) === 1, at("with other stacks it is told to play tighter"));
      await p.evaluate(() => import("/js/app.js").then((m) => m.go("play")));
      ok(await see(".playform", "the first two seats always fold, and you are never dealt into them"), at("Play says which hands it does not deal at eight seats"));
      await p.locator('.playform [aria-label="Which hands"] button').last().click();
      ok(await see(".playform", "judged only once the first two seats have folded"), at("and what it cannot judge there when every hand is dealt"));
    }

    await study({ line: ["f", "f", "f", "r2.5", "f", "c"], players: 6 });
    await see(".wk-acts", "Any other board");
    const none = await see(".wk-acts", "None is stored for this line yet|[Ss]olved flops for this line");
    if (none && (await p.locator('button:has-text("Solve a random flop")').count())) {
      ok(await see(".wk-acts", "Up to a minute"), at("without a stored flop the wait for one is named"));
      await p.click('button:has-text("Solve a random flop")');
      ok(await see(".study .wk.post .tiles", "%"), at("and it is solved here"));
    } else ok(none, at("the line has stored flops"));

    await p.evaluate(() => import("/js/check.js").then((m) => m.startCheck(document.querySelector("main"), () => {})));
    ok(await see(".ck-six", "six-handed, not at a table of 8"), at("the starting check says that it is six-handed"));
    ok(!errs.length, at("no errors ") + errs.join("\n"));
    await p.screenshot({ path: `${process.env.PICS || require("os").tmpdir()}/check-six-${w}.png` });
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} FAILED` : "all passed");
  process.exit(failed ? 1 : 0);
})();
