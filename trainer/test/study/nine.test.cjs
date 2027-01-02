// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node nine.test.cjs   The first seats of eight and seven in Study: TSolver's chart, named, without a grade, and no chart after an open from there.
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
    const pic = (n) => process.env.PICS && p.screenshot({ path: `${process.env.PICS}/nine-${n}-${w}.png` });
    await p.goto(url + "#home");
    await study({ line: [], players: 8 });
    ok(await see(".wk-main .lent", "^TSolver.s chart, not ours: its seat with seven players behind[^]*nine seats[^]*0\\.6 big blinds[^]*one caller[^]*nothing is graded"), at("the first of eight says whose chart it is"));
    ok((await p.locator(".lent, .rougher, .odd-size").count()) === 1, at("and says it once"));
    ok(await see(".tiles", "Fold\\s*87[^]*13"), at("with its shares"));
    ok(await see(".nine-why", "one hand in eight"), at("and why so few"));
    ok((await p.locator(".quiz-start, details.other").count()) === 0 && !/Practi[cs]e this|Drill/.test(await p.innerText(".wk-links")), at("no quiz, no drill, no other size"));
    const fits = await p.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, (() => { const r = document.querySelector(".grid13").getBoundingClientRect(), n = document.querySelector("#rail").getBoundingClientRect(); return Math.round(r.bottom - (n.top > 10 ? n.top : innerHeight)); })()]);
    ok(fits[0] && fits[1] <= 1, at(`the whole chart is on the first screen (${fits})`));
    await pic("first");
    await p.locator('.grid13 button[aria-label^="KJo"]').click();
    ok(await see(".nine-why", "opens KJo 14% of the time") && !/right|wrong|mistake/i.test(await p.innerText(".wk-acts")), at("a hand has its share and no verdict"));
    await pic("hand");
    await study({ line: [], players: 7 });
    ok(await see(".wk-main .lent", "six players behind") && (await see(".tiles", "Fold\\s*85")), at("the first of seven has the chart with six behind"));
    await study({ line: ["r2.5"], players: 8 });
    ok(await see(".pf-none", "No chart here[^]*We have no chart that fits here") && (await p.locator(".grid13, .lent").count()) === 0, at("the answer to its open has no chart"));
    await pic("answer");
    await study({ line: ["r2.5", "f", "f", "f", "f", "f", "f", "c"], players: 8 });
    ok(await see(".wk-end", "UTG[^]*are in[^]*no ranges here") && (await p.locator(".grid13").count()) === 0 && !/Solve a|Open in|solved flops/i.test(await p.innerText(".wk-end")), at("and no range goes on to a flop"));
    await pic("flop");
    await study({ line: ["f", "f"], players: 8 });
    ok((await see(".grid13 button, .wk-main", ".")) && (await p.waitForSelector(".grid13"), (await p.locator(".lent, .nine-why").count()) === 0 || !/TSolver/.test(await p.innerText(".wk"))), at("the next seat has our own chart"));
    ok(!errs.length, at("no errors ") + errs.join("\n"));
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} FAILED` : "all passed");
  process.exit(failed ? 1 : 0);
})();
