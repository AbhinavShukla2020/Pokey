// What a made-up player of three weeks reads on Home and Progress (weeks.mjs), at the size of a phone and of a desk.
//   NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ [POOL=file, dealt with SURE_ONLY=1] [SHOTS=dir] node weeks.test.cjs
// The spots are those practice deals unless asked for all (pool-sure.jsonl.gz, from deal-pool.mjs). With pool.jsonl.gz it is another story: most of its river bets come with three or more players
// in the pot, where the habit goes on under the name of folding too much with many players, and Progress rightly does not say that it no longer stands out.
process.env.SURE_ONLY = "1";
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const { threeWeeks } = await import("./weeks.mjs");
  const { poolOf } = await import("./run.mjs");
  const { loadApp } = await import("./the-app.mjs");
  const X = await import("../../web/js/leak-then.js");
  const [pool, app] = [await poolOf(process.env.POOL || new URL("pool-sure.jsonl.gz", `file://${__dirname}/`)), await loadApp()];
  const players = ["better, on harder hands each week", "stopped folding rivers after a week", "does not change, with a leak"].map((name) => {
    const r = threeWeeks(name, app, X, pool, +process.env.SEED || 9007, { every: 99 });
    const by = Date.now() - 36e5 - r.sessions.at(-1).hands.at(-1).t;
    const plan = { ...r.plan, made: r.plan.made + by, focuses: r.plan.focuses.map((f) => ({ ...f, at: f.at + by })) };
    return [name, plan, r.sessions.map((s) => ({ ...s, start: s.start + by, ...(s.since && { since: s.since + by }), hands: s.hands.map((h) => ({ ...h, t: h.t + by })) }))];
  });
  const b = await chromium.launch();
  for (const [width, height] of [[390, 844], [1280, 800]]) for (const [i, [name, plan, sessions]] of players.entries()) {
    const at = (t) => `${t} (${name}, ${width})`;
    const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1.5, reducedMotion: "reduce" });
    await ctx.addInitScript((x) => localStorage.setItem("pokey:meta:plan", JSON.stringify({ id: "plan", kind: "plan", plan: x })), plan);
    await ctx.addInitScript((l) => l.forEach((s, k) => localStorage.setItem("pokey:sessions:w" + k, JSON.stringify({ id: "w" + k, ...s }))), sessions);
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => ok(false, at(e.stack)));
    await p.goto(url + "#progress");
    await p.waitForSelector(".pg-leak h2");
    await p.waitForTimeout(2000);
    const head = await p.locator(".pg-top").innerText();
    console.log("     " + head.replace(/\n+/g, " | "));
    ok(!/holding steady/i.test(head), at("what is not proven is not called steady"));
    if (i === 1) ok(/got better|got better:|No longer stands out|Better, shown/i.test(head), at("the leak that went is not dropped without a word"));
    const shot = (n, l) => process.env.SHOTS && (l || p).screenshot({ path: `${process.env.SHOTS}/weeks-${i}-${n}-${width}.png` });
    await shot("top");
    await p.locator("[aria-controls=pg-nums]").click();
    await p.locator("#pg-nums .chip-btn", { hasText: "By situation" }).click();
    const hard = p.locator(".sk-cell:has(.sk-hard)");
    const n = await hard.count();
    console.log("     squares of hard spots only: " + n);
    if (n) {
      await hard.first().click();
      ok(/hard spots?\..*losing more here is normal/s.test(await p.locator(".sk-detail").innerText()), at("a number from hard spots alone says so"));
    }
    const plain = p.locator("button.sk-cell:not(.none):not(:has(.sk-hard))").first();
    await plain.click();
    ok(/not in this number/.test(await p.locator(".sk-detail").innerText()) || i > 0, at("the hard spots left out of a number are told"));
    await p.locator("#skills").scrollIntoViewIfNeeded();
    if (n) await hard.first().click();
    await shot("map", p.locator("#skills"));
    await p.locator("#pg-nums .chip-btn", { hasText: "By drill" }).click();
    ok(await p.locator(".pg-drills li").count() > 2, at("the drills are listed"));
    await shot("drills", p.locator("#pg-nums"));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at("nothing sticks out"));
    await p.goto(url + "#home");
    await p.waitForTimeout(2500);
    const home = await p.locator("body").innerText();
    const same = head.split("\n")[0];
    ok(home.includes(same) || !/getting better|harder going|no sure change/i.test(home), at("Home says the same as Progress about how it goes"));
    await shot("home");
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all ok");
  process.exit(failed ? 1 : 0);
})();
