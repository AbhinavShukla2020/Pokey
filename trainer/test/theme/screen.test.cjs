// NODE_PATH=<playwright>/node_modules URL=http://localhost:8171/ node screen.test.cjs   The theme and the Home screen.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const open = async (scheme, w = 390, h = 844) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000);
    p.on("pageerror", (e) => errs.push(e.stack));
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    await p.goto(url + "#more");
    await p.click(".mo-tile:has-text('Settings')");
    await p.waitForSelector(".mo-group");
    return p;
  };
  // Is the page's ground light? And the colour a phone gives its status bar.
  const ground = (p) => p.evaluate(() => {
    const c = getComputedStyle(document.body).backgroundColor;
    return { light: c.match(/\d+/g).slice(0, 3).every((x) => +x > 200), bar: document.querySelector("meta[name=theme-color]").content === c };
  });
  const pick = (p, t) => p.click(`.seg[aria-label=Theme] button:text-is("${t}")`);

  let p = await open("dark");
  let g = await ground(p);
  ok(g.light && g.bar, "light for whoever has not chosen, on a dark device too");
  await pick(p, "Dark");
  g = await ground(p);
  ok(!g.light && g.bar, "dark when chosen, status bar included");
  await p.addInitScript(() => document.addEventListener("DOMContentLoaded", () => (window.first = document.documentElement.dataset.theme)));
  await p.reload();
  await p.waitForSelector(".mo-group");
  ok((await p.evaluate(() => window.first)) === "dark" && !(await ground(p)).light, "the choice is there before the first paint of the next visit");
  await pick(p, "Match my device");
  ok(!(await ground(p)).light, "match my device: dark");
  await p.emulateMedia({ colorScheme: "light" });
  await p.waitForTimeout(300);
  g = await ground(p);
  ok(g.light && g.bar, "match my device: follows a change");
  await p.context().close();

  // Home for a new player: one main action, and it starts practice.
  for (const [w, h] of [[390, 844], [360, 640], [1280, 800]]) {
    p = await open("light", w, h);
    await p.evaluate(() => (location.hash = "#home"));
    const last = await (await p.waitForSelector(".su-game:last-child")).boundingBox();
    ok(last.y + last.height < h - (w < 700 ? 64 : 0), `${w}: how you play is asked without scrolling`);
    await p.click("text=Not sure");
    await p.click(".su .btn.main");
    await p.waitForSelector(".hm-lead .btn.main");
    await p.waitForSelector(".hm-dock .act");
    ok((await p.locator(".hm .btn.main").count()) === 1, `${w}: one main button`);
    // Home draws itself again when the saved hands are in, so the button may just be changing places.
    const box = await (await p.waitForFunction(() => { const r = document.querySelector(".hm-lead .btn.main")?.getBoundingClientRect(); return r?.height ? { y: r.y, height: r.height } : null; })).jsonValue();
    ok(box.y + box.height < h - (w < 700 ? 64 : 0) && box.height >= 44, `${w}: it shows without scrolling`);
    ok((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${w}: no sideways scroll`);
    if (w === 1280) {
      await p.keyboard.press("1");
      await p.waitForSelector(".hm-dock .told");
      ok((await p.locator(".hm-after").isVisible()) && /\S/.test(await p.locator(".hm-after").innerText()), "the quick hand takes a key and explains itself");
      await p.waitForFunction(() => /1 spot today/.test(document.querySelector(".hm-goal")?.innerText));
      ok(true, "an answer counts for today");
    }
    // A first visit leads with the starting check; past it, today's session.
    if (w !== 1280) await p.click(".hm-lead .btn.quiet"); // five answers or more would do the same
    else await p.evaluate(() => import("/js/check.js").then((m) => m.skipCheck()));
    await p.waitForFunction(() => /today's session/i.test(document.querySelector(".hm-lead h2").textContent));
    await p.click(".hm-lead .btn.main");
    await p.waitForSelector(".pr-stage");
    ok(true, `${w}: the main button starts practice`);
    await p.context().close();
  }
  ok(!errs.length, "no errors" + (errs.length ? ": " + errs.join("\n") : ""));
  await b.close();
  process.exit(failed ? 1 : 0);
})();
