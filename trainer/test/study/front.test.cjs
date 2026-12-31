// NODE_PATH=<playwright>/node_modules URL=... node front.test.cjs   Study's front page: the way through a hand, the search, what was open last, and the ways back.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, height] of [[390, 844], [1280, 800]]) {
    const p = await (await b.newContext({ viewport: { width: w, height }, reducedMotion: "reduce" })).newPage();
    p.setDefaultTimeout(40000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const at = (t) => `${t} at ${w}`;
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    await p.goto(url + "#study");
    await p.waitForSelector(".sf-flops button");
    ok((await p.locator(".sf-last").count()) === 0 && (await wide()), at("nothing opened yet: no such part, and the page fits"));
    await p.click('[data-line=kind] button:text-is("3-bet")');
    await p.click('[data-line=a] button:text-is("CO")');
    ok((await p.locator("[data-line=b] button").count()) > 1, at("a pot has the seats it is solved for"));
    await p.click('[data-line=kind] button:text-is("Raised")');
    await p.click('[data-line=a] button:text-is("BTN")');
    await p.click('[data-line=b] button:text-is("BB")');
    await p.click("[data-rank=K]");
    const names = await p.locator(".sf-flops button").evaluateAll((l) => l.map((x) => x.getAttribute("aria-label")));
    ok(names.length > 3 && names.every((n) => /K[♠♥♦♣]/.test(n)), at("a rank leaves the flops that have it"));
    await p.locator(".sf-flops button").first().click();
    await p.waitForSelector(".study .grid13");
    ok(/BTN vs BB/.test(await p.innerText(".study h1")), at("a flop opens"));
    await p.waitForFunction(async () => (await import("/js/store.js")).get("meta", "study")?.recent?.length, null, { polling: 300 });
    // To another screen and back: the flop. By the tab: the front page, with the flop on top.
    await p.evaluate(() => (location.hash = "#learn"));
    await p.waitForSelector(".screen.learn h1");
    await p.goBack();
    ok(await p.waitForSelector(".study .inside h1").then(() => true, () => false), at("back from another screen the flop is still open"));
    await p.click('#rail nav a[href="#study"]');
    await p.waitForSelector(".sf-on");
    await p.click(".sf-on");
    await p.waitForSelector(".study .inside h1");
    ok(true, at("what was open last is one tap away"));
    await p.click('#rail nav a[href="#study"]');
    await p.fill(".sf-find input", "ace high rainbow btn vs bb");
    ok(await p.waitForSelector(".sf-hits .sf-row:has-text('BTN vs BB')").then(() => true, () => false), at("a kind of flop leads to the list"));
    await p.fill(".sf-find input", "A5s button");
    await p.press(".sf-find input", "Enter");
    await p.waitForSelector(".study .grid13");
    ok(/A5s/.test(await p.innerText(".wk-acts")), at("a hand and a seat open the chart at that hand"));
    await p.click(".st-all");
    ok(await p.waitForSelector(".sf-find").then(() => true, () => false), at("and the chart has a way to the front page"));
    // Every door opens the page it names.
    await p.fill(".sf-find input", "");
    for (const n of ["Solved flops", "Find a pattern", "Facing a bet", "What each hand does", "Compare the seats", "Turn cards", "Multiway", "Custom solver", "Opening hands on one page", "My playbook"]) {
      await p.click(`.sf-doors .sf-row:has(b:text-is("${n}"))`);
      const there = await p.waitForFunction((n) => !document.querySelector(".sf") && document.querySelector("#main h1") && (document.querySelector("#main h1").textContent === n || [...document.querySelectorAll(".study .head [aria-pressed=true]")].some((x) => x.textContent === n) || !document.querySelector(".study")), n).then(() => true, () => false);
      ok(there && (await wide()), at(`the door "${n}"`));
      await p.goBack();
      await p.waitForSelector(".sf-doors");
    }
    ok(!errs.length, at("no errors " + (errs[0] || "")));
    await p.close();
  }
  await b.close();
  process.exitCode = failed ? 1 : 0;
})().catch((e) => (console.log(e), process.exit(1)));
