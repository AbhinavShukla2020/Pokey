// NODE_PATH=<playwright>/node_modules URL=... node find-way.test.cjs   Finding the right thing: the doors of Home, the news line, and the choice of drills in Practice.
const { chromium } = require("playwright");
const made = require("../progress/made-up.cjs");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const [w, h] of [[390, 844], [1280, 800]]) {
    const at = `(${w})`;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: "reduce" });
    await ctx.addInitScript((s) => {
      if (localStorage.length) return;
      for (const [k, v] of Object.entries(s)) localStorage.setItem("pokey:sessions:" + k, JSON.stringify(v));
      localStorage.setItem("pokey:meta:settings", JSON.stringify({ game: "online" }));
    }, made(300));
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => errs.push(e.stack));
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    await p.goto(url + "#home");
    await p.waitForSelector(".hm-doors");
    ok((await p.locator(".hm-lead .btn.main").count()) === 1 && (await p.locator(".hm-door").count()) <= 4, `Home: one next step and at most four doors ${at}`);
    ok(/^(#000000|rgb\(0, 0, 0\))$/.test(await p.getAttribute('meta[name="theme-color"]', "content")), `black by default ${at}`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Home fits ${at}`);
    const when = await p.evaluate(() => import("/js/news.js").then(({ newest, NEWS }) => {
      const day = new Date(NEWS[0].day + "T00:00").getTime();
      const now = day + 9e7;
      const id = (...x) => newest(...x)?.id || "none";
      const all = NEWS.map((x) => x.id);
      return [id(NEWS, "", day - 1, now, "") === all[0], id(NEWS, all[0], day - 1, now, "") === all[1], id(NEWS, all, day - 1, now, "") === "none", id(NEWS, [all[0]], day - 1, now, new Date(now).toDateString()) === "none",
        id(NEWS, "", day + 1, now, "") === "none", id(NEWS, "", day - 1, day + 30 * 864e5, "") === "none", id(NEWS, "", Infinity, day, "") === "none", id([], "", 0, day, "") === "none"].join();
    }));
    ok(!/false/.test(when), `news: one at a time and one a day, for those who were here before it, until it is closed or old: ${when}`);
    if (await p.locator(".hm-new").count()) {
      await p.click(".hm-new-x");
      await p.reload();
      await p.waitForSelector(".hm-doors");
      await p.waitForTimeout(800);
      ok((await p.locator(".hm-new").count()) === 0, `closed news stays closed, and no other comes the same day ${at}`);
    }

    await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", {})));
    await p.waitForSelector(".pr-doors");
    ok((await p.locator(".pr-door").count()) <= 6 && (await p.locator(".practice .btn.main:visible").count()) === 1, `Practice: at most six doors and one big button ${at}`);
    for (const d of await p.locator(".pr-door").all()) {
      await d.click();
      ok((await d.getAttribute("aria-expanded")) === "true" && (await p.locator(".pr-door-in:visible").count()) === 1 && (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), `one door open at a time, and it fits: ${(await d.innerText()).split("\n")[0]} ${at}`);
    }
    for (const [word, name] of [["bluff", "Calling a river bet"], ["odds", "Quickfire"], ["bots", "Play against bots"], ["hard", "Hard hands"]]) {
      await p.fill(".pr-find input", word);
      ok((await p.locator(".pr-hits .pr-line", { hasText: name }).count()) >= 1, `searching ${word} finds ${name} ${at}`);
    }
    await p.fill(".pr-find input", "level"); // the Skill test is closed while turns and rivers have no grades (skill-card.js)
    const [hit, shut] = [await p.locator(".pr-hits .pr-line", { hasText: "Skill test" }).count(), await p.evaluate(() => import("/js/skill-card.js").then((m) => m.skillShut()))];
    ok(shut ? !hit : hit === 1, `the Skill test is found only while it is open: ${shut ? "closed" : "open"} ${at}`);
    await p.fill(".pr-find input", "zzz");
    ok(/Nothing by that name/.test(await p.innerText(".pr-hits")), `a search without a find says so ${at}`);
    await p.fill(".pr-find input", "");
    // A drill played is the first under Again, and every drill still opens by its id.
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { drill: "open" })));
    await p.locator(".pr-dock .act").first().waitFor();
    await p.waitForTimeout(500);
    await p.locator(".pr-dock .act").first().click();
    await p.waitForSelector(".pr-next");
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", {})));
    await p.waitForSelector(".pr-recent");
    ok((await p.locator(".pr-recent button").first().innerText()) === "Opening the pot", `the drill just played is one tap away ${at}`);
    const lost = await p.evaluate(() => Promise.all(["drills", "chooser"].map((f) => import(`/js/${f}.js`))).then(async ([d, c]) => (await d.listsIn, d.DRILLS.filter((x) => !c.GOALS.some((g) => g.has(x))).map((x) => x.id))));
    ok(!lost.length, `every drill on offer has a place ${at} ${lost}`);
    await ctx.close();
  }
  ok(!errs.length, "no errors on the page " + errs.slice(0, 3));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
