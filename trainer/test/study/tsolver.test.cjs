// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node tsolver.test.cjs   Study with TSolver's chart as the standard (trust.js, switch on): whose chart it is, and where nothing is graded.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[390, 844], [1280, 800]]) {
    const at = (n) => `${n} at ${w}`;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 700, isMobile: w < 700 });
    await ctx.addInitScript(() => ((window.pokeyAllSpots = false), (window.pokeyTsolver = "on")));
    const p = await ctx.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const study = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("study", x)), { mode: "preflop", stack: 100, players: 6, ...o });
    const see = (s, re) => p.waitForFunction(([s, re]) => new RegExp(re).test([...document.querySelectorAll(s)].map((e) => e.innerText).join(" ")), [s, re], { timeout: 60000 }).then(() => true, () => false);
    const pic = (n) => process.env.PICS && p.screenshot({ path: `${process.env.PICS}/tsolver-${n}-${w}.png` });
    await p.goto(url + "#home");
    await study({ line: ["f", "f", "f", "r2.5", "f"] });
    ok(await see(".whose", "^Chart: TSolver, six players[^]*one player may call a raise\\.$"), at("the big blind: whose chart, and no word against a grade"));
    ok((await p.locator(".whose, .lent, .rougher, .rough, .odd-size").count()) === 1, at("one note and no more"));
    ok((await p.locator("select.view option").count()) === 2, at("no value of ours to choose"));
    await p.locator('.grid13 button[aria-label^="88"]').click();
    ok(await see(".sx", "is a mix[^]*either is fine[^]*The chart raises 88"), at("a hand with two right plays"));
    ok(!/solver says|our chart|checked/i.test(await p.innerText(".wk-acts")), at("no word of our checks"));
    await pic("bb");
    await study({ line: ["f", "r2.5"] });
    ok(await see(".whose", "no call here[^]*Nothing is graded here") && (await p.locator(".quiz-start").count()) === 0, at("a seat without a call: said, and no quiz"));
    await pic("nocall");
    await study({ line: ["f", "f", "f", "r3", "f"] });
    ok(await see(".whose", "^This is our own chart") && (await p.locator(".quiz-start").count()) === 0, at("another size: ours, and no quiz"));
    await study({ seats: "bb", to: 3 });
    ok(await see(".ps .whose", "TSolver") && (await p.locator(".ps-size").count()) === 0, at("every seat on one chart: one size, named"));
    await pic("seats");
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("opening")));
    ok(await see("dd", "^Chart: TSolver[^]*We did not check the chart ourselves"), at("the opening hands say the same"));
    await pic("opening");
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at("nothing is too wide"));
    ok(!errs.length, at("no errors ") + errs.join("\n"));
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} FAILED` : "all passed");
  process.exit(failed ? 1 : 0);
})();
