// NODE_PATH=<playwright>/node_modules URL=... [ENGINE=webkit] node smoke.test.cjs   What must never break: the app opens, a hand is dealt, answered and
// graded before and after the flop, Study opens a stored flop, the Tutor and Progress open, nothing goes wrong on the page. As a player finds it: only
// reliable spots, and real stored flops. Half a minute; part of the quick run (all.mjs with QUICK=1).
const pw = require("playwright");
const { fakeClaude } = require("../tutor/fakes.js");
const kind = process.env.ENGINE || "chromium";
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await pw[kind].launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce" });
  await ctx.addInitScript(() => Object.defineProperty(window, "pokeyAllSpots", { get: () => false, set() {} }));
  await ctx.addInitScript(`(${fakeClaude})({pace:2})`); // or the Tutor only says that it has no connection
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack || e.message));
  p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
  const go = (n, o) => p.evaluate(([n, o]) => import("/js/app.js").then((m) => m.go(n, o)).then(() => 0), [n, o]);
  const step = async (what, f) => { try { const r = await f(); ok(r === true, `${kind}: ${what}${r === true ? "" : ` (${JSON.stringify(r)})`}`); } catch (e) { ok(false, `${kind}: ${what}: ${e.message.split("\n")[0]}; on screen: ${(await p.innerText("body").catch(() => "")).replace(/\s+/g, " ").slice(0, 200)}`); } };
  await step("the app opens", async () => { await p.goto(url); await p.click(".ld-play"); await p.waitForSelector(".playing .hm-hand button.act"); return true; });
  await p.evaluate(() => import("/js/settings.js").then((m) => (m.setSetting("playOut", false), m.setSetting("coach", "ask"))));
  for (const [name, drill, street] of [["before the flop", "open", 0], ["after the flop", "vs-cbet", 1]]) await step(`a hand ${name} is dealt, answered and graded, and the grade is kept`, async () => {
    await go("practice", { drill });
    await p.waitForSelector(".pr-dock .act");
    await p.waitForTimeout(500); // a tap right after the deal is taken for a slip
    await p.locator(".pr-dock .act").first().click();
    await p.waitForSelector(".pr-next");
    const said = (await p.innerText(".pr-grade h3")).trim();
    const kept = await p.evaluate(async (drill) => {
      const [S, D, M] = await Promise.all(["store", "drills", "model"].map((f) => import(`/js/${f}.js`)));
      const h = S.all("sessions").flatMap((s) => s.hands || []).filter((h) => h.d === drill).at(-1);
      return h && { street: h.s, sure: D.isSure(h), known: h.g in M.GRADES, share: h.f?.length === h.acts?.length };
    }, drill);
    return (said.length > 3 && kept?.sure && kept.known && kept.share && kept.street === street) || { said, kept };
  });
  await step("Study opens a stored flop with its play", async () => {
    const id = await p.evaluate(async () => (await (await import("/js/tree.js")).libraryIndex())[0].id);
    await go("study", { mode: "flops", id });
    await p.waitForSelector(".study .grid13 [data-k]:not(.off)");
    return /\d/.test(await p.innerText(".tiles"));
  });
  for (const [tab, sel] of [["tutor", "#main textarea"], ["progress", "#main h1, #main h2"]]) await step(`${tab} opens`, async () => {
    await go(tab);
    await p.waitForSelector(sel);
    return (await p.innerText("#main")).trim().length > 40;
  });
  ok(!errs.length, `${kind}: no errors on the page ${errs.slice(0, 3).join("\n")}`);
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
