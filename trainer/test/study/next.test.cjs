// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node next.test.cjs   "Every turn card" on one flop, on a phone and a computer.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, height] of [[360, 640], [1280, 800]]) {
    const phone = w < 700;
    const c = await b.newContext({ viewport: { width: w, height }, hasTouch: phone, isMobile: phone });
    const p = await c.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const asked = [];
    p.on("request", (r) => /data\/next\//.test(r.url()) && asked.push(r.url().split("/").pop()));
    const at = (n) => `${n} at ${w}`;
    const go = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("study", x)), o);
    const tap = (s) => (phone ? p.tap(s) : p.click(s));
    const has = (s, t = 30000) => p.waitForSelector(s, { timeout: t }).then(() => true, () => false);
    await p.goto(url + "#study");
    await has(".sf-find");
    await go({ mode: "flops", id: "btn-bb-Qs7h4h", steps: [0] });
    await has('.wk-more .tabs button:has-text("More")');
    await tap('.wk-more .tabs button:has-text("More")');
    await tap('[data-fold="next"] summary');
    ok(await has(".nc-link .btn"), at("the flop has a way to all turn cards"));
    ok(asked.every((f) => f === "index.json"), at("no turn data is fetched before that is opened"));
    await tap(".nc-link .btn");
    ok(await has(".nc-kind .nc-card"), at("the cards open"));
    ok(asked.some((f) => /^btn-bb-/.test(f)), at("and fetch their file then"));
    const shown = await p.evaluate(() => [...document.querySelectorAll(".nc-card b")].reduce((n, e) => n + e.querySelectorAll("span").length, 0));
    ok(shown === 49, at(`all 49 cards stand there (${shown})`));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at("it fits the screen"));
    if (phone) ok(await p.evaluate(() => [...document.querySelectorAll(".nc .btn,.nc-card,.nc .seg button")].filter((e) => e.getClientRects().length).every((e) => e.getBoundingClientRect().height >= 43.5)), at("large enough for a finger"));
    await tap('.nc-chart [data-k="154"]');
    ok(await has(".nc-suits .chip-btn"), at("a hand is picked, with its suits"));
    ok((await p.locator(".nc-card[data-play]").count()) > 10 && /bets|checks|answer/.test(await p.locator(".nc-hand .nc-lead").innerText()), at("and every card says what it does"));
    await tap(".nc-card");
    ok(await has(".nc-open .btn"), at("a card can be opened"));
    if (await p.locator(".nc .fr-bar button").count() > 1) {
      await tap('.nc .fr-bar button[aria-pressed="false"]');
      ok(await has(".nc-suits .chip-btn"), at("the hand stays when the way through the flop changes"));
    }
    await tap('.nc-bar .seg button:has-text("first?")');
    ok(await p.waitForFunction(() => /first to act on the turn/.test(document.querySelector(".nc-top")?.textContent || "") && document.querySelector(".nc-card"), null, { timeout: 20000 }).then(() => true, () => false), at("the big blind's first bets open"));
    ok(asked.some((f) => /^bb-/.test(f)), at("and fetch their own file only then"));
    await tap('.nc-bar .seg button:has-text("against a bet")');
    ok(await p.waitForFunction(() => /Which hands go on/.test(document.querySelector(".nc-top")?.textContent || "") && /A call has to win/.test(document.querySelector(".nc-why")?.textContent || ""), null, { timeout: 20000 }).then(() => true, () => false), at("and its answers to a bet, with the price"));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at("they fit, too"));
    await go({ mode: "flops", find: true, does: ["often"] });
    ok(await has(".ff .hr-says li") && (await p.locator(".ff-pot").count()) > 5, at("flops of all pots by what happens there"));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at("and they fit"));
    await tap('.ff [data-chip="paired"]');
    ok(await has(".ff-go .btn"), at("a pattern has its button to Practice"));
    await tap(".ff-head");
    ok(await has(".ff-flop"), at("a pot opens its flops"));
    await tap(".ff-flop");
    ok(await has(".wk .grid13"), at("and a flop opens"));
    await go({ mode: "flops", next: "utg-btn-7s3h3d" });
    ok(await has(".load h2") && !(await p.locator(".nc-card").count()), at("a flop without turns shows no figures and says so"));
    // A page whose version has no such files.
    await p.route(/data\/next\//, (r) => r.fulfill({ status: 404, body: "" }));
    await p.reload();
    await has(".study");
    await go({ mode: "flops", id: "btn-bb-Kh8s7s", steps: [0] });
    await has('[data-fold="remember"]');
    await tap('[data-fold="remember"] summary');
    ok(await has(".fn-list li") && !(await p.locator(".nc-link").count()), at("without the files the flop opens and the link is not there"));
    ok(!errs.length, at("no errors " + errs.slice(0, 2).join(" | ")));
    await c.close();
  }
  await b.close();
  console.log(failed ? `${failed} FAILED` : "all fine");
  process.exit(failed ? 1 : 0);
})();
