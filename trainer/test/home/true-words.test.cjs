// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node true-words.test.cjs
// Small statements around the hands, as a player at a live $1/$2 table reads them: they have to be true of this app, in the player's unit, and fit a small phone.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let [passed, failed] = [0, 0];
const ok = (x, what) => (x ? (passed++, console.log("ok   " + what)) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  await p.addInitScript(() => (window.pokeyAllSpots = false)); // as players have it
  const go = (...a) => p.evaluate((x) => import("/js/app.js").then((m) => m.go(...x)), a);
  await p.goto(url);
  await p.evaluate(() => import("/js/setup.js").then((m) => m.choose("online")));

  await go("more", { page: "solver" });
  await p.waitForFunction(() => /This copy holds/.test(document.body.innerText));
  const about = await p.innerText("article.lesson");
  ok(!/Other flops, and turns/.test(about) && /Turns and rivers are solved on your device/.test(about) && /Other flops are not/.test(about), "no promise to solve a flop on the device");
  ok(/\d+ in raised pots, \d+ in 3-bet pots, \d+ in 4-bet pots/.test(about) && !/UTG vs HJ, 3-bet pot;/.test(about), "the solved flops are counted by kind of pot");
  ok(/Much is not graded at all, because our answers there did not pass our own test/.test(about), "that much has no grade is owned up to");
  await go("more", { page: "settings" });
  const stakes = await p.locator('[aria-label="Your stakes"] option').allInnerTexts();
  ok(stakes.includes("NL5 ($0.02/$0.05)") && stakes.includes("NL25 ($0.10/$0.25)"), "blinds as the sites post them");
  await go("practice");
  await p.waitForSelector(".pr-big");
  ok(!/Every kind of spot/.test(await p.innerText("body")), "Endless does not promise every kind of spot while that is switched off");

  // A finished day of a live player: what it cost is told in dollars, like everything else on the page.
  await p.evaluate(async () => {
    (await import("/js/setup.js")).choose("live12");
    const { oneThing } = await import("/js/daily.js");
    const { day } = await import("/js/util.js");
    const miss = (a, acts, f, l) => ({ t: 1, k: "x", d: "river-call", s: 3, acts, f, a, l, g: "mistake", score: 25 });
    const work = oneThing([miss(0, ["f", "c"], [0, 100], 0.5), miss(1, ["f", "c", "r9"], [100, 0, 0], 1.55)], []);
    (await import("/js/store.js")).put("meta", "daily", { kind: "daily", day: day(), size: 16, todo: [], done: 16, right: 8, ticks: {}, why: [], work, past: [] });
  });
  await go("practice");
  await p.waitForSelector(".pr-day");
  const done = await p.innerText(".pr-day");
  ok(/Together that cost about \$4\.10\./.test(done) && !/\d bb/.test(done), "the cost of a day is in dollars: " + done.replace(/\s+/g, " ").slice(0, 160));

  // The line above the table keeps to one line, with three right answers in a row as well.
  await p.evaluate(async () => {
    const { day } = await import("/js/util.js");
    (await import("/js/store.js")).put("meta", "daily", { kind: "daily", day: day(), size: 16, todo: Array(3).fill({ t: "drill", id: "btn-rfi" }), done: 13, right: 8, ticks: {}, why: [], past: [] });
  });
  await go("practice", { mode: "daily" });
  await p.waitForSelector(".pr-name");
  const bar = await p.evaluate(() => {
    const s = document.querySelector(".pr-stats");
    const x = Object.assign(document.createElement("b"), { textContent: "85" });
    const y = Object.assign(document.createElement("span"), { textContent: "4 in a row", className: "pr-streak" });
    s.append(x, y);
    const n = document.querySelector(".pr-name");
    return { h: n.getBoundingClientRect().height, line: parseFloat(getComputedStyle(n).lineHeight), streak: y.offsetWidth };
  });
  ok(bar.h < 1.6 * bar.line && !bar.streak, `the name of the session stands on one line (${JSON.stringify(bar)})`);
  // A river after a bet the solver never makes: that there is no sure answer is said once, not three times over.
  await p.evaluate(() => (globalThis.pokeyLate = "on")); // turns and rivers are closed (trust.js), and then that is what is said
  await go("practice", { spot: { k: "f:f-f-f-f-f-r2.5-f-c:100x8:9d6h2s|0.2.1.Ks.3.1.Kc", c: [27, 25], p: "BB", d: "river-bet" } });
  await p.waitForFunction(() => /River/.test(document.querySelector(".pr")?.innerText || "") && document.querySelector(".pr-dock .acts:not(.told) .act")?.innerText.trim(), null, { timeout: 90000 });
  await p.waitForTimeout(500);
  await p.click(".pr-dock .act >> nth=0");
  await p.waitForSelector(".pr-fb .co-lead", { timeout: 30000 });
  const words = await p.innerText(".pr-fb");
  ok(/^\s*Uncertain/.test(words) && (words.match(/solver (seldom|hardly ever)/g) || []).length === 1 && /does not count/.test(words), "an answer in doubt is called so once: " + words.replace(/\s+/g, " ").slice(0, 400));
  // Fives under the gun: the chart folds and raises them about equally, so a limp is wrong and both of the others are better.
  await go("practice", { attempt: { t: 1, k: "pf|", d: "play", s: 0, c: [12, 15], b: [], p: "UTG", a: 1, acts: ["f", "c", "r2.5"], f: [51, 0, 49], g: "mistake", l: null, pot: 1.5, n: "UTG before the flop" } });
  await p.waitForSelector(".pr-grade");
  ok(/Better: fold or raise to/.test(await p.innerText(".pr-grade")), "both good plays are named beside a wrong one: " + (await p.innerText(".pr-grade")).replace(/\s+/g, " "));
  ok(!errs.length, "no errors: " + errs.join("; "));
  await b.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
